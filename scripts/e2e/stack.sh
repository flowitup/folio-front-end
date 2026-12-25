#!/usr/bin/env bash
# Runs the real Folio stack for the browser tests: Postgres, Redis, an S3 stand-in, the API and the
# built web app. CI and the `verify` skill both use this script, so what passes in one passes in the other.
#
#   scripts/e2e/stack.sh up      start everything on an empty, freshly seeded database, then build the web app
#   scripts/e2e/stack.sh web     rebuild and restart only the web app (after a front-end change)
#   scripts/e2e/stack.sh api     restart only the API and apply new migrations (after a back-end change)
#   scripts/e2e/stack.sh reset   empty the database and seed it again
#   scripts/e2e/stack.sh down    stop everything this script started
#
# The API comes from ../folio-back-end when it is there (set BACKEND_DIR for another path), otherwise
# from a clone of the public repo at BACKEND_REF (default master). Needs Docker, uv and Node 22.
# The ports are not the development ones, so the stack can run next to `docker compose up`.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
STATE="$ROOT/.e2e"
WEB_PORT="${E2E_WEB_PORT:-3100}"
API_PORT="${E2E_API_PORT:-5100}"
DB_PORT="${E2E_DB_PORT:-55432}"
REDIS_PORT="${E2E_REDIS_PORT:-56379}"
S3_PORT="${E2E_S3_PORT:-59090}"
WEB_URL="http://localhost:$WEB_PORT"
API_URL="http://localhost:$API_PORT"
BACKEND_REF="${BACKEND_REF:-master}"
BACKEND_REPO="https://github.com/flowitup/folio-back-end.git"
# adobe/s3mock, pinned by digest: MinIO no longer publishes images to Docker Hub.
S3_IMAGE="sha256:ab01a6946750f451ca215a47e91030695b260e4003b8a5a6201d25029b8fca92"
if [ -z "${BACKEND_DIR:-}" ]; then
  if [ -d "$ROOT/../folio-back-end" ]; then BACKEND_DIR="$ROOT/../folio-back-end"; else BACKEND_DIR="$STATE/back-end"; fi
fi
mkdir -p "$STATE"

say() { printf '\033[1m[e2e]\033[0m %s\n' "$*"; }
die() { printf '[e2e] %s\n' "$*" >&2; exit 1; }

# wait_for <what> <seconds> <command...>
wait_for() {
  local what="$1" seconds="$2"; shift 2
  for _ in $(seq "$seconds"); do "$@" >/dev/null 2>&1 && return 0; sleep 1; done
  die "$what did not come up in ${seconds}s. Logs: $STATE"
}

# Without this check the tests would run against whatever already answers on the port.
must_be_free() {
  if curl -s -o /dev/null "$1"; then die "something else already answers at $1: stop it, or set another port"; fi
}

stop_pid() {
  local file="$STATE/$1.pid"
  [ -f "$file" ] || return 0
  kill "$(cat "$file")" 2>/dev/null || true
  for _ in $(seq 20); do kill -0 "$(cat "$file")" 2>/dev/null || break; sleep 0.5; done
  rm -f "$file"
}

start_docker() {
  docker info >/dev/null 2>&1 && return 0
  # A Claude Code cloud VM ships Docker with its daemon stopped.
  [ "$(id -u)" = 0 ] && command -v dockerd >/dev/null || die "Docker is not running. Start it and try again."
  say "starting the Docker daemon"
  nohup dockerd >"$STATE/dockerd.log" 2>&1 &
  wait_for "Docker" 30 docker info
}

start_services() {
  start_docker
  docker rm -f folio-e2e-db folio-e2e-redis folio-e2e-s3 >/dev/null 2>&1 || true
  say "starting Postgres, Redis and the S3 stand-in"
  docker run -d --name folio-e2e-db -p "$DB_PORT:5432" \
    -e POSTGRES_USER=folio -e POSTGRES_PASSWORD=folio -e POSTGRES_DB=folio postgres:16-alpine >/dev/null
  docker run -d --name folio-e2e-redis -p "$REDIS_PORT:6379" redis:7-alpine >/dev/null
  docker run -d --name folio-e2e-s3 -p "$S3_PORT:9090" \
    -e COM_ADOBE_TESTING_S3MOCK_STORE_INITIAL_BUCKETS=folio-e2e adobe/s3mock@"$S3_IMAGE" >/dev/null
  # Over TCP: during its first start Postgres answers on its socket before it is really up.
  wait_for "Postgres" 60 docker exec folio-e2e-db pg_isready -h 127.0.0.1 -U folio
  wait_for "The S3 stand-in" 60 curl -sf -o /dev/null "http://localhost:$S3_PORT/"
}

backend_code() {
  [ -f "$BACKEND_DIR/pyproject.toml" ] && return 0
  say "cloning folio-back-end ($BACKEND_REF)"
  git clone -q --depth 1 --branch "$BACKEND_REF" "$BACKEND_REPO" "$BACKEND_DIR"
}

# Everything the API reads. No value here is a secret: the database is thrown away, and the back end
# refuses OTP_TEST_CODE unless FLASK_ENV is development or testing.
api_env() {
  export FLASK_ENV=development
  export DATABASE_URL="postgresql://folio:folio@localhost:$DB_PORT/folio"
  export REDIS_URL="redis://localhost:$REDIS_PORT/0"
  export CORS_ORIGINS="$WEB_URL" APP_BASE_URL="$WEB_URL"
  export S3_ENDPOINT_URL="http://localhost:$S3_PORT" S3_BUCKET=folio-e2e S3_ACCESS_KEY=e2e S3_SECRET_KEY=e2e
  export EMAIL_PROVIDER=inmemory SMS_PROVIDER=log
  export OTP_TEST_CODE=424242 OTP_RESEND_SECONDS=0 OTP_HOURLY_MAX=100000
  export SMS_SEND_IP_LIMITS="100000 per hour"
  export ADMIN_EMAIL=admin@example.com ADMIN_PHONE=+33612345678
}

in_backend() { (cd "$BACKEND_DIR" && api_env && "$@"); }

seed() {
  say "creating the tables and the test data"
  in_backend uv run --no-sync flask db upgrade >"$STATE/migrate.log" 2>&1 || { tail -30 "$STATE/migrate.log"; die "migrations failed"; }
  in_backend uv run --no-sync python -m scripts.seed --all >"$STATE/seed.log" 2>&1 || { tail -30 "$STATE/seed.log"; die "seeding failed"; }
  in_backend uv run --no-sync python -m scripts.seed_users --with-ops >>"$STATE/seed.log" 2>&1 || { tail -30 "$STATE/seed.log"; die "seeding failed"; }
}

start_api() {
  stop_pid api
  must_be_free "$API_URL/health"
  say "starting the API on $API_URL"
  # Production's own setting. It matters: with a short one, the web server's requests sometimes fail.
  local keep_alive
  keep_alive=$(sed -n 's/.*"--keep-alive", "\([0-9]*\)".*/\1/p' "$BACKEND_DIR/Dockerfile")
  # One process: the invitation test reads the last e-mail from the API's memory.
  # `exec`, so that the saved pid is gunicorn's own and `down` really stops it.
  (
    cd "$BACKEND_DIR"
    api_env
    export PYTHONPATH="$ROOT/scripts/e2e:$PWD" PYTHONDONTWRITEBYTECODE=1
    exec nohup .venv/bin/gunicorn --bind "127.0.0.1:$API_PORT" --workers 1 --worker-class gthread --threads 16 \
      ${keep_alive:+--keep-alive "$keep_alive"} serve_api:app
  ) >"$STATE/api.log" 2>&1 &
  echo $! >"$STATE/api.pid"
  wait_for "The API" 60 curl -sf "$API_URL/health"
}

start_web() {
  stop_pid web
  must_be_free "$WEB_URL/en/login"
  say "building the web app (about a minute)"
  (
    cd "$ROOT"
    export NEXT_PUBLIC_API_BASE_URL="$API_URL/api/v1" API_INTERNAL_BASE_URL="$API_URL/api/v1"
    export NEXT_PUBLIC_S3_PUBLIC_URL="http://localhost:$S3_PORT"
    npm run build >"$STATE/build.log" 2>&1 || { tail -40 "$STATE/build.log"; die "the web build failed"; }
    # `output: standalone` leaves the static files out; the Dockerfile copies them in the same way.
    cp -R public .next/standalone/
    mkdir -p .next/standalone/.next && cp -R .next/static .next/standalone/.next/
    PORT="$WEB_PORT" HOSTNAME=127.0.0.1 nohup node .next/standalone/server.js >"$STATE/web.log" 2>&1 &
    echo $! >"$STATE/web.pid"
  )
  wait_for "The web app" 60 curl -sf -o /dev/null "$WEB_URL/en/login"
}

case "${1:-}" in
  up)
    command -v uv >/dev/null || die "uv is missing: https://docs.astral.sh/uv/getting-started/installation/"
    [ -d "$ROOT/node_modules" ] || die "run npm ci first"
    start_services
    backend_code
    say "installing the back end from $BACKEND_DIR"
    (cd "$BACKEND_DIR" && uv sync --frozen --python 3.12 --quiet)
    seed
    start_api
    start_web
    say "ready: $WEB_URL (sign in with 612345678, code 424242). Run the tests with: npm run test:e2e"
    ;;
  web) start_web ;;
  api) in_backend uv run --no-sync flask db upgrade >"$STATE/migrate.log" 2>&1; start_api ;;
  reset)
    stop_pid api
    docker exec folio-e2e-db psql -q -U folio -d folio -c 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;' >/dev/null
    docker exec folio-e2e-redis redis-cli flushall >/dev/null
    seed
    start_api
    ;;
  down)
    stop_pid web
    stop_pid api
    docker rm -f folio-e2e-db folio-e2e-redis folio-e2e-s3 >/dev/null 2>&1 || true
    say "stopped"
    ;;
  *) sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
