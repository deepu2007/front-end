# Cardiac Lab Triage — Integration Guide

## Files to add to your repo

```
src/
├── components/
│   └── labtriage/
│       ├── LabTriageEngine.js   ← core shared logic & UI
│       ├── LabTriageTab.js      ← thin wrapper for PatientDetailPage tab
│       └── labtriage.css        ← all styles (Previu brand tokens)
└── pages/
    └── LabTriagePage.js         ← standalone sidebar page
```

---

## 1. App.js — add the new route

```jsx
// At the top, add import:
import LabTriagePage from './pages/LabTriagePage';

// Inside your <Routes> (alongside other protected routes):
<Route path="/lab-triage" element={<LabTriagePage />} />
```

---

## 2. Layout.js — add sidebar nav item

Find the array or JSX block where sidebar nav links are defined
(look for links to `/dashboard`, `/patients`, `/appointments`, etc.)
and add the Lab Triage entry in the clinical section:

```jsx
// Add this nav link — place it after Appointments, before Doctors:
{
  path: '/lab-triage',
  label: 'Lab Triage',
  icon: '🔬',          // or swap for your icon component
}
```

If your sidebar renders links as JSX directly, add:

```jsx
<NavLink to="/lab-triage" className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>
  <span className="nav-icon">🔬</span>
  <span className="nav-label">Lab Triage</span>
</NavLink>
```

---

## 3. PatientDetailPage.js — add 6th tab

### 3a. Import at top of file
```jsx
import LabTriageTab from '../components/labtriage/LabTriageTab';
```

### 3b. Add to your tabs array / tab header list

Find where tabs are defined — typically something like:
```jsx
const TABS = ['Overview', 'Appointments', 'Health Records', 'Addresses', 'Notes'];
// Change to:
const TABS = ['Overview', 'Appointments', 'Health Records', 'Addresses', 'Notes', 'Lab Triage'];
```

Or if tabs are rendered inline:
```jsx
// Add alongside the other tab buttons:
<button
  className={activeTab === 'lab-triage' ? 'tab active' : 'tab'}
  onClick={() => setActiveTab('lab-triage')}
>
  🔬 Lab Triage
</button>
```

### 3c. Add the tab panel

Find the section that renders tab content (the `if (activeTab === ...)` or `switch` block)
and add:

```jsx
{activeTab === 'lab-triage' && (
  <LabTriageTab patient={patient} />
)}
```

Where `patient` is the patient object already loaded in PatientDetailPage state
(the same one passed to Overview, etc.).

---

## 4. CSS note

`labtriage.css` uses these CSS variables that must already be defined in your `index.css`:

```css
--brand-dark:   #0d1e35
--brand-accent: #b8843a
--brand-green:  #2d7a4f
--bg-canvas:    #f0ece4
--bg-surface:   #ffffff
```

These are confirmed present in your design system — no changes needed.

---

## 5. No backend changes required

The triage calls the Anthropic API directly from the browser.
No new Spring Boot endpoints or DB migrations are needed at this stage.

When Health Records (next feature) is built, triage results will be
POSTed to a new `/api/health-records` endpoint and stored against the patient.

---

## Patient object shape expected by LabTriageEngine

```js
{
  firstName: 'Riya',
  lastName: 'Sharma',
  age: 52,          // computed field from backend
  gender: 'FEMALE',
  bloodType: 'O+',
}
```

These fields are all present in your existing `PatientDTO` / patient state —
no changes needed.
