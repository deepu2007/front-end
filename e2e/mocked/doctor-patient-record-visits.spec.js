// Doctor's patient record: the Visits tab — merged timeline of signed visits + signed prescriptions + vitals,
// expand/collapse, prescription statuses, the authed prescription PDF, search, scope note, drafts never shown.
const { test, expect } = require('./test');
const F = require('./fixtures');
const {
  openRecord, L, IDS, PATIENT, FIXED_NOW, signedRx, rxMap, failUntilFixed, holdRoute,
} = require('./patient-record-helpers');

test.use({ role: 'DOCTOR' });

const PDF = { status: 200, body: Buffer.from('%PDF-1.4\n%%EOF\n'), headers: { 'content-type': 'application/pdf' } };
/**
 * What "opening" a PDF did. A popup is the new tab. A download counts only when it carries the app's own filename
 * (RX-….pdf, from the anchor fallback's `download` attribute): headless Chromium cannot render PDFs inline, so the popup
 * tab it opened turns into a download of its own with the blob's uuid as the name — a browser artefact, not a second
 * action by the app (a headed browser shows the PDF in the tab).
 */
function countOpens(page) {
  let popup = 0; let own = 0;
  page.on('popup', () => { popup += 1; });
  page.on('download', (d) => { if (/^RX-.*\.pdf$/.test(d.suggestedFilename())) own += 1; });
  return { popups: () => popup, downloads: () => own };
}
const row = (page, i) => L.rows(page).nth(i);
const details = (r) => r.getByRole('button', { name: /^(Details|Collapse)/ });
const openVisits = async (page, api, o = {}, tweak) => {
  await openRecord(page, api, { now: FIXED_NOW, ...o }, tweak);
  await L.tab(page, 'Visits').click();
  await expect(L.visitsPanel(page)).toBeVisible();
};

test.describe('timeline: merged, newest first, drafts never', () => {
  const orphan = () => signedRx('rx-orphan', { visitId: 'visit-elsewhere', signedDaysAgo: 40, rxNumber: 'RX-ORPHAN-1', items: [{ drugName: 'Amlodipine', strength: '5 mg', durationDays: 90 }] });

  test('a signed prescription whose visit is not in the list becomes a "Prescription only" row, in date order, not counted in the badge', async ({ page, api }) => {
    await openVisits(page, api, { extraPrescriptions: rxMap(orphan()) });
    await expect(L.rows(page)).toHaveCount(4);
    await expect(row(page, 0)).toContainText('Viral fever');
    await expect(row(page, 1)).toContainText('Prescription only');
    await expect(row(page, 1)).toContainText('Diagnosis not recorded');
    await expect(row(page, 1)).toContainText('1 medicine');
    await expect(row(page, 2)).toContainText('Type 2 diabetes');
    await expect(row(page, 3)).toContainText('Hypertension');
    await expect(L.tab(page, 'Visits'), 'orphan rows are not visits').toContainText(/Visits\s*3$/);
    await expect(row(page, 1).getByRole('button', { name: 'Prescription PDF' })).toBeVisible();
    await details(row(page, 1)).click();
    await expect(row(page, 1)).toContainText('RX-ORPHAN-1');
    await expect(row(page, 1).getByRole('row', { name: /Amlodipine 5 mg/ })).toContainText(/ACTIVE · ends/);
    await expect(row(page, 1)).toContainText('No advice recorded.');
  });

  test('the same data in the other API order renders the same order (newest first is computed, not inherited)', async ({ page, api }) => {
    await openVisits(page, api, {}, (s) => { s.patientVisitsStaff.reverse(); });
    await expect(row(page, 0)).toContainText('Viral fever');
    await expect(row(page, 2)).toContainText('Hypertension');
  });

  test('DRAFT visits and DRAFT prescriptions are neither listed, counted, searchable nor in the medicine count', async ({ page, api }) => {
    const draftRx = signedRx('rx-draft', { visitId: IDS.vNew, status: 'DRAFT', items: [{ drugName: 'DraftOnlyDrug', durationDays: 10 }] });
    await openVisits(page, api, { extraPrescriptions: rxMap(draftRx) });
    await expect(L.rows(page)).toHaveCount(3);
    await expect(L.tab(page, 'Visits')).toContainText(/Visits\s*3$/);
    await expect(row(page, 0)).toContainText('2 medicines'); // not 3
    await expect(L.visitsPanel(page)).not.toContainText('DRAFT-ONLY-DIAGNOSIS');
    await expect(L.visitsPanel(page)).not.toContainText('DraftOnlyDrug');
    await page.getByLabel('Search diagnosis or medicine').fill('DraftOnly');
    await expect(page.getByText('No visits match')).toBeVisible();
    await page.getByLabel('Search diagnosis or medicine').fill('DRAFT-ONLY');
    await expect(page.getByText('No visits match')).toBeVisible();
  });

  test('only drafts: "No signed visits yet" and no count on the tab', async ({ page, api }) => {
    await openVisits(page, api, { prescriptions: 'none' }, (s) => { s.patientVisitsStaff = s.patientVisitsStaff.filter((v) => v.status === 'DRAFT'); });
    await expect(L.visitsPanel(page)).toContainText('No signed visits yet');
    await expect(L.visitsPanel(page)).toContainText('Drafts are not shown');
    await expect(L.tab(page, 'Visits')).toHaveText('Visits');
  });

  test('scope note says whose visits these are', async ({ page, api }) => {
    await openVisits(page, api);
    await expect(page.getByTestId('visits-scope-note')).toHaveText('Showing visits you signed with this patient. Visits by other doctors aren’t included.');
  });

  test('a visit with no appointment still lists, dated from its signature, typed "Visit"', async ({ page, api }) => {
    await openVisits(page, api, {}, (s) => { s.doctorAppointments = s.doctorAppointments.filter((a) => a.id !== IDS.aOld); });
    await expect(row(page, 2).locator('.prec-visit__date small')).toHaveText('Visit');
    await expect(row(page, 2).locator('.prec-visit__date strong')).toHaveText(/\d{1,2} \w{3,4} 2026/);
  });

  test('row summary: flagged chips with arrows, medicine count (singular/plural), follow-up date', async ({ page, api }) => {
    await openVisits(page, api);
    const first = row(page, 0);
    await expect(first.locator('.consult-chip--flag', { hasText: 'BP 150/95' })).toContainText('↑');
    await expect(first.locator('.consult-chip--flag', { hasText: 'Temp 38.4' })).toContainText('↑');
    await expect(first.locator('.consult-chip--flag', { hasText: 'Pulse 104' })).toContainText('↑');
    await expect(first.locator('.consult-chip', { hasText: /SpO₂/ })).toHaveCount(0); // unflagged extras stay out of the row
    await expect(first).toContainText('2 medicines');
    await expect(first).toContainText('Follow-up 27 Nov'); // signed 30 Oct + 4 weeks
    await expect(row(page, 1)).toContainText('1 medicine');
    await expect(row(page, 1).locator('.consult-chip', { hasText: 'BP 138/88' })).not.toHaveClass(/consult-chip--flag/);
    await expect(row(page, 1).locator('.prec-visit__date small')).toHaveText('Follow-up');
    await expect(row(page, 2)).not.toContainText('medicine');
  });
});

test.describe('expand / collapse', () => {
  test('buttons are named, expose aria-expanded and aria-controls; several rows can be open at once', async ({ page, api }) => {
    await openVisits(page, api);
    const b0 = details(row(page, 0));
    const b1 = details(row(page, 1));
    await expect(b0).toHaveAttribute('aria-expanded', 'false');
    await expect(b0).not.toHaveAttribute('aria-controls', /.+/);
    await b0.click();
    await b1.click();
    await expect(b0).toHaveAttribute('aria-expanded', 'true');
    await expect(b1).toHaveAttribute('aria-expanded', 'true');
    for (const b of [b0, b1]) {
      const id = await b.getAttribute('aria-controls');
      expect(id).toMatch(/^visit-detail-/);
      await expect(page.locator(`#${id}`)).toBeVisible();
    }
    await expect(b0).toHaveText(/Collapse/);
    await b0.click();
    await expect(b0).toHaveAttribute('aria-expanded', 'false');
    await expect(b0).toHaveText(/Details/);
    await expect(row(page, 0)).not.toContainText('Advice given');
    await expect(row(page, 1)).toContainText('Advice given'); // the other stays open
  });

  test('expanded: advice tagged "Patient saw", the prescription, and next steps — in that order, in named regions', async ({ page, api }) => {
    await openVisits(page, api);
    await details(row(page, 0)).click();
    const r = row(page, 0);
    await expect(r.getByRole('region', { name: 'Advice given' })).toContainText('Rest and drink plenty of fluids');
    await expect(r.getByRole('region', { name: 'Advice given' }).locator('.consult-tag--patient')).toHaveText('Patient saw');
    await expect(r.getByRole('region', { name: /^Prescription RX-2026-000123/ })).toBeVisible();
    await expect(r.getByRole('region', { name: 'Next steps given' })).toBeVisible();
    const order = await r.locator('.prec-vx__sec').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
    expect(order).toEqual(['Advice given', 'Prescription RX-2026-000123', 'Next steps given']);
    await expect(r).not.toContainText('Private'); // private notes never travel into this view
  });

  test('the prescription table: columns, plain-language timing, ACTIVE with end date, Completed, Duration not set', async ({ page, api }) => {
    const nodur = signedRx('rx-nodur', { visitId: IDS.vOld, signedDaysAgo: 3, rxNumber: 'RX-NODUR', items: [{ drugName: 'Atenolol', durationDays: null }] });
    await openVisits(page, api, { extraPrescriptions: rxMap(nodur) });
    await details(row(page, 0)).click();
    const t0 = row(page, 0).getByRole('table');
    await expect(t0.getByRole('columnheader')).toHaveText(['Medicine', 'Dose', 'Timing', 'Days', 'Status']);
    await expect(t0.getByRole('row', { name: /Paracetamol 500 mg/ })).toContainText('ACTIVE · ends 4 Nov');
    await expect(t0.getByRole('row', { name: /Paracetamol 500 mg/ })).toContainText('Morning and night');
    await details(row(page, 1)).click();
    await expect(row(page, 1).getByRole('row', { name: /Metformin 500 mg/ })).toContainText('Completed');
    await details(row(page, 2)).click();
    await expect(row(page, 2).getByRole('row', { name: /Atenolol/ })).toContainText('Duration not set');
    await expect(row(page, 2).getByRole('row', { name: /Atenolol/ })).not.toContainText('ACTIVE');
    await expect(row(page, 2).getByRole('row', { name: /Atenolol/ })).not.toContainText('Completed');
  });

  test('next steps are cleaned of pipeline text and show due dates', async ({ page, api }) => {
    await openVisits(page, api, {}, (s) => {
      s.patientVisitsStaff[0].nextSteps.push({ id: 'n3', description: '[AUTO] triage:2a4c01ca | RE-PANEL | Schedule a 90-day re-panel', priority: 'LOW' });
    });
    await details(row(page, 0)).click();
    const steps = row(page, 0).getByRole('region', { name: 'Next steps given' });
    await expect(steps).toContainText('Schedule a 90-day re-panel');
    await expect(steps).not.toContainText('[AUTO]');
    await expect(steps).not.toContainText('triage:');
    await expect(steps).toContainText(/HbA1c, UACR \(due \d{1,2} \w{3}\)/);
  });

  test('a visit with no prescription and no next steps says so, and has no PDF button', async ({ page, api }) => {
    await openVisits(page, api);
    await expect(row(page, 2).getByRole('button', { name: 'Prescription PDF' })).toHaveCount(0);
    await details(row(page, 2)).click();
    await expect(row(page, 2)).toContainText('No signed prescription for this visit.');
    await expect(row(page, 2)).toContainText('No advice recorded.');
    await expect(row(page, 2).getByRole('region', { name: 'Next steps given' })).toHaveCount(0);
  });
});

test.describe('prescription PDF', () => {
  const doctorToken = F.SESSIONS.DOCTOR.token;
  const pdfRe = new RegExp(`^/doctor/prescriptions/${IDS.rxNew}/pdf$`);

  test('requests the doctor PDF endpoint with the Authorization header, once, and opens exactly one tab or one download', async ({ page, api }) => {
    await openVisits(page, api);
    const { popups, downloads } = countOpens(page);
    await row(page, 0).getByRole('button', { name: 'Prescription PDF' }).click();
    const call = await api.waitForCall('GET', pdfRe);
    expect(call.auth).toBe(`Bearer ${doctorToken}`);
    await expect(row(page, 0).getByRole('button', { name: 'Prescription PDF' })).toBeEnabled();
    await page.waitForTimeout(700); // give a late popup / download time to show up
    expect(api.callsTo('GET', pdfRe), 'one request').toHaveLength(1);
    expect(popups() + downloads(), `popups=${popups()} downloads=${downloads()}: a tab OR a download, never both and never twice`).toBe(1);
  });

  test('popups blocked: falls back to ONE download named after the Rx number, and opens no tab', async ({ page, api }) => {
    await page.addInitScript(() => { window.open = () => null; });
    await openVisits(page, api);
    const { popups, downloads } = countOpens(page);
    const dl = page.waitForEvent('download');
    await row(page, 0).getByRole('button', { name: 'Prescription PDF' }).click();
    expect((await dl).suggestedFilename()).toBe('RX-2026-000123.pdf');
    await page.waitForTimeout(500);
    expect(downloads()).toBe(1);
    expect(popups()).toBe(0);
    expect(api.callsTo('GET', pdfRe)).toHaveLength(1);
  });

  test('a double-click while it is opening sends one request (the button is busy and disabled)', async ({ page, api }) => {
    api.override('GET', pdfRe, () => ({ ...PDF, delay: 600 }));
    await openVisits(page, api);
    const btn = row(page, 0).getByRole('button', { name: /Prescription PDF|Opening/ });
    await btn.dblclick();
    await expect(btn).toHaveText('Opening…');
    await expect(btn).toBeDisabled();
    await expect(btn).toHaveText('Prescription PDF');
    expect(api.callsTo('GET', pdfRe)).toHaveLength(1);
  });

  test('the PDF button on one row opens that row’s prescription (not the first)', async ({ page, api }) => {
    await openVisits(page, api);
    await row(page, 1).getByRole('button', { name: 'Prescription PDF' }).click();
    await api.waitForCall('GET', new RegExp(`^/doctor/prescriptions/${IDS.rxMid}/pdf$`));
    expect(api.callsTo('GET', pdfRe)).toHaveLength(0);
  });

  test('a failing PDF says so in a toast, re-enables the button and opens nothing', async ({ page, api }) => {
    api.override('GET', pdfRe, () => ({ status: 500, json: { message: 'pdf down' } }));
    await openVisits(page, api);
    const { popups, downloads } = countOpens(page);
    await row(page, 0).getByRole('button', { name: 'Prescription PDF' }).click();
    await expect(page.getByRole('alert').filter({ hasText: /Couldn.t open the prescription PDF/ })).toBeVisible();
    await expect(row(page, 0).getByRole('button', { name: 'Prescription PDF' })).toBeEnabled();
    await page.waitForTimeout(300);
    expect(popups() + downloads()).toBe(0);
  });

  test('a 403 on the PDF is a message, not a logout', async ({ page, api }) => {
    api.override('GET', pdfRe, () => ({ status: 403, json: { message: 'Forbidden' } }));
    await openVisits(page, api);
    await row(page, 0).getByRole('button', { name: 'Prescription PDF' }).click();
    await expect(page.getByRole('alert').filter({ hasText: /Couldn.t open the prescription PDF/ })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/doctor/patients/${PATIENT}$`));
    expect(await page.evaluate(() => localStorage.getItem('previu_token'))).toBe(doctorToken);
  });
});

test.describe('search', () => {
  const search = (page) => page.getByLabel('Search diagnosis or medicine');

  test('filters by diagnosis (any case, partial, trimmed) and by medicine name', async ({ page, api }) => {
    await openVisits(page, api);
    await search(page).fill('  HYPERTENS ');
    await expect(L.rows(page)).toHaveCount(1);
    await expect(row(page, 0)).toContainText('Hypertension, newly diagnosed');
    await search(page).fill('pantoprazole');
    await expect(L.rows(page)).toHaveCount(1);
    await expect(row(page, 0)).toContainText('Viral fever');
    await search(page).fill('Metformin 500');
    await expect(L.rows(page)).toHaveCount(1);
    await expect(row(page, 0)).toContainText('Type 2 diabetes');
    await search(page).fill('diabetes');
    await expect(L.rows(page)).toHaveCount(1);
  });

  test('matches the whole diagnosis text, not just the headline line', async ({ page, api }) => {
    await openVisits(page, api, {}, (s) => { s.patientVisitsStaff[1].diagnosisText = 'Type 2 diabetes — review\nSecondary finding: retinopathy screening due'; });
    await search(page).fill('retinopathy');
    await expect(L.rows(page)).toHaveCount(1);
    await expect(row(page, 0)).toContainText('Type 2 diabetes');
  });

  test('clearing restores every row; the tab count never changes while filtering', async ({ page, api }) => {
    await openVisits(page, api);
    await search(page).fill('fever');
    await expect(L.rows(page)).toHaveCount(1);
    await expect(L.tab(page, 'Visits')).toContainText(/Visits\s*3$/);
    await search(page).fill('');
    await expect(L.rows(page)).toHaveCount(3);
  });

  test('no match: the query is echoed, "Clear search" restores and empties the box', async ({ page, api }) => {
    await openVisits(page, api);
    await search(page).fill('zzz');
    await expect(L.rows(page)).toHaveCount(0);
    await expect(page.getByText('No visits match “zzz”')).toBeVisible();
    await page.getByRole('button', { name: 'Clear search' }).click();
    await expect(search(page)).toHaveValue('');
    await expect(L.rows(page)).toHaveCount(3);
  });

  test('"No signed visits yet" is not replaced by "No visits match" when there is nothing to search', async ({ page, api }) => {
    await openVisits(page, api, { visits: 'none', prescriptions: 'none' });
    await search(page).fill('x');
    await expect(L.visitsPanel(page)).toContainText('No signed visits yet');
    await expect(L.visitsPanel(page)).not.toContainText('No visits match');
  });
});

test.describe('loading and per-section problems on the Visits tab', () => {
  test('while visits load: skeleton with a label, no empty-state wording', async ({ page, api }) => {
    const hold = holdRoute(api, 'visits', (s) => s.patientVisitsStaff);
    await openRecord(page, api);
    await L.tab(page, 'Visits').click();
    await expect(L.visitsPanel(page).getByLabel('Loading visits')).toBeVisible();
    await expect(L.visitsPanel(page)).not.toContainText('No signed visits yet');
    hold.release();
    await expect(L.rows(page)).toHaveCount(3);
  });

  test('prescriptions failing: rows still show, with a Retry note, and Retry brings the medicines back', async ({ page, api }) => {
    const f = failUntilFixed(api, 'prescriptions');
    await openVisits(page, api);
    await expect(L.rows(page)).toHaveCount(3);
    const note = L.visitsPanel(page).getByRole('alert').filter({ hasText: 'Couldn’t load prescriptions' });
    await expect(note).toBeVisible();
    await expect(L.visitsPanel(page).getByRole('button', { name: 'Prescription PDF' })).toHaveCount(0);
    await expect(L.visitsPanel(page)).not.toContainText('2 medicines');
    f.fix();
    await note.getByRole('button', { name: 'Retry' }).click();
    await expect(note).toHaveCount(0);
    await expect(row(page, 0)).toContainText('2 medicines');
    await expect(row(page, 0).getByRole('button', { name: 'Prescription PDF' })).toBeVisible();
  });

  test('vitals failing: rows still show, with a Retry note; Retry brings the BP chips back', async ({ page, api }) => {
    const f = failUntilFixed(api, 'vitals');
    await openVisits(page, api);
    await expect(L.rows(page)).toHaveCount(3);
    const note = L.visitsPanel(page).getByRole('alert').filter({ hasText: 'Couldn’t load vitals' });
    await expect(note).toBeVisible();
    await expect(row(page, 0)).not.toContainText('BP 150/95');
    f.fix();
    await note.getByRole('button', { name: 'Retry' }).click();
    await expect(row(page, 0)).toContainText('BP 150/95');
  });
});
