import { parseTopContributors, severityBadgeClass, severityLabel } from './triageUtils';
import { buildPrintHtml } from './triageReportPrint';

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

describe('Top contributors in the exported report', () => {
  const patient = { firstName: 'Test', lastName: 'Patient', gender: 'MALE', dateOfBirth: '1980-01-01' };
  const healthRecord = { id: 'r1', drawDate: '2026-01-04', labName: 'Blood Test', fileName: 'x' };
  const m3 = { scored: [], unscored: [], systems: {} };
  const build = (triage, readOnly) => buildPrintHtml('r1', patient,
    { claudeRawResponse: '{}', consensusRiskLevel: 'HIGH', ...triage }, [], [], healthRecord, [], m3, readOnly, false, null);

  test('the staff report has the section, with the systems, markers and organ threat tag', () => {
    const html = build({ deterministicPreviuState: 'CRITICAL', deterministicTopContributors: stored }, false);
    expect(html).toContain('Top contributors');
    expect(html).toContain('What weighs most in this result');
    expect(html).toContain('Metabolic');
    expect(html).toContain('47%');
    expect(html).toContain('Potassium');
    expect(html).toContain('6.4 mmol/L · Critical · Organ threat');
  });

  test('a triage with nothing stored has no section, and the patient report never has one', () => {
    expect(build({}, false)).not.toContain('What weighs most in this result');
    expect(build({ deterministicTopContributors: stored }, true)).not.toContain('What weighs most in this result');
  });

  test('an empty ranking says nothing stands out', () => {
    expect(build({ deterministicTopContributors: '[]' }, false)).toContain('Nothing stands out in this report.');
  });
});
