// src/components/chat/SubscriberSearchPicker.jsx
//
// Type-ahead subscriber picker for Navigators/Admins — mirrors
// PatientSearchPicker.jsx exactly (same shape, same reasoning: reuses an
// existing search endpoint rather than a flat list, since the subscriber
// set could grow into the hundreds the same way a navigator's patient set
// does). Backs two call sites:
//   - SubscriberLinkPanel.jsx (Navigator linking a patient to a subscriber)
//   - TeamInboxPage.jsx (Navigator starting a new Subscriber↔Navigator chat)

import React, { useState, useEffect, useRef } from 'react';
import { subscriberSearchAPI } from '../../services/api';

function initials(name) {
  if (!name) return '?';
  return name.trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
}

export default function SubscriberSearchPicker({ onSelect, onClose }) {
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
      subscriberSearchAPI.search(query.trim())
        .then((res) => {
          // Defensive, same as PatientSearchPicker.jsx — never trust a
          // response shape enough to skip this check.
          setResults(Array.isArray(res.data) ? res.data : []);
        })
        .catch((e) => setError(e.response?.data?.message || e.message || 'Search failed.'))
        .finally(() => setLoading(false));
    }, 300);
    return () => clearTimeout(debounceRef.current);
  }, [query]);

  async function handlePick(subscriber) {
    setStarting(subscriber.id);
    try {
      await onSelect({ id: subscriber.id, name: `${subscriber.firstName} ${subscriber.lastName}` });
    } finally {
      setStarting(null);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Find a subscriber"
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
          background: 'var(--bg-surface)', borderRadius: 14, overflow: 'hidden',
          boxShadow: '0 12px 40px rgba(0,0,0,0.25)',
        }}
      >
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '14px 18px', borderBottom: '1px solid var(--border)',
        }}>
          <div style={{ fontFamily: "'Playfair Display', serif", fontSize: 16, color: 'var(--brand-dark)' }}>
            Find a subscriber
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{ border: 'none', background: 'none', fontSize: 18, cursor: 'pointer', color: 'var(--text-muted)' }}
          >
            ✕
          </button>
        </div>

        <div style={{ padding: '12px 18px', borderBottom: '1px solid var(--border)' }}>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name or email…"
            aria-label="Search subscribers"
            style={{
              width: '100%', padding: '9px 14px', borderRadius: 20,
              border: '1.5px solid var(--border)', fontSize: 13.5, outline: 'none',
              fontFamily: 'inherit', boxSizing: 'border-box',
            }}
          />
        </div>

        <div style={{ overflowY: 'auto', flex: 1, minHeight: 100 }}>
          {!query.trim() && (
            <div style={{ padding: 20, fontSize: 13, color: 'var(--text-muted)' }}>
              Start typing a subscriber's name or email.
            </div>
          )}
          {loading && (
            <div style={{ padding: 20, fontSize: 13, color: 'var(--text-muted)' }}>Searching…</div>
          )}
          {error && (
            <div style={{ padding: 20, fontSize: 13, color: 'var(--red)' }}>{error}</div>
          )}
          {!loading && !error && query.trim() && results.length === 0 && (
            <div style={{ padding: 20, fontSize: 13, color: 'var(--text-muted)' }}>
              No subscribers found for "{query.trim()}".
            </div>
          )}

          {results.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => handlePick(s)}
              disabled={starting === s.id}
              style={{
                width: '100%', display: 'flex', alignItems: 'center', gap: 10,
                padding: '12px 18px', border: 'none', borderBottom: '1px solid var(--border)',
                background: 'transparent', cursor: starting === s.id ? 'not-allowed' : 'pointer',
                textAlign: 'left', fontFamily: 'inherit',
              }}
            >
              <div style={{
                width: 32, height: 32, borderRadius: '50%', flexShrink: 0,
                background: 'var(--brand-accent)', color: 'var(--bg-surface)', display: 'flex',
                alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700,
              }}>
                {initials(`${s.firstName} ${s.lastName}`)}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13.5, color: 'var(--text-primary)', fontWeight: 600 }}>
                  {s.firstName} {s.lastName}
                </div>
                {s.email && <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{s.email}</div>}
              </div>
              {starting === s.id && <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>⏳</span>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
