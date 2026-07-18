// src/components/chat/PatientSearchPicker.jsx
//
// Type-ahead patient picker for navigators starting a new PATIENT_NAVIGATOR
// conversation. NOT the same shape as NewConversationPicker.jsx (flat list)
// — a navigator's patient set is unrestricted and can run into the hundreds
// (per the hiring-ratio docs: "hire next navigator at 140 families"), so a
// flat dropdown doesn't scale the way it does for every other pairing in
// this chat feature (doctors/navigators are small, bounded sets).
//
// Reuses the EXISTING GET /api/patients/search endpoint (already built,
// already used by PatientListPage.js) rather than inventing new backend
// search logic — this component is purely a different frontend path onto
// data that was already searchable.

import React, { useState, useEffect, useRef } from 'react';
import { patientAPI } from '../../services/api';

function initials(name) {
  if (!name) return '?';
  return name.trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
}

export default function PatientSearchPicker({ onSelect, onClose }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [starting, setStarting] = useState(null);
  const debounceRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => { inputRef.current?.focus(); }, []);

  useEffect(() => {
    clearTimeout(debounceRef.current);
    if (!query.trim()) {
      setResults([]);
      return;
    }
    debounceRef.current = setTimeout(() => {
      setLoading(true);
      setError(null);
      patientAPI.list({ search: query.trim(), size: 15 })
        .then((res) => {
          const patients = res.data?.patients;
          // Defensive: this exact shape mismatch (a non-array reaching
          // results.map() below, with no ErrorBoundary on this page) already
          // crashed the whole app once — guard against it recurring for any
          // future response-shape change, not just this one.
          setResults(Array.isArray(patients) ? patients : []);
        })
        .catch((e) => setError(e.message || 'Search failed.'))
        .finally(() => setLoading(false));
    }, 300); // debounced — avoids firing a request on every keystroke
    return () => clearTimeout(debounceRef.current);
  }, [query]);

  async function handlePick(patient) {
    setStarting(patient.id);
    try {
      await onSelect({ id: patient.id, name: `${patient.firstName} ${patient.lastName}` });
    } finally {
      setStarting(null);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Message a patient"
      style={{
        position: 'fixed', inset: 0, background: 'rgba(13,30,53,0.45)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000,
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(400px, 92vw)', maxHeight: '70vh', display: 'flex', flexDirection: 'column',
          background: '#fff', borderRadius: 14, overflow: 'hidden',
          boxShadow: '0 12px 40px rgba(0,0,0,0.25)',
        }}
      >
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '14px 18px', borderBottom: '1px solid #ddd5c8',
        }}>
          <div style={{ fontFamily: "'Playfair Display', serif", fontSize: 16, color: '#0d1e35' }}>
            Message a patient
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{ border: 'none', background: 'none', fontSize: 18, cursor: 'pointer', color: '#9c9488' }}
          >
            ✕
          </button>
        </div>

        <div style={{ padding: '12px 18px', borderBottom: '1px solid #ddd5c8' }}>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name or phone…"
            aria-label="Search patients"
            style={{
              width: '100%', padding: '9px 14px', borderRadius: 20,
              border: '1.5px solid #ddd5c8', fontSize: 13.5, outline: 'none',
              fontFamily: 'inherit', boxSizing: 'border-box',
            }}
          />
        </div>

        <div style={{ overflowY: 'auto', flex: 1, minHeight: 100 }}>
          {!query.trim() && (
            <div style={{ padding: 20, fontSize: 13, color: '#9c9488' }}>
              Start typing a patient's name or phone number.
            </div>
          )}
          {loading && (
            <div style={{ padding: 20, fontSize: 13, color: '#9c9488' }}>Searching…</div>
          )}
          {error && (
            <div style={{ padding: 20, fontSize: 13, color: '#b22020' }}>{error}</div>
          )}
          {!loading && !error && query.trim() && results.length === 0 && (
            <div style={{ padding: 20, fontSize: 13, color: '#9c9488' }}>
              No patients found for "{query.trim()}".
            </div>
          )}

          {results.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => handlePick(p)}
              disabled={starting === p.id}
              style={{
                width: '100%', display: 'flex', alignItems: 'center', gap: 10,
                padding: '12px 18px', border: 'none', borderBottom: '1px solid #f0ece4',
                background: 'transparent', cursor: starting === p.id ? 'not-allowed' : 'pointer',
                textAlign: 'left', fontFamily: 'inherit',
              }}
            >
              <div style={{
                width: 32, height: 32, borderRadius: '50%', flexShrink: 0,
                background: '#b8843a', color: '#fff', display: 'flex',
                alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700,
              }}>
                {initials(`${p.firstName} ${p.lastName}`)}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13.5, color: '#1a1a2e', fontWeight: 600 }}>
                  {p.firstName} {p.lastName}
                </div>
                {p.phone && <div style={{ fontSize: 11.5, color: '#9c9488' }}>{p.phone}</div>}
              </div>
              {starting === p.id && <span style={{ fontSize: 12, color: '#9c9488' }}>⏳</span>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
