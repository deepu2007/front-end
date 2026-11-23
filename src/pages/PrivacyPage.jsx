// src/pages/PrivacyPage.jsx
// Route: /privacy: public. The privacy notice, the terms of use and the Grievance Officer's contact
// (DPDP Act 2023 §5 and §13, audit F-23 tasks D10, D11 and D6).
//
// The notice and terms text is supplied and approved by counsel, so the two sections below are
// placeholders until it arrives; nothing links here yet. The Grievance Officer is Rakesh Menon.
//
// Styling: shared index.css classes only (.public-page, .page-header, .card).

import React from 'react';

export default function PrivacyPage() {
  return (
    <main className="public-page">
      <div className="page-header">
        <h1 className="page-title">Privacy</h1>
      </div>

      <section className="card" aria-labelledby="privacy-notice">
        <div className="card-title" id="privacy-notice">How we use your data</div>
        <p>To be published.</p>
      </section>

      <section className="card" aria-labelledby="privacy-terms">
        <div className="card-title" id="privacy-terms">Terms of use</div>
        <p>To be published.</p>
      </section>

      <section className="card" aria-labelledby="privacy-grievance">
        <div className="card-title" id="privacy-grievance">Grievance Officer</div>
        <p>
          <strong>Rakesh Menon</strong><br />
          <a href="mailto:rakesh@previu.health">rakesh@previu.health</a> · <a href="tel:+919633996992">9633996992</a>
        </p>
      </section>
    </main>
  );
}
