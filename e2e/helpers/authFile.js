// e2e/helpers/authFile.js
//
// A portal's authed/ specs shouldn't hard-fail just because that portal's
// credentials aren't in the environment yet — a *.setup.js project skips
// gracefully in that case (see e2e/setup/README), but its dependent authed
// project would otherwise still run and either error on a missing
// storageState file, or (if the setup instead failed for an unrelated
// reason, e.g. the app under test being unreachable) never run at all and
// get reported as a confusing failure. Checking for the saved session file
// directly and skipping when it's absent makes both cases read the same:
// a clean, informative skip.

const fs = require('fs');
const path = require('path');

function authFilePath(portal) {
  return path.join(__dirname, '..', '.auth', `${portal}.json`);
}

function hasSavedSession(portal) {
  return fs.existsSync(authFilePath(portal));
}

module.exports = { authFilePath, hasSavedSession };
