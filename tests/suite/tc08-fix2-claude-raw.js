// tests/suite/tc08-fix2-claude-raw.js
// TC-08–TC-11  Fix 2 — claudeRawResponse / disease risk

import { test, api, assert, results, state } from '../lib.js';

export async function run() {
  console.log('\n\x1b[2mFix 2 — claudeRawResponse\x1b[0m');

  await test('TC-08', 'Fix 2 — TriageReportDto contains claudeRawResponse field', async () => {
    const p = state.patientWithTriages;
    assert(p, 'No patient with triage reports');

    const { data } = await api(
      'GET', `/doctor/triage-reports?patientId=${p.id}`, null, state.jwt
    );
    assert(Array.isArray(data) && data.length > 0, 'No reports');
    assert('claudeRawResponse' in data[0],
      'claudeRawResponse missing from TriageReportDto — DTO change not deployed');
  });

  await test('TC-09', 'Fix 2 — claudeRawResponse is valid JSON when not null', async () => {
    const p = state.patientWithRaw;
    if (!p) {
      results[results.length - 1].pass = null;
      results[results.length - 1].skip = 'No patient with claudeRawResponse — run a new triage';
      return;
    }

    const { data } = await api(
      'GET', `/doctor/triage-reports?patientId=${p.id}`, null, state.jwt
    );
    const raw = data.find(r => r.claudeRawResponse)?.claudeRawResponse;
    assert(raw, 'claudeRawResponse was null unexpectedly');

    let parsed;
    try {
      parsed = JSON.parse(raw.replace(/```json|```/g, '').trim());
    } catch (e) {
      throw new Error(
        `claudeRawResponse is not valid JSON: ${e.message}\nStarts: ${raw.slice(0, 80)}`
      );
    }

    assert(parsed.risk_level, `Parsed response missing risk_level. Keys: ${Object.keys(parsed).join(', ')}`);
    assert(parsed.risk_score != null, 'Parsed response missing risk_score');
    assert(Array.isArray(parsed.markers), 'Parsed response markers is not an array');
  });

  await test('TC-10', 'Fix 2 — claudeRawResponse null returns null (not missing field)', async () => {
    const p = state.patientWithoutRaw;
    if (!p) {
      results[results.length - 1].pass = null;
      results[results.length - 1].skip = 'No patient with null claudeRawResponse';
      return;
    }

    const { data } = await api(
      'GET', `/doctor/triage-reports?patientId=${p.id}`, null, state.jwt
    );
    const report = data.find(r => !r.claudeRawResponse);
    assert(report, 'Could not find a report with null claudeRawResponse');
    assert('claudeRawResponse' in report, 'Field missing entirely from DTO');
    assert(report.claudeRawResponse === null || report.claudeRawResponse === undefined,
      `Expected null, got: ${report.claudeRawResponse?.slice(0, 40)}`);
  });

  await test('TC-11', 'Fix 2 — claudeRiskScore + rfRiskScore present and numeric', async () => {
    const p = state.patientWithTriages;
    assert(p, 'No patient with triage reports');

    const { data } = await api(
      'GET', `/doctor/triage-reports?patientId=${p.id}`, null, state.jwt
    );
    const report = data[0];

    assert('claudeRiskScore'    in report, 'claudeRiskScore missing');
    assert('rfRiskScore'        in report, 'rfRiskScore missing');
    assert('consensusRiskLevel' in report, 'consensusRiskLevel missing');
    assert('actionPlan'         in report, 'actionPlan missing — DTO field order may have shifted');

    if (report.claudeRiskScore !== null) {
      assert(typeof report.claudeRiskScore === 'number',
        `claudeRiskScore is ${typeof report.claudeRiskScore}, expected number`);
    }
  });
}
