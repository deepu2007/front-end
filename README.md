# Previu Frontend

React frontend for the Previu Patient Management Platform.
Connects to the backend at `previu.up.railway.app`.

## Quick Start

```bash
npm install
cp .env.example .env          # Already set to Railway backend
npm start                     # http://localhost:3000
```

## Build for Production

```bash
npm run build                 # Output: /build
```

## Deployment

Vercel deploys run in CI — see `.github/workflows/deploy-vercel.yml`.

| Trigger              | Result                                                |
|----------------------|-------------------------------------------------------|
| PR against `main`    | Preview deploy; the URL is posted as a comment on the PR |
| Push/merge to `main` | QA deploy                                             |
| Actions → Run workflow | **QA** deploy of the selected branch                 |

The build runs on the GitHub runner (`vercel build` + `vercel deploy
--prebuilt`), so `scripts/check-design-system.js` and the CRA build gate the
deploy. `CI=true` on Actions means a build warning fails the run — the same bar
as building locally.

Vercel's own Git integration is switched off (`git.deploymentEnabled: false` in
`vercel.json`) so a push can't produce two competing deploys of the same commit.

### One-time setup

Three repository secrets (Settings → Secrets and variables → Actions):

| Secret              | Where it comes from                                        |
|---------------------|------------------------------------------------------------|
| `VERCEL_TOKEN`      | https://vercel.com/account/tokens — scope it to the Previu team |
| `VERCEL_ORG_ID`     | `.vercel/project.json` after `npx vercel link` (`orgId`)     |
| `VERCEL_PROJECT_ID` | `.vercel/project.json` after `npx vercel link` (`projectId`) |

```bash
npx vercel link            # writes .vercel/project.json (gitignored)
cat .vercel/project.json   # copy orgId / projectId into the secrets above
```

Runtime env vars (`REACT_APP_API_URL`, `REACT_APP_GOOGLE_CLIENT_ID`, …) stay in
the Vercel dashboard under Project → Settings → Environment Variables. CI runs
`vercel pull`, so the build picks them up automatically — set them for both
Production and Preview.

### Which build is running?

Open DevTools on any Previu page and run:

```js
window.__PREVIU_BUILD__
// { env: "qa", sha: "20eaa2b", builtAt: "2026-08-28T09:31:16Z",
//   branch: "main", source: "ci:33159607136" }
```

`env` is which environment the bundle serves:

| Value | Meaning |
|---|---|
| `qa` | The main `previu-nav-app` deployment |
| `preview` | A per-PR preview deployment |
| `local` | `npm start` — the build command never ran |

**This deployment is QA, not a live production system.** Vercel calls the
deployment behind the main alias "Production" and won't let that name change,
so `--prod` in the workflow is Vercel's word for "the main alias", not a claim
about the environment. Note that QA currently shares one backend and one
database with anything else pointed at `previuagenticplatform-production` —
testing here writes real rows.

`branch` is the branch the bundle was built from — `main` for a production
deploy, a feature branch for a preview, `unknown` if the build had no git
context at all.

`source` says which pipeline produced the bundle:

| Value | Meaning |
|---|---|
| `ci:<run id>` | GitHub Actions. Open it at `github.com/Previu-Health/previu-frontend/actions/runs/<run id>` |
| `local` | Someone's `npx vercel --prod` — no design check, no warning gate, no bundle verification, and possibly uncommitted changes |

The SHA alone can't tell you: a laptop deploy stamps the same commit CI would.

### Manual deploy (still works)

```bash
npx vercel --prod          # bypasses CI; use only for emergencies
npx netlify deploy --prod --dir=build
```

## Environment Variables

| Variable             | Default                              | Description           |
|----------------------|--------------------------------------|-----------------------|
| REACT_APP_API_URL    | https://previu.up.railway.app/api    | Backend API base URL  |

## Pages

| Route                     | Page                    |
|---------------------------|-------------------------|
| /login                    | Navigator Login         |
| /dashboard                | Dashboard               |
| /patients                 | Patient List            |
| /patients/new             | Add Patient             |
| /patients/:id             | Patient Detail (tabs)   |
| /patients/:id/edit        | Edit Patient            |
| /patients/:id/addresses   | Address Management      |
| /appointments             | All Appointments        |
| /appointments/new         | Book Appointment        |

## API Integration

All API calls are in `src/services/api.js`.
JWT token is stored in `localStorage` as `previu_token`.
Auto-logout on 401 responses.
