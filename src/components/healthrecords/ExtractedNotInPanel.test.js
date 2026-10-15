import { parseModel3Evidence } from './TriageReportModal';

const claude = (markers) => JSON.stringify({ markers });

describe('Markers tab lists extracted markers the scoring panel never saw', () => {
  const flags = JSON.stringify({
    scored:   [{ code: 'HAE.HB', name: 'Haemoglobin', value: '9.1', unit: 'g/dL', severity: 'CRITICAL' }],
    unscored: [{ code: 'HAE.PLT', name: 'PLATELETS', value: '700', unit: '10^9/L', reason: 'SEVERITY_UNRESOLVED' }],
    systems:  {},
  });
  const raw = claude([
    { name: 'Haemoglobin', value: '9.1', unit: 'g/dL', canonical_code: 'HAE.HB' },
    { name: 'Platelet Count', value: '700', unit: '10^9/L', canonical_code: 'HAE.PLT' },
    { name: 'Total Leucocyte Count (TLC)', value: '6.5', unit: '10^9/L' },
    { name: 'RBC Count', value: '3.21', unit: '10^12/L' },
    { name: 'Neutrophils', value: '66.6', unit: '%' },
    { name: 'Blank', value: '' },
  ]);

  it('adds markers with no registry code, once each, as not counted', () => {
    const { scored, unscored } = parseModel3Evidence(flags, raw);
    expect(scored).toHaveLength(1);
    expect(unscored.map(u => u.name)).toEqual([
      'PLATELETS', 'Total Leucocyte Count (TLC)', 'RBC Count', 'Neutrophils',
    ]);
    expect(unscored.slice(1).every(u => u.reason === 'NOT_IN_PANEL')).toBe(true);
  });

  it('adds nothing when every extracted marker is already scored or unscored', () => {
    const { unscored } = parseModel3Evidence(flags, claude([
      { name: 'Haemoglobin', value: '9.1', canonical_code: 'HAE.HB' },
    ]));
    expect(unscored).toHaveLength(1);
  });
});
