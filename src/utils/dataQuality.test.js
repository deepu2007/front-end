import {
  isDataQualityHold, dataQualityReason, checkResult, heldFor, DATA_QUALITY_PREFIX,
  describeDecision, actorLabel, heldValue, buildReleaseRequest, formatDrawDate, reportLabel,
} from './dataQuality';

const REASON = `${DATA_QUALITY_PREFIX} Report held for a navigator: Fasting glucose is reported in a unit we do not recognise.`;

describe('isDataQualityHold', () => {
  test('only a record held with the data-quality tag counts', () => {
    expect(isDataQualityHold({ processingStatus: 'NEEDS_MANUAL_REVIEW', triageFailureReason: REASON })).toBe(true);
    expect(isDataQualityHold({ processingStatus: 'NEEDS_MANUAL_REVIEW', triageFailureReason: 'no marker could be scored' })).toBe(false);
    expect(isDataQualityHold({ processingStatus: 'TRIAGED', triageFailureReason: REASON })).toBe(false);
    expect(isDataQualityHold({ processingStatus: 'NEEDS_MANUAL_REVIEW' })).toBe(false);
    expect(isDataQualityHold(null)).toBe(false);
  });
});

describe('dataQualityReason', () => {
  test('drops the tag and the lead-in', () => {
    expect(dataQualityReason(REASON)).toBe('Fasting glucose is reported in a unit we do not recognise.');
  });
  test('leaves other text alone and tolerates a missing reason', () => {
    expect(dataQualityReason('Creatinine has no unit')).toBe('Creatinine has no unit');
    expect(dataQualityReason(undefined)).toBe('');
  });
});

describe('checkResult', () => {
  test('labels and badge classes for each outcome, and unknown reads as not run', () => {
    expect(checkResult('PASS')).toEqual({ label: 'Passed', cls: 'badge-active' });
    expect(checkResult('CONVERTED')).toEqual({ label: 'Converted', cls: 'badge-confirmed' });
    expect(checkResult('FLAG')).toEqual({ label: 'Flag', cls: 'badge-pending' });
    expect(checkResult('HOLD')).toEqual({ label: 'On hold', cls: 'badge-inactive' });
    expect(checkResult('OVERRIDDEN')).toEqual({ label: 'Overridden', cls: 'badge-purple' });
    expect(checkResult('NOT_RUN')).toEqual({ label: 'Not run', cls: 'badge-unknown' });
    expect(checkResult('SOMETHING_NEW').label).toBe('Not run');
  });
});

describe('heldFor', () => {
  const now = new Date('2026-11-25T12:00:00Z').getTime();
  const ago = (ms) => new Date(now - ms).toISOString();
  test('minutes, hours, and days with hours', () => {
    expect(heldFor(ago(20 * 1000), now)).toBe('just now');
    expect(heldFor(ago(25 * 60 * 1000), now)).toBe('25 min');
    expect(heldFor(ago(2 * 3600 * 1000), now)).toBe('2 h');
    expect(heldFor(ago(27 * 3600 * 1000), now)).toBe('1 d 3 h');
    expect(heldFor(ago(48 * 3600 * 1000), now)).toBe('2 d');
  });
  test('an unknown or future time gives an empty string or just now', () => {
    expect(heldFor(null, now)).toBe('');
    expect(heldFor('not a date', now)).toBe('');
    expect(heldFor(new Date(now + 60000).toISOString(), now)).toBe('just now');
  });
});

describe('decisions in words', () => {
  test('describeDecision and actorLabel', () => {
    expect(describeDecision({ action: 'SET_UNIT', unit: 'mmol/L' })).toBe('unit confirmed as mmol/L');
    expect(describeDecision({ action: 'SET_VALUE', value: '12.1' })).toBe('value corrected to 12.1');
    expect(describeDecision({ action: 'CONFIRM_VALUE' })).toBe('value confirmed as genuine');
    expect(describeDecision(null)).toBe('');
    expect(actorLabel('NAVIGATOR')).toBe('Navigator');
    expect(actorLabel(undefined)).toBe('Staff');
  });

  test('heldValue reads the reading out of the finding', () => {
    expect(heldValue('Haemoglobin 2.1 is outside the possible range (3.0 to 22.0); probable lab error.')).toBe('2.1');
    expect(heldValue('Creatinine has no unit; a navigator must confirm the unit.')).toBeNull();
    expect(heldValue(undefined)).toBeNull();
  });
});

describe('buildReleaseRequest', () => {
  const unitOpt = { markerCode: 'MET.GLU', marker: 'Fasting glucose', units: ['mg/dL', 'mmol/L'] };
  const valueOpt = { markerCode: 'HAE.HB', marker: 'Haemoglobin', units: [], range: '3.0 to 22.0' };
  const reason = 'Lab phoned to confirm the unit';

  test('a unit decision, a confirmation and a correction each become one decision, with the trimmed reason', () => {
    expect(buildReleaseRequest([unitOpt], { 'MET.GLU': { unit: 'mmol/L' } }, `  ${reason}  `)).toEqual({
      ok: true, body: { reason, decisions: [{ markerCode: 'MET.GLU', action: 'SET_UNIT', unit: 'mmol/L' }] },
    });
    expect(buildReleaseRequest([valueOpt], { 'HAE.HB': { mode: 'confirm' } }, reason).body.decisions)
      .toEqual([{ markerCode: 'HAE.HB', action: 'CONFIRM_VALUE' }]);
    expect(buildReleaseRequest([valueOpt], { 'HAE.HB': { mode: 'correct', value: ' 12.1 ' } }, reason).body.decisions)
      .toEqual([{ markerCode: 'HAE.HB', action: 'SET_VALUE', value: '12.1' }]);
  });

  test('every held marker needs a decision', () => {
    expect(buildReleaseRequest([unitOpt, valueOpt], { 'MET.GLU': { unit: 'mg/dL' } }, reason).ok).toBe(false);
    expect(buildReleaseRequest([unitOpt, valueOpt], { 'MET.GLU': { unit: 'mg/dL' }, 'HAE.HB': { mode: 'confirm' } }, reason).body.decisions).toHaveLength(2);
  });

  test('a unit must be one of the offered units, a correction must be a number, and nothing is chosen for the user', () => {
    expect(buildReleaseRequest([unitOpt], {}, reason).ok).toBe(false);
    expect(buildReleaseRequest([unitOpt], { 'MET.GLU': { unit: 'g/L' } }, reason).ok).toBe(false);
    expect(buildReleaseRequest([valueOpt], {}, reason).ok).toBe(false);
    expect(buildReleaseRequest([valueOpt], { 'HAE.HB': { mode: 'correct', value: 'twelve' } }, reason).ok).toBe(false);
    expect(buildReleaseRequest([valueOpt], { 'HAE.HB': { mode: 'correct', value: '' } }, reason).ok).toBe(false);
  });

  test('the reason needs at least 10 characters after trimming, and there must be something to decide', () => {
    expect(buildReleaseRequest([unitOpt], { 'MET.GLU': { unit: 'mg/dL' } }, 'too short').ok).toBe(false);
    expect(buildReleaseRequest([unitOpt], { 'MET.GLU': { unit: 'mg/dL' } }, '          ').ok).toBe(false);
    expect(buildReleaseRequest([], {}, reason).ok).toBe(false);
    expect(buildReleaseRequest(undefined, {}, reason).ok).toBe(false);
  });
});

describe('the report label on the Lab values to check list', () => {
  test('formatDrawDate gives a readable date, and nothing for a missing or bad one', () => {
    expect(formatDrawDate('2026-11-25')).toBe('25 Nov 2026');
    expect(formatDrawDate('2026-11-25T10:00:00Z')).toBe('25 Nov 2026');
    expect(formatDrawDate(null)).toBe('');
    expect(formatDrawDate('not a date')).toBe('');
  });

  test('reportLabel joins the file name and the date, and falls back to Lab report', () => {
    expect(reportLabel({ fileName: 'lab-report.pdf', drawDate: '2026-11-25' })).toBe('lab-report.pdf · 25 Nov 2026');
    expect(reportLabel({ fileName: 'lab-report.pdf' })).toBe('lab-report.pdf');
    expect(reportLabel({ drawDate: '2026-11-25' })).toBe('25 Nov 2026');
    expect(reportLabel({})).toBe('Lab report');
    expect(reportLabel(null)).toBe('Lab report');
  });
});
