// tests/lib.js
// Shared scaffold for all Previu integration test suites.
//
// Exports: { test, skip, api, assert, results, state, BASE, EMAIL, PASS }
//
// Usage in a suite file:
//   import { test, skip, api, assert, state, EMAIL } from '../lib.js';

import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

// ── Load .env ─────────────────────────────────────────────────────────────────
const __dir = dirname(fileURLToPath(import.meta.url));
const envPath = resolve(__dir, '.env');
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, 'utf8').split('\n')) {
    const [k, ...v] = line.trim().split('=');
    if (k && !k.startsWith('#') && v.length) process.env[k] = v.join('=');
  }
}

export const BASE  = (process.env.PREVIU_API_URL || '').replace(/\/$/, '');
export const EMAIL = process.env.DOCTOR_EMAIL;
export const PASS  = process.env.DOCTOR_PASSWORD;

if (!BASE || !EMAIL || !PASS) {
  console.error('Missing env vars. Copy tests/.env.example to tests/.env and fill in values.');
  process.exit(1);
}

// ── Tiny test framework ───────────────────────────────────────────────────────

export const results = [];

export function assert(condition, message) {
  if (!condition) throw new Error(message);
}

export async function test(id, label, fn) {
  const start = Date.now();
  try {
    await fn();
    const ms = Date.now() - start;
    results.push({ id, label, pass: true, ms });
    process.stdout.write(`\x1b[32m✔\x1b[0m  ${id}  ${label.padEnd(55)} ${ms}ms\n`);
  } catch (err) {
    const ms = Date.now() - start;
    results.push({ id, label, pass: false, ms, error: err.message });
    process.stdout.write(`\x1b[31m✖\x1b[0m  ${id}  ${label.padEnd(55)} ${ms}ms\n`);
    process.stdout.write(`        \x1b[31m→ ${err.message}\x1b[0m\n`);
  }
}

export function skip(id, label, reason) {
  results.push({ id, label, pass: null, ms: 0, skip: reason });
  process.stdout.write(`\x1b[33m–\x1b[0m  ${id}  ${label.padEnd(55)} skipped: ${reason}\n`);
}

// Triage endpoints can take 30-120s (Claude + Railway latency).
// 150s abort prevents indefinite hang that Railway proxies report as "fetch failed".
const API_TIMEOUT_MS = 150_000;

export async function api(method, path, body, token) {
  const controller = new AbortController();
  const timer      = setTimeout(() => controller.abort(), API_TIMEOUT_MS);

  const opts = {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    signal: controller.signal,
    ...(body ? { body: JSON.stringify(body) } : {}),
  };

  try {
    const res = await fetch(`${BASE}${path}`, opts);
    let data;
    try { data = await res.json(); } catch { data = null; }
    return { status: res.status, data };
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error(`Request timed out after ${API_TIMEOUT_MS / 1000}s — Claude may be under load. Retry.`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

// ── Shared test state ─────────────────────────────────────────────────────────
// Populated during auth + discovery (TC-01–TC-04) and passed into every suite.
// All suites read from this object — none mutate BASE/EMAIL/PASS.

export const state = {
  jwt:                  null,
  staffRole:            null,   // role on the DOCTOR_EMAIL account — ADMIN | HEALTH_NAVIGATOR | DOCTOR
  doctorEmail:          EMAIL,
  allPatients:          [],
  triageReports:        [],
  patientWithTriages:   null,   // has ≥1 triage report
  patientWithDuplicates:null,   // health_record_id appears ≥2 times
  patientWithRaw:       null,   // has claudeRawResponse on latest report
  patientWithoutRaw:    null,   // latest report has claudeRawResponse === null
  patientNoTriage:      null,   // zero triage reports
  criticalPatientId:    null,   // patient with a HIGH/CRITICAL triage
  criticalEscalationId: null,   // escalation id discovered in TC-58
};

// ── Optional Navigator/Admin fallback ───────────────────────────────────────
// DOCTOR_EMAIL is sometimes a DOCTOR-role account (not ADMIN/HEALTH_NAVIGATOR),
// which can't reach staff-only endpoints. Set both to let suites that need a
// real Admin/Navigator JWT actually run instead of soft-skipping:
//   NAVIGATOR_EMAIL
//   NAVIGATOR_PASSWORD
const NAVIGATOR_EMAIL    = process.env.NAVIGATOR_EMAIL;
const NAVIGATOR_PASSWORD = process.env.NAVIGATOR_PASSWORD;

// Logs in fresh (once per run, cached) rather than accepting a pre-issued
// JWT — a saved token would eventually expire and fail for the wrong reason.
let navigatorJwtPromise = null;
export function getNavigatorJwt() {
  if (!NAVIGATOR_EMAIL || !NAVIGATOR_PASSWORD) return Promise.resolve(null);
  if (!navigatorJwtPromise) {
    navigatorJwtPromise = api('POST', '/auth/login', { email: NAVIGATOR_EMAIL, password: NAVIGATOR_PASSWORD })
      .then(({ status, data }) => {
        if (status !== 200 || !data?.token) {
          console.log(`   (NAVIGATOR_EMAIL login failed — HTTP ${status})`);
          return null;
        }
        if (data.role !== 'ADMIN' && data.role !== 'HEALTH_NAVIGATOR') {
          console.log(`   (NAVIGATOR_EMAIL account has role ${data.role}, not ADMIN/HEALTH_NAVIGATOR)`);
          return null;
        }
        return data.token;
      })
      .catch(() => null);
  }
  return navigatorJwtPromise;
}

// Resolves the JWT to use for a staff-only call: state.jwt directly when
// it's already ADMIN/HEALTH_NAVIGATOR, otherwise the dedicated Navigator
// login above (or null if that isn't configured either).
export async function staffJwtFor(skipMessage) {
  if (state.staffRole === 'ADMIN' || state.staffRole === 'HEALTH_NAVIGATOR') return state.jwt;
  const jwt = await getNavigatorJwt();
  if (!jwt) {
    console.log(`   (skipped — ${skipMessage}; set NAVIGATOR_EMAIL + NAVIGATOR_PASSWORD in tests/.env to an ADMIN/HEALTH_NAVIGATOR account to run this)`);
  }
  return jwt;
}

