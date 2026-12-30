<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Working on this repo

- **Merging is releasing.** A merge to `master` tags a version and deploys it to https://folio.flowitup.com. The label
  `version:none` on the pull request stops that: use it for docs, tests and CI, and add it when you open the request.
- **No proof, no merge.** Every pull request says what was run and what was seen. The `verify` skill has the steps.
- **Someone else reviews.** A pull request with more than 50 lines of code is reviewed by an agent that did not write
  it and has not read the chat: `.github/REVIEW_PROMPT.md`. It blocks only on a bug it made appear, for 2 rounds at
  most, then signs in the description. The check "Proof and separate review" stays red without it.
- **An agent may merge** docs, tests, wording, and changes behind a flag that is off, once every check is green.
  Everything else waits for the owner, and so does anything that touches money, sign-in, permissions, database
  migrations, deletions, or a message sent to a person.
- **A test must still pass next year.** When the result depends on today, set the clock (`vi.setSystemTime`) instead of
  counting on the year the test was written in.
- At most 3 open pull requests. After 7 days, one is merged or closed with the reason.
- This repo is public: no secret, key or customer data in any file, commit or pull request text.
- Every text in the app exists in English, French and Vietnamese (`src/messages/`). Most screens are drawn twice, as a
  table and as phone cards: change both.
