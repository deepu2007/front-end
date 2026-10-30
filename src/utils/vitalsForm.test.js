import {
  validateVitals, computeBmi, bpHint, toVitalsPayload, toIntakePayload, hasAnyVital, VITAL_FIELDS,
} from './vitalsForm';

const BOUNDS = {
  systolic: [50, 260], diastolic: [30, 160], pulse: [20, 250], spo2: [50, 100],
  temperatureC: [30, 45], weightKg: [1, 400], heightCm: [30, 250],
};

describe('validateVitals ranges (inclusive)', () => {
  test('covers every contract field', () => {
    expect(VITAL_FIELDS.map((f) => f.key).sort()).toEqual(Object.keys(BOUNDS).sort());
  });

  Object.entries(BOUNDS).forEach(([key, [min, max]]) => {
    // BP fields must be paired and ordered, so give them a valid partner.
    const base = key === 'systolic' ? { diastolic: '40' } : key === 'diastolic' ? { systolic: '200' } : {};
    const run = (v) => validateVitals({ ...base, [key]: String(v) });

    test(`${key}: min ${min} and max ${max} are valid`, () => {
      expect(run(min)[key]).toBeUndefined();
      expect(run(max)[key]).toBeUndefined();
    });
    test(`${key}: just outside ${min}..${max} is rejected`, () => {
      expect(run(min - 0.1)[key]).toMatch(new RegExp(`between ${min} and ${max}`));
      expect(run(max + 0.1)[key]).toMatch(new RegExp(`between ${min} and ${max}`));
    });
  });

  test('blank fields are valid and non-numbers are rejected', () => {
    expect(validateVitals({})).toEqual({});
    expect(validateVitals({ pulse: '  ' })).toEqual({});
    expect(validateVitals({ pulse: 'abc' }).pulse).toMatch(/enter a number/);
    expect(validateVitals({ pulse: '12abc' }).pulse).toMatch(/enter a number/);
  });
});

describe('blood pressure pairing', () => {
  test('systolic without diastolic is an error on diastolic', () => {
    const e = validateVitals({ systolic: '120' });
    expect(e.diastolic).toMatch(/together/);
    expect(e.systolic).toBeUndefined();
  });
  test('diastolic without systolic is an error on systolic', () => {
    const e = validateVitals({ diastolic: '80' });
    expect(e.systolic).toMatch(/together/);
  });
  test('both present and ordered is valid', () => {
    expect(validateVitals({ systolic: '120', diastolic: '80' })).toEqual({});
  });
  test('systolic must exceed diastolic', () => {
    expect(validateVitals({ systolic: '80', diastolic: '80' }).systolic).toMatch(/higher than diastolic/);
  });
  test('out-of-range systolic is not double-reported as a pairing error', () => {
    const e = validateVitals({ systolic: '300', diastolic: '80' });
    expect(e.systolic).toMatch(/between 50 and 260/);
    expect(e.diastolic).toBeUndefined();
  });
});

describe('computeBmi', () => {
  test('rounds to 1 dp', () => {
    expect(computeBmi('70', '175')).toBe(22.9); // 22.857
    expect(computeBmi('60', '170')).toBe(20.8); // 20.76
    expect(computeBmi(80, 180)).toBe(24.7);     // 24.69
  });
  test('null without both, or with non-positive values', () => {
    expect(computeBmi('70', '')).toBeNull();
    expect(computeBmi('', '175')).toBeNull();
    expect(computeBmi('0', '175')).toBeNull();
    expect(computeBmi('abc', '175')).toBeNull();
  });
});

describe('bpHint', () => {
  test('high at >=140 or >=90, boundaries', () => {
    expect(bpHint('140', '80')).toBe('high');
    expect(bpHint('139', '89')).toBeNull();
    expect(bpHint('120', '90')).toBe('high');
  });
  test('low at <90 or <60', () => {
    expect(bpHint('89', '70')).toBe('low');
    expect(bpHint('90', '60')).toBeNull();
    expect(bpHint('110', '59')).toBe('low');
  });
  test('null when incomplete', () => {
    expect(bpHint('150', '')).toBeNull();
  });
});

describe('payload builders', () => {
  test('toVitalsPayload sends only filled fields as numbers', () => {
    expect(toVitalsPayload({ systolic: '120', diastolic: '80', pulse: '', spo2: '98.5' }, { appointmentId: 'a1' }))
      .toEqual({ appointmentId: 'a1', systolic: 120, diastolic: 80, spo2: 98.5 });
  });
  test('hasAnyVital', () => {
    expect(hasAnyVital({ pulse: '' })).toBe(false);
    expect(hasAnyVital({ pulse: '70' })).toBe(true);
  });
  test('toIntakePayload trims and returns null when blank', () => {
    expect(toIntakePayload({ chiefComplaint: ' cough ', currentMedicines: '' })).toEqual({ chiefComplaint: 'cough' });
    expect(toIntakePayload({ chiefComplaint: ' ', currentMedicines: '' })).toBeNull();
  });
});
