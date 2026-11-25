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
  OVERRIDDEN: { label: 'Overridden', cls: 'badge-purple' },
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

export const MIN_REASON_LENGTH = 10;

/** What a recorded decision says, in words: "unit confirmed as mmol/L", "value corrected to 12.1", "value confirmed as genuine". */
export function describeDecision(o) {
  switch (o?.action) {
    case 'SET_UNIT': return `unit confirmed as ${o.unit}`;
    case 'SET_VALUE': return `value corrected to ${o.value}`;
    case 'CONFIRM_VALUE': return 'value confirmed as genuine';
    default: return '';
  }
}

/** A role word for the Decisions list: NAVIGATOR becomes Navigator. */
export function actorLabel(actorType) {
  const t = String(actorType || '').toLowerCase();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : 'Staff';
}

/**
 * The reading that is on hold, from the finding's detail ("Haemoglobin 2.1 is outside the possible range ..."), so the form can show
 * it next to the range. Null when the detail has no number.
 */
export function heldValue(detail) {
  const m = /\s(-?\d+(?:\.\d+)?) is outside the possible range/.exec(String(detail || ''));
  return m ? m[1] : null;
}

/**
 * Turns the form into the release request, or says what is missing. {@code options} are the report's releaseOptions (one per held
 * marker); {@code choices} maps markerCode to { unit } for a unit hold or { mode: 'confirm' | 'correct', value } for a value hold.
 * Every held marker needs a decision and the reason needs at least {@link MIN_REASON_LENGTH} characters.
 *
 * @returns {{ok: boolean, body: object|null}}
 */
export function buildReleaseRequest(options, choices, reason) {
  const text = String(reason || '').trim();
  if (!Array.isArray(options) || options.length === 0 || text.length < MIN_REASON_LENGTH) return { ok: false, body: null };
  const decisions = [];
  for (const o of options) {
    const c = (choices || {})[o.markerCode] || {};
    if (Array.isArray(o.units) && o.units.length > 0) {
      if (!c.unit || !o.units.includes(c.unit)) return { ok: false, body: null };
      decisions.push({ markerCode: o.markerCode, action: 'SET_UNIT', unit: c.unit });
    } else if (c.mode === 'confirm') {
      decisions.push({ markerCode: o.markerCode, action: 'CONFIRM_VALUE' });
    } else if (c.mode === 'correct') {
      const v = String(c.value ?? '').trim();
      if (!/^-?\d+(?:\.\d+)?$/.test(v)) return { ok: false, body: null };
      decisions.push({ markerCode: o.markerCode, action: 'SET_VALUE', value: v });
    } else {
      return { ok: false, body: null };
    }
  }
  return { ok: true, body: { reason: text, decisions } };
}

/** A draw date as "25 Nov 2026", or '' when there is none. */
export function formatDrawDate(iso) {
  const d = iso ? new Date(`${String(iso).slice(0, 10)}T00:00:00`) : null;
  return d && !Number.isNaN(d.getTime())
    ? d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    : '';
}

/** The report cell of the Lab values to check list: "lab-report.pdf · 25 Nov 2026". */
export function reportLabel(hold) {
  return [hold?.fileName, formatDrawDate(hold?.drawDate)].filter(Boolean).join(' · ') || 'Lab report';
}
