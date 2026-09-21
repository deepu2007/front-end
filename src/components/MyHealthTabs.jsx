// src/components/MyHealthTabs.jsx
// Route-based tab bar shared by PatientHealthTimeline and PatientCarePlanPage.
// The two pages are separate routes (/patient/timeline, /patient/care-plan)
// but present as one "My Health" destination in the sidebar — this is what
// makes them read as tabs of the same section instead of two unrelated
// pages. Mirrors WalletBillingTabs.jsx.

import React from 'react';
import { NavLink } from 'react-router-dom';

export default function MyHealthTabs() {
  return (
    <div className="tabs-bar">
      <NavLink
        to="/patient/timeline"
        className={({ isActive }) => `tab-btn${isActive ? ' active' : ''}`}
      >
        Health Story
      </NavLink>
      <NavLink
        to="/patient/care-plan"
        className={({ isActive }) => `tab-btn${isActive ? ' active' : ''}`}
      >
        Care Plan
      </NavLink>
    </div>
  );
}
