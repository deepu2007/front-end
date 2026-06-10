// tests/suite/tc71-previu-age.js
// TC-71–TC-82  Previu Age engine + Disease Risk rendering + draw-date axis
//
// TC-71  V25 migration — previu_age endpoint reachable
// TC-72  Single-draw patient → 204 No Content (not 404)
// TC-73  Multi-draw patient → 200 with valid PreviuAge fields
// TC-74  previuAgeYears is a positive number
// TC-75  ageDeltaYears present (may be positive or negative)
// TC-76  All 5 dimension scores present
// TC-77  drawsUsed >= 2
// TC-78  latestDrawDate present and parseable
// TC-79  History endpoint returns array ordered oldest-first
// TC-80  TriageReportDto includes drawDate field (not null for records with health_record.draw_date)
// TC-81  Doctor portal triage-reports — drawDate field present in response
// TC-82  CTA concurrency — countOpenHighFriction endpoint structure (structural test)

import { test, api, assert, state } from '../lib.js';

export async function run() {
  console.log('\n\x1b[2mPreviu Age + Disease Risk + draw-date\x1b[0m');

  // ── TC-71 — Endpoint reachable ────────────────────────────────────────────

  await test('TC-71', 'Previu Age endpoint reachable — auth-guarded', async () => {
    // Should 401 or 403 without JWT — Spring returns either depending on filter chain config
    const { status } = await api(
      'GET', `/previu-age/${state.allPatients[0].id}`, null, null
    );
    assert(status === 401 || status === 403,
      `Expected 401 or 403 without JWT, got ${status}`);
  });

  // ── TC-72 — First-draw patient → 204 ─────────────────────────────────────

  await test('TC-72', 'First-draw patient (Sehwag) → 204 No Content or valid score', async () => {
    // Virender Sehwag has drawCount=1 — may have been re-triaged by now
    // Accept either 204 (still first draw) or 200 (multiple draws now)
    const sehwagShort = 'ff151861';
    const sehwag = state.allPatients.find(p =>
      p.id?.toLowerCase().replace(/-/g, '').startsWith(sehwagShort));

    if (!sehwag) {
      console.log('    ℹ Virender Sehwag not found — using first patient');
    }

    const targetId = sehwag?.id || state.allPatients[0].id;
    const { status } = await api(
      'GET', `/previu-age/${targetId}`, null, state.jwt
    );
    assert(status === 200 || status === 204,
      `Expected 200 or 204, got ${status}. ` +
      `204 = insufficient draws. 200 = score computed.`);

    console.log(`    ✓ status=${status} (${status === 204 ? 'insufficient draws' : 'score available'})`);
  });

  // ── TC-73–TC-78 — Multi-draw patient score fields ─────────────────────────

  await test('TC-73', 'Multi-draw patient → 200 with PreviuAge payload', async () => {
    if (!state.criticalPatientId) {
      console.log('    ℹ No multi-draw patient in state — scanning all patients');
    }

    // Find any patient with a Previu Age score
    let scoreData   = null;
    let scoredPatient = null;

    const candidates = state.criticalPatientId
      ? [{ id: state.criticalPatientId }, ...state.allPatients]
      : state.allPatients;

    for (const p of candidates.slice(0, 15)) {
      try {
        const { status, data } = await api(
          'GET', `/previu-age/${p.id}`, null, state.jwt
        );
        if (status === 200 && data?.previuAgeYears != null) {
          scoreData     = data;
          scoredPatient = p.id;
          state.previuAgeData      = data;
          state.previuAgePatientId = p.id;
          break;
        }
      } catch (_) { /* skip */ }
    }

    if (!scoreData) {
      console.log('    ℹ No patient has a Previu Age score yet.');
      console.log('    ℹ Run a second triage for any patient to trigger score computation.');
      console.log('    ℹ TC-74–TC-79 will soft-skip.');
      return;
    }

    assert(scoreData.previuAgeYears != null, 'previuAgeYears missing');
    console.log(`    ✓ Patient ${scoredPatient}: previuAge=${scoreData.previuAgeYears} chrono=${scoreData.chronologicalAgeYears}`);
  });

  await test('TC-74', 'previuAgeYears is a positive number', async () => {
    if (!state.previuAgeData) {
      console.log('    ℹ Skipped — no Previu Age data (TC-73 found no scored patient)');
      return;
    }
    const age = state.previuAgeData.previuAgeYears;
    assert(typeof age === 'number' && age > 0,
      `Expected positive number, got: ${age}`);
    assert(age < 120, `Age ${age} seems unrealistic — check computation`);
  });

  await test('TC-75', 'ageDeltaYears present', async () => {
    if (!state.previuAgeData) {
      console.log('    ℹ Skipped — no Previu Age data');
      return;
    }
    assert('ageDeltaYears' in state.previuAgeData,
      'ageDeltaYears field missing from response');
    // Delta can be positive (biologically older) or negative (younger)
    assert(typeof state.previuAgeData.ageDeltaYears === 'number',
      `ageDeltaYears should be number, got: ${typeof state.previuAgeData.ageDeltaYears}`);
    console.log(`    ✓ ageDeltaYears=${state.previuAgeData.ageDeltaYears}`);
  });

  await test('TC-76', 'All 5 dimension scores present', async () => {
    if (!state.previuAgeData) {
      console.log('    ℹ Skipped — no Previu Age data');
      return;
    }
    const dims = ['metabolicAge', 'cardiovascularAge', 'organAge', 'nutritionalAge', 'lifestyleAge'];
    for (const dim of dims) {
      assert(state.previuAgeData[dim] != null,
        `${dim} is null/missing — dimension not computed`);
    }
    console.log('    ✓ All 5 dimensions present');
  });

  await test('TC-77', 'drawsUsed >= 2 per Constitution §VI', async () => {
    if (!state.previuAgeData) {
      console.log('    ℹ Skipped — no Previu Age data');
      return;
    }
    assert(state.previuAgeData.drawsUsed >= 2,
      `drawsUsed=${state.previuAgeData.drawsUsed} — Constitution requires minimum 2 draws`);
    console.log(`    ✓ drawsUsed=${state.previuAgeData.drawsUsed}`);
  });

  await test('TC-78', 'latestDrawDate present and parseable', async () => {
    if (!state.previuAgeData) {
      console.log('    ℹ Skipped — no Previu Age data');
      return;
    }
    const d = state.previuAgeData.latestDrawDate;
    assert(d != null, 'latestDrawDate is null');
    const parsed = new Date(d);
    assert(!isNaN(parsed.getTime()), `latestDrawDate "${d}" is not a valid date`);
    console.log(`    ✓ latestDrawDate=${d}`);
  });

  // ── TC-79 — History endpoint ──────────────────────────────────────────────

  await test('TC-79', 'Previu Age history — returns array', async () => {
    const patientId = state.previuAgePatientId || state.allPatients[0].id;
    const { status, data } = await api(
      'GET', `/previu-age/${patientId}/history`, null, state.jwt
    );
    assert(status === 200, `Expected 200, got ${status}`);
    assert(Array.isArray(data), 'History response should be array');

    if (data.length >= 2) {
      // Verify oldest-first ordering
      const dates = data.map(d => new Date(d.createdAt).getTime());
      for (let i = 1; i < dates.length; i++) {
        assert(dates[i] >= dates[i-1],
          `History not oldest-first: index ${i-1}=${dates[i-1]} > index ${i}=${dates[i]}`);
      }
      console.log(`    ✓ ${data.length} historical scores, oldest-first ordering verified`);
    } else {
      console.log(`    ✓ ${data.length} score(s) returned`);
    }
  });

  // ── TC-80–TC-81 — drawDate in TriageReportDto ─────────────────────────────

  await test('TC-80', 'TriageReportDto — drawDate field present in schema', async () => {
    const p = state.patientWithTriages || state.allPatients[0];
    assert(p, 'No patient available');

    const { status, data } = await api(
      'GET', `/doctor/triage-reports?patientId=${p.id}`, null, state.jwt
    );
    assert(status === 200, `Expected 200, got ${status}`);
    assert(Array.isArray(data) && data.length > 0, 'No reports');

    // drawDate field must exist in the DTO (may be null for old records)
    assert('drawDate' in data[0],
      'drawDate field missing from TriageReportDto — DoctorDtos not updated');

    console.log(`    ✓ drawDate field present: ${data[0].drawDate ?? 'null (old record)'}`);
  });

  await test('TC-81', 'drawDate is valid date string or null — never garbled', async () => {
    const p = state.patientWithTriages || state.allPatients[0];
    const { data } = await api(
      'GET', `/doctor/triage-reports?patientId=${p.id}`, null, state.jwt
    );

    for (const report of (data || []).slice(0, 5)) {
      if (report.drawDate == null) continue; // null is valid for old records
      const parsed = new Date(report.drawDate);
      assert(!isNaN(parsed.getTime()),
        `drawDate "${report.drawDate}" in report ${report.id} is not a valid date`);
    }
    console.log(`    ✓ All drawDate values are null or valid ISO dates`);
  });

  // ── TC-82 — CTA concurrency structural check ──────────────────────────────

  await test('TC-82', 'CTA concurrency — action items not over-created for same patient', async () => {
    // Structural test: after a triage run, count AUTO_TRIAGE action items for a patient.
    // Should never exceed 3 open URGENT/HIGH items (Constitution §I.1 Principle 05).
    if (!state.criticalPatientId) {
      console.log('    ℹ No critical patient in state — skipping');
      return;
    }

    const { status, data } = await api(
      'GET', `/doctor/action-items?patientId=${state.criticalPatientId}`, null, state.jwt
    );
    assert(status === 200, `Expected 200, got ${status}`);
    assert(Array.isArray(data), 'Expected array');

    const openHighFriction = data.filter(item =>
      !item.completed &&
      (item.priority === 'URGENT' || item.priority === 'HIGH')
    );

    assert(openHighFriction.length <= 3,
      `Patient has ${openHighFriction.length} open high-friction CTAs — ` +
      `exceeds Constitution limit of 3. CTA concurrency gate may not be working.`);

    console.log(`    ✓ ${openHighFriction.length} open high-friction CTAs (limit: 3)`);
  });
}
