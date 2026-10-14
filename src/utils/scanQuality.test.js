import { CHOICES, buildResolutions, decisionError, openCount, choiceFor, saveState, uncheckedLabel } from './scanQuality';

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
