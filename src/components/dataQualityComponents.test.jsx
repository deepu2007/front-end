import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { MemoryRouter } from 'react-router-dom';

import ReportsOnHoldCard from './ReportsOnHoldCard';
import DataQualityChecks from './DataQualityChecks';
import { dataQualityAPI } from '../services/api';

vi.mock('../services/api', () => ({
  dataQualityAPI: { holds: vi.fn(), forRecord: vi.fn() },
}));

global.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.resetAllMocks();
});

async function mount(element) {
  await act(async () => { root.render(element); });
  // let the mocked request settle and the component re-render
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
}

describe('ReportsOnHoldCard', () => {
  test('shows nothing when no report is on hold', async () => {
    dataQualityAPI.holds.mockResolvedValue({ data: [] });
    await mount(<MemoryRouter><ReportsOnHoldCard patientPath={h => `/p/${h.patientId}`} /></MemoryRouter>);
    expect(dataQualityAPI.holds).toHaveBeenCalled();
    expect(container.querySelector('section')).toBeNull();
  });

  test('shows nothing, not an error, when the load fails', async () => {
    dataQualityAPI.holds.mockRejectedValue(new Error('boom'));
    await mount(<MemoryRouter><ReportsOnHoldCard patientPath={() => '/x'} /></MemoryRouter>);
    expect(container.textContent).toBe('');
  });

  test('lists each held report: the patient links to their records, with the reason and how long', async () => {
    dataQualityAPI.holds.mockResolvedValue({
      data: [{
        recordId: 'r1', patientId: 'p1', patientName: 'Test Patient',
        reason: '[DATA QUALITY] Report held for a navigator: Creatinine has no unit.',
        heldSince: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
      }],
    });
    await mount(<MemoryRouter><ReportsOnHoldCard patientPath={h => `/patients/${h.patientId}?tab=Health%20Records`} /></MemoryRouter>);

    const link = container.querySelector('a');
    expect(link.textContent).toBe('Test Patient');
    expect(link.getAttribute('href')).toBe('/patients/p1?tab=Health%20Records');
    expect(container.textContent).toContain('Creatinine has no unit.');
    expect(container.textContent).not.toContain('[DATA QUALITY]');
    expect(container.textContent).toContain('3 h');
    expect(container.textContent).toContain('Reports on hold');
    expect(container.querySelector('section').getAttribute('aria-labelledby')).toBe('reports-on-hold-title');
  });
});

describe('DataQualityChecks', () => {
  test('a held report shows the banner and one row per finding, with a not-run check dashed', async () => {
    dataQualityAPI.forRecord.mockResolvedValue({
      data: {
        recordId: 'r1',
        holdReason: 'Fasting glucose is reported in a unit we do not recognise.',
        checks: [
          { checkNo: 1, check: 'Fasting status', outcome: 'NOT_RUN', marker: null, detail: 'Not built yet.' },
          { checkNo: 4, check: 'Unit validation', outcome: 'HOLD', marker: 'Fasting glucose', detail: 'unit not recognised' },
        ],
      },
    });
    await mount(<DataQualityChecks patientId="p1" recordId="r1" />);

    expect(dataQualityAPI.forRecord).toHaveBeenCalledWith('p1', 'r1');
    expect(container.querySelector('[role="alert"]').textContent)
      .toBe('On hold. Fasting glucose is reported in a unit we do not recognise.');
    // the result badge must not wrap inside a narrow dialog (it split "PASSED" across two lines on QA)
    expect([...container.querySelectorAll('tbody tr td:nth-child(2)')].every(td => td.style.whiteSpace === 'nowrap')).toBe(true);
    const rows = [...container.querySelectorAll('tbody tr')].map(tr => [...tr.children].map(td => td.textContent));
    expect(rows).toEqual([
      ['Fasting status', 'Not run', '—', '—'],
      ['Unit validation', 'On hold', 'Fasting glucose', 'unit not recognised'],
    ]);
  });

  test('a report with no recorded checks says so, and has no banner', async () => {
    dataQualityAPI.forRecord.mockResolvedValue({ data: { recordId: 'r2', holdReason: null, checks: [] } });
    await mount(<DataQualityChecks patientId="p1" recordId="r2" />);
    expect(container.textContent).toContain('No quality checks were recorded for this report.');
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  test('a failed load shows a plain message', async () => {
    dataQualityAPI.forRecord.mockRejectedValue(new Error('boom'));
    await mount(<DataQualityChecks patientId="p1" recordId="r3" />);
    expect(container.querySelector('[role="alert"]').textContent).toBe('The quality checks could not be loaded.');
  });

  test('without a patient or record id it makes no request', async () => {
    await mount(<DataQualityChecks patientId={undefined} recordId="r4" />);
    expect(dataQualityAPI.forRecord).not.toHaveBeenCalled();
  });
});
