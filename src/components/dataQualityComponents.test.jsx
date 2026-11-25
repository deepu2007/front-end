import React from 'react';
import { createRoot } from 'react-dom/client';
import { act, Simulate } from 'react-dom/test-utils';
import { MemoryRouter } from 'react-router-dom';

import ReportsOnHoldCard from './ReportsOnHoldCard';
import DataQualityChecks from './DataQualityChecks';
import { dataQualityAPI } from '../services/api';

vi.mock('../services/api', () => ({
  dataQualityAPI: { holds: vi.fn(), forRecord: vi.fn(), release: vi.fn() },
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

// ── Releasing a hold ────────────────────────────────────────────────────────────────────────────────────────────────

const unitHold = {
  recordId: 'r1',
  holdReason: 'Fasting glucose is reported in a unit we do not recognise.',
  checks: [{ checkNo: 4, check: 'Unit validation', outcome: 'HOLD', marker: 'Fasting glucose', detail: 'unit', markerCode: 'MET.GLU' }],
  overrides: [],
  releaseOptions: [{ markerCode: 'MET.GLU', marker: 'Fasting glucose', checkNo: 4, units: ['mg/dL', 'mmol/L'] }],
};

const valueHold = {
  recordId: 'r2',
  holdReason: 'Haemoglobin is outside the possible range (probable lab error).',
  checks: [{ checkNo: 5, check: 'Physiologic plausibility', outcome: 'HOLD', marker: 'Haemoglobin',
    detail: 'Haemoglobin 2.1 is outside the possible range (3.0 to 22.0); probable lab error.', markerCode: 'HAE.HB' }],
  overrides: [],
  releaseOptions: [{ markerCode: 'HAE.HB', marker: 'Haemoglobin', checkNo: 5, units: [], range: '3.0 to 22.0', registryUnit: 'g/dL',
    canConfirmValue: true, canCorrectValue: true }],
};

const button = () => [...container.querySelectorAll('button')].find(b => b.textContent.includes('Release and score'));
const typeInto = (el, value) => { Simulate.change(el, { target: { value } }); };

describe('releasing a held report', () => {
  test('the form appears only while the report is held, under the table', async () => {
    dataQualityAPI.forRecord.mockResolvedValue({ data: unitHold });
    await mount(<DataQualityChecks patientId="p1" recordId="r1" />);
    expect(container.textContent).toContain('Release this report');
    expect(container.querySelector('select')).not.toBeNull();

    dataQualityAPI.forRecord.mockResolvedValue({ data: { ...unitHold, holdReason: null, releaseOptions: [] } });
    await act(async () => { root.render(<DataQualityChecks patientId="p1" recordId="r1b" />); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(container.textContent).not.toContain('Release this report');
  });

  test('a unit hold: the button stays off until a unit and a reason are given, then releases with that decision', async () => {
    dataQualityAPI.forRecord.mockResolvedValue({ data: unitHold });
    dataQualityAPI.release.mockResolvedValue({ status: 202 });
    const onReleased = vi.fn();
    await mount(<DataQualityChecks patientId="p1" recordId="r1" onReleased={onReleased} />);

    expect(button().disabled).toBe(true);
    await act(async () => { typeInto(container.querySelector('select'), 'mmol/L'); });
    expect(button().disabled).toBe(true);                                   // still needs a reason
    await act(async () => { typeInto(container.querySelector('textarea'), 'Lab phoned: it is mmol/L'); });
    expect(button().disabled).toBe(false);

    await act(async () => { Simulate.submit(container.querySelector('form')); });
    expect(dataQualityAPI.release).toHaveBeenCalledWith('p1', 'r1', {
      reason: 'Lab phoned: it is mmol/L',
      decisions: [{ markerCode: 'MET.GLU', action: 'SET_UNIT', unit: 'mmol/L' }],
    });
    expect(onReleased).toHaveBeenCalledTimes(1);
  });

  test('a value hold shows the reading and the range, offers nothing by default, and can confirm or correct', async () => {
    dataQualityAPI.forRecord.mockResolvedValue({ data: valueHold });
    dataQualityAPI.release.mockResolvedValue({ status: 202 });
    await mount(<DataQualityChecks patientId="p1" recordId="r2" onReleased={() => {}} />);

    expect(container.querySelector('legend').textContent).toContain('Haemoglobin 2.1 g/dL');
    expect(container.querySelector('legend').textContent).toContain('possible range 3.0 to 22.0 g/dL');
    const radios = container.querySelectorAll('input[type="radio"]');
    expect([...radios].every(r => !r.checked)).toBe(true);                  // the safe-looking answer is not pre-chosen

    await act(async () => { typeInto(container.querySelector('textarea'), 'Repeat draw confirms 2.1'); });
    expect(button().disabled).toBe(true);
    await act(async () => { Simulate.change(radios[0]); });
    expect(button().disabled).toBe(false);
    await act(async () => { Simulate.submit(container.querySelector('form')); });
    expect(dataQualityAPI.release.mock.calls[0][2].decisions).toEqual([{ markerCode: 'HAE.HB', action: 'CONFIRM_VALUE' }]);
  });

  test('a correction needs a number', async () => {
    dataQualityAPI.forRecord.mockResolvedValue({ data: valueHold });
    await mount(<DataQualityChecks patientId="p1" recordId="r2" />);
    await act(async () => { typeInto(container.querySelector('textarea'), 'Typo in the lab report'); });
    const number = container.querySelector('input[type="number"]');
    await act(async () => { typeInto(number, '12.1'); });
    expect(button().disabled).toBe(false);
    await act(async () => { typeInto(number, ''); });
    expect(button().disabled).toBe(true);
  });

  test('a refused release shows the server message, keeps the form, and does not report a release', async () => {
    dataQualityAPI.forRecord.mockResolvedValue({ data: unitHold });
    dataQualityAPI.release.mockRejectedValue({ response: { data: { message: 'Every held marker needs a decision.' } } });
    const onReleased = vi.fn();
    await mount(<DataQualityChecks patientId="p1" recordId="r1" onReleased={onReleased} />);
    await act(async () => { typeInto(container.querySelector('select'), 'mg/dL'); });
    await act(async () => { typeInto(container.querySelector('textarea'), 'Lab confirmed the unit'); });
    await act(async () => { Simulate.submit(container.querySelector('form')); });

    expect(container.textContent).toContain('Every held marker needs a decision.');
    expect(onReleased).not.toHaveBeenCalled();
    expect(button().disabled).toBe(false);                                  // can try again
  });

  test('the decisions made so far are listed with who made them and why', async () => {
    dataQualityAPI.forRecord.mockResolvedValue({ data: {
      recordId: 'r3', holdReason: null, releaseOptions: [],
      checks: [{ checkNo: 4, check: 'Unit validation', outcome: 'OVERRIDDEN', marker: 'Fasting glucose', detail: 'Unit confirmed by staff (was g/L).' }],
      overrides: [{ markerCode: 'MET.GLU', marker: 'Fasting glucose', action: 'SET_UNIT', unit: 'mmol/L', reason: 'Lab phoned to confirm the unit',
        actorType: 'NAVIGATOR', at: '2026-11-25T10:12:00Z' }],
    } });
    await mount(<DataQualityChecks patientId="p1" recordId="r3" />);
    expect(container.textContent).toContain('Decisions');
    expect(container.textContent).toContain('unit confirmed as mmol/L');
    expect(container.textContent).toContain('Navigator');
    expect(container.textContent).toContain('Lab phoned to confirm the unit');
    expect(container.textContent).toContain('Overridden');
    expect(container.textContent).not.toContain('Release this report');
  });
});
