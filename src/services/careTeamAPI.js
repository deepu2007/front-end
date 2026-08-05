// src/services/careTeamAPI.js
//
// The patient's care team — GET /api/patients/{patientId}/care-team.
//
// DEF-018 / DEF-019 / DEF-032. Before this endpoint existed, the Care Team page
// rendered the CONVERSATION list, so the care team was implicitly defined as
// "whoever I happen to have a chat thread with". A doctor's role came from the
// thread rather than from the person (DEF-018 showed a doctor as "Navigator"),
// and a doctor with a real appointment but no thread yet was invisible
// (DEF-019).
//
// The care team is the patient's assigned navigator plus the doctors they have a
// non-cancelled appointment with. It exists whether or not anyone has messaged.
// See PatientCareTeamController for the membership rules.
//
// Uses the same fetch + JWT + session-expiry convention as chatMessagingAPI.js
// rather than the axios `api` instance, so the two calls this page makes behave
// identically on a 401.

const API_BASE = process.env.REACT_APP_API_URL
  || 'https://previuagenticplatform-production.up.railway.app/api';

function authHeaders() {
  const jwt = localStorage.getItem('previu_token');
  return {
    'Content-Type': 'application/json',
    ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}),
  };
}

async function handle(response) {
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      localStorage.removeItem('previu_token');
      window.location.href = '/login?reason=session_expired';
      throw new Error('Session expired');
    }
    const err = await response.json().catch(() => ({}));
    throw new Error(err?.message || `Could not load your care team (${response.status})`);
  }
  return response.json();
}

export const careTeamAPI = {
  /**
   * @returns {Promise<Array<{
   *   id: string, name: string, role: 'DOCTOR'|'NAVIGATOR',
   *   specialty: ?string, conversationId: ?string, conversationType: string
   * }>>}
   *
   * conversationId is null when no thread has been started with that member yet.
   * That is the normal case for a newly-assigned doctor, not an error — the
   * caller creates the thread on first message.
   */
  list: (patientId) =>
    fetch(`${API_BASE}/patients/${patientId}/care-team`, { headers: authHeaders() })
      .then(handle),
};
