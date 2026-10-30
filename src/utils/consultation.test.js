import {
  NEXT_STEP_PRIORITIES, isAllowedPriority, restrictPriority, buildNextStep,
  buildLabSuggestionStep, isLabSuggestionStep, parseCodes, formFromVisit, buildDraftPayload,
  draftKey, isDraftDirty, createDebouncer, signConsultation, describeSignFailure, formatWaiting,
} from './consultation';
import { LAB_TEST_SUGGESTION_PREFIX } from './labTestSuggestion';

describe('next-step priority restriction', () => {
  test('only MEDIUM/LOW/ROUTINE allowed', () => {
    expect(NEXT_STEP_PRIORITIES).toEqual(['MEDIUM', 'LOW', 'ROUTINE']);
    ['MEDIUM', 'LOW', 'ROUTINE'].forEach(p => expect(isAllowedPriority(p)).toBe(true));
    ['HIGH', 'URGENT', 'medium', '', undefined].forEach(p => expect(isAllowedPriority(p)).toBe(false));
  });
  test('restrictPriority coerces disallowed values to MEDIUM', () => {
    expect(restrictPriority('HIGH')).toBe('MEDIUM');
    expect(restrictPriority('URGENT')).toBe('MEDIUM');
    expect(restrictPriority('LOW')).toBe('LOW');
  });
  test('buildNextStep trims, caps at 500, restricts priority, drops blanks', () => {
    expect(buildNextStep({ description: '  ', priority: 'LOW' })).toBeNull();
    expect(buildNextStep({ description: ' Walk daily ', priority: 'HIGH', dueDate: '2026-12-01' }))
      .toEqual({ description: 'Walk daily', priority: 'MEDIUM', dueDate: '2026-12-01' });
    expect(buildNextStep({ description: 'x', priority: 'LOW' })).toEqual({ description: 'x', priority: 'LOW' });
    expect(buildNextStep({ description: 'y'.repeat(600), priority: 'LOW' }).description).toHaveLength(500);
  });
});

describe('lab suggestion prefix', () => {
  test('built step carries the prefix, is detected, never HIGH', () => {
    const s = buildLabSuggestionStep({ markers: ['HbA1c', 'LDL'], weeks: 4 });
    expect(s.description.startsWith(LAB_TEST_SUGGESTION_PREFIX)).toBe(true);
    expect(s.description).toContain('HbA1c, LDL');
    expect(s.priority).toBe('MEDIUM');
    expect(s.dueDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(isLabSuggestionStep(s)).toBe(true);
  });
  test('ordinary steps are not suggestions', () => {
    expect(isLabSuggestionStep({ description: 'Drink water' })).toBe(false);
    expect(isLabSuggestionStep(null)).toBe(false);
  });
});

describe('draft payload assembly', () => {
  test('parseCodes splits, trims, de-duplicates', () => {
    expect(parseCodes(' E11.9, I10;e11.9\nJ45 ,, ')).toEqual(['E11.9', 'I10', 'J45']);
    expect(parseCodes('')).toEqual([]);
  });
  test('buildDraftPayload shape', () => {
    const p = buildDraftPayload({
      diagnosisText: 'T2DM', diagnosisCodes: 'E11.9, I10', adviceForPatient: 'Walk', followUpWeeks: '4',
      nextSteps: [{ description: 'Repeat HbA1c', priority: 'HIGH', dueDate: '' }, { description: ' ', priority: 'LOW' }],
    });
    expect(p).toEqual({
      diagnosisText: 'T2DM', diagnosisCodes: ['E11.9', 'I10'], adviceForPatient: 'Walk', followUpWeeks: 4,
      nextSteps: [{ description: 'Repeat HbA1c', priority: 'MEDIUM' }],
    });
  });
  test('blank follow-up → null', () => {
    expect(buildDraftPayload({ followUpWeeks: '' }).followUpWeeks).toBeNull();
    expect(buildDraftPayload({}).nextSteps).toEqual([]);
  });
  test('formFromVisit round-trips through the payload', () => {
    const visit = { diagnosisText: 'D', diagnosisCodes: ['A1', 'B2'], adviceForPatient: 'Rest', followUpWeeks: 8,
      nextSteps: [{ description: 'Do X', priority: 'ROUTINE', dueDate: '2026-11-01' }] };
    const form = formFromVisit(visit);
    expect(form.diagnosisCodes).toBe('A1, B2');
    expect(buildDraftPayload(form)).toEqual({ ...visit });
  });
  test('dirty detection ignores no-op edits', () => {
    const form = formFromVisit({ diagnosisText: 'D' });
    const saved = draftKey(form);
    expect(isDraftDirty(form, saved)).toBe(false);
    expect(isDraftDirty({ ...form, diagnosisCodes: 'A1, A1' }, saved)).toBe(true);
    expect(isDraftDirty({ ...form, nextSteps: [{ description: '  ', priority: 'LOW' }] }, saved)).toBe(false);
  });
});

describe('createDebouncer', () => {
  const fake = () => {
    let id = 0; const q = new Map();
    return {
      set: (fn) => { id += 1; q.set(id, fn); return id; },
      clear: (h) => q.delete(h),
      fire: () => { const [h, fn] = [...q][0] || []; if (h) { q.delete(h); fn(); } },
      size: () => q.size,
    };
  };
  test('collapses calls to the latest args', () => {
    const t = fake(); const fn = jest.fn();
    const d = createDebouncer(fn, 800, { set: t.set, clear: t.clear });
    d.call(1); d.call(2); d.call(3);
    expect(t.size()).toBe(1); expect(d.pending()).toBe(true);
    t.fire();
    expect(fn).toHaveBeenCalledTimes(1); expect(fn).toHaveBeenCalledWith(3); expect(d.pending()).toBe(false);
  });
  test('flush runs now; cancel drops', () => {
    const t = fake(); const fn = jest.fn(() => 'r');
    const d = createDebouncer(fn, 800, { set: t.set, clear: t.clear });
    expect(d.flush()).toBeUndefined();
    d.call('a'); expect(d.flush()).toBe('r'); expect(fn).toHaveBeenCalledWith('a'); expect(t.size()).toBe(0);
    d.call('b'); d.cancel(); expect(d.pending()).toBe(false); expect(t.size()).toBe(0);
  });
});

describe('signConsultation order and failure shape', () => {
  test('prescriptions first, in order, then visit', async () => {
    const calls = [];
    const r = await signConsultation({
      prescriptionIds: ['rx1', 'rx2'],
      signPrescription: async id => { calls.push(`rx:${id}`); },
      signVisit: async () => { calls.push('visit'); },
    });
    expect(calls).toEqual(['rx:rx1', 'rx:rx2', 'visit']);
    expect(r).toEqual({ ok: true, signedPrescriptionIds: ['rx1', 'rx2'], visitSigned: true, failure: null });
  });
  test('no prescriptions still signs the visit', async () => {
    const signVisit = jest.fn(async () => {});
    const r = await signConsultation({ signPrescription: jest.fn(), signVisit });
    expect(signVisit).toHaveBeenCalledTimes(1); expect(r.ok).toBe(true);
  });
  test('prescription failure stops before the visit; earlier signed ones are reported', async () => {
    const err = new Error('boom'); const signVisit = jest.fn();
    const r = await signConsultation({
      prescriptionIds: ['rx1', 'rx2', 'rx3'],
      signPrescription: async id => { if (id === 'rx2') throw err; },
      signVisit,
    });
    expect(signVisit).not.toHaveBeenCalled();
    expect(r).toEqual({ ok: false, signedPrescriptionIds: ['rx1'], visitSigned: false, failure: { stage: 'prescription', id: 'rx2', error: err } });
    expect(describeSignFailure(r)).toMatch(/1 prescription was signed/);
    expect(describeSignFailure(r)).toMatch(/visit was not signed/);
  });
  test('visit failure after prescriptions signed', async () => {
    const err = new Error('nope');
    const r = await signConsultation({ prescriptionIds: ['rx1'], signPrescription: async () => {}, signVisit: async () => { throw err; } });
    expect(r).toEqual({ ok: false, signedPrescriptionIds: ['rx1'], visitSigned: false, failure: { stage: 'visit', id: null, error: err } });
    expect(describeSignFailure(r)).toMatch(/visit could not be signed/);
    expect(describeSignFailure({ ok: true })).toBe('');
  });
});

describe('formatWaiting', () => {
  test.each([[null, 'just arrived'], [0, 'just arrived'], [12, '12 min'], [60, '1 h'], [65, '1 h 5 min']])('%p → %s', (m, s) => {
    expect(formatWaiting(m)).toBe(s);
  });
});

describe('createDebouncer default timers', () => {
  test('works with the real timers (regression: "Illegal invocation" when setTimeout was called as timers.set)', () => {
    jest.useFakeTimers();
    const fn = jest.fn();
    const d = createDebouncer(fn, 50);
    d.call(1); d.call(2);
    jest.advanceTimersByTime(60);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith(2);
    jest.useRealTimers();
  });
});
