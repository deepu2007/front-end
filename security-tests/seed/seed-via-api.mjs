#!/usr/bin/env node
// security-tests/seed/seed-via-api.mjs
//
// ONE-TIME BOOTSTRAP — run this by hand, once, against the QA/UAT environment
// before enabling the security-tests CI workflow there. It is NOT part of CI
// itself: CI just logs in with the fixed credentials this script prints.
//
// Unlike seed-local.sh (which writes rows directly into a disposable local
// Postgres), this script provisions the suite's "sec-*" test accounts
// entirely over HTTP, using one existing real ADMIN login on the target
// environment — because CI has no direct database access to a hosted QA
// instance, only network access to its API.
//
// What it does:
//   1. Logs in as the admin account you provide.
//   2. Creates HEALTH_NAVIGATOR / DOCTOR / SUPPORT_STAFF accounts via
//      POST /api/navigators (admin-only). The server always generates that
//      account's initial password — it is never chosen by the caller.
//   3. Logs into EACH new account with its generated password and calls its
//      own self-service change-password endpoint to set a known, fixed
//      password (PATCH /api/navigators/{id}/change-password needs the
//      CURRENT password for a self-service change, which is why this can't
//      be done as the admin in one step).
//   4. Creates two patient accounts via POST /api/patients with
//      selfRegistered:true and an explicit password — this path does NOT
//      force-generate one, so no change-password dance is needed there.
//
// Usage:
//   API_URL=https://previuagenticplatform-production.up.railway.app \
//   ADMIN_EMAIL=<existing real admin email> \
//   ADMIN_PASSWORD=<existing real admin password> \
//     node security-tests/seed/seed-via-api.mjs
//
// It prints every created account's email/phone + password at the end —
// copy those into this repo's GitHub Actions secrets (see
// security-tests/README.md for the exact secret names) and then DISCARD
// them from your terminal; this script does not store them anywhere.
//
// Safe to re-run: if an account with a given email/phone already exists,
// that step is skipped (reported, not treated as an error) — you'll need to
// already know its current password in that case (ask whoever ran this
// last, or reset it via the navigator UI).

const API = (process.env.API_URL || '').replace(/\/+$/, '');
const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const FIXED_PASSWORD = process.env.SEED_PASSWORD || `SecTest-${Math.random().toString(36).slice(2, 10)}!Aa1`;

if (!API || !ADMIN_EMAIL || !ADMIN_PASSWORD) {
  console.error('Usage: API_URL=... ADMIN_EMAIL=... ADMIN_PASSWORD=... node seed-via-api.mjs');
  console.error('(ADMIN_EMAIL/ADMIN_PASSWORD must be an EXISTING real ADMIN account on that environment.)');
  process.exit(2);
}

async function call(method, path, body, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json, text };
}

async function login(email, password) {
  const r = await call('POST', '/api/auth/login', { email, password });
  if (r.status !== 200 || !r.json?.token) throw new Error(`login failed for ${email}: ${r.status} ${r.text.slice(0, 150)}`);
  return r.json;
}

async function createStaff(role, email, phone) {
  const r = await call('POST', '/api/navigators', {
    firstName: 'Sec', lastName: role, email, phone, role,
  }, adminToken);
  if (r.status === 409 || /already exists|duplicate/i.test(r.text)) {
    console.log(`  ${role} (${email}) already exists — skipping creation. You must already know its current password.`);
    return null;
  }
  if (r.status !== 201 && r.status !== 200) throw new Error(`create ${role} failed: ${r.status} ${r.text.slice(0, 150)}`);
  if (!r.json?.temporaryPassword) throw new Error(`create ${role} succeeded but no temporaryPassword in response — cannot complete the password-set step`);
  return r.json;
}

async function setOwnPassword(id, email, tempPassword, newPassword) {
  const self = await login(email, tempPassword);
  const r = await call('PATCH', `/api/navigators/${id}/change-password`,
    { currentPassword: tempPassword, newPassword }, self.token);
  if (r.status !== 200) throw new Error(`self-service password change failed for ${email}: ${r.status} ${r.text.slice(0, 150)}`);
}

async function createPatient(label, email, phone) {
  const r = await call('POST', '/api/patients', {
    firstName: 'Sec', lastName: label, email, phone, gender: 'FEMALE', dateOfBirth: '1990-01-01',
    selfRegistered: true, password: FIXED_PASSWORD,
  }, adminToken);
  if (r.status === 409 || /already exists|duplicate/i.test(r.text)) {
    console.log(`  Patient ${label} (${phone}) already exists — skipping creation. You must already know its current password.`);
    return null;
  }
  if (r.status !== 201 && r.status !== 200) throw new Error(`create patient ${label} failed: ${r.status} ${r.text.slice(0, 150)}`);
  return r.json;
}

let adminToken;
const created = [];

console.log(`Seeding sec-* test accounts on ${API} ...\n`);

const admin = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
adminToken = admin.token;
console.log(`Logged in as ${ADMIN_EMAIL} (role ${admin.role})\n`);

for (const [role, email, phone] of [
  ['HEALTH_NAVIGATOR', 'sec-navigator@test.previu.health', '+919000100001'],
  ['DOCTOR', 'sec-doctor@test.previu.health', '+919000100002'],
  ['SUPPORT_STAFF', 'sec-support@test.previu.health', '+919000100003'],
]) {
  const result = await createStaff(role, email, phone);
  if (result) {
    await setOwnPassword(result.id, email, result.temporaryPassword, FIXED_PASSWORD);
    created.push([`${role}_EMAIL`, email], [`${role}_PASSWORD`, FIXED_PASSWORD]);
    console.log(`  ✔ ${role}: ${email}`);
  }
}

for (const [label, email, phone] of [
  ['PatientA', 'sec-a@test.previu.health', '+919000100011'],
  ['PatientB', 'sec-b@test.previu.health', '+919000100012'],
]) {
  const result = await createPatient(label, email, phone);
  if (result) {
    created.push([`PATIENT_${label.slice(-1)}_PHONE`, phone], [`PATIENT_${label.slice(-1)}_PASSWORD`, FIXED_PASSWORD]);
    console.log(`  ✔ ${label}: ${phone}`);
  }
}

console.log('\n── Copy these into this repo\'s GitHub Actions secrets ──\n');
console.log(`ADMIN_EMAIL=${ADMIN_EMAIL}`);
console.log(`ADMIN_PASSWORD=<the real admin password you used above — add it as a secret too, the suite logs in with it directly>`);
for (const [k, v] of created) console.log(`${k}=${v}`);
console.log('\nThen DISCARD this output — it is not saved anywhere by this script.');
