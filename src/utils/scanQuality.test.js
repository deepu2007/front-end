import { CHOICES, buildResolutions, decisionError, openCount, choiceFor, saveState, uncheckedLabel, columnDatesState, columnLabel, latestColumnIndex, gridRowFor, cellView, withTypedDates, newRowError, toNewRow, placedPagesOf, EMPTY_DRAFT, approvedStatusLabel, CULTURE_RESULTS, isCultureName, cultureDraft, numericDraft, summaryRows } from './scanQuality';

const diff = (id, kind, status = 'OPEN') => ({ id, kind, status });

describe('choices per kind of difference', () => {
  it('only offers what the server accepts', () => {
    expect(CHOICES.VALUE_MISMATCH.map((c) => c.action)).toEqual(['ACCEPT_OCR', 'ACCEPT_CLAUDE', 'MANUAL']);
    expect(CHOICES.ONLY_IN_OCR.map((c) => c.action)).toEqual(['ACCEPT_OCR', 'MANUAL', 'DISCARD']);
    expect(CHOICES.ONLY_IN_CLAUDE.map((c) => c.action)).toEqual(['ACCEPT_CLAUDE', 'DISCARD']);
  });

  it('marks value and note requirements the way the server enforces them', () => {
    expect(choiceFor('VALUE_MISMATCH', 'MANUAL')).toMatchObject({ needsValue: true, needsNote: true });
    expect(choiceFor('ONLY_IN_CLAUDE', 'DISCARD')).toMatchObject({ needsNote: true });
    expect(choiceFor('VALUE_MISMATCH', 'ACCEPT_OCR').needsNote).toBeUndefined();
  });
});

describe('decisionError', () => {
  it('is quiet until something is chosen', () => {
    expect(decisionError('VALUE_MISMATCH', undefined)).toBeNull();
    expect(decisionError('VALUE_MISMATCH', {})).toBeNull();
  });

  it('accepting a reading needs nothing else', () => {
    expect(decisionError('VALUE_MISMATCH', { action: 'ACCEPT_CLAUDE' })).toBeNull();
  });

  it('a typed number must be plain digits and carry a note', () => {
    expect(decisionError('VALUE_MISMATCH', { action: 'MANUAL', value: '13.5 mg', note: 'x' })).toMatch(/digits/);
    expect(decisionError('VALUE_MISMATCH', { action: 'MANUAL', value: '13.5', note: ' ' })).toMatch(/note/);
    expect(decisionError('VALUE_MISMATCH', { action: 'MANUAL', value: '13.5', note: 'read the paper copy' })).toBeNull();
    expect(decisionError('VALUE_MISMATCH', { action: 'MANUAL', value: '<0.5', note: 'x' })).toBeNull();
  });

  it('discarding needs a note', () => {
    expect(decisionError('ONLY_IN_OCR', { action: 'DISCARD' })).toMatch(/note/);
  });

  it('refuses a choice that does not exist for that kind', () => {
    expect(decisionError('ONLY_IN_CLAUDE', { action: 'ACCEPT_OCR' })).toMatch(/does not apply/);
  });
});

describe('buildResolutions', () => {
  const diffs = [diff('a', 'VALUE_MISMATCH'), diff('b', 'ONLY_IN_CLAUDE'), diff('c', 'VALUE_MISMATCH'), diff('d', 'VALUE_MISMATCH', 'RESOLVED')];

  it('sends only decided, valid, still-open items', () => {
    const body = buildResolutions(diffs, {
      a: { action: 'MANUAL', value: ' 13.7 ', note: ' paper copy ' },
      b: { action: 'DISCARD' },                    // invalid: no note
      d: { action: 'ACCEPT_OCR' },                 // already resolved
    });
    expect(body).toEqual([{ discrepancyId: 'a', action: 'MANUAL', value: '13.7', note: 'paper copy' }]);
  });

  it('does not send a value for a plain accept, and drops an empty note', () => {
    expect(buildResolutions(diffs, { c: { action: 'ACCEPT_CLAUDE', value: 'stale', note: '  ' } }))
      .toEqual([{ discrepancyId: 'c', action: 'ACCEPT_CLAUDE' }]);
  });

  it('counts what is still open', () => {
    expect(openCount(diffs)).toBe(3);
  });
});

describe('saveState', () => {
  const diffs = [diff('a', 'VALUE_MISMATCH')];

  it('with no differences, saving is the confirmation of the agreed rows and needs the attestation', () => {
    expect(saveState([], {}, { agreedConfirmed: false, attest: false }).canSave).toBe(false);
    expect(saveState([], {}, { agreedConfirmed: false, attest: true })).toMatchObject({ canSave: true, confirmNow: true });
  });

  it('once confirmed, saving needs a decision again', () => {
    expect(saveState(diffs, {}, { agreedConfirmed: true, attest: true }).canSave).toBe(false);
    expect(saveState(diffs, { a: { action: 'ACCEPT_OCR' } }, { agreedConfirmed: true, attest: false }).canSave).toBe(true);
  });

  it('a half-filled decision blocks saving even when the attestation is ticked', () => {
    const s = saveState(diffs, { a: { action: 'MANUAL', value: '', note: '' } }, { agreedConfirmed: false, attest: true });
    expect(s.invalid).toBe(true);
    expect(s.canSave).toBe(false);
  });
});

describe('uncheckedLabel', () => {
  it('names the pages a navigator must review in the original', () => {
    expect(uncheckedLabel([])).toBe('');
    expect(uncheckedLabel(undefined)).toBe('');
    expect(uncheckedLabel([{ page: 2 }])).toBe('page 2');
    expect(uncheckedLabel([{ page: 3 }, { page: 2 }])).toBe('pages 2 and 3');
    expect(uncheckedLabel([{ page: 5 }, { page: 2 }, { page: 3 }])).toBe('pages 2, 3 and 5');
  });
});

describe('trend report (one result column per draw date)', () => {
  const columns = [{ index: 0, label: '13/Oct/2026', date: '2026-10-13' }, { index: 1, label: '11/Oct/26', date: null }];
  const today = new Date(2026, 9, 14);

  it('an ordinary report needs no dates', () => {
    expect(columnDatesState([], {})).toMatchObject({ needed: false, valid: true });
    expect(columnDatesState([{ index: 0 }], {})).toMatchObject({ needed: false });
  });

  it('every column needs a real, past, distinct date', () => {
    expect(columnDatesState(columns, { 0: '2026-10-13', 1: '' }, today).valid).toBe(false);
    expect(columnDatesState(columns, { 0: '2026-10-13', 1: '2026-02-31' }, today).valid).toBe(false);
    expect(columnDatesState(columns, { 0: '2026-10-13', 1: '2030-01-01' }, today).valid).toBe(false);
    expect(columnDatesState(columns, { 0: '2026-10-13', 1: '2026-10-13' }, today).error).toMatch(/same date/);
    expect(columnDatesState(columns, { 0: '2026-10-13', 1: '2026-10-11' }, today))
      .toMatchObject({ valid: true, payload: [{ index: 0, date: '2026-10-13' }, { index: 1, date: '2026-10-11' }] });
  });

  it('saving confirms the dates only once they are valid and attested, and sends them with the request', () => {
    const base = { agreedConfirmed: true, attest: false, columns, columnsConfirmed: false };
    expect(saveState([], {}, { ...base, columnDates: { 0: '2026-10-13', 1: '2026-10-11' }, attestDates: false }).canSave).toBe(false);
    const ok = saveState([], {}, { ...base, columnDates: { 0: '2026-10-13', 1: '2026-10-11' }, attestDates: true });
    expect(ok).toMatchObject({ canSave: true, confirmDatesNow: true, columnDates: [{ index: 0, date: '2026-10-13' }, { index: 1, date: '2026-10-11' }] });
    const bad = saveState([], {}, { ...base, columnDates: { 0: '2026-10-13', 1: '' }, attestDates: true });
    expect(bad).toMatchObject({ canSave: false, invalid: true, columnDates: null });
  });

  it('dates already confirmed are not sent again', () => {
    const s = saveState(diffsFor(), { a: { action: 'ACCEPT_OCR' } }, { agreedConfirmed: true, attest: false, columns, columnsConfirmed: true, columnDates: {}, attestDates: true });
    expect(s.columnDates).toBeNull();
    expect(s.canSave).toBe(true);
  });

  it('names a column by its date, else as printed, else by position', () => {
    expect(columnLabel(columns, 0)).toMatch(/13 Oct 2026/);
    expect(columnLabel(columns, 1)).toBe('11/Oct/26');
    expect(columnLabel([{ index: 2, label: '', date: null }], 2)).toBe('Column 3');
  });
});

describe('pages with no dates of their own', () => {
  const columns = [{ index: 0, label: '', date: null }, { index: 1, label: '', date: null }];
  const base = { agreedConfirmed: true, attest: false, columns, columnsConfirmed: false, columnDates: { 0: '2026-10-09', 1: '2026-10-13' }, attestDates: true };

  it('must be assigned to a draw before the dates can be confirmed, and the choice is sent', () => {
    expect(saveState([], {}, { ...base, undatedPages: [2], undatedColumn: null })).toMatchObject({ canSave: false, invalid: true, columnDates: null });
    expect(saveState([], {}, { ...base, undatedPages: [2], undatedColumn: 9 }).canSave).toBe(false);
    expect(saveState([], {}, { ...base, undatedPages: [2], undatedColumn: 1 })).toMatchObject({ canSave: true, undatedColumn: 1 });
  });

  it('a report with no undated pages sends no choice', () => {
    expect(saveState([], {}, { ...base, undatedPages: [], undatedColumn: null })).toMatchObject({ canSave: true, undatedColumn: null });
  });

  it('suggests the most recent draw, whichever side it is on', () => {
    expect(latestColumnIndex(columns, { 0: '2026-10-09', 1: '2026-10-13' })).toBe(1);
    expect(latestColumnIndex(columns, { 0: '2026-10-13', 1: '2026-10-09' })).toBe(0);
    expect(latestColumnIndex(columns, { 0: '', 1: '' })).toBeNull();
  });
});

function diffsFor() { return [{ id: 'a', kind: 'VALUE_MISMATCH', status: 'OPEN' }]; }

describe('per-marker grid of a trend report', () => {
  const grid = [
    { page: 1, name: 'Haemoglobin', cells: [{ col: 0, state: 'AGREED', text: '9.1', ai: '9.1' }, { col: 1, state: 'MISMATCH', text: '7.6', ai: '1.6', differenceId: 'd1' }] },
    { page: 1, name: 'MCV', cells: [{ col: 0, state: 'AGREED', text: '85.7', ai: '85.7' }] },
  ];

  it('finds the marker row a difference belongs to', () => {
    expect(gridRowFor(grid, 'd1').name).toBe('Haemoglobin');
    expect(gridRowFor(grid, 'nope')).toBeNull();
    expect(gridRowFor(undefined, 'd1')).toBeNull();
  });

  it('shows agreed cells plainly, open differences as both readings, settled ones as the decision', () => {
    expect(cellView(grid[0].cells[0])).toMatchObject({ kind: 'agreed', text: '9.1' });
    expect(cellView(grid[0].cells[1])).toMatchObject({ kind: 'open', text: '7.6', ai: '1.6' });
    expect(cellView({ ...grid[0].cells[1], settled: '7.6' })).toMatchObject({ kind: 'settled', settled: '7.6' });
    expect(cellView({ col: 2, state: 'ONLY_AI', text: null, ai: '7.6', differenceId: 'd2' })).toMatchObject({ kind: 'open', text: '—', ai: '7.6' });
    expect(cellView(undefined).kind).toBe('none');
  });

  it('headers follow the dates being typed until they are confirmed', () => {
    const cols = [{ index: 0, label: 'a', date: null }, { index: 1, label: 'b', date: '2026-10-11' }];
    expect(withTypedDates(cols, { 0: '2026-10-13' }, false).map((c) => c.date)).toEqual(['2026-10-13', '2026-10-11']);
    expect(withTypedDates(cols, { 0: '2026-10-13' }, true).map((c) => c.date)).toEqual([null, '2026-10-11']);
  });
});

describe('adding a result the readers missed', () => {
  const ok = { ...EMPTY_DRAFT, page: '2', col: '0', name: 'SGOT (AST)', value: '38', unit: 'U/L', lo: '', hi: '35', note: 'page 2, printed < 35' };

  it('mirrors what the server accepts', () => {
    expect(newRowError({ ...ok, lo: '0' }, 5, [])).toBeNull();
    expect(newRowError({ ...ok, lo: '', hi: '' }, 5, [])).toBeNull();                       // no range at all is fine
    expect(newRowError({ ...ok, page: '9', lo: '0' }, 5, [])).toMatch(/page between 1 and 5/);
    expect(newRowError({ ...ok, page: '', lo: '0' }, 5, [])).toMatch(/page/);
    expect(newRowError({ ...ok, lo: '0', col: '3' }, 5, [{ index: 0 }, { index: 1 }])).toMatch(/which draw/);
    expect(newRowError({ ...ok, lo: '0', name: '  ' }, 5, [])).toMatch(/marker name/);
    expect(newRowError({ ...ok, lo: '0', value: 'thirty' }, 5, [])).toMatch(/digits/);
    expect(newRowError({ ...ok, lo: '0', unit: 'x'.repeat(21) }, 5, [])).toMatch(/unit/);
    expect(newRowError({ ...ok, lo: '' }, 5, [])).toMatch(/both ends/);                      // half a range
    expect(newRowError({ ...ok, lo: '50', hi: '10' }, 5, [])).toMatch(/wrong way round/);
    expect(newRowError({ ...ok, lo: '0', note: ' ' }, 5, [])).toMatch(/note/);
  });

  it('builds the request body with numbers as numbers and an empty range as null', () => {
    expect(toNewRow({ ...ok, lo: '0' })).toEqual({ page: 2, col: 0, name: 'SGOT (AST)', value: '38', unit: 'U/L', lo: 0, hi: 35, note: 'page 2, printed < 35' });
    expect(toNewRow({ ...ok, lo: '', hi: '' })).toMatchObject({ lo: null, hi: null });
  });

  it('saving is possible with only an added or removed result, and sends them', () => {
    const base = { agreedConfirmed: true, attest: false };
    expect(saveState([], {}, base).canSave).toBe(false);
    expect(saveState([], {}, { ...base, pendingAdds: [{ ...ok, lo: '0' }] })).toMatchObject({ canSave: true, addRows: [expect.objectContaining({ name: 'SGOT (AST)' })] });
    expect(saveState([], {}, { ...base, removedAddedIds: ['a1'] })).toMatchObject({ canSave: true, removeAddedRows: ['a1'] });
    expect(saveState([], {}, base)).toMatchObject({ addRows: null, removeAddedRows: null });
  });

  it('pages with text but no results must be placed in a draw, like pages with no dates', () => {
    const columns = [{ index: 0 }, { index: 1 }];
    const base = { agreedConfirmed: true, attest: false, columns, columnsConfirmed: false, columnDates: { 0: '2026-10-13', 1: '2026-10-11' }, attestDates: true, textPages: [2, 3] };
    expect(placedPagesOf([4], [2, 3, 4])).toEqual([2, 3, 4]);
    expect(saveState([], {}, { ...base, undatedColumn: null })).toMatchObject({ canSave: false, invalid: true });
    expect(saveState([], {}, { ...base, undatedColumn: 1 })).toMatchObject({ canSave: true, undatedColumn: 1 });
  });
});

describe('approved checks', () => {
  it('says whether the report has been produced yet', () => {
    expect(approvedStatusLabel('TRIAGED')).toEqual({ text: 'Triaged', tone: 'ok' });
    expect(approvedStatusLabel('EXTRACTED')).toEqual({ text: 'Triage pending', tone: 'wait' });
    expect(approvedStatusLabel('EXTRACTING')).toEqual({ text: 'Triage pending', tone: 'wait' });
    expect(approvedStatusLabel('FAILED').tone).toBe('bad');
    expect(approvedStatusLabel(undefined)).toEqual({ text: '—', tone: 'wait' });
  });
});

describe('a culture result is confirmed in words', () => {
  it('offers the same four results the server accepts', () => {
    expect(CULTURE_RESULTS).toEqual(['No growth', 'No growth (preliminary)', 'Growth', 'Mixed growth']);
    expect(isCultureName('Blood - Culture & Sensitivity')).toBe(true);
    expect(isCultureName('SGOT (AST)')).toBe(false);
  });

  it('builds a draft from the page the navigator confirmed, and it is valid as it stands', () => {
    const d = cultureDraft(3, 'Urine Culture', 'No growth');
    expect(d).toMatchObject({ page: '3', name: 'Urine Culture', value: 'No growth', unit: '', lo: '', hi: '' });
    expect(newRowError(d, 6)).toBeNull();
  });

  it('refuses free text, a number, a unit or a range on a culture', () => {
    const base = cultureDraft(2, 'Blood Culture', 'No growth (preliminary)');
    expect(newRowError(base, 6)).toBeNull();
    expect(newRowError({ ...base, value: 'Sterile after 2 days' }, 6)).toMatch(/Choose the culture result/);
    expect(newRowError({ ...base, value: '38' }, 6)).toMatch(/Choose the culture result/);
    expect(newRowError({ ...base, unit: 'cfu' }, 6)).toMatch(/no unit or reference range/);
    expect(newRowError({ ...base, lo: '1', hi: '2' }, 6)).toMatch(/no unit or reference range/);
  });

  it('still asks for a number on any other marker', () => {
    expect(newRowError({ ...EMPTY_DRAFT, page: '1', name: 'AST', value: 'thirty', note: 'n' }, 6)).toMatch(/digits/);
  });
});

describe('a numeric page suggestion (procalcitonin) is confirmed as a plain result', () => {
  it('builds a valid draft with the value and unit from the page', () => {
    const d = numericDraft(6, 'Procalcitonin', '0.16', 'ng/mL');
    expect(d).toMatchObject({ page: '6', name: 'Procalcitonin', value: '0.16', unit: 'ng/mL', lo: '', hi: '' });
    expect(newRowError(d, 6)).toBeNull();
    expect(toNewRow(d)).toMatchObject({ page: 6, name: 'Procalcitonin', value: '0.16', unit: 'ng/mL', lo: null, hi: null });
  });
});

describe('the lines shown for a text page the readers could not turn into rows', () => {
  it('lays a blood culture out as heading, test name, labelled pairs, a status and an indented result', () => {
    const rows = summaryRows(['Microbiology', 'Blood - Culture & Sensitivity', 'Method : BacT Alert Culture/ID & Sensitivity by Vitek 2',
      'Source 1 : Left hand', 'Preliminary', 'Left Hand  Sterile after 2 days of aerobic incubation at 37 degree C.']);
    expect(rows.map((r) => r.kind)).toEqual(['section', 'name', 'pair', 'pair', 'status', 'result']);
    expect(rows[2]).toEqual({ kind: 'pair', label: 'Method', value: 'BacT Alert Culture/ID & Sensitivity by Vitek 2' });
    expect(rows[5]).toEqual({ kind: 'result', label: 'Left Hand', value: 'Sterile after 2 days of aerobic incubation at 37 degree C.' });
  });

  it('lays procalcitonin out as heading, test name and a result line', () => {
    const rows = summaryRows(['Immunoassay', 'Procalcitonin', 'Procalcitonin Level  0.16  ng/ml']);
    expect(rows.map((r) => r.kind)).toEqual(['section', 'name', 'result']);
    expect(rows[2].value).toBe('0.16  ng/ml');
  });

  it('copes with nothing', () => {
    expect(summaryRows()).toEqual([]);
    expect(summaryRows(['', '  '])).toEqual([]);
  });
});
