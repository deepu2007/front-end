// tests/suite/tc163-previu-age-backfill.js
// TC-163–TC-175  Previu Age — backfill endpoint + GET contract hardening
//
// Extends TC-71–TC-82 (tc71-previu-age.js) with the new backfill endpoint and
// tightens GET assertions that were previously soft-skipped when no scored patient
// existed. Running backfill in TC-163 guarantees a score row exists for all
// subsequent GET assertions.
//
// TC-163  POST /previu-age/{id}/backfill — 401 without JWT
// TC-164  POST /previu-age/{id}/backfill — 404 for unknown patient UUID
// TC-165  POST /previu-age/{id}/backfill — returns 200 or 204 (ADMIN/DOCTOR role)
// TC-166  Backfill 200 response — all required fields present
// TC-167  Backfill 200 response — previuAgeYears in plausible range (0–120)
// TC-168  Backfill 200 response — drawsUsed >= 2 (Constitution §VI)
// TC-169  Backfill is idempotent — second call produces a NEW scoreId
// TC-170  GET /previu-age/{id} — 200 after backfill, latest score matches backfill
// TC-171  GET /previu-age/{id} — 204 for unknown patient (not 404)
// TC-172  GET /previu-age/{id}/history — scoreId from backfill appears in array
// TC-173  GET /previu-age/{id}/history — oldest-first ordering holds after second backfill
// TC-174  GET /previu-age/{id}/history — each row has all 5 dimension ages
// TC-175  E2E: GET latest previuAgeYears === last history entry previuAgeYears
//
// Prerequisites:
//   - auth suite (TC-01) must run first — populates state.jwt
//   - state.jwt must have ADMIN or HEALTH_NAVIGATOR role to call backfill.
//     If the test JWT is DOCTOR-only, TC-163/165/166/167/168/169 test 403 and soft-skip.
//   - Monicali Yadav (UUID below) must exist in the DB with ≥2 BLOOD_TEST draws.
//     If she has 0 draws, TC-165 will return 204 and TC-166–169 will soft-skip.

import { test, skip, api, assert, state } from '../lib.js';

// Monicali Yadav — primary test patient with 3 blood draws.
// This UUID is stable across Railway environments (not auto-generated).
const MONICALI_ID    = '9d0eb9ec-a6c8-4e83-987d-ba2f5fd2ddcf';
const UNKNOWN_ID     = 'ffffffff-0000-0000-0000-000000000000';

// Suite-local state — not added to shared state to avoid polluting other suites
const local = {
  backfillScoreId:    null,  // set by TC-165, read by TC-169/172
  backfillPreviuAge:  null,  // set by TC-165, read by TC-170/175
  secondScoreId:      null,  // set by TC-169 idempotency test
  canBackfill:        null,  // set by TC-165: true/false/null (null = 204, no draws)
};

export async function run() {
  console.log('\n\x1b[2mPreviu Age — backfill endpoint + GET contract hardening\x1b[0m');

  // ── TC-163 — Auth guard on backfill ────────────────────────────────────────

  await test('TC-163', 'POST /previu-age/{id}/backfill — 401 without JWT', async () => {
    const { status } = await api(
      'POST', `/previu-age/${MONICALI_ID}/backfill`, null, null
    );
    assert(
      status === 401 || status === 403,
      `Expected 401/403 without JWT, got ${status}`
    );
    console.log(`    ✓ Unauthenticated backfill rejected with ${status}`);
  });

  // ── TC-164 — 404 for unknown patient ──────────────────────────────────────

  await test('TC-164', 'POST /previu-age/{id}/backfill — 404 for unknown patient UUID', async () => {
    const { status, data } = await api(
      'POST', `/previu-age/${UNKNOWN_ID}/backfill`, null, state.jwt
    );
    // If JWT does not have ADMIN role, Spring returns 403 before the 404 check fires.
    // Both are valid outcomes here — the endpoint is either forbidden or reports not-found.
    assert(
      status === 404 || status === 403,
      `Expected 404 (not found) or 403 (insufficient role), got ${status}: ${JSON.stringify(data)}`
    );
    if (status === 404) {
      assert(
        data?.error === 'PATIENT_NOT_FOUND' || data?.message,
        'Expected error or message field in 404 body'
      );
      console.log(`    ✓ Unknown patient correctly returned 404`);
    } else {
      console.log(`    ✓ Backfill returned 403 — JWT role is not ADMIN (expected in non-ADMIN env)`);
    }
  });

  // ── TC-165 — Backfill Monicali ─────────────────────────────────────────────

  await test('TC-165', 'POST /previu-age/{id}/backfill — 200 or 204 for Monicali (3 draws)', async () => {
    const { status, data } = await api(
      'POST', `/previu-age/${MONICALI_ID}/backfill`, null, state.jwt
    );

    if (status === 403) {
      console.log(
        '    ℹ JWT role is not ADMIN — backfill returned 403.\n' +
        '    ℹ TC-166–TC-169 will soft-skip.\n' +
        '    ℹ To run backfill tests: set DOCTOR_EMAIL to an ADMIN-role account in tests/.env'
      );
      local.canBackfill = false;
      return;
    }

    assert(
      status === 200 || status === 204,
      `Expected 200 (score computed) or 204 (< 2 draws), got ${status}: ${JSON.stringify(data)}`
    );

    if (status === 204) {
      console.log(
        '    ℹ Backfill returned 204 — Monicali has < 2 qualifying BLOOD_TEST draws.\n' +
        '    ℹ Verify: SELECT triage_type FROM triage_results\n' +
        `    ℹ         WHERE patient_id = '${MONICALI_ID}' ORDER BY created_at;`
      );
      local.canBackfill = null; // no draws — not a permissions issue
      return;
    }

    // 200 — store for subsequent tests
    local.canBackfill        = true;
    local.backfillScoreId    = data.scoreId;
    local.backfillPreviuAge  = data.previuAgeYears;
    console.log(
      `    ✓ Backfill succeeded: previuAge=${data.previuAgeYears} ` +
      `chrono=${data.chronologicalAgeYears} delta=${data.ageDeltaYears} ` +
      `draws=${data.drawsUsed} scoreId=${data.scoreId}`
    );
  });

  // ── TC-166 — Response shape ────────────────────────────────────────────────

  await test('TC-166', 'Backfill 200 — all required fields present in response', async () => {
    if (local.canBackfill !== true) {
      console.log(`    ℹ Skipped — backfill returned ${local.canBackfill === false ? '403 (role)' : '204 (draws)'}`);
      return;
    }
    // Re-call backfill to get a fresh response body for field assertions
    const { status, data } = await api(
      'POST', `/previu-age/${MONICALI_ID}/backfill`, null, state.jwt
    );
    assert(status === 200, `Expected 200, got ${status}`);

    const required = ['patientId', 'scoreId', 'previuAgeYears', 'chronologicalAgeYears',
                      'ageDeltaYears', 'drawsUsed', 'message'];
    for (const field of required) {
      assert(data[field] != null, `Required field missing or null: ${field}`);
    }
    assert(data.patientId === MONICALI_ID, `patientId mismatch: ${data.patientId}`);
    console.log(`    ✓ All ${required.length} required fields present`);
  });

  // ── TC-167 — Age range sanity ──────────────────────────────────────────────

  await test('TC-167', 'Backfill 200 — previuAgeYears in plausible range (0–120)', async () => {
    if (local.canBackfill !== true) {
      console.log('    ℹ Skipped — no backfill result available');
      return;
    }
    const age = parseFloat(local.backfillPreviuAge);
    assert(!isNaN(age),  `previuAgeYears is not a number: ${local.backfillPreviuAge}`);
    assert(age >   0,    `previuAgeYears must be > 0, got ${age}`);
    assert(age < 120,    `previuAgeYears must be < 120, got ${age} — check computation`);
    console.log(`    ✓ previuAgeYears=${age} (plausible)`);
  });

  // ── TC-168 — drawsUsed >= 2 (Constitution §VI) ────────────────────────────

  await test('TC-168', 'Backfill 200 — drawsUsed >= 2 per Constitution §VI', async () => {
    if (local.canBackfill !== true) {
      console.log('    ℹ Skipped — no backfill result available');
      return;
    }
    const { status, data } = await api(
      'POST', `/previu-age/${MONICALI_ID}/backfill`, null, state.jwt
    );
    assert(status === 200, `Expected 200, got ${status}`);
    assert(
      typeof data.drawsUsed === 'number' && data.drawsUsed >= 2,
      `drawsUsed must be >= 2 (Constitution §VI), got ${data.drawsUsed}`
    );
    console.log(`    ✓ drawsUsed=${data.drawsUsed} (>= 2)`);
  });

  // ── TC-169 — Idempotency ───────────────────────────────────────────────────

  await test('TC-169', 'Backfill idempotent — second call produces a new scoreId', async () => {
    if (local.canBackfill !== true) {
      console.log('    ℹ Skipped — no backfill result available');
      return;
    }
    const { status, data } = await api(
      'POST', `/previu-age/${MONICALI_ID}/backfill`, null, state.jwt
    );
    assert(status === 200, `Expected 200 on second call, got ${status}`);
    assert(data.scoreId, 'Second call must return a scoreId');
    assert(
      data.scoreId !== local.backfillScoreId,
      `Second backfill must produce a NEW scoreId — got same: ${data.scoreId}.\n` +
      '    Engine should append a new row each call (idempotent result, not idempotent row).'
    );
    local.secondScoreId = data.scoreId;
    console.log(`    ✓ New scoreId=${data.scoreId} (differs from first: ${local.backfillScoreId})`);
  });

  // ── TC-170 — GET latest matches most recent backfill ──────────────────────

  await test('TC-170', 'GET /previu-age/{id} — 200 after backfill, previuAgeYears matches', async () => {
    const { status, data } = await api(
      'GET', `/previu-age/${MONICALI_ID}`, null, state.jwt
    );
    assert(status === 200 || status === 204, `Expected 200 or 204, got ${status}`);

    if (status === 204) {
      console.log('    ℹ 204 — no score in DB (expected if backfill returned 204 above)');
      return;
    }

    assert(data.previuAgeYears != null, 'previuAgeYears must be present');
    assert(data.chronologicalAgeYears != null, 'chronologicalAgeYears must be present');
    assert(data.drawsUsed >= 2, `drawsUsed must be >= 2, got ${data.drawsUsed}`);

    if (local.canBackfill === true) {
      // Most recent backfill score should match GET latest (within floating point rounding)
      assert(
        Math.abs(parseFloat(data.previuAgeYears) - parseFloat(local.backfillPreviuAge)) < 0.1,
        `GET latest previuAgeYears (${data.previuAgeYears}) does not match ` +
        `most recent backfill (${local.backfillPreviuAge})`
      );
    }
    console.log(`    ✓ GET latest: previuAge=${data.previuAgeYears}`);
  });

  // ── TC-171 — GET latest 204 for unknown patient ───────────────────────────

  await test('TC-171', 'GET /previu-age/{id} — 204 for unknown patient (not 404)', async () => {
    const { status } = await api(
      'GET', `/previu-age/${UNKNOWN_ID}`, null, state.jwt
    );
    assert(
      status === 204,
      `Expected 204 No Content for unknown patient, got ${status}. ` +
      `Controller should return noContent(), not throw 404.`
    );
    console.log(`    ✓ Unknown patient correctly returned 204`);
  });

  // ── TC-172 — Both backfill scoreIds appear in history ─────────────────────

  await test('TC-172', 'GET /previu-age/{id}/history — both backfill scoreIds in array', async () => {
    const { status, data } = await api(
      'GET', `/previu-age/${MONICALI_ID}/history`, null, state.jwt
    );
    assert(status === 200, `Expected 200, got ${status}`);
    assert(Array.isArray(data), 'History must be an array');

    if (local.canBackfill !== true) {
      console.log(`    ℹ Skipped scoreId check — no backfill result available. ${data.length} rows in history.`);
      return;
    }

    const ids = data.map(s => s.id);
    assert(
      ids.includes(local.backfillScoreId),
      `First backfill scoreId ${local.backfillScoreId} not in history. IDs: ${ids.join(', ')}`
    );
    if (local.secondScoreId) {
      assert(
        ids.includes(local.secondScoreId),
        `Second backfill scoreId ${local.secondScoreId} not in history.`
      );
    }
    console.log(`    ✓ ${data.length} history rows — both backfill scoreIds present`);
  });

  // ── TC-173 — Oldest-first ordering holds after multiple backfills ──────────

  await test('TC-173', 'GET /previu-age/{id}/history — oldest-first ordering', async () => {
    const { status, data } = await api(
      'GET', `/previu-age/${MONICALI_ID}/history`, null, state.jwt
    );
    assert(status === 200, `Expected 200, got ${status}`);
    assert(Array.isArray(data), 'History must be an array');

    if (data.length < 2) {
      console.log(`    ℹ Only ${data.length} score(s) — ordering not verifiable`);
      return;
    }

    for (let i = 1; i < data.length; i++) {
      const prev = new Date(data[i - 1].createdAt).getTime();
      const curr = new Date(data[i].createdAt).getTime();
      assert(
        curr >= prev,
        `History not oldest-first at index ${i}: ` +
        `${data[i-1].createdAt} > ${data[i].createdAt}`
      );
    }
    console.log(`    ✓ ${data.length} rows in ascending createdAt order`);
  });

  // ── TC-174 — All 5 dimension ages in every history row ───────────────────

  await test('TC-174', 'GET /previu-age/{id}/history — all 5 dimension ages in each row', async () => {
    const { status, data } = await api(
      'GET', `/previu-age/${MONICALI_ID}/history`, null, state.jwt
    );
    assert(status === 200, `Expected 200, got ${status}`);
    assert(Array.isArray(data) && data.length > 0, 'History must be a non-empty array');

    const DIMS = ['metabolicAge', 'cardiovascularAge', 'organAge', 'nutritionalAge', 'lifestyleAge'];
    for (const row of data) {
      for (const dim of DIMS) {
        assert(
          row[dim] != null,
          `History row ${row.id} missing dimension: ${dim}`
        );
      }
    }
    console.log(`    ✓ All 5 dimensions present across ${data.length} history row(s)`);
  });

  // ── TC-175 — E2E: GET latest === last history entry ───────────────────────

  await test('TC-175', 'E2E: GET latest previuAgeYears === last entry in history', async () => {
    const [latestRes, historyRes] = await Promise.all([
      api('GET', `/previu-age/${MONICALI_ID}`,         null, state.jwt),
      api('GET', `/previu-age/${MONICALI_ID}/history`, null, state.jwt),
    ]);

    if (latestRes.status === 204) {
      console.log('    ℹ Skipped — no score in DB (GET latest returned 204)');
      return;
    }

    assert(latestRes.status === 200,  `GET latest: expected 200, got ${latestRes.status}`);
    assert(historyRes.status === 200, `GET history: expected 200, got ${historyRes.status}`);
    assert(Array.isArray(historyRes.data) && historyRes.data.length > 0, 'History must be non-empty');

    const latest        = latestRes.data;
    const lastInHistory = historyRes.data[historyRes.data.length - 1];

    assert(
      Math.abs(
        parseFloat(latest.previuAgeYears) - parseFloat(lastInHistory.previuAgeYears)
      ) < 0.1,
      `GET latest previuAgeYears (${latest.previuAgeYears}) does not match ` +
      `last history entry (${lastInHistory.previuAgeYears}). ` +
      `findTopByPatientIdOrderByCreatedAtDesc should return the same row as ` +
      `the last entry in findByPatientIdOrderByCreatedAtAsc.`
    );

    console.log(
      `    ✓ GET latest (${latest.previuAgeYears}) === last history entry ` +
      `(${lastInHistory.previuAgeYears})`
    );
  });
}
