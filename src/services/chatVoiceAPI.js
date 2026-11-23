// src/services/chatVoiceAPI.js
//
// Ask Previu by voice: GET /api/chat/voice/config, POST /api/chat/voice/transcribe
// (a recording → text) and POST /api/chat/voice/speak (text → base64 WAV).
// Sarvam does the speech on the server; the browser only records and plays.
//
// Deliberately bare fetch, not the axios client in api.js, for the reason
// chatTranslateAPI.js gives: that client's 401/403 interceptor logs the patient
// out, and a voice failure must never do that. These paths are on
// sessionExpiry.js's NEVER_ENDS_SESSION list. Every failure comes back as
// { ok:false, reason } and never rejects, so the chat carries on by typing.

import { getLanguage } from './languageAPI';

const API_BASE = import.meta.env.REACT_APP_API_URL
  || 'https://previuagenticplatform-production.up.railway.app/api';

const TRANSCRIBE_TIMEOUT_MS = 20000;
const SPEAK_TIMEOUT_MS = 15000;

const auth = () => {
  const jwt = localStorage.getItem('previu_token');
  return jwt ? { Authorization: `Bearer ${jwt}` } : {};
};

async function call(path, init, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${API_BASE}/chat/voice/${path}`, { ...init, signal: controller.signal });
    const body = await response.json().catch(() => null);
    if (!response.ok) return { ok: false, reason: body?.reason || `HTTP_${response.status}` };
    return body || { ok: false, reason: 'BAD_RESPONSE' };
  } catch (err) {
    return { ok: false, reason: err?.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The language voice opens in for this patient: their preferred language when
 * the server has voice on for it, otherwise null (no mic, no Listen button).
 * Phase 1 is English only, so a Hindi or Malayalam patient gets null until the
 * backend lists their language.
 * @returns {Promise<'en'|'hi'|'ml'|null>}  never rejects
 */
export async function getVoiceLanguage() {
  const config = await call('config', { headers: auth() }, 8000);
  if (!config?.enabled || !Array.isArray(config.languages)) return null;
  const preferred = await getLanguage();
  const lang = preferred.ok ? preferred.preferredLanguage : 'en';
  return config.languages.includes(lang) ? lang : null;
}

/** @returns {Promise<{ok:boolean, text?:string, reason?:string}>}  never rejects */
export function transcribe(blob, language) {
  const form = new FormData();
  form.append('audio', blob, 'voice');
  form.append('language', language);
  return call('transcribe', { method: 'POST', headers: auth(), body: form }, TRANSCRIBE_TIMEOUT_MS);
}

/** @returns {Promise<{ok:boolean, audio?:string, mimeType?:string, reason?:string}>}  never rejects */
export function speak(text, language) {
  return call('speak', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...auth() },
    body: JSON.stringify({ text, language }),
  }, SPEAK_TIMEOUT_MS);
}
