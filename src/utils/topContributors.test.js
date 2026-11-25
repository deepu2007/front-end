import { parseTopContributors, severityBadgeClass, severityLabel } from './triageUtils';

const stored = JSON.stringify([
  { system: 'METABOLIC', sharePercent: 47, markers: [
    { marker: 'Potassium', value: '6.4', unit: 'mmol/L', severity: 'CRITICAL', organThreat: true },
    { marker: 'HbA1c', value: '7.4', unit: '%', severity: 'CRITICAL', organThreat: false },
  ] },
  { system: 'SLEEP_FUNCTION', sharePercent: 10, markers: [] },
]);

describe('parseTopContributors', () => {
  test('older triages with nothing stored give null, so the tab is hidden', () => {
    expect(parseTopContributors(null)).toBeNull();
    expect(parseTopContributors(undefined)).toBeNull();
    expect(parseTopContributors('')).toBeNull();
  });

  test('an empty list means nothing stood out, and is kept (the tab shows its empty state)', () => {
    expect(parseTopContributors('[]')).toEqual([]);
  });

  test('bad JSON or a non-list gives null, never throws', () => {
    expect(parseTopContributors('{not json')).toBeNull();
    expect(parseTopContributors('{"a":1}')).toBeNull();
  });

  test('reads the stored JSON in rank order with display labels', () => {
    const r = parseTopContributors(stored);
    expect(r.map(s => s.label)).toEqual(['Metabolic', 'Sleep & function']);
    expect(r[0].share).toBe(47);
    expect(r[0].markers[0]).toEqual({ name: 'Potassium', value: '6.4', unit: 'mmol/L', severity: 'CRITICAL', organThreat: true });
    expect(r[0].markers[1].organThreat).toBe(false);
  });

  test('accepts an already-parsed list and skips malformed entries', () => {
    const r = parseTopContributors([{ system: 'RENAL', sharePercent: 16, markers: [{ marker: 'eGFR' }] }, null, { nope: 1 }]);
    expect(r).toHaveLength(1);
    expect(r[0].markers[0]).toEqual({ name: 'eGFR', value: '', unit: '', severity: '', organThreat: false });
  });
});

describe('severity badge', () => {
  test('maps to the shared badge classes', () => {
    expect(severityBadgeClass('CRITICAL')).toBe('badge-critical');
    expect(severityBadgeClass('CRISIS')).toBe('badge-critical');
    expect(severityBadgeClass('RED')).toBe('badge-high');
    expect(severityBadgeClass('AMBER')).toBe('badge-moderate');
    expect(severityBadgeClass('OPTIMAL')).toBe('badge-unknown');
    expect(severityLabel('CRITICAL')).toBe('Critical');
  });
});
