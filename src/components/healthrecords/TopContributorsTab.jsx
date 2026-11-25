import React from 'react';
import { parseTopContributors, severityBadgeClass, severityLabel } from '../../utils/triageUtils';

// Top contributors: which organ systems, and which markers within them, carry most of the weight in the
// deterministic result (audit F-17). A ranking of contribution, not of cause.
export default function TopContributorsTab({ triage }) {
  const systems = parseTopContributors(triage?.deterministicTopContributors) || [];
  const state = triage?.deterministicPreviuState;

  return (
    <div className="card">
      <div className="card-title">
        Top contributors
        {state && (
          <span className={`badge ${severityBadgeClass(state)}`} style={{ marginLeft: 'auto' }}>
            {severityLabel(state)}
          </span>
        )}
      </div>

      {systems.length === 0 ? (
        <div className="empty-state"><p>Nothing stands out in this report.</p></div>
      ) : (
        <div className="meter-list" style={{ gap: 22 }}>
          {systems.map(sys => (
            <section key={sys.system} aria-label={sys.label}>
              <div className="meter-head" style={{ fontSize: 14, marginBottom: 7 }}>
                <span className="meter-value" style={{ fontSize: 15 }}>{sys.label}</span>
                <span className="meter-pct">{sys.share}%</span>
              </div>
              <div className="meter-track" role="img" aria-label={`${sys.label}: ${sys.share}% of the weight`}>
                <div className="meter-fill" style={{ width: `${sys.share}%`, background: 'var(--brand-dark)' }} />
              </div>
              <div className="card-list" role="list" style={{ marginTop: 10 }}>
                {sys.markers.map((m, i) => (
                  <div key={`${m.name}-${i}`} className="card-row card-row-static" role="listitem">
                    <span className="card-row-body card-row-title" style={{ fontSize: 13 }}>{m.name}</span>
                    <span className="card-row-value">{[m.value, m.unit].filter(Boolean).join(' ')}</span>
                    <span className="card-row-tags">
                      <span className={`badge ${severityBadgeClass(m.severity)}`}>{severityLabel(m.severity)}</span>
                      {m.organThreat && <span className="badge badge-inactive">Organ threat</span>}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
