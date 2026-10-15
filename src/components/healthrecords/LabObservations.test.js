import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LabObservations } from './TriageReportModal';

describe('Lab observations on the triage report', () => {
  it('shows the text of pages with no results, as printed, with the page number', () => {
    const html = renderToStaticMarkup(<LabObservations triage={{ labObservations: [
      { page: 2, text: 'Blood - Culture & Sensitivity\nSterile after 2 days of aerobic incubation at 37 degree C.' },
      { page: 3, text: 'No growth.' },
    ] }} />);
    expect(html).toContain('Lab observations');
    expect(html).toContain('2 pages');
    expect(html).toContain('Page 2');
    expect(html).toContain('Sterile after 2 days');
    expect(html).toContain('not scored');
    expect(html).toContain('white-space:pre-wrap');
  });

  it('renders nothing when there are none, or when the text is blank', () => {
    expect(renderToStaticMarkup(<LabObservations triage={{}} />)).toBe('');
    expect(renderToStaticMarkup(<LabObservations triage={{ labObservations: [] }} />)).toBe('');
    expect(renderToStaticMarkup(<LabObservations triage={{ labObservations: [{ page: 2, text: '   ' }] }} />)).toBe('');
    expect(renderToStaticMarkup(<LabObservations triage={null} />)).toBe('');
  });

  it('escapes the text (it is read from a scan and is not trusted)', () => {
    const html = renderToStaticMarkup(<LabObservations triage={{ labObservations: [{ page: 1, text: '<img src=x onerror=alert(1)>' }] }} />);
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
  });
});

describe('Lab observations are staff-only on the Markers tab', () => {
  const { DeterministicMarkersTab } = require('./TriageReportModal');
  const triage = { labObservations: [{ page: 2, text: 'Sterile after 2 days' }], deterministicEvaluatedAt: '2026-10-15T00:00:00' };
  const m3 = { scored: [{ code: 'HAE.HB', name: 'Haemoglobin', value: '9.1', unit: 'g/dL', severity: 'CRITICAL' }], unscored: [], systems: {} };
  const empty = { scored: [], unscored: [], systems: {} };

  it.each([['with markers', m3], ['with no markers', empty]])('shows them to staff and hides them in patient view, %s', (_n, evidence) => {
    const staff   = renderToStaticMarkup(<DeterministicMarkersTab m3={evidence} triage={triage} readOnly={false} />);
    const patient = renderToStaticMarkup(<DeterministicMarkersTab m3={evidence} triage={triage} readOnly />);
    expect(staff).toContain('lab-observations');
    expect(patient).not.toContain('lab-observations');
    expect(patient).not.toContain('Sterile after 2 days');
  });
});
