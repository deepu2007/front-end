// src/components/RiskModelSelect.js
//
// Which model(s) drive a triage's consensus score — Claude, the Deterministic
// engine (Model 3), or Both (with a further choice of which one escalates).
// Mirrors the backend's RiskModelConfig.ActiveModels/RiskModel (V104/V105):
// TriageResultDTO.SaveRequest.activeModels/escalationModel. Defaults to
// BOTH/CLAUDE — the platform's own safe default — but the value is always
// sent explicitly rather than left blank, since the point of this control is
// letting the caller choose per triage, not fall back to whatever an admin
// has configured elsewhere.

import React from 'react';

export const DEFAULT_MODEL_SELECTION = { activeModels: 'BOTH', escalationModel: 'CLAUDE' };

export default function RiskModelSelect({ value, onChange, disabled }) {
  const { activeModels, escalationModel } = value;

  const handleActiveModelsChange = (next) => {
    onChange({
      activeModels: next,
      // Escalation only means anything for BOTH — preserve the previous
      // choice (or default to Claude) so flipping back to BOTH doesn't
      // lose it, but null it out for a single-model selection so the
      // request never sends the "only applies when BOTH" combination the
      // backend rejects.
      escalationModel: next === 'BOTH' ? (escalationModel || 'CLAUDE') : null,
    });
  };

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
      <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--text-muted)' }}>
        Risk model
        <select
          value={activeModels}
          disabled={disabled}
          onChange={e => handleActiveModelsChange(e.target.value)}
          style={{ padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 13 }}
        >
          <option value="CLAUDE">Claude</option>
          <option value="DETERMINISTIC">Deterministic Model</option>
          <option value="BOTH">Both</option>
        </select>
      </label>

      {activeModels === 'BOTH' && (
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--text-muted)' }}>
          Escalation model
          <select
            value={escalationModel || 'CLAUDE'}
            disabled={disabled}
            onChange={e => onChange({ activeModels, escalationModel: e.target.value })}
            style={{ padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 13 }}
          >
            <option value="CLAUDE">Claude</option>
            <option value="DETERMINISTIC">Deterministic Model</option>
          </select>
        </label>
      )}
    </div>
  );
}
