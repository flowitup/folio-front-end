"""The Folio API as the browser tests need it. Used only by scripts/e2e/stack.sh."""

from app import create_app
from config import Config


class E2EConfig(Config):
    # Registers GET /api/v1/__test__/last-email, where the invitation test finds its link.
    TESTING = True
    # Every test comes from the same address, so the per-address limits would refuse the suite.
    RATELIMIT_ENABLED = False


app = create_app(E2EConfig)
