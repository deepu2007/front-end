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
