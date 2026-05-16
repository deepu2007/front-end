// src/utils/triageUtils.js
//
// Shared action plan utilities — pure functions, no React imports.
// Used by:
//   useAutoTriage.js      → build + serialise action plan before POST (Step 5)
//   TriageReportModal.js  → render Action Plan tab (Tab 06)
//   buildPrintHtml()      → PDF export action plan section
//
// CLINICAL: Priority classification follows Previu Clinical Architecture v5.7
// Intervention Prioritization Engine (Section A2c).
// Max 3 simultaneous P1 interventions (high-friction) per v5.7 rule.
//
// Action item shape — matches existing TriageReportModal ActionPlanTab:
//   { id, priority, category, title, body, window, tags }

// ─────────────────────────────────────────────────────────────────────────────
// buildActionPlan
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Builds the structured action plan from a triage result.
 * Mirrors the existing inline logic in ActionPlanTab so behaviour is identical.
 *
 * @param {object} triage   - triageResult object (TriageResultDTO.Response)
 * @param {string[]} missing - deduplicated missing markers list
 * @returns {ActionItem[]}
 */
export function buildActionPlan(triage, missing = []) {
  if (!triage) return [];

  const actions = [];

  // P1: Acute alert — always first if present
  if (triage.hasAcuteAlert) {
    actions.push({
      id: 'acute',
      priority: 'P1',
      category: 'Urgent',
      title: 'Immediate clinical review required',
      body: triage.acuteAlertDetail || 'Acute markers detected.',
      window: 'Today',
      tags: ['Urgent'],
    });
  }

  // P1 or P2: Clinical recommendation from Claude
  if (triage.claudeRecommendation) {
    actions.push({
      id: 'rec',
      priority: triage.hasAcuteAlert ? 'P2' : 'P1',
      category: 'Recommendation',
      title: 'Follow clinical recommendation',
      body: triage.claudeRecommendation,
      window: 'This week',
      tags: ['Clinical'],
    });
  }

  // P2: Missing markers
  if (missing.length > 0) {
    actions.push({
      id: 'miss',
      priority: 'P2',
      category: 'Diagnostics',
      title: 'Order missing markers',
      body: `The following markers were absent: ${missing.join(', ')}. A full panel improves scoring accuracy.`,
      window: 'Next visit',
      tags: ['Lab Panel'],
    });
  }

  // P3: Always present — 90-day re-panel
  actions.push({
    id: 'follow',
    priority: 'P3',
    category: 'Monitoring',
    title: 'Schedule 90-day re-panel',
    body: 'Re-test to track response to interventions and compute trajectory across draws.',
    window: '90 days',
    tags: ['Follow-up'],
  });

  // v5.7 rule: cap P1 items at 3
  const p1 = actions.filter(a => a.priority === 'P1').slice(0, 3);
  const rest = actions.filter(a => a.priority !== 'P1');
  return [...p1, ...rest];
}

// ─────────────────────────────────────────────────────────────────────────────
// Serialise / deserialise
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Serialises an action plan array to a JSON string for backend storage.
 * Returns null for empty arrays so the DB column stays clean (not '[]').
 */
export function serializeActionPlan(actionPlan) {
  if (!Array.isArray(actionPlan) || actionPlan.length === 0) return null;
  return JSON.stringify(actionPlan);
}

/**
 * Deserialises stored action plan JSON string back to ActionItem[].
 * Safe for null / malformed input — returns [] on any error.
 */
export function deserializeActionPlan(actionPlanJson) {
  if (!actionPlanJson) return [];
  try {
    const parsed = JSON.parse(actionPlanJson);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Parses stored checkbox state JSON string.
 * Returns {} on null / malformed input.
 *
 * Format: { "acute": { checked: true, checkedAt: ISO, checkedBy: uuid }, ... }
 */
export function deserializeCheckedState(actionPlanCheckedJson) {
  if (!actionPlanCheckedJson) return {};
  try {
    return JSON.parse(actionPlanCheckedJson);
  } catch {
    return {};
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Checkbox state helpers
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Returns a new (immutable) checkbox state after toggling one item.
 *
 * @param {object} currentState  - Existing state map
 * @param {string} itemId        - Action item id (e.g. "acute", "rec", "follow")
 * @param {boolean} checked      - New checked value
 * @param {string} navigatorId   - UUID of the currently-logged-in navigator
 */
export function toggleCheckedState(currentState, itemId, checked, navigatorId) {
  return {
    ...currentState,
    [itemId]: {
      checked,
      checkedAt: checked ? new Date().toISOString() : null,
      checkedBy: checked ? (navigatorId || null) : null,
    },
  };
}

/**
 * Groups action items by priority for rendering.
 */
export function groupByPriority(items) {
  return {
    P1: items.filter(i => i.priority === 'P1'),
    P2: items.filter(i => i.priority === 'P2'),
    P3: items.filter(i => i.priority === 'P3'),
  };
}
