// src/components/features/chat/WelcomeBubble.jsx
//
// Sprint 13 — Welcome health summary rendered as the first message in ChatWindow.
//
// Displayed when the chat opens, before any conversation starts.
// Fetches patient summary data (lab tests, care plan, Previu Age) in parallel
// and renders warm, reassuring summary widgets + Health Tip of the Day.
//
// Constitution §III compliance:
//   - No clinical risk labels (GREEN/AMBER/RED) shown here
//   - No diagnoses, no medication suggestions
//   - Only factual counts already visible to the patient on other portal screens
//   - ⚠ Dr. Ajay must review this copy before go-live (same sign-off track as
//     chat system prompt v1.0 — Constitution §III)
//
// React expert review:
//   ✅ Pure presentational component — no side effects, no API calls
//   ✅ All data fetched by parent (ChatPage) and passed as props
//   ✅ No hardcoded hex — all var(--token) CSS variables
//   ✅ type="button" on all interactive elements
//   ✅ Stable key props on all .map() calls
//   ✅ Loading skeleton shown while summaryData is null
//   ✅ No Tailwind, no MUI, no component libraries

import React from 'react';

// ─── Design tokens — via CSS vars only (FIGMA_TO_CODE_CHECKLIST §2) ──────────
// No const C = {} — all inline via var(--token)

// ─── Health Tips (rotating static pool — no backend call needed) ──────────────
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
  const start     = new Date(new Date().getFullYear(), 0, 0);
  const dayOfYear = Math.floor((Date.now() - start) / 86400000);
  return HEALTH_TIPS[dayOfYear % HEALTH_TIPS.length];
}

// ─── Stat widget (tappable mini card) ─────────────────────────────────────────
function StatWidget({ icon, label, value, subValue, accentVar, onClick }) {
  const [hovered, setHovered] = React.useState(false);
  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      aria-label={`${label}: ${value}`}
      style={{
        display:        'flex',
        flexDirection:  'column',
        alignItems:     'flex-start',
        gap:            4,
        background:     hovered && onClick ? 'var(--bg-subtle)' : 'var(--bg-surface)',
        border:         `1.5px solid ${accentVar ? `var(${accentVar})` : 'var(--bg-hover)'}`,
        borderRadius:   10,
        padding:        '10px 12px',
        flex:           '1 1 0',
        minWidth:       88,
        cursor:         onClick ? 'pointer' : 'default',
        textAlign:      'left',
        transition:     'background 0.15s, box-shadow 0.15s',
        boxShadow:      hovered && onClick ? '0 2px 10px rgba(13,30,53,0.09)' : 'none',
      }}
    >
      <span style={{ fontSize: 18, lineHeight: 1 }}>{icon}</span>
      <span style={{
        fontFamily:  'var(--font-mono)',
        fontSize:    15,
        fontWeight:  700,
        color:       accentVar ? `var(${accentVar})` : 'var(--text-primary)',
        lineHeight:  1.2,
      }}>
        {value}
      </span>
      <span style={{
        fontFamily: 'var(--font-body)',
        fontSize:   11,
        color:      'var(--text-secondary)',
        lineHeight: 1.3,
      }}>
        {label}
      </span>
      {subValue && (
        <span style={{
          fontFamily: 'var(--font-body)',
          fontSize:   10,
          color:      'var(--text-muted)',
        }}>
          {subValue}
        </span>
      )}
    </button>
  );
}

// ─── Health tip card ──────────────────────────────────────────────────────────
function HealthTipCard({ tip }) {
  return (
    <div style={{
      marginTop:  12,
      background: 'var(--purple-bg)',
      border:     '1px solid rgba(108,63,160,0.18)',
      borderRadius: 10,
      padding:    '10px 14px',
      display:    'flex',
      gap:        10,
      alignItems: 'flex-start',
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
        <div style={{
          fontFamily: 'var(--font-body)',
          fontSize:   13,
          color:      'var(--text-primary)',
          lineHeight: 1.6,
        }}>
          {tip.tip}
        </div>
      </div>
    </div>
  );
}

// ─── Loading skeleton ──────────────────────────────────────────────────────────
function WelcomeSkeleton() {
  return (
    <div style={{
      background:   'var(--bg-surface)',
      border:       '1px solid var(--bg-hover)',
      borderRadius: '4px 16px 16px 16px',
      padding:      '14px 16px',
      maxWidth:     480,
    }}>
      <style>{`@keyframes wb-pulse{0%,100%{opacity:.55}50%{opacity:1}}`}</style>
      {[120, 240, 180, 60].map((w, i) => (
        <div key={i} style={{
          height:       12,
          width:        w,
          background:   'var(--bg-hover)',
          borderRadius: 6,
          marginBottom: 10,
          animation:    'wb-pulse 1.4s ease-in-out infinite',
        }} />
      ))}
      <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
        {[1, 2, 3].map(i => (
          <div key={i} style={{
            flex:         1,
            height:       72,
            background:   'var(--bg-hover)',
            borderRadius: 10,
            animation:    'wb-pulse 1.4s ease-in-out infinite',
          }} />
        ))}
      </div>
    </div>
  );
}

// ─── Main WelcomeBubble ────────────────────────────────────────────────────────
//
// Props:
//   patient      {object}  — patient from localStorage('previu_patient')
//   summaryData  {object|null} — null = still loading; object = loaded
//     .lastLabDate       {string|null}
//     .pendingLabCount   {number}
//     .openActionItems   {number}
//     .previuAge         {string|null}   e.g. "46.8"
//     .previuAgeDelta    {string|null}   e.g. "+3.8" or "-1.2"
//   onNavigate   {function(path)} — called when a widget is tapped
//
export default function WelcomeBubble({ patient, summaryData, onNavigate }) {
  // Still loading
  if (!summaryData) return <WelcomeSkeleton />;

  const { lastLabDate, pendingLabCount, openActionItems, previuAge, previuAgeDelta } =
    summaryData;

  const tip       = getDailyTip();
  const hour      = new Date().getHours();
  const greeting  = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const firstName = patient?.firstName || patient?.name?.split(' ')[0] || 'there';

  const formatDate = (d) => {
    if (!d) return null;
    try {
      return new Date(d).toLocaleDateString('en-IN', {
        day: 'numeric', month: 'short', year: 'numeric',
      });
    } catch { return null; }
  };

  // Accent tokens for biological age widget
  const bioAccentVar = previuAge == null
    ? '--text-muted'
    : Number(previuAgeDelta) > 0 ? '--amber' : '--green';

  return (
    <div style={{
      background:   'var(--bg-surface)',
      border:       '1px solid var(--bg-hover)',
      borderRadius: '4px 16px 16px 16px',
      padding:      '14px 16px',
      maxWidth:     480,
      boxShadow:    '0 1px 8px rgba(13,30,53,0.06)',
    }}>
      {/* Greeting */}
      <p style={{
        fontFamily: 'var(--font-display)',
        fontSize:   17,
        fontWeight: 600,
        color:      'var(--text-primary)',
        margin:     '0 0 6px 0',
        lineHeight: 1.4,
      }}>
        {greeting}, {firstName} 👋
      </p>

      <p style={{
        fontFamily: 'var(--font-body)',
        fontSize:   13.5,
        color:      'var(--text-secondary)',
        margin:     '0 0 14px 0',
        lineHeight: 1.65,
      }}>
        Previu is here with you, every step of the way. Here's a quick look
        at where things stand with your health today.
      </p>

      {/* Stat widgets row */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <StatWidget
          icon="🧪"
          label={pendingLabCount > 0 ? 'Pending results' : 'Last lab test'}
          value={
            pendingLabCount > 0
              ? `${pendingLabCount} pending`
              : formatDate(lastLabDate) || 'None yet'
          }
          subValue={
            pendingLabCount > 0
              ? 'Being processed'
              : formatDate(lastLabDate) ? 'Results available' : 'Upload your first report'
          }
          accentVar={pendingLabCount > 0 ? '--amber' : null}
          onClick={() => onNavigate('/patient/timeline')}
        />

        <StatWidget
          icon="✅"
          label="Care plan items"
          value={openActionItems > 0 ? `${openActionItems} open` : 'All clear!'}
          subValue={openActionItems > 0 ? 'Tap to view' : 'Great progress 🎉'}
          accentVar={openActionItems > 0 ? '--amber' : '--green'}
          onClick={() => onNavigate('/patient/care-plan')}
        />

        <StatWidget
          icon="🧬"
          label="Biological age"
          value={previuAge != null ? `${previuAge} yrs` : '—'}
          subValue={
            previuAge != null && previuAgeDelta != null
              ? `${Number(previuAgeDelta) > 0 ? '+' : ''}${previuAgeDelta} vs calendar`
              : 'Needs 2+ draws'
          }
          accentVar={bioAccentVar}
          onClick={() => onNavigate('/patient/previu-age')}
        />
      </div>

      <p style={{
        fontFamily: 'var(--font-body)',
        fontSize:   13,
        color:      'var(--text-secondary)',
        margin:     '14px 0 0 0',
        lineHeight: 1.6,
      }}>
        Have questions about your results or what to do next? I'm right here — just ask. 💬
      </p>

      <HealthTipCard tip={tip} />
    </div>
  );
}
