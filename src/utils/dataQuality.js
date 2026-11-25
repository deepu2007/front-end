// Pure helpers for the lab data-quality gate screens (audit F-15): the Reports on hold card, the Data quality tab and the held
// record's dialog. The gate stores a hold as a health record in NEEDS_MANUAL_REVIEW whose reason starts with [DATA QUALITY].

export const DATA_QUALITY_PREFIX = '[DATA QUALITY]';
const LEAD_IN = 'Report held for a navigator:';

/** True for a record the data-quality gate is holding (not any other reason a record needs review). */
export function isDataQualityHold(record) {
  return record?.processingStatus === 'NEEDS_MANUAL_REVIEW'
    && typeof record?.triageFailureReason === 'string'
    && record.triageFailureReason.startsWith(DATA_QUALITY_PREFIX);
}

/** The stored reason without the tag and the fixed lead-in, so staff read only what is wrong. */
export function dataQualityReason(raw) {
  let r = typeof raw === 'string' ? raw : '';
  if (r.startsWith(DATA_QUALITY_PREFIX)) r = r.slice(DATA_QUALITY_PREFIX.length).trim();
  if (r.startsWith(LEAD_IN)) r = r.slice(LEAD_IN.length).trim();
  return r;
}

const RESULTS = {
  PASS:      { label: 'Passed',    cls: 'badge-active' },
  CONVERTED: { label: 'Converted', cls: 'badge-confirmed' },
  FLAG:      { label: 'Flag',      cls: 'badge-pending' },
  HOLD:      { label: 'On hold',   cls: 'badge-inactive' },
  NOT_RUN:   { label: 'Not run',   cls: 'badge-unknown' },
};

/** Label and shared badge class for a check outcome; an unknown outcome reads as not run. */
export function checkResult(outcome) {
  return RESULTS[outcome] || RESULTS.NOT_RUN;
}

/** How long a report has been held: "just now", "5 h", "1 d 3 h". Returns '' when the time is unknown. */
export function heldFor(heldSince, now = Date.now()) {
  const t = heldSince ? new Date(heldSince).getTime() : NaN;
  if (Number.isNaN(t)) return '';
  const mins = Math.max(0, Math.floor((now - t) / 60000));
  if (mins < 60) return mins < 1 ? 'just now' : `${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h`;
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  return rest ? `${days} d ${rest} h` : `${days} d`;
}
