// tests/suite/tc05-fix1-triage-dedup.js
// TC-05–TC-07  Fix 1 — duplicate triage dedup

import { test, api, assert, state } from '../lib.js';

export async function run() {
  console.log('\n\x1b[2mFix 1 — Triage dedup\x1b[0m');

  await test('TC-05', 'Fix 1 — triage-reports array has unique IDs', async () => {
    const p = state.patientWithTriages;
    assert(p, 'No patient with triage reports found — run triage first');

    const { status, data } = await api(
      'GET', `/doctor/triage-reports?patientId=${p.id}`, null, state.jwt
    );
    assert(status === 200, `HTTP ${status}`);
    assert(Array.isArray(data), 'Not an array');

    const ids       = data.map(r => r.id);
    const uniqueIds = new Set(ids);
    assert(ids.length === uniqueIds.size,
      `Duplicate report IDs: ${ids.filter((id, i) => ids.indexOf(id) !== i).join(', ')}`);
  });

  await test('TC-06', 'Fix 1 — reports ordered newest first (createdAt desc)', async () => {
    const p = state.patientWithTriages;
    assert(p, 'No patient with triage reports');
    if (!state.triageReports || state.triageReports.length < 2) {
      console.log('    ℹ Need ≥2 reports to check ordering — soft skip');
      return;
    }

    for (let i = 1; i < state.triageReports.length; i++) {
      const prev = new Date(state.triageReports[i - 1].createdAt).getTime();
      const curr = new Date(state.triageReports[i].createdAt).getTime();
      assert(prev >= curr,
        `Reports not sorted newest-first at index ${i}: ` +
        `${state.triageReports[i-1].createdAt} < ${state.triageReports[i].createdAt}`);
    }
  });

  await test('TC-07', 'Fix 1 — patient list loads without 5xx', async () => {
    const { status } = await api(
      'GET',
      `/doctor/patients?doctorEmail=${encodeURIComponent(state.doctorEmail)}&page=0&size=5`,
      null, state.jwt
    );
    assert(status === 200, `Patient list returned HTTP ${status}`);
  });
}
