// src/components/PatientLayout.js
// Patient-facing AppShell — mirrors Layout.js exactly.
// Same Topbar/Sidebar structure, same CSS classes, same nav pattern.
//
// IA cleanup (Aug 2026): the sidebar had grown to 13 flat items, several of
// them actions rather than destinations. Trimmed to 9 by:
//   - Book Appointment  → still routes to /patient/appointments/book, now
//     reached via the "+ Book Appointment" button on My Appointments
//   - Upload Report     → still routes to /patient/upload, now reached via
//     the "+ Upload" button on My Documents
//   - My Biological Age → still routes to /patient/previu-age, now reached
//     via the "View full breakdown →" link on My Health Story
//   - My Plan           → folded into Wallet & Billing as a second tab
//     (still routes to /patient/subscription)
// No routes were removed, so no redirects were needed — every dropped nav
// item is still one click away from its new home.

import React, { useState, useCallback, useEffect } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import {
  profileGateStatus,
  isSymptomLogComplete,
  firstIncompleteAnchor,
  HEALTH_PROFILE_ANCHOR,
  TOTAL_SYMPTOM_QUESTIONS,
} from '../utils/patientProfileCompleteness';
import { usePatient } from '../context/PatientContext';
import NotificationBell from './NotificationBell';
import AccountMenu from './AccountMenu';
import avatarTint from '../utils/avatarTint';
import Icon from './Icon';

// Tone for the sidebar/topbar plan chip. Guardian Dubai is a program rather
// than a tier the patient bought, so it gets its own colour instead of reading
// as just another paid plan — same distinction PlanBadge.jsx makes in the
// navigator portal. The chip stays here rather than reusing PlanBadge because
// it also carries the "Upgrade →" affordance and the renewal line.
function planChipTone(plan) {
  if (plan.guardianDubai) return 'badge-purple';
  return plan.isPaid ? 'badge-active' : 'badge-pending';
}

// Initials for a care-team member's avatar — same two-letter rule the Care
// Team page uses, so the same person is the same tile on both screens.
function personInitials(name) {
  if (!name) return '?';
  return name.trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
}

// The navigator assigned to this patient, pinned to the bottom of the sidebar.
//
// "Who is looking after me" was answerable only by opening Care Team and
// reading a list — which is the one question a patient shouldn't have to
// navigate to answer, least of all when something is wrong. It sits above the
// plan card so the two pinned cards read as one block: the person, then the
// plan.
//
// Three states, and the difference between the last two matters: a loaded team
// with no navigator is a patient nobody has been assigned to (the server logs a
// warning for exactly this), while a care team that hasn't loaded is simply
// unknown — saying "being assigned" to a patient who HAS a navigator would be
// a lie told by a failed fetch, so that case renders nothing at all.
function NavigatorCard({ careTeam, careNavigator, onClose }) {
  if (careTeam === null) return null;

  return (
    <NavLink to="/patient/care-team" onClick={onClose} className="sidebar-person-card">
      <div className="sidebar-person-card-label">Your navigator</div>
      {careNavigator ? (
        <div className="sidebar-person-card-row">
          <div className={`avatar avatar--sm ${avatarTint(careNavigator.name)}`} aria-hidden="true">
            {personInitials(careNavigator.name)}
          </div>
          <div className="sidebar-person-card-body">
            <div className="sidebar-person-card-name">{careNavigator.name}</div>
            <div className="sidebar-person-card-meta">Message →</div>
          </div>
        </div>
      ) : (
        <div className="sidebar-person-card-meta">
          Being assigned — see your care team →
        </div>
      )}
    </NavLink>
  );
}

// The same fact for small screens, where the sidebar is a drawer and the card
// above is behind a tap. CSS shows exactly one of the two: this chip is hidden
// above the sidebar breakpoint. Only rendered when there IS a navigator — the
// "being assigned" state is worth a card's worth of words, not a cramped chip.
function NavigatorChip({ careNavigator }) {
  if (!careNavigator) return null;

  return (
    <NavLink
      to="/patient/care-team"
      className="navigator-chip"
      title={`Your navigator: ${careNavigator.name}`}
    >
      <div className={`avatar avatar--sm ${avatarTint(careNavigator.name)}`} aria-hidden="true">
        {personInitials(careNavigator.name)}
      </div>
      <span className="navigator-chip-name">{careNavigator.name}</span>
    </NavLink>
  );
}

const PATIENT_NAV = [
  { to: '/patient/today',        icon: 'compass', label: 'Today',           section: null     },
  { to: '/patient/chat',         icon: 'chat', label: 'Previu Assistant',  section: null     },
  { to: '/patient/timeline',     icon: 'trend', label: 'My Health Story',   section: 'Health' },
  { to: '/patient/records',      icon: 'folder', label: 'My Documents',      section: 'Health' },
  // Lab Tests merges "My Lab Tests" and "Order Lab Test" — patients don't distinguish these
  { to: '/patient/lab-tests',    icon: 'vial', label: 'Lab Tests',         section: 'Health' },
  { to: '/patient/care-team',    icon: 'stethoscope', label: 'Care Team',         section: 'Health' },
  { to: '/patient/appointments', icon: 'calendar', label: 'My Appointments',   section: 'Health' },
  { to: '/patient/care-plan',    icon: 'clipboard', label: 'My Care Plan',      section: 'Health' },
  // Also covers /patient/subscription — that page is now the "Subscription"
  // tab inside Wallet & Billing rather than its own nav item.
  { to: '/patient/wallet', alsoActiveOn: ['/patient/subscription'], icon: 'wallet', label: 'Wallet & Billing', section: 'Account'},
  { to: '/patient/settings',     icon: 'settings', label: 'Settings',          section: 'Account'},
];

function PreviuLogo({ size = 32 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="pg1" x1="20" y1="10" x2="80" y2="90" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#5dd172"/>
          <stop offset="100%" stopColor="#1a7a3a"/>
        </linearGradient>
        <linearGradient id="pg2" x1="10" y1="10" x2="60" y2="80" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#3db85a"/>
          <stop offset="100%" stopColor="#156b30"/>
        </linearGradient>
      </defs>
      <path d="M20 10 L20 90 L38 90 L38 62 Q55 68 65 58 Q82 48 82 35 Q82 15 62 10 Z" fill="url(#pg2)"/>
      <path d="M38 10 Q80 10 80 35 Q80 55 50 60 L38 58 Z" fill="url(#pg1)" opacity="0.9"/>
      <path d="M44 28 L62 38 L44 48 Z" fill="white"/>
      <path d="M20 10 L38 10 L38 90 L20 90 Z" fill="#156b30" opacity="0.3"/>
    </svg>
  );
}

// Plan summary shown inside the account dropdown and, in a wider form, pinned
// to the bottom of the sidebar. A patient should be able to answer "what am I
// on?" from any screen without hunting for the billing page.
function PlanBlock({ plan }) {
  if (!plan || plan.loading) return null;
  return (
    <NavLink
      to="/patient/subscription"
      style={{
        display: 'block', padding: '11px 16px', textDecoration: 'none',
        borderBottom: '1px solid var(--bg-canvas)',
      }}
      onMouseEnter={e => { e.currentTarget.style.background = 'var(--bg-subtle)'; }}
      onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span className={`badge ${planChipTone(plan)}`}>
          {plan.guardianDubai ? '🇦🇪 ' : ''}{plan.label}
        </span>
        {!plan.isPaid && (
          <span style={{ fontSize: 11, color: 'var(--brand-accent)', fontWeight: 600 }}>
            Upgrade →
          </span>
        )}
      </div>
      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
        {plan.coveredBySubscriber ? plan.detail : `Your plan · ${plan.detail}`}
      </div>
    </NavLink>
  );
}

/**
 * The one place a patient can always hand over a report.
 *
 * Upload used to live only inside My Documents — a filing-cabinet metaphor for
 * an action that is the product's core loop ("every blood draw adds to your
 * longitudinal record"). The trigger is external: the patient walks out of a
 * lab holding a PDF or a photo of a report. They arrive with a file, not with a
 * screen in mind, so the action belongs in the chrome on every patient screen
 * rather than on a page they have to find first.
 *
 * Routes to the same /patient/upload flow every other entry point uses (My
 * Documents, the chat attach, onboarding). Four buttons is fine; four upload
 * implementations would let triage, identity-mismatch and consent capture drift
 * apart, and a report that silently skipped triage looks identical to one that
 * did not.
 *
 * .btn-accent, not .btn-primary: primary is brand-dark, which is also the
 * topbar's background.
 */
function UploadReportButton() {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      className="btn btn-accent topbar-upload"
      onClick={() => navigate('/patient/upload')}
      /* The label is hidden below 768px (see .topbar-upload), so the accessible
         name has to come from here rather than the button text. */
      aria-label="Upload report"
      title="Upload report"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
           strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <path d="M17 8l-5-5-5 5" />
        <path d="M12 3v12" />
      </svg>
      <span className="topbar-upload-label">Upload report</span>
    </button>
  );
}

export function PatientTopbar({ breadcrumbs = [], onMenuToggle }) {
  const { patient, plan, careNavigator, logout } = usePatient();
  const navigate = useNavigate();

  const initials = patient
    ? `${patient.firstName?.[0] ?? ''}${patient.lastName?.[0] ?? ''}`.toUpperCase()
    : 'P';

  return (
    <header className="topbar">
      <button
        className="hamburger-btn"
        onClick={onMenuToggle}
        aria-label="Toggle navigation menu"
        type="button"
      >
        ☰
      </button>

      <div className="topbar-logo">
        <PreviuLogo size={36} />
        <div>
          <div className="wordmark">PREVIU</div>
          <div className="tagline">Patient Portal</div>
        </div>
      </div>

      <nav className="topbar-breadcrumb">
        {breadcrumbs.map((crumb, i) => (
          <React.Fragment key={i}>
            {i > 0 && <span className="crumb-sep">/</span>}
            {i === breadcrumbs.length - 1
              ? <span className="crumb-active">{crumb.label}</span>
              : <span
                  style={{ cursor: 'pointer' }}
                  onClick={() => crumb.to && navigate(crumb.to)}
                >{crumb.label}</span>
            }
          </React.Fragment>
        ))}
      </nav>

      <div className="topbar-actions">
        <UploadReportButton />
        <span className="topbar-actions-sep" aria-hidden="true" />
        {/* Small screens only — see NavigatorChip. */}
        <NavigatorChip careNavigator={careNavigator} />
        {/* DEF-027: the patient topbar had NO bell at all — the navigator and
            doctor topbars had a non-functional one. Same component for all
            three; role='PATIENT' polls unread messages plus open urgent care
            plan actions. */}
        <NotificationBell role="PATIENT" patientId={patient?.id} plan={plan} />
        {/* Was a bare div that called logout() on a single click (and carried
            two conflicting title attributes). Now the same dropdown every
            other portal uses — see AccountMenu. */}
        <AccountMenu
          initials={initials}
          name={`${patient?.firstName ?? ''} ${patient?.lastName ?? ''}`.trim() || 'Patient'}
          role="Patient"
          secondary={patient?.phone || patient?.email}
          settingsTo="/patient/settings"
          onLogout={logout}
        >
          {/* Plan is repeated here as well as in the sidebar: on mobile the
              sidebar is behind the hamburger, so this is the only place it is
              reachable without opening the nav. */}
          <PlanBlock plan={plan} />
        </AccountMenu>
      </div>
    </header>
  );
}

export function PatientSidebar({ isOpen, onClose }) {
  let lastSection = null;
  const location = useLocation();
  const { plan, careTeam, careNavigator } = usePatient();

  return (
    <aside className={`sidebar${isOpen ? ' open' : ''}`}>
      {PATIENT_NAV.map((item) => {
        const showSection = item.section && item.section !== lastSection;
        if (item.section) lastSection = item.section;

        const matchesPath = (p) => location.pathname === p || location.pathname.startsWith(`${p}/`);
        const isActive = matchesPath(item.to) || (item.alsoActiveOn || []).some(matchesPath);

        return (
          <React.Fragment key={item.to}>
            {showSection && (
              <div className="sidebar-section">{item.section}</div>
            )}
            <NavLink
              to={item.to}
              className={`nav-item${isActive ? ' active' : ''}`}
              onClick={onClose}
            >
              <span className="nav-icon"><Icon name={item.icon} /></span>
              {item.label}
            </NavLink>
          </React.Fragment>
        );
      })}

      {/* Pinned to the bottom, the way the navigator/doctor sidebar pins its
          identity card — the person looking after this patient, then the plan
          they are on, both on screen on every patient route rather than only on
          the page that owns them. */}
      <NavigatorCard careTeam={careTeam} careNavigator={careNavigator} onClose={onClose} />

      {!plan?.loading && (
        <NavLink
          to="/patient/subscription"
          onClick={onClose}
          className="sidebar-plan-card"
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className={`badge ${planChipTone(plan)}`}>
              {plan.guardianDubai ? '🇦🇪 ' : ''}{plan.label}
            </span>
            {!plan.isPaid && (
              <span style={{ fontSize: 11, color: 'var(--brand-accent)', fontWeight: 700 }}>
                Upgrade →
              </span>
            )}
          </div>
          <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.55)', marginTop: 5 }}>
            {plan.coveredBySubscriber ? plan.detail : `Your plan · ${plan.detail}`}
          </div>
        </NavLink>
      )}
    </aside>
  );
}

// DEF-023: gender is a mandatory field on every current patient-creation path
// (self-registration, navigator creation, subscriber-added beneficiary all
// require it), but a legacy record predating that enforcement — or any
// future path that doesn't go through PatientDTO.CreateRequest — could still
// have it missing. Rather than the app silently guessing a gender in that
// case (the exact "don't assume" bug DEF-023 flagged), show this banner on
// every patient page and send them to Settings to fill it in themselves.
function MissingGenderBanner() {
  // profile (the live GET /api/patients/{id} record), not the login-cached
  // `patient` object — the latter never carries gender at all except when
  // PatientSettingsPage happens to have patched it into localStorage.
  const { profile } = usePatient();
  if (!profile || profile.gender) return null;

  return (
    <div className="alert alert-info" style={{ marginBottom: 20 }}>
      <Icon name="alert" size={15} />
      <span>
        Your profile is missing your gender — some health assessments depend on it.{' '}
        <NavLink to="/patient/settings" style={{ fontWeight: 700, textDecoration: 'underline' }}>
          Update your profile →
        </NavLink>
      </span>
    </div>
  );
}


// ── Profile completion gate ──────────────────────────────────────────────────
//
// A patient's labs are interpreted against their symptoms and history: the
// triage thresholds are calibrated with that context, and without it the engine
// is reading numbers in a vacuum. So the portal is held closed until the two
// mandatory intake sections are answered, with the one route that can answer
// them left open.
//
// It replaces a redirect loop. Onboarding used to be re-shown on every login to
// anyone who had skipped it, which neither collected the answers nor let the
// patient get on with anything. A gate that names what is missing and links
// straight to it does both.
//
// EXEMPT ROUTES — the gate must never cover the page that satisfies it:
//   /patient/settings   the Health Profile and Symptom Log live here
//   /patient/onboarding the first-run intake, which asks the same questions
// Everything else in the portal is behind it.
const GATE_EXEMPT_PATHS = ['/patient/settings', '/patient/onboarding'];

const GATE_API_BASE = process.env.REACT_APP_API_URL
  || 'https://previuagenticplatform-production.up.railway.app/api';

// sessionStorage key for "this patient closed the gate" — scoped per patient
// id so a shared browser (e.g. a kiosk, or a navigator's demo device) can't
// leak one patient's dismissal onto the next patient who logs in on it.
const gateDismissKey = patientId => `previu_gate_dismissed_${patientId}`;

function ProfileCompletionGate() {
  const { patient, profile } = usePatient();
  const location = useLocation();
  const [answeredCount, setAnsweredCount] = useState(null);
  const [dismissed, setDismissed] = useState(false);

  const patientId = patient?.id;

  // Re-read on every patientId change (covers a fresh login replacing an
  // earlier session's patient in the same tab) rather than once on mount —
  // sessionStorage is the source of truth, this just mirrors it into state
  // so closing the gate can trigger a re-render.
  useEffect(() => {
    if (!patientId) { setDismissed(false); return; }
    setDismissed(sessionStorage.getItem(gateDismissKey(patientId)) === '1');
  }, [patientId]);

  // Re-checked on every navigation, not once on mount.
  //
  // The shell stays mounted while the patient is on Settings answering the
  // questionnaire, so a count fetched once would still be the pre-answer count
  // when they navigate away — putting the wall straight back up over a profile
  // they had just completed. Cheap to repeat: one small GET per route change,
  // and it stops entirely once the count is complete.
  useEffect(() => {
    if (!patientId) { setAnsweredCount(null); return; }
    if (isSymptomLogComplete(answeredCount, profile)) return;   // nothing left to learn
    let cancelled = false;
    fetch(`${GATE_API_BASE}/patients/${patientId}/symptoms`, {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${localStorage.getItem('previu_token')}`,
      },
    })
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (cancelled) return;
        const n = Array.isArray(data?.currentAnswers) ? data.currentAnswers.length : null;
        setAnsweredCount(n);
      })
      // Fail OPEN. A gate that closes because a request failed locks a patient
      // out of their own records over a network blip, and the cost of letting
      // an incomplete profile through for one session is a softer failure than
      // that by a wide margin.
      // Fail open at the flat total, which clears any patient's bar including a
      // female patient's twenty — a smaller number would fail open for men and
      // still hold women behind a network error.
      .catch(() => { if (!cancelled) setAnsweredCount(TOTAL_SYMPTOM_QUESTIONS); });
    return () => { cancelled = true; };
  }, [patientId, location.pathname, answeredCount, profile]);

  const status = profileGateStatus(profile, answeredCount);
  const onExemptPath = GATE_EXEMPT_PATHS.some(
    p => location?.pathname === p || location?.pathname?.startsWith(`${p}/`));

  // Nothing until both inputs have landed — see profileGateStatus. Flashing a
  // wall at a patient who has in fact finished is worse than a late wall.
  if (!status.ready || status.complete || onExemptPath || dismissed) return null;

  const missing = [];
  if (!status.healthProfileComplete) missing.push('Health Profile');
  if (!status.symptomLogComplete) {
    missing.push(`Symptom Log (${status.answeredCount} of ${status.totalQuestions} answered)`);
  }

  // Dismissing doesn't mark anything complete — it's still incomplete on
  // every source of truth (the profile, the symptom count). It only writes
  // to sessionStorage, so closing the gate is a per-session "not now": it
  // comes right back the next time this patient logs in, until they
  // actually finish it.
  function dismiss() {
    if (patientId) sessionStorage.setItem(gateDismissKey(patientId), '1');
    setDismissed(true);
  }

  return (
    <div className="patient-gate" role="dialog" aria-modal="true"
         aria-labelledby="patient-gate-title"
         onKeyDown={e => { if (e.key === 'Escape') dismiss(); }}>
      <div className="patient-gate-card" style={{ position: 'relative' }}>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Close — fill this in later"
          className="patient-gate-close"
        >
          ✕
        </button>
        <div className="patient-gate-icon" aria-hidden="true"><Icon name="stethoscope" size={30} /></div>
        <h2 id="patient-gate-title" className="patient-gate-title">
          One step before we can read your results
        </h2>
        <p className="patient-gate-body">
          Your lab results are interpreted against your health history and
          symptoms — without them we would be reading numbers with no context.
          Please complete the following:
        </p>
        <ul className="patient-gate-list">
          {missing.map(m => <li key={m}>{m}</li>)}
        </ul>
        {/*
          Deep-linked to the section that is actually missing, not just to
          /patient/settings. The page opens on Edit Profile and Password, with
          Health Profile several screens below — a new patient told to complete
          their health profile and dropped at the top of a long settings page
          cannot tell that they have arrived.
        */}
        <NavLink
          to={`/patient/settings#${firstIncompleteAnchor(status) || HEALTH_PROFILE_ANCHOR}`}
          className="btn btn-primary patient-gate-cta"
        >
          {status.healthProfileComplete
            ? 'Complete my symptom log →'
            : 'Complete my health profile →'}
        </NavLink>
        <p className="patient-gate-note">
          It takes a few minutes, and you only need to do it once. Everything
          else unlocks as soon as you are done — or close this and pick it up
          later from Settings.
        </p>
      </div>
    </div>
  );
}

export function PatientAppShell({ children, breadcrumbs }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const toggleMenu = useCallback(() => setMenuOpen(prev => !prev), []);
  const closeMenu  = useCallback(() => setMenuOpen(false), []);

  return (
    <div className="app-shell">
      <PatientTopbar breadcrumbs={breadcrumbs} onMenuToggle={toggleMenu} />
      <PatientSidebar isOpen={menuOpen} onClose={closeMenu} />
      {menuOpen && (
        <div className="sidebar-overlay" onClick={closeMenu} aria-hidden="true" />
      )}
      <main className="main-content">
        <MissingGenderBanner />
        {children}
      </main>
      <ProfileCompletionGate />
    </div>
  );
}


