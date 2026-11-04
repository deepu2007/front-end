import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { systemDisplayName, systemOrganWord } from './systemLabels';
import { DeterministicMarkersTab } from '../components/healthrecords/TriageReportModal';
import { buildPrintHtml } from './triageReportPrint';

describe('system names for the Deterministic Model evidence', () => {
  it('names the two non-organ systems so they read on their own', () => {
    expect(systemDisplayName('ONCOLOGY')).toBe('Oncology (tumour markers)');
    expect(systemDisplayName('GENERAL')).toBe('General screening');
  });

  it('keeps the other systems as the capitalised key, with the British spelling for haematologic', () => {
    expect(systemDisplayName('CARDIOVASCULAR')).toBe('Cardiovascular');
    expect(systemDisplayName('MUSCULOSKELETAL')).toBe('Musculoskeletal');
    expect(systemDisplayName('HAEMATOLOGIC')).toBe('Haemat' + 'ologic');
    expect(systemDisplayName('HEMATOLOGIC')).toBe('Haematologic');
    expect(systemDisplayName(undefined)).toBe('');
  });

  it('gives each a word that fits "Your … markers are all within normal range"', () => {
    expect(systemOrganWord('ONCOLOGY')).toBe('tumour');
    expect(systemOrganWord('GENERAL')).toBe('general screening');
    expect(systemOrganWord('RENAL')).toBe('kidney');
    expect(systemOrganWord('SLEEP')).toBe('sleep');
  });
});

const triage = { deterministicEvaluatedAt: '2026-10-15T00:00:00', deterministicRiskLevel: 'LOW', deterministicRiskScore: 20 };
const m3 = {
  scored: [
    { code: 'ONC.PSA', name: 'PSA', value: '1.2', unit: 'ng/mL', severity: 'OPTIMAL', system: 'ONCOLOGY' },
    { code: 'GEN.CRP', name: 'C-Reactive Protein', value: '3', unit: 'mg/L', severity: 'OPTIMAL', system: 'GENERAL' },
  ],
  unscored: [],
  systems: { ONCOLOGY: 'OPTIMAL', GENERAL: 'OPTIMAL' },
};

describe('the new systems on the report screen', () => {
  it('shows both under Organ Systems, with their readable names', () => {
    const html = renderToStaticMarkup(<DeterministicMarkersTab m3={m3} triage={triage} readOnly={false} />);
    expect(html).toContain('Organ Systems');
    expect(html).toContain('Oncology (tumour markers)');
    expect(html).toContain('General screening');
  });
});

describe('the new systems in the exported PDF', () => {
  const patient = { firstName: 'Test', lastName: 'Patient', gender: 'MALE', dateOfBirth: '1980-01-01' };
  const healthRecord = { id: 'r1', drawDate: '2026-01-04', labName: 'Blood Test', fileName: 'x' };
  const build = (readOnly) => buildPrintHtml('r1', patient,
    { ...triage, claudeRawResponse: '{}', consensusRiskLevel: 'LOW' }, [], [], healthRecord, [], m3, readOnly, false, null);

  it.each([['staff', false], ['patient', true]])('lists them in the %s report, in a readable sentence', (_n, readOnly) => {
    const html = build(readOnly);
    expect(html).toContain('Oncology (tumour markers)');
    expect(html).toContain('General screening');
    expect(html).toContain('tumour, general screening markers are all within normal range');
  });
});
