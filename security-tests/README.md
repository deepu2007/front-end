# Previu security test suite

Black-box and grey-box security tests for `PreviuAgenticPlatform` (backend) and
`previu-frontend`, written so we are not dependent on Anzen's VAPT engagement to
find the same classes of bug. Plain Node 18+, no npm install, runs against a
local instance, QA, or UAT.

Mirrors the methodology in Anzen's proposal (OWASP API Top 10 2023 + OWASP Top
10, business-logic/authorization testing, automated + manual) and the findings
already closed or still open in `PreviuAgenticPlatform/SECURITY_AUDIT_2026-09.md`.
A test tied to an audit finding is tagged `known:` — if the finding is actually
fixed, that test flips from **KNOWN** to **FIXED** automatically, which is the
signal to close it in the audit doc.

## Two ways to run this

**A — against QA/UAT (how CI does it, and the easiest path day to day).**
No backend build, no second repo checked out — just a target URL and
credentials.

```bash
cd security-tests
cp .env.example .env
# fill in API_URL (the QA/UAT host) and the account credentials

# First time only, against a NEW environment: bootstrap the sec-* test
# accounts via the live API, using one existing real admin login.
API_URL=https://your-qa-host ADMIN_EMAIL=<existing admin> ADMIN_PASSWORD=<...> \
  node seed/seed-via-api.mjs
# copy its printed output into .env (and into this repo's GitHub secrets, if
# wiring up the security-tests.yml workflow — see that file's comments)

node run.js               # everything: black-box, grey-box, static
node run.js black         # no credentials needed
node run.js grey          # needs the seeded accounts
node run.js static        # no running server needed at all
node run.js b04 g02        # individual suites
```

**B — against a disposable local backend built from source.** More setup,
but tests the exact commit you're looking at rather than whatever's
currently deployed to QA. See "Running the backend locally" below.

```bash
PGHOST=localhost PGPORT=5432 PGUSER=postgres PGDATABASE=previu \
  security-tests/seed/seed-local.sh    # writes directly into that local DB
cd security-tests
cp .env.example .env     # API_URL=http://localhost:8080, same seeded values
node run.js
```

Exit code is 1 if anything genuinely **FAIL**s (CI-friendly). `KNOWN` (matches
an already-open audit finding), `FIXED` (an audit finding that now passes),
`INCONCLUSIVE` (couldn't be determined — e.g. a route needs config this
environment doesn't have) and `SKIP` do not fail the run.

A full report is written to `reports/security-<timestamp>.{json,md}` on every
run.

## What "black-box" and "grey-box" mean here

Anzen's own cost breakdown prices these as two separate line items (Black Box
₹37,695 / Grey Box ₹56,070) but its proposal never defines the split, so:

- **Black-box** (`suites/black/`) — no credentials, no source. Recon,
  unauthenticated endpoint sweep, injection/fuzzing, token forgery, CORS,
  public-flow and webhook abuse, rate limits.
- **Grey-box** (`suites/grey/`) — one seeded account per role plus two
  patients and two subscribers. Cross-tenant IDOR, vertical privilege
  escalation, mass assignment, session lifecycle, business-logic abuse, file
  and LLM-adjacent checks.
- **Static** (`suites/static/`) — reads source directly, no running server.
  This repo's own source only: committed secrets, header/CSP config,
  dependency vulnerabilities, SRI on CDN scripts, client-side role gating.
  The backend-source checks (controller authorization inventory, SSRF
  regression) moved into `PreviuAgenticPlatform/security-checks/` — they only
  ever needed that repo's own source, so running them from here meant
  checking out a whole second repo just to grep it. See that repo's
  `security-checks/` for those.

This is not a substitute for Anzen's engagement — it has no fuzzer, no
sustained load, no manual exploit chaining, and it only tests what we thought
to write a test for. Its job is to close the *known* categories cheaply and
continuously (CI, every PR) so the paid engagement spends its time finding
what we didn't think of.

## Safety

- `guardTarget()` refuses to run against the two real production hostnames
  (`app.previu.health`, `api.previu.health` — AWS, Mumbai, per the DPDP
  gap-assessment proposal) unless `ALLOW_PROD=1` is explicitly set. **Never
  set that.** These suites brute-force logins, forge tokens, and fuzz every
  public endpoint. Note this does NOT pattern-match on Railway hostnames
  containing "production" — Railway only ever hosts QA/UAT, confirmed with
  the team; a Railway service *named* `...-production...` is not actually
  production. If that ever changes, update `PROD_HINTS` in `lib.js`.
- Tests that write data are marked `mutating` and need `ALLOW_MUTATING=1`.
  **Against a shared QA/UAT environment this matters more than it used to**:
  a write here is visible to whoever else is using that environment, not just
  a disposable database only this run touches. The CI workflow leaves this at
  `0` by default for exactly that reason — only flip it on deliberately
  (`workflow_dispatch`), never for routine push/PR runs.
- `suites/black/b99-rate-limits.js` runs last on purpose — it deliberately
  trips this machine's per-IP/per-account limiter, which would make every
  other test noisy if it ran first. Its own tests use pinned spoofed source
  IPs so a standalone re-run (`node run.js b99`) doesn't need to wait out the
  window — but other tests sharing those same IPs in the same run can still
  get rate-limited; if you see unexplained inconclusive/skip results after a
  full run, restart the backend (clears the in-memory limiter) before the
  next run.
- **Space out manual re-runs against QA/UAT by 15–20 minutes.** Running this
  suite several times back to back against the shared QA account/IP stacks
  login attempts and `b99`'s rate-limit probes on the same limiter bucket —
  later runs then show fewer genuine passes and more inconclusive results
  (session-dependent tests degrade to inconclusive rather than failing when
  they can't even log in), which looks like a regression but isn't. The
  `security-tests.yml` workflow enforces a 20-minute cooldown on
  `workflow_dispatch` re-runs for this reason; the daily `schedule` trigger is
  unaffected (already 24h apart).
- `g07`'s LLM prompt-injection probe is opt-in (`LLM_TESTS=1`) — it makes
  real Claude API calls (cost + latency).

## Running the backend locally (option B above)

```bash
cd PreviuAgenticPlatform
./apache-maven-3.9.6/bin/mvn -q -B -DskipTests package

# any local Postgres works; adjust host/port to match
export DBHOST=localhost DBPORT=5432 DATABASE=previu DBPASSWORD=postgres
export JWT_SECRET=$(openssl rand -hex 32)
export APP_ENCRYPTION_KEY=$(openssl rand -base64 32)
# third-party integrations aren't needed for these tests — any non-empty value works
export ANTHROPIC_API_KEY=x AWS_ACCESS_KEY_ID=x AWS_ENDPOINT_URL=https://x.invalid \
  AWS_SECRET_ACCESS_KEY=x GOOGLE_CLIENT_ID=x LABTEST_THYROCARE_PARTNER_ID=x \
  LABTEST_THYROCARE_PASSWORD=x LABTEST_THYROCARE_USERNAME=x \
  LABTEST_WEBHOOK_AUTHORIZATION=local-webhook-secret RAZORPAY_KEY_ID=x \
  RAZORPAY_KEY_SECRET=x STRIPE_PUBLISHABLE_KEY=x STRIPE_SECRET_KEY=x \
  WATI_API_ENDPOINT=https://x.invalid WATI_API_TOKEN=x

java -jar target/health-platform-1.0.0.jar --springdoc.api-docs.enabled=true
```

`--springdoc.api-docs.enabled=true` turns on `/v3/api-docs`, which
`suites/black/b02-unauthenticated-sweep.js` uses to discover every operation
automatically — so a new controller is covered the moment it's added, with no
test-suite change required.

## Suite index

| id | file | needs |
|---|---|---|
| b01 | recon & exposed surface | nothing |
| b02 | unauthenticated sweep of every operation | nothing (better with `/v3/api-docs`) |
| b03 | injection & malformed input | nothing |
| b04 | token forgery, CORS, cookies | nothing (richer with a seeded account) |
| b05 | public flows & webhook forgery | `THYROCARE_WEBHOOK_SECRET` for 2 of 7 tests |
| b06 | deployed frontend origin | `FRONTEND_URL` |
| b99 | rate limits (**runs last**) | nothing |
| g01 | vertical privilege escalation (role matrix) | staff + patient + subscriber accounts |
| g02 | cross-patient IDOR matrix | two patients |
| g03 | subscriber cross-tenant & audience confusion | self-registers, no seeding |
| g04 | mass assignment & property exposure | one patient |
| g05 | session/token lifecycle | staff + patient accounts |
| g06 | business-logic / payment abuse | one patient, staff for g06 |
| g07 | file upload abuse & LLM prompt injection | two patients; `LLM_TESTS=1` for the LLM test |
| s02 | secrets scan (this repo's own source) | nothing |
| s03 | frontend code checks (headers, SRI, dependencies, role gating) | nothing |

Backend-source checks (controller authorization inventory, SSRF regression)
live in `PreviuAgenticPlatform/security-checks/` instead — see that repo.

## Extending this

- New controller endpoint → `PreviuAgenticPlatform/security-checks/s01` (that
  repo, not this one) catches a missing ownership check automatically; add it
  to `g01`/`g02`'s route lists here too if it's patient- or subscriber-scoped,
  so the *behavioural* IDOR test covers it (the static check only proves an
  annotation exists, not that it's correct).
- New audit finding gets fixed → if a test already exists with `known:` set
  to that finding, it will show **FIXED** on the next run — go close it in
  `SECURITY_AUDIT_2026-09.md`.
- New audit finding gets opened → add a test for it here with `known:` set,
  so regressions get caught automatically from day one.
