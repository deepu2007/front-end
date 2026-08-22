// src/constants/chatToolLabels.js
// Labels for the tool status pills in patient chat.
//
// One copy, imported by both the hook that creates the pills (useChat.js) and
// the component that renders them (MessageBubble.jsx). They each used to carry
// their own copy of this map, which is how a pill could be created for a tool
// the renderer had no label for — and why "Getting your panel details…" kept
// running after the panels had already been shown: only one of the two copies
// knew about the states.
//
// `label` is the running state (present continuous, the assistant is doing it
// now). `doneLabel` is what the same pill reads once the tool has returned —
// past tense, because a finished step that still says "Getting your panel
// details…" reads as a request that never completed.

export const TOOL_LABELS = {
  book_appointment:       { emoji: '📅', label: 'Checking available slots…',       doneLabel: 'Slots checked' },
  order_lab_test:         { emoji: '🏠', label: 'Arranging your home collection…', doneLabel: 'Home collection details ready' },
  update_profile:         { emoji: '✓',  label: 'Saving your details…',            doneLabel: 'Details saved' },
  show_marker_trend:      { emoji: '📊', label: 'Pulling up your test history…',   doneLabel: 'Test history ready' },
  get_panel_pricing:      { emoji: '💡', label: 'Getting your panel details…',     doneLabel: 'Panel details ready' },
  download_triage_report: { emoji: '📄', label: 'Preparing your report…',          doneLabel: 'Report ready' },
};

export default TOOL_LABELS;
