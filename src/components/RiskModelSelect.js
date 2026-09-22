// src/components/RiskModelSelect.js
//
// Both Claude and the Deterministic engine (Model 3) ALWAYS run on every
// triage — activeModels never controlled whether a model executed, only
// which one's verdict becomes consensus_risk_level/score (the live risk of
// record). So there is nothing to pick there: activeModels is always sent
// as BOTH, and the only real choice is escalationModel — which of the two
// already-computed verdicts wins. Mirrors the backend's RiskModelConfig
// (V104/V105): TriageResultDTO.SaveRequest.activeModels/escalationModel.
//
// (Sep 2026) Used to also expose an activeModels picker (Claude-only /
// Deterministic-only / Both) with this escalation select only shown for
// Both. Removed: it never changed execution, only masked which verdict the
// OTHER (still-running) model produced, which was misleading in the report.

import React from 'react';

export const DEFAULT_MODEL_SELECTION = { activeModels: 'BOTH', escalationModel: 'CLAUDE' };

export default function RiskModelSelect({ value, onChange, disabled }) {
  const escalationModel = value?.escalationModel || 'CLAUDE';

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
      <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--text-muted)' }}>
        Escalation model
        <select
          value={escalationModel}
          disabled={disabled}
          onChange={e => onChange({ activeModels: 'BOTH', escalationModel: e.target.value })}
          style={{
            padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 13,
            background: 'var(--bg-subtle)', color: 'var(--text-primary)', fontFamily: 'var(--font-body)',
          }}
        >
          <option value="CLAUDE">Claude</option>
          <option value="DETERMINISTIC">Deterministic Model</option>
        </select>
      </label>
    </div>
  );
}
