import { isDataQualityHold, dataQualityReason, checkResult, heldFor, DATA_QUALITY_PREFIX } from './dataQuality';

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
