// src/components/AppointmentsTabs.jsx
// Route-based tab bar shared by PatientAppointmentsPage and
// PatientLabTestsPage. The two pages are separate routes
// (/patient/appointments, /patient/lab-tests) but present as one
// "My Appointments" destination in the sidebar — this is what makes them
// read as tabs of the same section instead of two unrelated pages.
// Mirrors WalletBillingTabs.jsx.

import React from 'react';
import { NavLink } from 'react-router-dom';

export default function AppointmentsTabs() {
  return (
    <div className="tabs-bar">
      <NavLink
        to="/patient/appointments"
        className={({ isActive }) => `tab-btn${isActive ? ' active' : ''}`}
      >
        Appointments
      </NavLink>
      <NavLink
        to="/patient/lab-tests"
        className={({ isActive }) => `tab-btn${isActive ? ' active' : ''}`}
      >
        Lab Tests
      </NavLink>
    </div>
  );
}
