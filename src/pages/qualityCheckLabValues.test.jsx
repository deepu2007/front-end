import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';

import ScanQualityPage from './ScanQualityPage';
import LabValuesCheckPage from './LabValuesCheckPage';
import { scanQualityAPI, dataQualityAPI } from '../services/api';

vi.mock('../services/api', () => ({
  scanQualityAPI: { queue: vi.fn(), approved: vi.fn(), detail: vi.fn(), resolve: vi.fn() },
  healthRecordAPI: {},
  dataQualityAPI: { holds: vi.fn(), forRecord: vi.fn(), release: vi.fn() },
}));
vi.mock('../components/Layout', () => ({
  AppShell: ({ breadcrumbs, children }) => (
    <div><nav aria-label="breadcrumbs">{(breadcrumbs || []).map(b => b.label).join(' / ')}</nav>{children}</div>
  ),
}));
vi.mock('../context/ToastContext', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('../components/DataQualityChecks', () => ({
  default: ({ patientId, recordId, onReleased }) => (
    <div>
      <span>checks for {patientId}/{recordId}</span>
      <button type="button" onClick={onReleased}>simulate release</button>
    </div>
  ),
}));

global.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  scanQualityAPI.queue.mockResolvedValue({ data: [] });
  scanQualityAPI.approved.mockResolvedValue({ data: [] });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.resetAllMocks();
});

const hold = (over = {}) => ({
  recordId: 'r1', patientId: 'p1', patientName: 'Test Patient',
  reason: '[DATA QUALITY] Report held for a navigator: Fasting glucose is reported in a unit we do not recognise.',
  heldSince: new Date(Date.now() - 2 * 3600 * 1000).toISOString(), fileName: 'lab-report.pdf', drawDate: '2026-11-25', ...over,
});

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname}{l.search}</div>;
}

async function mount(element) {
  await act(async () => { root.render(element); });
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
}

const queuePage = (url) => mount(
  <MemoryRouter initialEntries={[url]}>
    <Routes><Route path="/quality-check" element={<ScanQualityPage />} /></Routes>
  </MemoryRouter>,
);

const tabs = () => [...container.querySelectorAll('[role="tab"]')];

describe('the Quality check screen', () => {
  test('has three tabs named for what they hold, with the new title', async () => {
    dataQualityAPI.holds.mockResolvedValue({ data: [hold(), hold({ recordId: 'r2' })] });
    await queuePage('/quality-check');
    expect(tabs().map(t => t.textContent)).toEqual(['Scans to check', 'Scans checked', 'Lab values to check2']);
    expect(container.querySelector('.page-title').textContent).toBe('Reports held for a quality check');
    expect(container.querySelector('.page-subtitle').textContent).toContain('lab values that failed a data check');
  });

  test('the first tab is the default, and an unknown tab falls back to it', async () => {
    dataQualityAPI.holds.mockResolvedValue({ data: [] });
    await queuePage('/quality-check');
    expect(tabs()[0].getAttribute('aria-selected')).toBe('true');
    expect(container.textContent).toContain('Nothing waiting');
    await act(async () => { root.unmount(); });
    root = createRoot(container);
    await queuePage('/quality-check?tab=nonsense');
    expect(tabs()[0].getAttribute('aria-selected')).toBe('true');
  });

  test('the count appears only when something is held', async () => {
    dataQualityAPI.holds.mockResolvedValue({ data: [] });
    await queuePage('/quality-check?tab=lab');
    expect(tabs()[2].querySelector('.badge')).toBeNull();
  });

  test('the Lab values to check tab lists each hold with its reason, how long, and a Resolve link to its page', async () => {
    dataQualityAPI.holds.mockResolvedValue({ data: [hold()] });
    await queuePage('/quality-check?tab=lab');
    expect(tabs()[2].getAttribute('aria-selected')).toBe('true');
    const cells = [...container.querySelectorAll('tbody tr td')].map(td => td.textContent);
    expect(cells.slice(0, 4)).toEqual([
      'Test Patient', 'lab-report.pdf · 25 Nov 2026', 'Fasting glucose is reported in a unit we do not recognise.', '2 h',
    ]);
    expect(container.querySelector('tbody a').getAttribute('href')).toBe('/quality-check/lab/p1/r1');
    expect(container.querySelector('tbody a').textContent).toBe('Resolve');
    expect(container.textContent).not.toContain('[DATA QUALITY]');
  });

  test('with nothing held the tab says so', async () => {
    dataQualityAPI.holds.mockResolvedValue({ data: [] });
    await queuePage('/quality-check?tab=lab');
    expect(container.textContent).toContain('Nothing to check');
  });

  test('a failed load shows a plain message on the tab', async () => {
    dataQualityAPI.holds.mockRejectedValue(new Error('boom'));
    await queuePage('/quality-check?tab=lab');
    expect(container.querySelector('[role="alert"]').textContent).toBe('Could not load the lab values to check.');
  });

  test('clicking a tab switches to it', async () => {
    dataQualityAPI.holds.mockResolvedValue({ data: [hold()] });
    await queuePage('/quality-check');
    await act(async () => { tabs()[2].click(); });
    expect(tabs()[2].getAttribute('aria-selected')).toBe('true');
    expect(container.textContent).toContain('Resolve');
  });
});

describe('the Lab values to check page', () => {
  const page = () => mount(
    <MemoryRouter initialEntries={['/quality-check/lab/p1/r1']}>
      <Routes>
        <Route path="/quality-check/lab/:patientId/:recordId" element={<LabValuesCheckPage />} />
        <Route path="/quality-check" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

  test('shows the patient, the report and how long it has been held, with the checks and a way back', async () => {
    dataQualityAPI.holds.mockResolvedValue({ data: [hold()] });
    await page();
    expect(container.querySelector('.page-title').textContent).toBe('Test Patient');
    expect(container.querySelector('.page-subtitle').textContent).toBe('lab-report.pdf · 25 Nov 2026 · held for 2 h');
    expect(container.querySelector('nav[aria-label="breadcrumbs"]').textContent).toBe('Quality check / Lab values to check / Test Patient');
    expect(container.textContent).toContain('checks for p1/r1');
    const links = [...container.querySelectorAll('a')].map(a => [a.textContent, a.getAttribute('href')]);
    expect(links).toContainEqual(['← Back to Lab values to check', '/quality-check?tab=lab']);
    expect(links).toContainEqual(['Health records', '/patients/p1?tab=Health%20Records']);
  });

  test('a report that is no longer held still opens its checks', async () => {
    dataQualityAPI.holds.mockResolvedValue({ data: [] });
    await page();
    expect(container.querySelector('.page-title').textContent).toBe('Lab report');
    expect(container.querySelector('.page-subtitle')).toBeNull();
    expect(container.textContent).toContain('checks for p1/r1');
  });

  test('after a release you return to the Lab values to check list', async () => {
    dataQualityAPI.holds.mockResolvedValue({ data: [hold()] });
    await page();
    await act(async () => { [...container.querySelectorAll('button')].find(b => b.textContent === 'simulate release').click(); });
    expect(container.querySelector('[data-testid="where"]').textContent).toBe('/quality-check?tab=lab');
  });
});
