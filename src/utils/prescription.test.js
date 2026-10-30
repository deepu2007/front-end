import {
  FREQUENCY_REGEX, FREQUENCY_PRESETS, isValidFrequency, plainTiming, isValidDuration,
  validateItem, validateItems, emptyItem, toItemInput, buildPrescriptionBody, moveItem,
  checkableDrugNames, drugNamesKey, shouldSearchDrugs, MAX_ITEMS, itemFromDrug,
  describeFrequency, frequencyText, describeItem,
} from './prescription';

const okItem = (o = {}) => emptyItem({ drugName: 'Paracetamol', dose: '1 tablet', frequency: '1-0-1', durationDays: 5, ...o });

describe('frequency regex (contract)', () => {
  const accept = ['1-0-0', '0-0-1', '1-0-1', '1-1-1', '0.5-0-0.5', '1-1-1-1', '2-0-2', '1.5-0-1', '0-0-0'];
  const reject = ['', '1-0', '1', '1-0-', '10-0-1', '1.0-0-1', '1.25-0-1', 'a-b-c', '1-0-1-', '1-0-1-1-1', ' 1-0-1x', '1,0,1', '-1-0-1', '1.5.5-0-1'];
  test.each(accept)('accepts %s', f => { expect(FREQUENCY_REGEX.test(f)).toBe(true); expect(isValidFrequency(f)).toBe(true); });
  test.each(reject)('rejects %j', f => { expect(isValidFrequency(f)).toBe(false); });
  test('non-strings rejected', () => { expect(isValidFrequency(null)).toBe(false); expect(isValidFrequency(101)).toBe(false); });
  test('every preset is valid', () => { FREQUENCY_PRESETS.forEach(p => expect(isValidFrequency(p)).toBe(true)); });
  test('presets are the four contract chips', () => {
    expect(FREQUENCY_PRESETS).toEqual(['1-0-0', '0-0-1', '1-0-1', '1-1-1']);
  });
});

describe('plainTiming (identical to contract)', () => {
  test('mapped values', () => {
    expect(plainTiming('1-0-0')).toBe('Morning');
    expect(plainTiming('0-0-1')).toBe('Night');
    expect(plainTiming('1-0-1')).toBe('Morning and night');
    expect(plainTiming('1-1-1')).toBe('Morning, afternoon and night');
  });
  test('unmapped / invalid → null', () => {
    expect(plainTiming('0-1-0')).toBeNull();
    expect(plainTiming('1-1-1-1')).toBeNull();
    expect(plainTiming(undefined)).toBeNull();
  });
});

describe('duration bounds 1–365', () => {
  test.each([1, 5, 365, '30'])('accepts %p', d => expect(isValidDuration(d)).toBe(true));
  test.each([0, -1, 366, 1.5, '', 'abc', null, NaN])('rejects %p', d => expect(isValidDuration(d)).toBe(false));
});

describe('item validation', () => {
  test('valid item has no errors', () => expect(validateItem(okItem())).toEqual({}));
  test('reports each bad field', () => {
    const e = validateItem(okItem({ drugName: ' ', dose: '', frequency: '1-0', durationDays: 0 }));
    expect(Object.keys(e).sort()).toEqual(['dose', 'drugName', 'durationDays', 'frequency']);
  });
  test('length limits', () => {
    expect(validateItem(okItem({ drugName: 'x'.repeat(121) })).drugName).toBeTruthy();
    expect(validateItem(okItem({ drugName: 'x'.repeat(120) })).drugName).toBeUndefined();
    expect(validateItem(okItem({ instructions: 'x'.repeat(201) })).instructions).toBeTruthy();
    expect(validateItem(okItem({ instructions: 'x'.repeat(200) })).instructions).toBeUndefined();
  });
});

describe('item count 1–20', () => {
  test('0 items not ok', () => { const r = validateItems([]); expect(r.ok).toBe(false); expect(r.formError).toMatch(/at least one/i); });
  test('1 and 20 ok', () => {
    expect(validateItems([okItem()]).ok).toBe(true);
    expect(validateItems(Array.from({ length: MAX_ITEMS }, () => okItem())).ok).toBe(true);
  });
  test('21 not ok', () => {
    const r = validateItems(Array.from({ length: 21 }, () => okItem()));
    expect(r.ok).toBe(false); expect(r.formError).toMatch(/at most 20/);
  });
  test('invalid row makes list not ok and is indexed', () => {
    const r = validateItems([okItem(), okItem({ frequency: 'x' })]);
    expect(r.ok).toBe(false); expect(r.itemErrors[0]).toEqual({}); expect(r.itemErrors[1].frequency).toBeTruthy();
  });
});

describe('payload assembly', () => {
  test('toItemInput trims, coerces and omits blanks', () => {
    expect(toItemInput(okItem({ drugName: ' Amox ', durationDays: '7', strength: '', instructions: ' after food ' })))
      .toEqual({ drugName: 'Amox', dose: '1 tablet', frequency: '1-0-1', durationDays: 7, instructions: 'after food' });
  });
  test('buildPrescriptionBody omits empty optionals and never sends client keys', () => {
    const body = buildPrescriptionBody({ patientId: 'p1', visitId: 'v1', diagnosisText: ' ', advice: 'Rest', items: [okItem()] });
    expect(body).toEqual({ patientId: 'p1', visitId: 'v1', advice: 'Rest', items: [{ drugName: 'Paracetamol', dose: '1 tablet', frequency: '1-0-1', durationDays: 5 }] });
    expect(body.items[0].key).toBeUndefined();
  });
  test('itemFromDrug', () => {
    const i = itemFromDrug({ name: 'Crocin', strength: '500 mg', form: 'Tablet' });
    expect(i).toMatchObject({ drugName: 'Crocin', strength: '500 mg', form: 'Tablet', dose: '1 tablet' });
  });
});

describe('helpers', () => {
  test('moveItem reorders immutably', () => {
    const a = ['a', 'b', 'c'];
    expect(moveItem(a, 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moveItem(a, 2, 1)).toEqual(['a', 'c', 'b']);
    expect(a).toEqual(['a', 'b', 'c']);
    expect(moveItem(a, 0, -1)).toBe(a);
    expect(moveItem(a, 1, 3)).toBe(a);
  });
  test('drug names for the advisory check', () => {
    const items = [okItem({ drugName: 'Aspirin' }), okItem({ drugName: ' aspirin' }), okItem({ drugName: '' })];
    expect(checkableDrugNames(items)).toEqual(['Aspirin', 'aspirin']);
    expect(drugNamesKey(items)).toBe('aspirin|aspirin');
  });
  test('identical names are all sent so the server can flag the duplicate', () => {
    expect(checkableDrugNames([okItem({ drugName: 'Paracetamol' }), okItem({ drugName: ' Paracetamol ' })])).toEqual(['Paracetamol', 'Paracetamol']);
  });
  test('search needs 2+ chars', () => {
    expect(shouldSearchDrugs('p')).toBe(false);
    expect(shouldSearchDrugs(' p ')).toBe(false);
    expect(shouldSearchDrugs('pa')).toBe(true);
    expect(shouldSearchDrugs(null)).toBe(false);
  });
});

describe('custom frequency in plain language', () => {
  test.each([
    ['0.5-0-1', 'Morning 0.5, night 1'],
    ['1-1-0', 'Morning 1, afternoon 1'],
    ['2-0-2', 'Morning 2, night 2'],
    ['1-1-1-1', 'Morning 1, afternoon 1, evening 1, night 1'],
    ['0-1.5-0-1', 'Afternoon 1.5, night 1'],
    ['0-0-0', 'No doses'],
  ])('%s -> %s', (f, text) => { expect(describeFrequency(f)).toBe(text); });
  test('invalid patterns have no description', () => {
    expect(describeFrequency('abc')).toBeNull();
    expect(describeFrequency('')).toBeNull();
    expect(describeFrequency(null)).toBeNull();
  });
  test('frequencyText keeps the contract wording for presets and falls back for custom', () => {
    expect(frequencyText('1-0-1')).toBe('Morning and night');
    expect(frequencyText('0.5-0-1')).toBe('Morning 0.5, night 1');
    expect(frequencyText('x')).toBeNull();
  });
  test('the on-screen preview line carries the custom reading', () => {
    expect(describeItem(okItem({ frequency: '0.5-0-1' }))).toContain('(Morning 0.5, night 1)');
  });
});
