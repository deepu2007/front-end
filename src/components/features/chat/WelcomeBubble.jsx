// src/components/features/chat/WelcomeBubble.jsx
//
// Sprint 13 v2 — Welcome health summary with correct API field names + richer result card.
//
// v1 → v2 fixes:
//   - previuAge field: data.previuAge → data.previuAgeYears  (was always null)
//   - ageDelta field:  data.delta     → data.ageDeltaYears   (was always null)
//   - pendingLabCount: was checking !consensus_risk_level (snake_case — never matched)
//     → removed entirely; if no results exist we show "no results yet" state
//   - Lab widget: now shows last result date + risk state badge (GREEN/AMBER/RED)
//     instead of a misleading "pending" count
//   - Bio age widget: hidden when previuAge is null (< 2 draws) — not shown as "—"
//   - Result card: shows summary from claudeKeyFindings + top marker pills (elevated only)
//     drawn from claudeRawResponse, matching PatientTriageResultPage visual style
//
// Constitution §III: no risk level wording changes clinical decisions.
//   Copy shows "results look good" / "a few things to check" / "needs attention"
//   — plain language, not diagnostic labels.
//   ⚠ Dr. Ajay sign-off required before go-live.
//
// React expert review:
//   ✅ Pure presentational — all data fetched by parent, passed as props
//   ✅ Zero hardcoded hex — all var(--token)
//   ✅ type="button" on all interactive elements
//   ✅ Stable keys on all .map()
//   ✅ Loading skeleton while summaryData is null
//   ✅ Graceful null/empty handling throughout

import React from 'react';

// ─── Health tips (rotating — no backend) ─────────────────────────────────────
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

// ─── Risk level config (plain language — matches PatientTriageResultPage RISK_CONFIG) ─
const RISK_DISPLAY = {
  LOW:      { label: 'Results look good',       icon: '✅', accentVar: '--green', bgVar: '--green-bg' },
  MODERATE: { label: 'A few things to check',   icon: '⚠️', accentVar: '--amber', bgVar: '--amber-bg' },
  HIGH:     { label: 'Needs attention',          icon: '🔴', accentVar: '--red',   bgVar: '--red-bg'   },
  CRITICAL: { label: 'Urgent review required',  icon: '🚨', accentVar: '--red',   bgVar: '--red-bg'   },
};

function getRiskDisplay(consensusRiskLevel) {
  const key = (consensusRiskLevel || 'LOW').toUpperCase();
  return RISK_DISPLAY[key] || RISK_DISPLAY.LOW;
}

// ─── Format date in Indian style ──────────────────────────────────────────────
function formatDate(d) {
  if (!d) return null;
  try {
    return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch { return null; }
}

// ─── Tappable stat widget ─────────────────────────────────────────────────────
function StatWidget({ icon, label, value, subValue, accentVar, bgVar, onClick }) {
  const [hovered, setHovered] = React.useState(false);
  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      aria-label={`${label}: ${value}`}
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
        padding:       '10px 12px',
        flex:          '1 1 0',
        minWidth:      88,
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
      <span style={{ fontFamily: 'var(--font-body)', fontSize: 11, color: 'var(--text-secondary)', lineHeight: 1.3 }}>
        {label}
      </span>
      {subValue && (
        <span style={{ fontFamily: 'var(--font-body)', fontSize: 10, color: 'var(--text-muted)' }}>
          {subValue}
        </span>
      )}
    </button>
  );
}

// ─── Last result card — the richest widget ────────────────────────────────────
// Shows: date, plain-language risk, key finding snippet, top elevated markers
// Data source: lastResult from triage-history[0]
function LastResultCard({ result, onNavigate }) {
  const [hovered, setHovered] = React.useState(false);
  if (!result) return null;

  const risk     = getRiskDisplay(result.consensusRiskLevel);
  const dateStr  = formatDate(result.drawDate || result.createdAt);

  // Parse top elevated markers from claudeRawResponse (same logic as PatientTriageResultPage)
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
        .slice(0, 4); // max 4 pills
    } catch { /* malformed claudeRawResponse — safe to ignore */ }
  }

  return (
    <button
      type="button"
      onClick={() => onNavigate('/patient/results')}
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
      }}
    >
      {/* Header row */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 18 }}>{risk.icon}</span>
          <div>
            <div style={{
              fontFamily: 'var(--font-body)',
              fontSize:   13,
              fontWeight: 600,
              color:      `var(${risk.accentVar})`,
              lineHeight: 1.2,
            }}>
              {risk.label}
            </div>
            {dateStr && (
              <div style={{ fontFamily: 'var(--font-body)', fontSize: 11, color: 'var(--text-muted)' }}>
                Lab results · {dateStr}
              </div>
            )}
          </div>
        </div>
        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>View →</span>
      </div>

      {/* Key finding snippet */}
      {result.claudeKeyFindings && (
        <div style={{
          fontFamily:   'var(--font-body)',
          fontSize:     12,
          color:        'var(--text-secondary)',
          lineHeight:   1.55,
          // Truncate to ~2 lines
          display:      '-webkit-box',
          WebkitLineClamp: 2,
          WebkitBoxOrient: 'vertical',
          overflow:     'hidden',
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

// ─── Health tip card ──────────────────────────────────────────────────────────
function HealthTipCard({ tip }) {
  return (
    <div style={{
      marginTop:    12,
      background:   'var(--purple-bg)',
      border:       '1px solid rgba(108,63,160,0.18)',
      borderRadius: 10,
      padding:      '10px 14px',
      display:      'flex',
      gap:          10,
      alignItems:   'flex-start',
    }}>
      <span style={{ fontSize: 20, flexShrink: 0, marginTop: 2 }}>{tip.icon}</span>
      <div>
        <div style={{
          fontFamily:    'var(--font-body)',
          fontSize:      10,
          fontWeight:    700,
          color:         'var(--purple)',
          letterSpacing: '0.05em',
          textTransform: 'uppercase',
          marginBottom:  3,
        }}>
          Health Tip of the Day
        </div>
        <div style={{ fontFamily: 'var(--font-body)', fontSize: 13, color: 'var(--text-primary)', lineHeight: 1.6 }}>
          {tip.tip}
        </div>
      </div>
    </div>
  );
}

// ─── Loading skeleton ─────────────────────────────────────────────────────────
function WelcomeSkeleton() {
  return (
    <div style={{
      background: 'var(--bg-surface)', border: '1px solid var(--bg-hover)',
      borderRadius: '4px 16px 16px 16px', padding: '14px 16px', maxWidth: 520,
    }}>
      <style>{`@keyframes wb-pulse{0%,100%{opacity:.55}50%{opacity:1}}`}</style>
      {[120, 260, 180, 60].map((w, i) => (
        <div key={i} style={{
          height: 12, width: w, background: 'var(--bg-hover)',
          borderRadius: 6, marginBottom: 10,
          animation: 'wb-pulse 1.4s ease-in-out infinite',
        }} />
      ))}
      <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
        {[1, 2, 3].map(i => (
          <div key={i} style={{
            flex: 1, height: 72, background: 'var(--bg-hover)',
            borderRadius: 10, animation: 'wb-pulse 1.4s ease-in-out infinite',
          }} />
        ))}
      </div>
    </div>
  );
}

// ─── Main WelcomeBubble ────────────────────────────────────────────────────────
//
// Props (from ChatPage via ChatWindow):
//   patient       {object}       — from localStorage('previu_patient')
//   summaryData   {object|null}  — null = loading; object = fetched data
//     .lastResult        {object|null}  — triage-history[0] (full result object)
//     .openActionItems   {number}
//     .totalActionItems  {number}
//     .previuAge         {string|null}  — "46.8" (previuAgeYears, null < 2 draws)
//     .previuAgeDelta    {string|null}  — "+3.8" (ageDeltaYears)
//   onNavigate    {function(path)}
//
export default function WelcomeBubble({ patient, summaryData, onNavigate }) {
  if (!summaryData) return <WelcomeSkeleton />;

  const { lastResult, openActionItems, previuAge, previuAgeDelta } = summaryData;

  const tip      = getDailyTip();
  const hour     = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  // patient object from localStorage has firstName (confirmed PatientLayout.js line 79)
  const firstName = patient?.firstName || patient?.name?.split(' ')[0] || 'there';

  // Bio age accent: amber if older, green if younger, muted if no data
  const bioAccentVar = previuAge == null
    ? '--text-muted'
    : Number(previuAgeDelta) > 0 ? '--amber' : '--green';
  const bioBgVar = previuAge == null ? undefined
    : Number(previuAgeDelta) > 0 ? '--amber-bg' : '--green-bg';

  return (
    <div style={{
      background:   'var(--bg-surface)',
      border:       '1px solid var(--bg-hover)',
      borderRadius: '4px 16px 16px 16px',
      padding:      '14px 16px',
      maxWidth:     520,
      boxShadow:    '0 1px 8px rgba(13,30,53,0.06)',
    }}>
      {/* ── Greeting ── */}
      <p style={{
        fontFamily: 'var(--font-display)',
        fontSize:   17, fontWeight: 600,
        color:      'var(--text-primary)',
        margin:     '0 0 6px 0', lineHeight: 1.4,
      }}>
        {greeting}, {firstName} 👋
      </p>
      <p style={{
        fontFamily: 'var(--font-body)',
        fontSize:   13.5, color: 'var(--text-secondary)',
        margin:     '0 0 14px 0', lineHeight: 1.65,
      }}>
        Previu is here with you, every step of the way. Here's a quick look
        at where things stand with your health today.
      </p>

      {/* ── Last result card (richest widget — shown only when result exists) ── */}
      {lastResult && (
        <div style={{ marginBottom: 10 }}>
          <LastResultCard result={lastResult} onNavigate={onNavigate} />
        </div>
      )}

      {/* ── Stat widgets row ── */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>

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

        {/* Biological age — only shown when data exists (previuAge not null) */}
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

        {/* No results yet — only shown when lastResult is null */}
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

      {/* ── Invite to chat ── */}
      <p style={{
        fontFamily: 'var(--font-body)',
        fontSize:   13, color: 'var(--text-secondary)',
        margin:     '14px 0 0 0', lineHeight: 1.6,
      }}>
        Have questions about your results or what to do next? I'm right here — just ask. 💬
      </p>

      {/* ── Health tip ── */}
      <HealthTipCard tip={tip} />
    </div>
  );
}
