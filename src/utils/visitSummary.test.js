import fixture from './__fixtures__/visitSummary.json';
import {
  buildVisitSummaryModel, buildVitalsModel, buildNextSteps, buildVisitListModel,
  findNewVisit, isRecentVisit, isLabSuggestionStep, stripClinicalCodes, doctorLabel,
  formatVisitDate, markVisitSeen, readSeenVisitIds,
} from './visitSummary';
import { LAB_TEST_SUGGESTION_PREFIX } from './labTestSuggestion';

const clone = o => JSON.parse(JSON.stringify(o));

describe('buildVisitSummaryModel — full summary', () => {
  const vm = buildVisitSummaryModel(clone(fixture));

  test('header', () => {
    expect(vm.dateLabel).toBe('28 Oct 2026');
    expect(vm.doctor).toBe('Dr. Priya Nair');
    expect(vm.specialty).toBe('General Medicine');
    expect(vm.diagnosis).toBe('High blood pressure with borderline cholesterol');
  });

  test('vitals tiles use server flags for badges', () => {
    const byKey = Object.fromEntries(vm.vitals.tiles.map(t => [t.key, t]));
    expect(byKey.bp.value).toBe('152/94');
    expect(byKey.bp.badge).toEqual({ label: 'High', tone: 'alert' });
    expect(byKey.pulse.badge.label).toBe('Normal');
    expect(byKey.spo2.badge.label).toBe('Normal');
    expect(byKey.temp.badge.label).toBe('Normal');
    expect(byKey.weight.badge).toBeNull();
    expect(byKey.bmi.value).toBe('25.2');
    expect(vm.vitals.anyFlagged).toBe(true);
  });

  test('medicines in plain language, with allergy warning', () => {
    expect(vm.prescription.items[0]).toEqual({
      name: 'Amlodipine 5 mg', dose: '1 tablet', timing: 'Morning',
      duration: 'for 30 days', instructions: 'Take after breakfast',
    });
    expect(vm.prescription.items[1].instructions).toBeNull();
    expect(vm.prescription.rxNumber).toBe('RX-2026-000123');
    expect(vm.allergyWarning).toBe('Penicillin');
  });

  test('next steps: lab suggestion detected, follow-up folded into its own row', () => {
    expect(vm.steps.map(s => s.kind)).toEqual(['labs', 'task']);
    expect(vm.steps[0].text.startsWith('Tests suggested:')).toBe(true);
    expect(vm.steps[0].text).toContain('Lipid profile');
    expect(vm.followUp).toEqual({ weeks: 4, label: 'Review visit in 4 weeks' });
    expect(vm.show).toEqual({ diagnosis: true, vitals: true, prescription: true, nextSteps: true, advice: true });
  });
});

describe('null / empty sections are hidden, not broken', () => {
  test('vitals = null', () => {
    const vm = buildVisitSummaryModel({ ...clone(fixture), vitals: null });
    expect(vm.vitals).toBeNull();
    expect(vm.show.vitals).toBe(false);
  });

  test('vitals with no usable values collapses to null', () => {
    expect(buildVitalsModel({ systolic: 120, flags: [] })).toBeNull(); // diastolic missing
    expect(buildVitalsModel({})).toBeNull();
  });

  test('prescription = null hides medicines and the allergy banner', () => {
    const vm = buildVisitSummaryModel({ ...clone(fixture), prescription: null });
    expect(vm.prescription).toBeNull();
    expect(vm.allergyWarning).toBeNull();
    expect(vm.show.prescription).toBe(false);
  });

  test('prescription with no items is treated as none', () => {
    const vm = buildVisitSummaryModel({ ...clone(fixture), prescription: { id: 'x', items: [] } });
    expect(vm.prescription).toBeNull();
  });

  test('empty nextSteps and no follow-up', () => {
    const vm = buildVisitSummaryModel({ ...clone(fixture), nextSteps: [], followUpWeeks: null });
    expect(vm.steps).toEqual([]);
    expect(vm.followUp).toBeNull();
    expect(vm.show.nextSteps).toBe(false);
  });

  test('follow-up weeks alone still shows the Next steps section', () => {
    const vm = buildVisitSummaryModel({ ...clone(fixture), nextSteps: [], followUpWeeks: 2 });
    expect(vm.followUp.label).toBe('Review visit in 2 weeks');
    expect(vm.show.nextSteps).toBe(true);
  });

  test('follow-up step is kept as a task when followUpWeeks is absent', () => {
    const { steps, followUp } = buildNextSteps(
      [{ id: 'a', description: 'Book follow-up appointment (in 4 weeks)' }], null);
    expect(followUp).toBeNull();
    expect(steps[0].kind).toBe('followup');
  });

  test('blank advice / diagnosis hide their sections; null input is safe', () => {
    const vm = buildVisitSummaryModel({ ...clone(fixture), adviceForPatient: '  ', diagnosis: null });
    expect(vm.show.advice).toBe(false);
    expect(vm.show.diagnosis).toBe(false);
    expect(buildVisitSummaryModel(null)).toBeNull();
  });
});

describe('unknown flag values', () => {
  test('are ignored — no badge crash, reads Normal', () => {
    const vm = buildVitalsModel({ systolic: 120, diastolic: 80, pulse: 70, flags: ['SOMETHING_NEW', 42, null] });
    expect(vm.tiles.find(t => t.key === 'bp').badge.label).toBe('Normal');
    expect(vm.anyFlagged).toBe(false);
  });

  test('flags missing or not an array', () => {
    expect(buildVitalsModel({ pulse: 70 }).tiles[0].badge.label).toBe('Normal');
    expect(buildVitalsModel({ pulse: 70, flags: 'BP_HIGH' }).tiles[0].badge.label).toBe('Normal');
  });

  test('each known flag maps to its own tile only', () => {
    const vm = buildVitalsModel({
      systolic: 85, diastolic: 55, pulse: 110, spo2: 90, temperatureC: 38.5,
      flags: ['BP_LOW', 'TACHYCARDIA', 'SPO2_LOW', 'FEVER'],
    });
    const b = Object.fromEntries(vm.tiles.map(t => [t.key, t.badge]));
    expect(b.bp).toEqual({ label: 'Low', tone: 'watch' });
    expect(b.pulse.label).toBe('High');
    expect(b.spo2.label).toBe('Low');
    expect(b.temp.label).toBe('High');
  });
});

describe('recency — 7 day window', () => {
  const now = new Date(2026, 9, 30, 12, 0, 0);
  const daysAgo = (d, extraMs = 0) => new Date(now.getTime() - d * 86400000 - extraMs).toISOString().slice(0, 19);

  test('signed today and 6 days ago are new', () => {
    expect(isRecentVisit(now.toISOString(), now)).toBe(true);
    expect(isRecentVisit(new Date(now.getTime() - 6 * 86400000).toISOString(), now)).toBe(true);
  });

  test('exactly 7 days is still new; 1 ms later is not', () => {
    expect(isRecentVisit(new Date(now.getTime() - 7 * 86400000).toISOString(), now)).toBe(true);
    expect(isRecentVisit(new Date(now.getTime() - 7 * 86400000 - 1).toISOString(), now)).toBe(false);
  });

  test('older, invalid and missing dates are not new', () => {
    expect(isRecentVisit('2026-09-01', now)).toBe(false);
    expect(isRecentVisit('not a date', now)).toBe(false);
    expect(isRecentVisit(null, now)).toBe(false);
  });

  test('findNewVisit picks the newest unseen recent visit', () => {
    const items = [
      { visitId: 'old', date: '2026-08-01', doctorName: 'A', diagnosisHeadline: 'x' },
      { visitId: 'a', date: '2026-10-27T09:00:00', doctorName: 'A', diagnosisHeadline: 'x' },
      { visitId: 'b', date: '2026-10-29T09:00:00', doctorName: 'B', diagnosisHeadline: 'y' },
    ];
    expect(findNewVisit(items, [], now).id).toBe('b');
    expect(findNewVisit(items, ['b'], now).id).toBe('a');
    expect(findNewVisit(items, ['a', 'b'], now)).toBeNull();
    expect(findNewVisit([], [], now)).toBeNull();
    expect(findNewVisit(undefined, [], now)).toBeNull();
  });
});

describe('lab-suggestion detection', () => {
  test('uses the shared prefix', () => {
    expect(isLabSuggestionStep(`${LAB_TEST_SUGGESTION_PREFIX} HbA1c.`)).toBe(true);
    expect(isLabSuggestionStep('Walk daily')).toBe(false);
    expect(isLabSuggestionStep(null)).toBe(false);
  });
});

describe('no clinical codes leak', () => {
  test('view-model never carries codes, internal ids or raw flags', () => {
    const input = clone(fixture);
    input.diagnosisHeadline = 'I10 - Hypertension';
    const vm = buildVisitSummaryModel(input);
    const json = JSON.stringify(vm);
    ['diagnosisCodes', 'I10', 'E78', 'doctorId', '2222', 'ICD', 'BP_HIGH', 'frequency', '1-0-0'].forEach(s =>
      expect(json).not.toContain(s));
  });

  test('stripClinicalCodes', () => {
    expect(stripClinicalCodes('Hypertension (I10)')).toBe('Hypertension');
    expect(stripClinicalCodes('Diabetes [E11.9] and anaemia')).toBe('Diabetes and anaemia');
    expect(stripClinicalCodes('I10 - Hypertension')).toBe('Hypertension');
    expect(stripClinicalCodes('Vitamin D3 low')).toBe('Vitamin D3 low');
    expect(stripClinicalCodes(undefined)).toBe('');
  });

  test('list headline is cleaned too', () => {
    const [row] = buildVisitListModel([{ visitId: 'v', date: '2026-10-28', doctorName: 'Rao', diagnosisHeadline: 'Asthma (J45)' }]);
    expect(row.headline).toBe('Asthma');
    expect(row.doctor).toBe('Dr. Rao');
  });
});

describe('small helpers', () => {
  test('doctorLabel', () => {
    expect(doctorLabel('Dr Rao')).toBe('Dr Rao');
    expect(doctorLabel('Rao')).toBe('Dr. Rao');
    expect(doctorLabel('')).toBe('your doctor');
  });

  test('formatVisitDate is locale independent and treats date-only as local', () => {
    expect(formatVisitDate('2026-12-09')).toBe('9 Dec 2026');
    expect(formatVisitDate('')).toBe('');
  });

  test('seen ids round-trip and survive broken storage', () => {
    window.localStorage.clear();
    expect(readSeenVisitIds('p1')).toEqual([]);
    markVisitSeen('p1', 'v1');
    markVisitSeen('p1', 'v1');
    expect(readSeenVisitIds('p1')).toEqual(['v1']);
    window.localStorage.setItem('previu_seen_visits_p1', '{not json');
    expect(readSeenVisitIds('p1')).toEqual([]);
    const spy = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    expect(readSeenVisitIds('p1')).toEqual([]);
    expect(() => markVisitSeen('p1', 'v2')).not.toThrow();
    spy.mockRestore();
  });
});
