---
name: verify
description: Prove that a change to the Folio web app works, by running the real stack and using the changed screen in Chrome. Use it before opening or merging a pull request, before saying that a change is done, and when asked to test or check the app.
---

# Verify a change

Unit tests mock the API, so they pass on screens nobody can use. This runs the real one.

## 1. Start the stack

```bash
npm ci                    # once
scripts/e2e/stack.sh up   # Postgres, Redis, S3 stand-in, API, built web app: about 2 minutes
```

It serves http://localhost:3100 on a freshly seeded database. The API is `../folio-back-end` when that folder
exists (`BACKEND_DIR` for another path), otherwise the public repo's `master` (`BACKEND_REF` for a branch).
After an edit: `scripts/e2e/stack.sh web` or `api`. For an empty database: `reset`. Logs are in `.e2e/`.

| Sign in with | Who |
|---|---|
| 612345678 | Admin of the demo company |
| 600000003 | Manager |
| 600000007 | Plain member |
| 600000001 | Folio's support team (sees every company) |

The code is always 424242.

## 2. Use what you changed

Add or extend the browser test in `e2e/` for the flow you touched: the normal path and one bad input. Then run it:

```bash
npx playwright test e2e/<file>.spec.ts --screenshot on   # screenshots in test-results/
```

- Tag a flow that people use on site with `@phone`: it then also runs at phone size.
- Find things the way a person does (`getByRole`, `getByLabel`). `npx playwright codegen http://localhost:3100` shows
  the names.
- Look at the screenshots yourself: text cut off, wrong language, wrong amount.
- For a bug fix, run the new test without the fix first. It has to fail.

## 3. Run everything

```bash
npm run test:e2e && npm run lint && npm run type-check && npm run test
```

A test that fails now and passes before your change is a finding, not noise. Never skip, loosen or delete a test to
get to green. If a test passes only sometimes, find out why and fix that.

## 4. Say what you proved

In the pull request, under "Proof": the commands you ran, what you did on the screen, what you saw, and what you could
not check. Send the screenshots with your reply in the thread. Without this the pull request does not get merged.
