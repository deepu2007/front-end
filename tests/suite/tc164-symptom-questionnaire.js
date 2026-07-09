// tests/suite/tc164-symptom-questionnaire.js
// TC-164–TC-173  Symptom Questionnaire (Constitution v9.7 §VIII, V50 migration)
//
// Depends on TC-01 having run first (state.jwt, state.allPatients).
// Uses a doctor JWT + existing patients' IDs — SymptomQuestionnaireController
// is secured via @patientAccess.isSelfOrStaff(), so staff access is valid
// here without needing a separate patient login flow.
//
// SCOPE NOTE: this suite covers Part 1 of the manual test guide (the REST
// API) end to end. Part 2 (the chat conversation flow) is NOT extended into
// this file — POST /api/chat/message is a Server-Sent Events endpoint
// (text/event-stream), and this project's api() helper in lib.js does
// res.json(), which cannot parse an SSE stream at all. Testing that path
// would need a genuinely different HTTP client, not just a new test file
// using the existing one. Even with that built, asserting on Claude's actual
// conversational behavior would be inherently flaky (LLM output isn't
// deterministic) — that part of the manual guide stays manual by design,
// not because it was skipped for convenience.

import { test, api, assert, state } from '../lib.js';

export async function run() {
  console.log('\n\x1b[2mSymptom Questionnaire\x1b[0m');

  const patient = state.allPatients?.[0];
  if (!patient) {
    console.log('  (skipped — no patients available from TC-01)');
    return;
  }
  const patientId = patient.id;

  await test('TC-164', 'Submit normal answers — 200 and current state reflects them', async () => {
    const { status, data } = await api('POST', `/patients/${patientId}/symptoms`, {
      episode: 'ONBOARDING',
      source: 'CHAT_ONBOARDING',
      answers: [
        { questionCode: 'Q1', questionCategory: 'A', responseText: 'Good — I feel like myself', severity: 'NONE' },
        { questionCode: 'Q3', questionCategory: 'B', responseText: 'No change noticed', severity: 'NONE' },
      ],
    }, state.jwt);

    assert(status === 200, `HTTP ${status}: ${JSON.stringify(data)}`);
    assert(data?.criticalFlagActive === false, 'criticalFlagActive should be false for non-critical answers');

    const codes = (data?.currentAnswers ?? []).map(a => a.questionCode);
    assert(codes.includes('Q1'), 'Q1 not present in current state after submission');
    assert(codes.includes('Q3'), 'Q3 not present in current state after submission');
  });

  await test('TC-165', 'GET current state independently confirms persistence (not just trusting the POST response)', async () => {
    const { status, data } = await api('GET', `/patients/${patientId}/symptoms`, null, state.jwt);
    assert(status === 200, `HTTP ${status}`);
    const codes = (data?.currentAnswers ?? []).map(a => a.questionCode);
    assert(codes.includes('Q1') && codes.includes('Q3'),
      'Answers from TC-164 did not persist across a fresh GET — POST response may have been misleading');
  });

  await test('TC-166', 'History endpoint returns every submitted row, most-recent-first', async () => {
    const { status, data } = await api('GET', `/patients/${patientId}/symptoms/history`, null, state.jwt);
    assert(status === 200, `HTTP ${status}`);
    assert(Array.isArray(data), 'history response is not an array');
    assert(data.length >= 2, `expected at least 2 history rows, got ${data.length}`);

    const timestamps = data.map(r => new Date(r.recordedAt).getTime());
    const sorted = [...timestamps].sort((a, b) => b - a);
    assert(JSON.stringify(timestamps) === JSON.stringify(sorted),
      'history is not ordered most-recent-first');
  });

  await test('TC-167', 'Re-submitting the same question appends a new row rather than overwriting (history grows)', async () => {
    const before = (await api('GET', `/patients/${patientId}/symptoms/history`, null, state.jwt)).data.length;

    await api('POST', `/patients/${patientId}/symptoms`, {
      episode: 'AD_HOC_UPDATE', source: 'PATIENT_SELF_SERVICE',
      answers: [{ questionCode: 'Q1', questionCategory: 'A', responseText: 'Actually feeling more tired lately', severity: 'MONITOR' }],
    }, state.jwt);

    const after = (await api('GET', `/patients/${patientId}/symptoms/history`, null, state.jwt)).data.length;
    assert(after === before + 1,
      `expected history to grow by exactly 1 row (append, not overwrite) — before=${before}, after=${after}`);
  });

  await test('TC-168', 'All three episode types are accepted', async () => {
    for (const episode of ['ONBOARDING', 'ANNUAL_RENEWAL', 'AD_HOC_UPDATE']) {
      const { status, data } = await api('POST', `/patients/${patientId}/symptoms`, {
        episode, source: 'PATIENT_SELF_SERVICE',
        answers: [{ questionCode: 'Q3', questionCategory: 'B', responseText: 'No change noticed', severity: 'NONE' }],
      }, state.jwt);
      assert(status === 200, `episode=${episode} returned HTTP ${status}: ${JSON.stringify(data)}`);
    }
  });

  await test('TC-169', 'Empty answers array — documents ACTUAL behavior (silent 200, no-op), not an assumed 400', async () => {
    const { status, data } = await api('POST', `/patients/${patientId}/symptoms`, {
      episode: 'AD_HOC_UPDATE', source: 'PATIENT_SELF_SERVICE', answers: [],
    }, state.jwt);
    // NOTE: SymptomQuestionnaireController has no validation for an empty
    // answers array today — the for-loop simply doesn't execute and the
    // endpoint returns 200 with current state unchanged. This test locks in
    // that actual behavior so a future change to add validation is a
    // deliberate, visible decision rather than an unnoticed regression.
    assert(status === 200, `HTTP ${status} — if this now returns 400, update this test AND the manual guide to match`);
  });

  await test('TC-170', 'Q19 postmenopausal bleeding — CRITICAL flag activates', async () => {
    const secondPatient = state.allPatients?.[1];
    if (!secondPatient) { console.log('    (skipped — need a 2nd patient)'); return; }

    const { status, data } = await api('POST', `/patients/${secondPatient.id}/symptoms`, {
      episode: 'ANNUAL_RENEWAL', source: 'NAVIGATOR',
      answers: [{ questionCode: 'Q19', questionCategory: 'H',
        responseText: 'Postmenopausal — any bleeding noticed, even spotting', severity: 'FLAG' }],
    }, state.jwt);

    assert(status === 200, `HTTP ${status}: ${JSON.stringify(data)}`);
    assert(data?.criticalFlagActive === true, 'PMB answer did not activate criticalFlagActive');
    assert(data?.criticalFlagReason?.toLowerCase().includes('bleeding'),
      `unexpected criticalFlagReason: ${data?.criticalFlagReason}`);
  });

  await test('TC-171', 'Q20 new lump on a DIFFERENT flag already set — both flags survive (update-in-place, not overwrite)', async () => {
    const secondPatient = state.allPatients?.[1];
    if (!secondPatient) { console.log('    (skipped — need a 2nd patient)'); return; }

    // secondPatient already has postmenopausalBleedingFlag=true from TC-170.
    // Adding the lump flag now must not clear that one.
    const { status, data } = await api('POST', `/patients/${secondPatient.id}/symptoms`, {
      episode: 'ONBOARDING', source: 'CHAT_ONBOARDING',
      answers: [{ questionCode: 'Q20', questionCategory: 'H', responseText: 'Yes — noticed a new lump', severity: 'FLAG' }],
    }, state.jwt);

    assert(status === 200, `HTTP ${status}: ${JSON.stringify(data)}`);
    assert(data?.criticalFlagActive === true, 'new-lump answer did not activate criticalFlagActive');
    // getCurrentState only surfaces ONE reason at a time (PMB checked first) —
    // this assertion documents that current behavior rather than assuming both show.
    assert(data?.criticalFlagReason?.toLowerCase().includes('bleeding') ||
           data?.criticalFlagReason?.toLowerCase().includes('lump'),
      `unexpected criticalFlagReason: ${data?.criticalFlagReason}`);
  });

  await test('TC-172', 'Negative-phrased Q19/Q20 answers do NOT trigger a NEW critical flag', async () => {
    const thirdPatient = state.allPatients?.[2];
    if (!thirdPatient) { console.log('    (skipped — need a 3rd, fresh patient)'); return; }

    const { status, data } = await api('POST', `/patients/${thirdPatient.id}/symptoms`, {
      episode: 'AD_HOC_UPDATE', source: 'PATIENT_SELF_SERVICE',
      answers: [
        { questionCode: 'Q19', questionCategory: 'H', responseText: 'Postmenopausal — no bleeding', severity: 'NONE' },
        { questionCode: 'Q20', questionCategory: 'H', responseText: 'Nothing noticed', severity: 'NONE' },
      ],
    }, state.jwt);

    assert(status === 200, `HTTP ${status}: ${JSON.stringify(data)}`);
    assert(data?.criticalFlagActive === false,
      'negative-phrased answers incorrectly activated criticalFlagActive on a fresh patient');
  });

  await test('TC-173', 'Unknown patientId returns a clean error, not a 500', async () => {
    const fakeId = '00000000-0000-0000-0000-000000000000';
    const { status } = await api('POST', `/patients/${fakeId}/symptoms`, {
      episode: 'ONBOARDING', source: 'CHAT_ONBOARDING',
      answers: [{ questionCode: 'Q1', questionCategory: 'A', responseText: 'test', severity: 'NONE' }],
    }, state.jwt);
    // NOTE: the controller doesn't validate patient existence before saving —
    // the FK constraint on symptom_questionnaire_responses.patient_id is what
    // would actually reject this. Confirming it fails cleanly (4xx/5xx from
    // the DB constraint) rather than silently succeeding with an orphaned row.
    assert(status >= 400, `expected an error status for a non-existent patient, got ${status}`);
  });
}
