// Pure helpers for the navigator quality-check screen (ScanQualityPage). Kept apart from the component so the rules that decide what a
// navigator may choose, and what is sent, are testable without rendering.

export const KIND_LABEL = {
  VALUE_MISMATCH: 'The two readings give different numbers',
  ONLY_IN_OCR: 'Only the text reader found this row',
  ONLY_IN_CLAUDE: 'Only the second reader found this row',
};

// The choices offered for each kind of difference, in the order shown. `needsValue` / `needsNote` mirror the server's validation
// (ScanQualityService.validate) so the screen never offers a submit the server would refuse.
export const CHOICES = {
  VALUE_MISMATCH: [
    { action: 'ACCEPT_OCR', label: 'Use the text reader’s number' },
    { action: 'ACCEPT_CLAUDE', label: 'Use the second reader’s number' },
    { action: 'MANUAL', label: 'Enter the number from the report', needsValue: true, needsNote: true },
  ],
  ONLY_IN_OCR: [
    { action: 'ACCEPT_OCR', label: 'Yes, this row is on the report' },
    { action: 'MANUAL', label: 'It is on the report, but the number is wrong', needsValue: true, needsNote: true },
    { action: 'DISCARD', label: 'No, this is not a result row', needsNote: true },
  ],
  ONLY_IN_CLAUDE: [
    { action: 'ACCEPT_CLAUDE', label: 'Yes, add this row' },
    { action: 'DISCARD', label: 'No, ignore it', needsNote: true },
  ],
};

const PLAIN_NUMBER = /^[<>]?\d{1,9}(?:\.\d{1,6})?$/;

export const choiceFor = (kind, action) => (CHOICES[kind] || []).find((c) => c.action === action);

/** The problem with one pending decision, or null when it can be sent. */
export function decisionError(kind, decision) {
  if (!decision || !decision.action) return null;           // nothing chosen yet: not an error, just not sent
  const choice = choiceFor(kind, decision.action);
  if (!choice) return 'That choice does not apply here.';
  if (choice.needsValue && !PLAIN_NUMBER.test(String(decision.value ?? '').trim())) return 'Enter the number as digits, for example 13.5';
  if (choice.needsNote && !String(decision.note ?? '').trim()) return 'Add a short note saying why.';
  return null;
}

/** The request body for the decisions made so far; undecided or still-invalid items are left out. */
export function buildResolutions(differences, decisions) {
  return differences
    .filter((d) => d.status === 'OPEN' && decisions[d.id]?.action && !decisionError(d.kind, decisions[d.id]))
    .map((d) => {
      const x = decisions[d.id];
      return {
        discrepancyId: d.id,
        action: x.action,
        ...(x.action === 'MANUAL' ? { value: String(x.value).trim() } : {}),
        ...(x.note && String(x.note).trim() ? { note: String(x.note).trim() } : {}),
      };
    });
}

export const openCount = (differences) => differences.filter((d) => d.status === 'OPEN').length;

export const ACTION_LABEL = {
  ACCEPT_OCR: 'Used the text reader’s reading',
  ACCEPT_CLAUDE: 'Used the second reader’s reading',
  MANUAL: 'Entered from the report',
  DISCARD: 'Not a result row',
};

/**
 * What the Save button may do. A report is released only when every difference is settled AND the agreed rows are confirmed, so the
 * button is live when there is at least one valid decision to send, or the agreed rows are being confirmed now. Any half-filled
 * decision blocks it: nothing is sent that the navigator has not finished.
 */
export function saveState(differences, decisions, { agreedConfirmed, attest }) {
  const resolutions = buildResolutions(differences, decisions);
  const invalid = differences.some((d) => d.status === 'OPEN' && decisions[d.id]?.action && decisionError(d.kind, decisions[d.id]));
  const confirmNow = !agreedConfirmed && !!attest;
  return { resolutions, confirmNow, invalid, canSave: !invalid && (resolutions.length > 0 || confirmNow) };
}

/** "page 2" / "pages 2 and 3" / "pages 2, 3 and 5" for the pages that were not cross-checked automatically; '' when there are none. */
export function uncheckedLabel(pages) {
  const n = (Array.isArray(pages) ? pages : []).map((p) => p.page).sort((a, b) => a - b);
  if (n.length === 0) return '';
  if (n.length === 1) return `page ${n[0]}`;
  return `pages ${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
}
