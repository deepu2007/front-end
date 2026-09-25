// src/pages/PatientTriageResultPage.jsx
// Route: /patient/results/:triageId
//
// Plain-language triage results screen — the core value delivery moment.
// Shows: current health state (GREEN/AMBER/RED/CRITICAL), what it means,
// what to do next, link to Previu Assistant chat.
//
// Reads from GET /api/patients/{patientId}/triage-history (existing endpoint).
// Finds the result by triageId from route params.
//
// Gap Report — PatientTriageResultPage.jsx
// ✅ Confirmed: risk state, plain language, next steps, Previu Assistant link
// ⚠️ Assumptions: No Figma frame. Follows design tokens + existing patterns.
// ❌ Missing: Figma frames for all risk states. Fallback: color tokens per state.
// 🔗 Existing: PatientLayout, usePatient(), triage-history endpoint
// 🚫 Deviations: None

import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { PatientAppShell } from '../components/PatientLayout';
import { usePatient } from '../context/PatientContext';
import { useToast } from '../context/ToastContext';
import { healthRecordAPI } from '../services/api';
import TriageReportModal from '../components/healthrecords/TriageReportModal';
import Icon from '../components/Icon';
import CardLink from '../components/CardLink';
import Sparkline from '../components/Sparkline';
import { buildMarkerHistoryMap, matchMarkerHistory } from '../utils/markerHistory';

const API_BASE = process.env.REACT_APP_API_URL
  || 'https://previuagenticplatform-production.up.railway.app/api';

// ── Risk level configuration ──────────────────────────────────────────────

const RISK_CONFIG = {
  LOW: {
    label: 'Your health looks good',
    badge: 'Green — Healthy range',
    color: 'var(--green)',
    bg:    'var(--green-bg)',
    icon:  '✅',
    headline: 'Your results are in a healthy range',
    meaning:
      'Most of your markers are within normal limits for your age and profile. ' +
      'This is great news — your body is responding well to your current lifestyle.',
    actions: [
      'Keep doing what you\'re doing — your routine is working.',
      'Come back in 6 months for your next check-up.',
      'If anything feels off before then, don\'t hesitate to chat with us.',
    ],
    chatPrompt: 'My results look healthy — what can I do to stay this way?',
  },
  MODERATE: {
    label: 'Some areas need attention',
    badge: 'Amber — Review recommended',
    color: 'var(--amber)',
    bg:    'var(--amber-bg)',
    icon:  '⚠️',
    headline: 'A few markers are outside the ideal range',
    meaning:
      'This doesn\'t mean something is seriously wrong — but it does mean your body ' +
      'is giving us an early signal. Catching this now is exactly what preventive care is for.',
    actions: [
      'Your health navigator will review these results and be in touch.',
      'In the meantime, small changes to diet, sleep, and exercise can make a real difference.',
      'Ask the Previu Assistant what the specific markers mean and what you can do.',
    ],
    chatPrompt: 'My results show some markers are out of range — what does this mean for me?',
  },
  HIGH: {
    label: 'Action recommended',
    badge: 'Red — Review needed',
    color: 'var(--red)',
    bg:    'var(--red-bg)',
    icon:  '🔴',
    headline: 'Some of your results need prompt attention',
    meaning:
      'One or more markers are significantly outside the healthy range. ' +
      'This is not an emergency — but it does need a doctor\'s review. ' +
      'Your care team has been notified and will be in touch shortly.',
    actions: [
      'A doctor or navigator will contact you within 24 hours to discuss next steps.',
      'If you feel unwell or have symptoms, please call 112 or go to your nearest clinic.',
      'Do not start or stop any medication without speaking to a doctor first.',
    ],
    chatPrompt: 'My results show some high-risk markers — what should I know?',
    urgent: true,
  },
  CRITICAL: {
    label: 'Urgent review required',
    badge: 'Critical — Contact your doctor',
    color: 'var(--red)',
    bg:    'var(--red-bg)',
    icon:  '🚨',
    headline: 'Your results require urgent attention',
    meaning:
      'One or more critical markers were detected. Your care team has been alerted. ' +
      'Please do not ignore this — prompt follow-up is important for your health.',
    actions: [
      'A doctor will contact you urgently. Please keep your phone nearby.',
      'If you feel unwell, have chest pain, difficulty breathing, or other acute symptoms, call 112 immediately.',
      'Do not wait — contact your doctor directly if you haven\'t heard within 2 hours.',
    ],
    chatPrompt: 'My results show critical markers — what are the immediate steps?',
    urgent: true,
  },
};

// ── Components ────────────────────────────────────────────────────────────

const NORMAL_STATUSES = new Set(['normal', 'optimal']);

const MARKER_PILL_COLORS = {
  optimal:  { bg: 'var(--green-bg)',  color: 'var(--green)',  label: '✓ Optimal'  },
  normal:   { bg: 'var(--green-bg)',  color: 'var(--green)',  label: '✓ Normal'   },
  elevated: { bg: 'var(--amber-bg)',  color: 'var(--amber)',  label: '↑ Elevated' },
  low:      { bg: 'var(--blue-bg)',   color: 'var(--blue)',   label: '↓ Low'      },
  high:     { bg: 'var(--red-bg)',    color: 'var(--red)',    label: '↑ High'     },
  critical: { bg: 'var(--red-bg)',    color: 'var(--red)',    label: '⚠ Critical' },
};

// A flagged marker's own trend, expanded inline below its row (same card,
// not a separate page or modal) — same Sparkline component and layout the
// Current Markers tab's PatientMarkerCard uses for this, just triggered from
// the results screen's "Key findings" list instead.
function MarkerTrend({ points, uid }) {
  const vals = points.map(p => p.val);
  const latest = points[points.length - 1];
  const cfg = MARKER_PILL_COLORS[latest.status?.toLowerCase()] || MARKER_PILL_COLORS.normal;
  return (
    <div style={{ marginTop: 8, paddingTop: 10, borderTop: '1px solid var(--border, #ddd8cf)' }}>
      <Sparkline points={vals} color={cfg.color} width={260} height={40} uid={uid} />
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6, fontSize: 11, color: 'var(--text-muted)' }}>
        <span>{points[0].val} {points[0].unit}</span>
        <span style={{ color: cfg.color, fontWeight: 500 }}>→ {latest.val} {latest.unit}</span>
      </div>
      <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>
        {points.length} draw{points.length !== 1 ? 's' : ''} with this marker
      </div>
    </div>
  );
}

// Clickable when a trend (2+ draws) exists for this marker — tapping expands
// its sparkline in the same card, right below the marker's own row.
function MarkerPill({ name, status, trendPoints }) {
  const [expanded, setExpanded] = useState(false);
  const cfg = MARKER_PILL_COLORS[status?.toLowerCase()] || { bg: 'var(--bg-subtle)', color: 'var(--text-muted)', label: status };
  const hasTrend = trendPoints && trendPoints.length >= 2;

  return (
    <div style={{
      padding: '10px 14px', borderRadius: 8,
      background: 'var(--bg-surface)', border: '1px solid var(--border, #ddd8cf)',
      cursor: hasTrend ? 'pointer' : 'default',
    }}
      role={hasTrend ? 'button' : undefined}
      tabIndex={hasTrend ? 0 : undefined}
      aria-expanded={hasTrend ? expanded : undefined}
      aria-label={hasTrend ? `${name} trend` : undefined}
      onClick={hasTrend ? (() => setExpanded(v => !v)) : undefined}
      onKeyDown={hasTrend ? (e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setExpanded(v => !v); }
      }) : undefined}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontSize: 13, color: 'var(--text-primary)', fontFamily: 'var(--font-body)', fontWeight: 500 }}>
          {name}
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{
            fontSize: 11, fontWeight: 700, padding: '2px 9px',
            borderRadius: 20, background: cfg.bg, color: cfg.color,
            fontFamily: 'var(--font-body)', letterSpacing: '0.04em', whiteSpace: 'nowrap',
          }}>
            {cfg.label}
          </span>
          {hasTrend && (
            <Icon name="chevronRight" size={12} style={{
              color: 'var(--text-muted)', flexShrink: 0, transition: 'transform 0.15s',
              transform: expanded ? 'rotate(90deg)' : 'none',
            }} />
          )}
        </span>
      </div>
      {expanded && hasTrend && (
        <MarkerTrend points={trendPoints} uid={name.replace(/[^a-zA-Z0-9]/g, '')} />
      )}
    </div>
  );
}

function Skeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {[1, 2, 3].map(i => (
        <div key={i} style={{
          height: i === 1 ? 140 : 80, borderRadius: 12,
          background: 'var(--bg-subtle)', opacity: 0.6 + i * 0.1,
        }} />
      ))}
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────

export default function PatientTriageResultPage() {
  const { triageId }          = useParams();
  const navigate              = useNavigate();
  const { patient }           = usePatient();
  const { toast }             = useToast();
  const [result, setResult]   = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const [markers, setMarkers] = useState([]);
  const [markerCount, setMarkerCount] = useState(null); // total, before the top-8 slice below
  const [markerHistory, setMarkerHistory] = useState({});
  const fetchedRef            = useRef(false);

  // Full clinical report (6-tab TriageReportModal — same component navigators use).
  // Fetched lazily, only when the patient explicitly asks to see it — same
  // "generate on demand, never in bulk" principle StorageService applies to
  // presigned URLs.
  const [fullReport, setFullReport]     = useState(null); // { healthRecord, triageHistory }
  const [reportLoading, setReportLoading] = useState(false);
  const [downloading, setDownloading]     = useState(false);

  useEffect(() => {
    if (!patient?.id || fetchedRef.current) return;
    fetchedRef.current = true;

    async function fetchResult() {
      try {
        const token = localStorage.getItem('previu_token');
        const res   = await fetch(
          `${API_BASE}/patients/${patient.id}/triage-history`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const history = await res.json();

        // Find the specific result by triageId, or use the most recent
        const found = triageId
          ? history.find(r => r.id === triageId)
          : history[0];

        if (!found) throw new Error('Result not found');
        setResult(found);
        // Same shape buildMarkerHistoryMap expects (drawDate/createdAt +
        // claudeRawResponse) — the full triage-history response already
        // fetched above, so a flagged marker's trend can be shown inline
        // without a second round trip.
        setMarkerHistory(buildMarkerHistoryMap(history));

        // Parse markers from claudeRawResponse — kept in full (not capped)
        // now that the only thing built from it is the flagged-marker key
        // findings below; the complete list lives on the Markers tab.
        if (found.claudeRawResponse) {
          try {
            const raw  = JSON.parse(found.claudeRawResponse);
            const mkrs = raw.markers || raw.sub_scores?.markers || [];
            setMarkerCount(mkrs.length);
            setMarkers(mkrs);
          } catch { /* claudeRawResponse may be null or malformed — safe to ignore */ }
        }
      } catch (e) {
        setError('Could not load your results. Please try again.');
      } finally {
        setLoading(false);
      }
    }

    fetchResult();
  }, [patient?.id, triageId]);

  // ── View full clinical report (6-tab report navigators already see) ─────
  // Reuses TriageReportModal in readOnly mode. Fetches the health record
  // (for fileName/drawDate/recordType shown in the report header) and up to
  // 2 prior results for the trajectory tab — same pattern as
  // HealthRecordsTab.js's handleShowReport.
  const handleViewFullReport = async () => {
    if (!patient?.id || !result?.healthRecordId) return;
    setReportLoading(true);
    try {
      const [recordRes, historyRes] = await Promise.all([
        healthRecordAPI.get(patient.id, result.healthRecordId),
        healthRecordAPI.getTriageHistory(patient.id).catch(() => ({ data: [] })),
      ]);
      const history = (historyRes.data || [])
        .filter(t => t.healthRecordId !== result.healthRecordId)
        .slice(0, 2);
      setFullReport({ healthRecord: recordRes.data, triageHistory: history });
    } catch {
      toast.error('Could not load the full report. Please try again.');
    } finally {
      setReportLoading(false);
    }
  };

  // ── Download the original uploaded lab report (raw PDF/image from R2) ───
  // Presigned URL generated on demand only — never cached or pre-fetched.
  const handleDownloadOriginal = async () => {
    if (!patient?.id || !result?.healthRecordId) return;
    setDownloading(true);
    try {
      const res = await healthRecordAPI.getDownloadUrl(patient.id, result.healthRecordId);
      const win = window.open(res.data.downloadUrl, '_blank', 'noopener');
      if (!win) {
        toast.error('Pop-up blocked — please allow pop-ups for this site and try again.');
      }
    } catch {
      toast.error('Could not generate a download link. Please try again.');
    } finally {
      setDownloading(false);
    }
  };

  if (loading) {
    return (
      <PatientAppShell breadcrumbs={[{ label: 'My Results', to: '/patient/results' }, { label: 'Loading…' }]}>
        <div style={{ maxWidth: 600, margin: '0 auto', padding: '24px 16px' }}>
          <Skeleton />
        </div>
      </PatientAppShell>
    );
  }

  if (error || !result) {
    return (
      <PatientAppShell breadcrumbs={[{ label: 'My Results' }]}>
        <div style={{ maxWidth: 600, margin: '0 auto', padding: '24px 16px' }}>
          <div role="alert" style={{
            padding: '20px', borderRadius: 12, background: 'var(--red-bg)',
            color: 'var(--red)', fontSize: 13, fontFamily: 'var(--font-body)',
          }}>
            {error || 'Result not found.'}
          </div>
        </div>
      </PatientAppShell>
    );
  }

  const riskKey = (result.consensusRiskLevel || 'LOW').toUpperCase();
  const cfg     = RISK_CONFIG[riskKey] || RISK_CONFIG.LOW;
  const drawDate = result.drawDate
    ? new Date(result.drawDate).toLocaleDateString('en-IN', {
        day: 'numeric', month: 'long', year: 'numeric',
      })
    : null;

  // The markers this report actually flagged — same status vocabulary
  // MarkerPill already renders, used in place of claudeKeyFindings' prose
  // paragraph below (see NORMAL_STATUSES).
  const flaggedMarkers = markers.filter(m => {
    const status = (m.status || m.severity || 'normal').toLowerCase();
    return !NORMAL_STATUSES.has(status);
  });

  return (
    <PatientAppShell
      breadcrumbs={[
        { label: 'My Results', to: '/patient/results' },
        { label: drawDate || 'Latest results' },
      ]}
    >
      {fullReport && (
        <TriageReportModal
          triageResult={result}
          healthRecord={fullReport.healthRecord}
          patient={patient}
          triageHistory={fullReport.triageHistory}
          onClose={() => setFullReport(null)}
          readOnly
        />
      )}

      <div style={{ maxWidth: 620, margin: '0 auto', padding: '24px 16px 60px' }}>

        {/* Risk state hero card */}
        <div style={{
          borderRadius: 16, padding: '28px 24px', marginBottom: 20,
          background: cfg.bg,
          border: `2px solid ${cfg.color}`,
          textAlign: 'center',
        }}>
          <div style={{ fontSize: 40, marginBottom: 10 }}>{cfg.icon}</div>
          <div style={{
            fontSize: 11, fontWeight: 700, letterSpacing: '0.1em',
            textTransform: 'uppercase', color: cfg.color,
            fontFamily: 'var(--font-body)', marginBottom: 6,
          }}>
            {cfg.badge}
          </div>
          <h1 style={{
            fontFamily: 'var(--font-display)', fontSize: 22,
            color: 'var(--text-primary)', margin: '0 0 10px', lineHeight: 1.3,
          }}>
            {cfg.headline}
          </h1>
          {drawDate && (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', fontFamily: 'var(--font-body)' }}>
              Report date: {drawDate}
            </div>
          )}
        </div>

        {/* Follow-up scope notice — this report didn't retest everything.
            reportScope/riskFloorApplied come straight through from
            /triage-history (V75, HealthRecordService.toTriageResponse) —
            the backend has always computed these; nothing here recomputes
            anything, it just surfaces what was already being returned and
            ignored. Placed before "What this means" so the caveat is read
            before any reassuring risk-level copy. */}
        {result.reportScope === 'FOLLOW_UP' && (
          <div style={{
            padding: '14px 16px', borderRadius: 10,
            background: 'var(--blue-bg)', border: '1.5px solid var(--blue)',
            marginBottom: 16, display: 'flex', gap: 10, alignItems: 'flex-start',
          }}>
            <span style={{ fontSize: 18 }}>ℹ️</span>
            <div>
              <div style={{
                fontWeight: 700, fontSize: 13, color: 'var(--blue)',
                fontFamily: 'var(--font-body)', marginBottom: 4,
              }}>
                This was a follow-up test, not a full panel
              </div>
              <p style={{
                fontSize: 13, color: 'var(--text-secondary)', margin: 0,
                fontFamily: 'var(--font-body)', lineHeight: 1.6,
              }}>
                {markerCount
                  ? `This report covers ${markerCount} marker${markerCount === 1 ? '' : 's'}`
                  : 'This report covers a small set of markers'} — it doesn't
                re-check everything. Markers not in this report keep their last known
                value rather than resetting to "unknown".{' '}
                <button
                  type="button"
                  onClick={() => navigate('/patient/markers')}
                  style={{
                    background: 'none', border: 'none', padding: 0,
                    color: 'var(--blue)', fontWeight: 700, cursor: 'pointer',
                    textDecoration: 'underline', fontSize: 13, fontFamily: 'var(--font-body)',
                  }}
                >
                  View your full current picture →
                </button>
              </p>
            </div>
          </div>
        )}

        {result.riskFloorApplied && (
          <div style={{
            padding: '14px 16px', borderRadius: 10,
            background: 'var(--amber-bg)', border: '1.5px solid var(--amber)',
            marginBottom: 16, display: 'flex', gap: 10, alignItems: 'flex-start',
          }}>
            <Icon name="alert" size={18} />
            <p style={{
              fontSize: 13, color: 'var(--text-secondary)', margin: 0,
              fontFamily: 'var(--font-body)', lineHeight: 1.6,
            }}>
              The risk level above reflects a higher reading carried over from an earlier
              report — this recheck alone didn't show enough to lower it. We never reduce
              your risk level based on a partial recheck by itself.
            </p>
          </div>
        )}

        {/* What this means */}
        <section style={{
          background: 'var(--bg-surface)', borderRadius: 12, padding: '20px',
          marginBottom: 16, border: '1px solid var(--border, #ddd8cf)',
        }}>
          <h2 style={{
            fontFamily: 'var(--font-body)', fontSize: 14, fontWeight: 700,
            color: 'var(--text-primary)', margin: '0 0 10px',
            textTransform: 'uppercase', letterSpacing: '0.06em',
          }}>
            What this means
          </h2>
          <p style={{
            fontSize: 14, color: 'var(--text-secondary)',
            fontFamily: 'var(--font-body)', lineHeight: 1.8, margin: 0,
          }}>
            {cfg.meaning}
          </p>

          {/* Key findings — the markers this report flagged, as colour-coded
              pills (same vocabulary as MarkerPill/the Markers tab) instead
              of a prose paragraph naming which markers to worry about. The
              full list — flagged and normal alike — lives on the Markers
              tab now (see the link below), not duplicated here. */}
          {flaggedMarkers.length > 0 && (
            <div style={{
              marginTop: 14, padding: '12px 14px', borderRadius: 8,
              background: 'var(--bg-subtle)',
              borderLeft: `3px solid ${cfg.color}`,
            }}>
              <div style={{
                fontSize: 11, fontWeight: 700, color: 'var(--text-muted)',
                textTransform: 'uppercase', letterSpacing: '0.08em',
                fontFamily: 'var(--font-body)', marginBottom: 8,
              }}>
                Key findings from your report
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {flaggedMarkers.map((m, i) => {
                  const markerName = m.name || m.marker;
                  return (
                    <MarkerPill
                      key={markerName || i}
                      name={markerName}
                      status={m.status || m.severity || 'normal'}
                      trendPoints={matchMarkerHistory(markerHistory, markerName)}
                    />
                  );
                })}
              </div>
            </div>
          )}

          <div style={{ marginTop: 14 }}>
            <CardLink to="/patient/markers">See all your current markers</CardLink>
          </div>
        </section>

        {/* What to do next */}
        <section style={{
          background: 'var(--bg-surface)', borderRadius: 12, padding: '20px',
          marginBottom: 16, border: '1px solid var(--border, #ddd8cf)',
        }}>
          <h2 style={{
            fontFamily: 'var(--font-body)', fontSize: 14, fontWeight: 700,
            color: 'var(--text-primary)', margin: '0 0 12px',
            textTransform: 'uppercase', letterSpacing: '0.06em',
          }}>
            What to do next
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {cfg.actions.map((action, i) => (
              <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                <div style={{
                  width: 22, height: 22, borderRadius: '50%', flexShrink: 0,
                  background: cfg.bg, color: cfg.color,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 11, fontWeight: 700, fontFamily: 'var(--font-mono)',
                  marginTop: 1,
                }}>
                  {i + 1}
                </div>
                <p style={{
                  fontSize: 14, color: 'var(--text-secondary)',
                  fontFamily: 'var(--font-body)', lineHeight: 1.6, margin: 0,
                }}>
                  {action}
                </p>
              </div>
            ))}
          </div>

          {/* Recommendation from Claude — if available */}
          {result.claudeRecommendation && (
            <div style={{
              marginTop: 16, padding: '12px 14px', borderRadius: 8,
              background: 'var(--purple-bg)',
              borderLeft: '3px solid var(--purple)',
            }}>
              <div style={{
                fontSize: 11, fontWeight: 700, color: 'var(--purple)',
                textTransform: 'uppercase', letterSpacing: '0.08em',
                fontFamily: 'var(--font-body)', marginBottom: 6,
              }}>
                Personalised recommendation
              </div>
              <p style={{
                fontSize: 13, color: 'var(--text-secondary)',
                fontFamily: 'var(--font-body)', lineHeight: 1.7, margin: 0,
              }}>
                {result.claudeRecommendation}
              </p>
            </div>
          )}
        </section>

        {/* Previu Assistant CTA */}
        <div style={{
          background: 'var(--brand-dark)', borderRadius: 14,
          padding: '20px 22px', marginBottom: 16,
          display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap',
        }}>
          <div style={{ flex: 1, minWidth: 200 }}>
            <div style={{
              fontWeight: 700, fontSize: 15, color: 'var(--text-inverse)',
              fontFamily: 'var(--font-body)', marginBottom: 4,
            }}>
              Have questions about your results?
            </div>
            <div style={{
              fontSize: 13, color: 'rgba(255,255,255,0.7)',
              fontFamily: 'var(--font-body)', lineHeight: 1.5,
            }}>
              The Previu Assistant can explain any marker in plain language.
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              // Store suggested prompt for ChatPage to pre-fill
              sessionStorage.setItem('previu_chat_prompt', cfg.chatPrompt);
              navigate('/patient/chat');
            }}
            style={{
              border: 'none', borderRadius: 10, padding: '11px 20px',
              fontSize: 13, fontWeight: 600, cursor: 'pointer',
              background: 'var(--brand-accent)', color: 'var(--text-inverse)',
              fontFamily: 'var(--font-body)', flexShrink: 0,
            }}
          >
            💬 Ask Previu
          </button>
        </div>

        {/* Emergency notice for high risk */}
        {cfg.urgent && (
          <div style={{
            padding: '14px 16px', borderRadius: 10,
            background: 'var(--red-bg)', border: '1.5px solid var(--red)',
            marginBottom: 16,
          }}>
            <div style={{
              fontWeight: 700, fontSize: 13, color: 'var(--red)',
              fontFamily: 'var(--font-body)', marginBottom: 4,
            }}>
              If you feel unwell right now:
            </div>
            <p style={{
              fontSize: 13, color: 'var(--red)', margin: 0,
              fontFamily: 'var(--font-body)', lineHeight: 1.6,
            }}>
              Call <strong>112</strong> (India emergency) or go to your nearest emergency department.
              Do not wait for a callback if your symptoms feel serious.
            </p>
          </div>
        )}

        {/* Your original documents — full clinical report + raw uploaded file */}
        {result.healthRecordId && (
          <section style={{
            background: 'var(--bg-surface)', borderRadius: 12, padding: '20px',
            marginBottom: 16, border: '1px solid var(--border, #ddd8cf)',
          }}>
            <h2 style={{
              fontFamily: 'var(--font-body)', fontSize: 14, fontWeight: 700,
              color: 'var(--text-primary)', margin: '0 0 4px',
              textTransform: 'uppercase', letterSpacing: '0.06em',
            }}>
              Your original documents
            </h2>
            <p style={{
              fontSize: 13, color: 'var(--text-secondary)',
              fontFamily: 'var(--font-body)', lineHeight: 1.6, margin: '0 0 14px',
            }}>
              This page shows your results in plain language. You can also see the
              complete clinical report or download the original file you uploaded.
            </p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={handleViewFullReport}
                disabled={reportLoading}
                style={{
                  flex: 1, border: '1.5px solid var(--brand-dark)',
                  borderRadius: 10, padding: '11px 16px',
                  fontSize: 13, fontWeight: 600,
                  cursor: reportLoading ? 'not-allowed' : 'pointer',
                  opacity: reportLoading ? 0.6 : 1,
                  color: 'var(--brand-dark)', background: 'var(--bg-surface)',
                  fontFamily: 'var(--font-body)', minWidth: 180,
                }}
              >
                {reportLoading ? '⏳ Loading…' : '📄 View full clinical report'}
              </button>
              <button
                type="button"
                onClick={handleDownloadOriginal}
                disabled={downloading}
                style={{
                  flex: 1, border: '1.5px solid var(--border, #ddd8cf)',
                  borderRadius: 10, padding: '11px 16px',
                  fontSize: 13, fontWeight: 600,
                  cursor: downloading ? 'not-allowed' : 'pointer',
                  opacity: downloading ? 0.6 : 1,
                  color: 'var(--text-primary)', background: 'var(--bg-subtle)',
                  fontFamily: 'var(--font-body)', minWidth: 180,
                }}
              >
                {downloading ? '⏳ Preparing…' : '⬇ Download original report'}
              </button>
            </div>
          </section>
        )}

        {/* Navigation */}
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => navigate('/patient/timeline')}
            style={{
              flex: 1, border: '1.5px solid var(--border, #ddd8cf)',
              borderRadius: 10, padding: '11px 16px',
              fontSize: 13, fontWeight: 600, cursor: 'pointer',
              color: 'var(--text-primary)', background: 'var(--bg-surface)',
              fontFamily: 'var(--font-body)', minWidth: 140,
            }}
          >
            📈 View health timeline
          </button>
          <button
            type="button"
            onClick={() => navigate('/patient/care-plan')}
            style={{
              flex: 1, border: '1.5px solid var(--border, #ddd8cf)',
              borderRadius: 10, padding: '11px 16px',
              fontSize: 13, fontWeight: 600, cursor: 'pointer',
              color: 'var(--text-primary)', background: 'var(--bg-surface)',
              fontFamily: 'var(--font-body)', minWidth: 140,
            }}
          >
            📋 My care plan
          </button>
        </div>
      </div>
    </PatientAppShell>
  );
}
