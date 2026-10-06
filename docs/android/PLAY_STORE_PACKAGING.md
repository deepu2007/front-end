# Packaging the Previu PWA for Google Play (UAT first)

The web app is an installable PWA. For Google Play it is wrapped as a **Trusted
Web Activity (TWA)**: a thin Android app that opens the site full-screen in
Chrome. There is no second UI — a web deploy updates the installed app.

**This guide covers UAT on the Play _Internal testing_ track** (private, invited
testers only). Production is the same procedure with its own package name and
domain; see "Production later" at the end.

> Do not put a UAT build on the public/production track. It has test data and test
> accounts, and a patient could install it by mistake.

## Values to confirm before you start

| | UAT value used below | Confirm |
|---|---|---|
| UAT frontend URL | `https://uat.previu.health` | It is the live UAT address (it appears in the backend CORS list) |
| Package name | `health.previu.uat` | Permanent once uploaded to Play — it cannot be changed later |
| App name | `Previu UAT` | Visible to testers |
| Production (later) | `health.previu.app`, the production domain | |

If any value differs, substitute it everywhere, including in
`public/.well-known/assetlinks.json`.

## What must already be true

- A Google Play developer account (one-time fee; an organisation account also
  needs a D-U-N-S number and can take days to verify).
- The UAT site is HTTPS and installs as a PWA in Chrome (manifest + service
  worker — already in the app).
- UAT has its own backend and its own `PUSH_VAPID_*` keys
  (`RAILWAY_PUSH_VAPID_SETUP.md` in the backend repo) if you want push to work.
- Placeholder icons are fine for UAT. For production, replace
  `public/icons/*` with designer artwork first.

## Step 1 — Build the Android package (PWABuilder)

1. Open <https://www.pwabuilder.com>, enter `https://uat.previu.health`, and let
   it analyse the site.
2. Choose **Package for stores → Android → Google Play**.
3. Fill in the options (labels may differ slightly as the tool changes):

   | Option | Value |
   |---|---|
   | Package ID | `health.previu.uat` |
   | App name / Launcher name | `Previu UAT` / `Previu UAT` |
   | App version / version code | `1.0.0` / `1` (raise the code for every upload) |
   | Host | `uat.previu.health` |
   | Start URL | `/?source=pwa` (from the manifest) |
   | Display mode | Standalone |
   | Theme / background colour | `#0d1e35` / `#f0ece4` (from the manifest) |
   | Notification delegation | **On**, if offered — this is what lets web push work in the app |
   | Signing key | **Create new** (see Step 2) |

4. Download the zip. It contains the `.aab` (what Play takes), a signing
   keystore, a file with the keystore passwords, and a generated
   `assetlinks.json`. **Do not use that generated `assetlinks.json` as is** — see
   Step 3.

## Step 2 — Keep the signing key safe

Put the keystore and its passwords in the team password manager now, labelled
`Previu UAT Android upload key`. Never commit them to a repo or paste them in
chat. With **Play App Signing** (the default), this is only your *upload* key and
Google can reset it if it is lost, but treat it as a secret anyway.

## Step 3 — Create the app in Play Console and get the real fingerprint

1. Play Console → **Create app**: name `Previu UAT`, App, Free. Accept the
   declarations.
2. **Testing → Internal testing → Create new release**. Upload the `.aab`.
   Leave **Play App Signing** on.
3. Once the release is saved, open **Test and release → App integrity → App
   signing** and copy the **SHA-256 certificate fingerprint** of the **App
   signing key certificate** (not the upload key). It looks like
   `AB:CD:…` — 32 colon-separated bytes.

> This is the step people get wrong. Play re-signs your app with *its* key, and
> the TWA verifies against that key. Using the PWABuilder/upload key's
> fingerprint makes the app open with a browser address bar.

## Step 4 — Publish assetlinks.json on the UAT domain

1. Copy the template and put in the fingerprint from Step 3:

   ```
   mkdir -p public/.well-known
   cp docs/android/assetlinks.template.json public/.well-known/assetlinks.json
   # edit: replace REPLACE_WITH_PLAY_APP_SIGNING_SHA256_FINGERPRINT
   ```

2. Validate it (this catches a typo that would otherwise fail silently):

   ```
   node scripts/check-assetlinks.js
   ```

3. Commit it on a PR to `main` and deploy UAT. `vercel.json` already serves
   `/.well-known/assetlinks.json` as `application/json`.
4. Check what Google sees (should list your package and fingerprint):

   ```
   curl -s "https://digitalassetlinks.googleapis.com/v1/statements:list?source.web.site=https://uat.previu.health&relation=delegate_permission/common.handle_all_urls"
   curl -sI https://uat.previu.health/.well-known/assetlinks.json   # expect 200, no redirect
   ```

**One file serves every environment.** The same frontend build is deployed to QA,
UAT and production, so they all serve the same `assetlinks.json`. That is fine:
Android only matches the *package name + fingerprint* of the installed app, so
extra entries are harmless. When production exists, add a second statement
(`health.previu.app` with its own fingerprint) to the same array rather than
replacing the UAT one.

If you also sideload a build signed with the upload key for local testing, add
that fingerprint to the same `sha256_cert_fingerprints` array.

## Step 5 — Add testers and install

1. Play Console → Internal testing → **Testers**: create a list and add testers'
   Google-account emails (up to 100).
2. Copy the **opt-in link**, send it to testers, and have each tester open it on
   their Android phone **while signed in to that Google account**, accept, then
   install from Play.
3. Play may ask you to finish some **App content** declarations (privacy policy,
   Data safety, health apps). Internal testing needs fewer than production, but
   answer them accurately — this is a patient app.

## Step 6 — Verify on a phone

| Check | Expected |
|---|---|
| Opens from the home-screen icon | Full-screen, **no Chrome address bar** |
| Address bar is showing | assetlinks.json is wrong: wrong fingerprint (use the *App signing* one), wrong package name, not deployed yet, or served with a redirect. Re-run Step 4 checks. Allow a few minutes, and reinstall — Android caches the result |
| Sign in as a UAT patient | Works; Google sign-in uses a Chrome tab |
| Settings → Preferences → Notifications | Card present; turning it on and **Send a test** delivers (needs UAT VAPID keys) |
| Top bar and status bar | Logo and bell sit below the clock (#392) |

## Updating

- **Web changes** (almost everything): deploy UAT as usual. The installed app
  shows the new version after it is reopened.
- **New `.aab` needed** only to change the app name/icon/colours, or when Google
  raises the minimum target Android version (roughly yearly). Re-run PWABuilder
  with the **same package name and signing key** and a **higher version code**,
  upload as a new internal-testing release.

## Production later

Same steps with: Package ID `health.previu.app`, the production domain, a
**separate** Play Console app, designer-made icons, the full store listing, and
the production track. Add its statement to `assetlinks.json` (above). New personal
developer accounts may face extra closed-testing requirements before
production — check Play Console for the current rules.

## Not covered here

iPhone. Apple does not accept a plain PWA; that needs a Capacitor wrapper and an
Apple Developer account. iPhone users install from Safari (Share → Add to Home
Screen).
