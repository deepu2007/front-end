import {
  STEPS, parseStepParam, withStepParam, nextStepKey, prevStepKey, canSign, stepStates, stepSubtitles,
  reviewRows, orderSummaryText, ordersTouched, followUpSentence,
} from './consultSteps';

const form = (o = {}) => ({ diagnosisText: '', diagnosisCodes: '', adviceForPatient: '', followUpWeeks: '', nextSteps: [], ...o });

describe('step order and ?step= parsing', () => {
  test('four steps in design order', () => {
    expect(STEPS.map(s => s.key)).toEqual(['assessment', 'prescription', 'orders', 'review']);
  });
  test.each([
    ['?step=review', 'review'], ['step=orders', 'orders'], ['?step=PRESCRIPTION', 'prescription'],
    ['', 'assessment'], ['?step=bogus', 'assessment'], ['?other=1', 'assessment'], [undefined, 'assessment'],
  ])('parse %j → %s', (q, key) => expect(parseStepParam(q)).toBe(key));
  test('accepts URLSearchParams', () => expect(parseStepParam(new URLSearchParams('step=orders'))).toBe('orders'));
  test('withStepParam keeps other params and replaces step', () => {
    expect(withStepParam('?a=1&step=orders', 'review')).toBe('?a=1&step=review');
    expect(withStepParam('', 'prescription')).toBe('?step=prescription');
    expect(withStepParam('?step=orders', 'nope')).toBe('?step=assessment');
  });
  test('next/prev clamp at the ends', () => {
    expect(nextStepKey('assessment')).toBe('prescription');
    expect(nextStepKey('review')).toBe('review');
    expect(prevStepKey('assessment')).toBe('assessment');
    expect(prevStepKey('review')).toBe('orders');
  });
});

describe('completion rules', () => {
  test('canSign needs a non-blank diagnosis only', () => {
    expect(canSign(form())).toBe(false);
    expect(canSign(form({ diagnosisText: '   ' }))).toBe(false);
    expect(canSign(form({ diagnosisText: 'Viral fever' }))).toBe(true);
    expect(canSign(null)).toBe(false);
  });
  test('assessment is done iff the diagnosis is non-blank', () => {
    expect(stepStates({ form: form({ adviceForPatient: 'Rest' }) }).assessment).toBe('todo');
    expect(stepStates({ form: form({ diagnosisText: 'x' }) }).assessment).toBe('done');
  });
  test('prescription is done with >=1 medicine or "No medicines needed"', () => {
    expect(stepStates({ form: form() }).prescription).toBe('todo');
    expect(stepStates({ form: form(), medicineCount: 1 }).prescription).toBe('done');
    expect(stepStates({ form: form(), noMedicines: true }).prescription).toBe('done');
  });
  test('orders is optional until something is added', () => {
    expect(stepStates({ form: form() }).orders).toBe('optional');
    expect(stepStates({ form: form({ followUpWeeks: 4 }) }).orders).toBe('done');
    expect(stepStates({ form: form({ followUpWeeks: '4' }) }).orders).toBe('done');
    expect(stepStates({ form: form({ nextSteps: [{ description: 'Rest', priority: 'LOW', dueDate: '' }] }) }).orders).toBe('done');
    expect(stepStates({ form: form({ nextSteps: [{ description: '  ', priority: 'LOW', dueDate: '' }] }) }).orders).toBe('optional');
    expect(ordersTouched(form({ followUpWeeks: '' }))).toBe(false);
  });
  test('review is done only once signed', () => {
    expect(stepStates({ form: form({ diagnosisText: 'x' }) }).review).toBe('todo');
    expect(stepStates({ form: form({ diagnosisText: 'x' }), signed: true }).review).toBe('done');
  });
});

describe('subtitles', () => {
  test('summaries', () => {
    const s = stepSubtitles({
      form: form({ diagnosisText: 'x', adviceForPatient: 'y', followUpWeeks: 4, nextSteps: [{ description: 'a' }, { description: 'b' }] }),
      medicineCount: 2,
    });
    expect(s).toMatchObject({ assessment: 'Diagnosis · advice', prescription: '2 medicines', orders: '2 steps · 4 wks' });
    expect(stepSubtitles({ form: form(), noMedicines: true })).toMatchObject({ assessment: 'Diagnosis needed', prescription: 'No medicines', orders: 'Optional' });
    expect(stepSubtitles({ form: form(), medicineCount: 1 }).prescription).toBe('1 medicine');
  });
});

describe('reviewRows', () => {
  const rows = o => reviewRows({ form: form({ diagnosisText: 'Viral fever', diagnosisCodes: 'J06.9', adviceForPatient: 'Rest' }), allergies: 'Sulfa', ...o });
  test('complete visit: ✓ rows, no check row', () => {
    const r = rows({ medicineCount: 2, medicineSummary: 'Paracetamol 500 mg 1-0-1', noMedicines: false });
    expect(r.map(x => x.key)).toEqual(['diagnosis', 'advice', 'prescription', 'orders']);
    expect(r.find(x => x.key === 'diagnosis')).toMatchObject({ status: 'ok', summary: 'Viral fever · J06.9', step: 'assessment', patientSees: true });
    expect(r.find(x => x.key === 'prescription')).toMatchObject({ status: 'ok', title: 'Prescription · 2 medicines', patientSees: true });
    expect(r.find(x => x.key === 'orders').status).toBe('optional');
  });
  test('missing diagnosis and prescription are flagged', () => {
    const r = reviewRows({ form: form(), allergies: '' });
    expect(r[0].status).toBe('todo');
    expect(r.find(x => x.key === 'prescription').status).toBe('todo');
  });
  test('"No medicines needed" completes the prescription row without PATIENT SEES', () => {
    const r = rows({ noMedicines: true }).find(x => x.key === 'prescription');
    expect(r).toMatchObject({ status: 'ok', patientSees: false, summary: 'No medicines needed' });
  });
  test('check-before-signing row: allergies unavailable and/or unchecked urgent items', () => {
    expect(rows({ allergies: null }).at(-1)).toMatchObject({ key: 'check', status: 'warn' });
    expect(rows({ allergies: null }).at(-1).summary).toMatch(/Allergies are not available/);
    const urgent = rows({ allergies: 'x', uncheckedUrgent: 2 }).at(-1);
    expect(urgent.summary).toBe('2 urgent open items still unchecked.');
    expect(rows({ allergies: null, uncheckedUrgent: 1 }).at(-1).summary).toMatch(/not available.*1 urgent open item still/);
    expect(rows({ allergies: '' , uncheckedUrgent: 0 }).some(x => x.key === 'check')).toBe(false);
    expect(rows({ allergies: undefined }).some(x => x.key === 'check')).toBe(false);
  });
  test('long text is clipped to one line', () => {
    const r = reviewRows({ form: form({ diagnosisText: 'x'.repeat(300) }), allergies: '' });
    expect(r[0].summary.length).toBeLessThan(120);
    expect(r[0].summary.endsWith('…')).toBe(true);
  });
  test('orderSummaryText', () => {
    expect(orderSummaryText({ tests: ['HbA1c', 'UACR'], instructionCount: 1, followUpWeeks: 4 })).toBe('HbA1c, UACR · 1 instruction · follow-up in 4 weeks');
    expect(orderSummaryText({})).toBe('');
  });
});

describe('followUpSentence', () => {
  test('says nothing is added for None', () => {
    expect(followUpSentence('')).toMatch(/No follow-up item/);
    expect(followUpSentence(null)).toMatch(/No follow-up item/);
    expect(followUpSentence('0')).toMatch(/No follow-up item/);
  });
  test('names the week count, as a string or a number', () => {
    expect(followUpSentence('4')).toContain('(in 4 weeks)');
    expect(followUpSentence(12)).toContain('(in 12 weeks)');
    expect(followUpSentence(1)).toContain('(in 1 week)');
    expect(followUpSentence(2)).toMatch(/doesn't create the appointment/);
  });
});
