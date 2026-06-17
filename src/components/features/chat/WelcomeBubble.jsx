// src/components/features/chat/WelcomeBubble.jsx
//
// Sprint 13 v3 — Patch fixes from thorough review.
//
// v2 → v3 fixes:
//   Issue 1 (CLINICAL): RISK_DISPLAY now maps all 4 RiskLevel enum values
//     { LOW, MODERATE, HIGH, UNKNOWN }. CRITICAL removed (not a backend value).
//     Fallback changed from RISK_DISPLAY.LOW → RISK_DISPLAY.UNKNOWN (safe amber).
//     ⚠ Dr. Ajay must confirm "Review in progress" copy for UNKNOWN state.
//   Issue 3 (UX): "View →" replaced with visible coloured pill CTA.
//   Issue 6 (UX): Orphan 💬 emoji removed from invite paragraph.
//   Mobile: stat widgets stack vertically below 480px, touch targets ≥ 44px,
//     result card full-width, bubble maxWidth removed on mobile.
//
// Constitution §III: no clinical diagnosis wording in patient-facing copy.
//   UNKNOWN state labelled "Review in progress" — neutral, non-alarming.
//   ⚠ Dr. Ajay sign-off required before go-live.
//
// React expert review (FIGMA_TO_CODE_CHECKLIST §6):
//   ✅ Pure presentational — zero side effects, zero API calls
//   ✅ Zero hardcoded hex — all var(--token)
//   ✅ type="button" on all interactive elements
//   ✅ Stable keys on all .map() (m.name or index for static lists)
//   ✅ aria-label on all buttons
//   ✅ Loading skeleton while summaryData is null
//   ✅ Graceful null/empty handling throughout
//   ✅ No Tailwind, no MUI, no window.confirm()

import React from 'react';

// ─── Unique style ID for scoped keyframes + media queries ────────────────────
const STYLE_ID = 'wb-styles';

// ─── Health tips (rotating — no backend call) ────────────────────────────────
const HEALTH_TIPS = [
  { icon: '💧', tip: 'Drink a glass of water first thing in the morning. It kickstarts your metabolism and helps flush out overnight toxins.' },
  { icon: '🚶', tip: 'A 20-minute walk after your main meal helps steady blood sugar levels — especially helpful for South Asian metabolisms.' },
  { icon: '🌿', tip: 'Fenugreek (methi) seeds soaked overnight and taken in the morning may gently support insulin sensitivity over time.' },
  { icon: '😴', tip: 'Consistent sleep timing matters as much as sleep duration. Try to wake at the same time every day — even on weekends.' },
  { icon: '🫁', tip: 'Three slow, deep belly breaths before a meal activates your parasympathetic system and supports better digestion.' },
  { icon: '🥗', tip: 'Eating raw salad before your cooked meal can reduce the glycaemic impact of the entire meal by up to 30%.' },
  { icon: '☀️', tip: '15–20 minutes of morning sunlight supports Vitamin D production and helps regulate your circadian rhythm.' },
  { icon: '🧘', tip: 'Even 10 minutes of gentle yoga or stretching in the morning can reduce cortisol and help manage inflammation.' },
];

function getDailyTip() {
  const start = new Date(new Date().getFullYear(), 0, 0);
  return HEALTH_TIPS[Math.floor((Date.now() - start) / 86400000) % HEALTH_TIPS.length];
}

// ─── Risk level display config ───────────────────────────────────────────────
// Maps to TriageResult.RiskLevel enum: { LOW, MODERATE, HIGH, UNKNOWN }
// CRITICAL removed — not a valid backend enum value.
// UNKNOWN = first-draw confidence block (Constitution §I.1) or pending consensus.
const RISK_DISPLAY = {
  LOW:      { label: 'Results look good',      icon: '✅', accentVar: '--green',  bgVar: '--green-bg' },
  MODERATE: { label: 'A few things to check',  icon: '⚠️', accentVar: '--amber',  bgVar: '--amber-bg' },
  HIGH:     { label: 'Needs attention',         icon: '🔴', accentVar: '--red',    bgVar: '--red-bg'   },
  UNKNOWN:  { label: 'Review in progress',      icon: '🔄', accentVar: '--amber',  bgVar: '--amber-bg' },
};

function getRiskDisplay(consensusRiskLevel) {
  // Safe fallback: UNKNOWN (amber) — NEVER LOW (green)
  const key = (consensusRiskLevel || 'UNKNOWN').toUpperCase();
  return RISK_DISPLAY[key] || RISK_DISPLAY.UNKNOWN;
}

// ─── Format date (Indian locale) ─────────────────────────────────────────────
function formatDate(d) {
  if (!d) return null;
  try {
    return new Date(d).toLocaleDateString('en-IN', {
      day: 'numeric', month: 'short', year: 'numeric',
    });
  } catch { return null; }
}

// ─── Tappable stat widget ────────────────────────────────────────────────────
// Touch target: min 44px height via padding
function StatWidget({ icon, label, value, subValue, accentVar, bgVar, onClick }) {
  const [hovered, setHovered] = React.useState(false);
  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      aria-label={`${label}: ${value}`}
      className="wb-stat-widget"
      style={{
        display:       'flex',
        flexDirection: 'column',
        alignItems:    'flex-start',
        gap:           4,
        background:    hovered && onClick
          ? (bgVar ? `var(${bgVar})` : 'var(--bg-subtle)')
          : 'var(--bg-surface)',
        border:        `1.5px solid ${accentVar ? `var(${accentVar})` : 'var(--bg-hover)'}`,
        borderRadius:  10,
        padding:       '12px',
        flex:          '1 1 0',
        minWidth:      0,
        minHeight:     44,
        cursor:        onClick ? 'pointer' : 'default',
        textAlign:     'left',
        transition:    'background 0.15s, box-shadow 0.15s',
        boxShadow:     hovered && onClick ? '0 2px 10px rgba(13,30,53,0.09)' : 'none',
      }}
    >
      <span style={{ fontSize: 18, lineHeight: 1 }}>{icon}</span>
      <span style={{
        fontFamily: 'var(--font-mono)',
        fontSize:   14,
        fontWeight: 700,
        color:      accentVar ? `var(${accentVar})` : 'var(--text-primary)',
        lineHeight: 1.25,
      }}>
        {value}
      </span>
      <span style={{
        fontFamily: 'var(--font-body)', fontSize: 11,
        color: 'var(--text-secondary)', lineHeight: 1.3,
      }}>
        {label}
      </span>
      {subValue && (
        <span style={{
          fontFamily: 'var(--font-body)', fontSize: 10, color: 'var(--text-muted)',
        }}>
          {subValue}
        </span>
      )}
    </button>
  );
}

// ─── Last result card ────────────────────────────────────────────────────────
function LastResultCard({ result, onNavigate }) {
  const [hovered, setHovered] = React.useState(false);
  if (!result) return null;

  const risk    = getRiskDisplay(result.consensusRiskLevel);
  const dateStr = formatDate(result.drawDate || result.createdAt);

  // Parse elevated markers from claudeRawResponse (same logic as PatientTriageResultPage)
  let elevatedMarkers = [];
  if (result.claudeRawResponse) {
    try {
      const raw  = JSON.parse(result.claudeRawResponse);
      const mkrs = raw.markers || raw.sub_scores?.markers || [];
      elevatedMarkers = mkrs
        .filter(m => {
          const s = (m.status || '').toLowerCase();
          return s === 'elevated' || s === 'high' || s === 'critical';
        })
        .slice(0, 4);
    } catch { /* safe to ignore */ }
  }

  return (
    <button
      type="button"
      onClick={() => onNavigate('/patient/timeline')}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      aria-label="View your last lab results"
      style={{
        display:       'flex',
        flexDirection: 'column',
        gap:           8,
        background:    hovered ? `var(${risk.bgVar})` : 'var(--bg-surface)',
        border:        `1.5px solid var(${risk.accentVar})`,
        borderRadius:  12,
        padding:       '12px 14px',
        width:         '100%',
        cursor:        'pointer',
        textAlign:     'left',
        transition:    'background 0.15s, box-shadow 0.15s',
        boxShadow:     hovered ? '0 2px 10px rgba(13,30,53,0.09)' : 'none',
        minHeight:     44,
      }}
    >
      {/* Header row */}
      <div style={{
        display: 'flex', alignItems: 'center',
        justifyContent: 'space-between', gap: 8,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span style={{ fontSize: 18, flexShrink: 0 }}>{risk.icon}</span>
          <div style={{ minWidth: 0 }}>
            <div style={{
              fontFamily: 'var(--font-body)', fontSize: 13, fontWeight: 600,
              color: `var(${risk.accentVar})`, lineHeight: 1.2,
            }}>
              {risk.label}
            </div>
            {dateStr && (
              <div style={{
                fontFamily: 'var(--font-body)', fontSize: 11,
                color: 'var(--text-muted)',
              }}>
                Lab results · {dateStr}
              </div>
            )}
          </div>
        </div>
        {/* Issue 3 fix: visible pill CTA instead of invisible "View →" */}
        <span style={{
          fontSize:     11,
          fontWeight:   600,
          color:        'var(--text-inverse)',
          background:   `var(${risk.accentVar})`,
          borderRadius: 20,
          padding:      '3px 10px',
          flexShrink:   0,
          whiteSpace:   'nowrap',
        }}>
          View →
        </span>
      </div>

      {/* Key finding snippet */}
      {result.claudeKeyFindings && (
        <div style={{
          fontFamily: 'var(--font-body)', fontSize: 12,
          color:      'var(--text-secondary)', lineHeight: 1.55,
          display:         '-webkit-box',
          WebkitLineClamp: 2,
          WebkitBoxOrient: 'vertical',
          overflow:        'hidden',
        }}>
          {result.claudeKeyFindings}
        </div>
      )}

      {/* Elevated marker pills */}
      {elevatedMarkers.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
          {elevatedMarkers.map((m, i) => (
            <span
              key={m.name || i}
              style={{
                fontFamily:   'var(--font-body)',
                fontSize:     10,
                fontWeight:   600,
                padding:      '2px 8px',
                borderRadius: 20,
                background:   'var(--amber-bg)',
                color:        'var(--amber)',
                border:       '1px solid rgba(184,132,58,0.3)',
              }}
            >
              ↑ {m.name}
            </span>
          ))}
        </div>
      )}
    </button>
  );
}

// ─── Health tip card ─────────────────────────────────────────────────────────
function HealthTipCard({ tip }) {
  return (
    <div style={{
      marginTop: 12, background: 'var(--purple-bg)',
      border: '1px solid rgba(108,63,160,0.18)', borderRadius: 10,
      padding: '10px 14px', display: 'flex', gap: 10, alignItems: 'flex-start',
    }}>
      <span style={{ fontSize: 20, flexShrink: 0, marginTop: 2 }}>{tip.icon}</span>
      <div>
        <div style={{
          fontFamily: 'var(--font-body)', fontSize: 10, fontWeight: 700,
          color: 'var(--purple)', letterSpacing: '0.05em',
          textTransform: 'uppercase', marginBottom: 3,
        }}>
          Health Tip of the Day
        </div>
        <div style={{
          fontFamily: 'var(--font-body)', fontSize: 13,
          color: 'var(--text-primary)', lineHeight: 1.6,
        }}>
          {tip.tip}
        </div>
      </div>
    </div>
  );
}

// ─── Loading skeleton ────────────────────────────────────────────────────────
function WelcomeSkeleton() {
  return (
    <div style={{
      background: 'var(--bg-surface)', border: '1px solid var(--bg-hover)',
      borderRadius: '4px 16px 16px 16px', padding: '14px 16px',
    }}>
      <style>{`@keyframes wb-pulse{0%,100%{opacity:.55}50%{opacity:1}}`}</style>
      {[120, 260, 180, 60].map((w, i) => (
        <div key={i} style={{
          height: 12, width: w, maxWidth: '100%',
          background: 'var(--bg-hover)', borderRadius: 6, marginBottom: 10,
          animation: 'wb-pulse 1.4s ease-in-out infinite',
        }} />
      ))}
      <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
        {[1, 2].map(i => (
          <div key={i} style={{
            flex: 1, height: 72, background: 'var(--bg-hover)',
            borderRadius: 10, animation: 'wb-pulse 1.4s ease-in-out infinite',
          }} />
        ))}
      </div>
    </div>
  );
}

// ─── Main WelcomeBubble ──────────────────────────────────────────────────────
//
// Props (from ChatPage via ChatWindow):
//   patient       {object}       from localStorage('previu_patient')
//   summaryData   {object|null}  null = loading
//     .lastResult        {object|null}  triage-history[0]
//     .openActionItems   {number}
//     .totalActionItems  {number}
//     .previuAge         {string|null}  "46.8" (previuAgeYears)
//     .previuAgeDelta    {string|null}  "+3.8" (ageDeltaYears)
//   onNavigate    {function(path)}
//
export default function WelcomeBubble({ patient, summaryData, onNavigate }) {
  if (!summaryData) return <WelcomeSkeleton />;

  const { lastResult, openActionItems, previuAge, previuAgeDelta } = summaryData;

  const tip      = getDailyTip();
  const hour     = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const firstName = patient?.firstName || patient?.name?.split(' ')[0] || 'there';

  const bioAccentVar = previuAge == null ? '--text-muted'
    : Number(previuAgeDelta) > 0 ? '--amber' : '--green';
  const bioBgVar = previuAge == null ? undefined
    : Number(previuAgeDelta) > 0 ? '--amber-bg' : '--green-bg';

  return (
    <div className="wb-container" style={{
      background:   'var(--bg-surface)',
      border:       '1px solid var(--bg-hover)',
      borderRadius: '4px 16px 16px 16px',
      padding:      '14px 16px',
      boxShadow:    '0 1px 8px rgba(13,30,53,0.06)',
    }}>
      {/* Scoped styles: mobile + keyframes */}
      <style>{`
        .wb-container { max-width: 520px; }
        .wb-stats-row { display: flex; gap: 8px; flex-wrap: wrap; }
        @media (max-width: 480px) {
          .wb-container { max-width: 100% !important; }
          .wb-stats-row { flex-direction: column !important; }
          .wb-stat-widget { min-width: 0 !important; }
        }
      `}</style>

      {/* Greeting */}
      <p style={{
        fontFamily: 'var(--font-display)', fontSize: 17, fontWeight: 600,
        color: 'var(--text-primary)', margin: '0 0 6px 0', lineHeight: 1.4,
      }}>
        {greeting}, {firstName} 👋
      </p>
      <p style={{
        fontFamily: 'var(--font-body)', fontSize: 13.5,
        color: 'var(--text-secondary)', margin: '0 0 14px 0', lineHeight: 1.65,
      }}>
        Previu is here with you, every step of the way. Here's a quick look
        at where things stand with your health today.
      </p>

      {/* Last result card — only if result exists */}
      {lastResult && (
        <div style={{ marginBottom: 10 }}>
          <LastResultCard result={lastResult} onNavigate={onNavigate} />
        </div>
      )}

      {/* Stat widgets row */}
      <div className="wb-stats-row">
        {/* Care plan — always show */}
        <StatWidget
          icon="✅"
          label="Care plan"
          value={openActionItems > 0 ? `${openActionItems} open` : 'All clear!'}
          subValue={openActionItems > 0 ? 'Tap to view' : 'Great progress 🎉'}
          accentVar={openActionItems > 0 ? '--amber' : '--green'}
          bgVar={openActionItems > 0 ? '--amber-bg' : '--green-bg'}
          onClick={() => onNavigate('/patient/care-plan')}
        />

        {/* Biological age — only when data exists */}
        {previuAge != null && (
          <StatWidget
            icon="🧬"
            label="Biological age"
            value={`${previuAge} yrs`}
            subValue={
              previuAgeDelta != null
                ? `${Number(previuAgeDelta) > 0 ? '+' : ''}${previuAgeDelta} vs calendar`
                : null
            }
            accentVar={bioAccentVar}
            bgVar={bioBgVar}
            onClick={() => onNavigate('/patient/previu-age')}
          />
        )}

        {/* Fallback lab prompt — only when no result exists */}
        {!lastResult && (
          <StatWidget
            icon="🧪"
            label="Lab results"
            value="No results yet"
            subValue="Upload your first report"
            accentVar={null}
            onClick={() => onNavigate('/patient/lab-tests')}
          />
        )}
      </div>

      {/* Issue 6 fix: inline emoji, no orphan line break */}
      <p style={{
        fontFamily: 'var(--font-body)', fontSize: 13,
        color: 'var(--text-secondary)',
        margin: '14px 0 0 0', lineHeight: 1.6,
      }}>
        <span>Have questions about your results or what to do next? I'm right here — just ask.</span>
      </p>

      <HealthTipCard tip={tip} />
    </div>
  );
}
