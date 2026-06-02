// src/components/ErrorBoundary.jsx
//
// Class component — React error boundaries must be class-based.
// Wraps any subtree; catches render/lifecycle errors and shows
// a graceful fallback instead of a white screen.
//
// Usage:
//   <ErrorBoundary label="Triage report">
//     <DoctorTriageView ... />
//   </ErrorBoundary>
//
//   // Custom fallback:
//   <ErrorBoundary fallback={<p>Something went wrong</p>}>
//     <RiskyComponent />
//   </ErrorBoundary>

import React from 'react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    // Log to console in dev; in production this is where you'd
    // send to Sentry / LogRocket etc.
    if (process.env.NODE_ENV !== 'production') {
      console.error('[ErrorBoundary]', this.props.label || '', error, info);
    }
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    // Custom fallback prop takes priority
    if (this.props.fallback) return this.props.fallback;

    const label = this.props.label || 'This section';

    return (
      <div style={{
        padding: '32px 24px',
        background: '#fdf0f0',
        border: '1px solid #f0b0b0',
        borderRadius: 12,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 12,
        textAlign: 'center',
        fontFamily: "'DM Sans', sans-serif",
      }}>
        <div style={{ fontSize: 28 }}>⚠️</div>
        <div style={{
          fontSize: 15, fontWeight: 500,
          color: '#9b2c2c',
          fontFamily: "'Playfair Display', serif",
        }}>
          {label} could not be displayed
        </div>
        <div style={{ fontSize: 13, color: '#6b7280', maxWidth: 320, lineHeight: 1.6 }}>
          Something went wrong rendering this section. The rest of the page is unaffected.
          {process.env.NODE_ENV !== 'production' && this.state.error && (
            <details style={{ marginTop: 8, textAlign: 'left' }}>
              <summary style={{ cursor: 'pointer', color: '#9b2c2c' }}>
                Error detail (dev only)
              </summary>
              <pre style={{
                fontSize: 11, marginTop: 6, whiteSpace: 'pre-wrap',
                color: '#6b7280', fontFamily: 'monospace',
              }}>
                {this.state.error.toString()}
              </pre>
            </details>
          )}
        </div>
        <button
          onClick={this.handleReset}
          style={{
            background: '#9b2c2c', color: '#fff', border: 'none',
            borderRadius: 8, padding: '8px 18px',
            fontSize: 13, fontWeight: 500, cursor: 'pointer',
            fontFamily: "'DM Sans', sans-serif",
          }}
        >
          Try again
        </button>
      </div>
    );
  }
}
