// e2e/mocked/mockApi.js
//
// A stateful in-memory stand-in for the Previu backend, wired into a Playwright
// page with page.route. It answers on the API origin the app really uses
// (services/api.js default REACT_APP_API_URL), answers CORS preflights, records
// every call (method, path, query, parsed body) and — importantly — records and
// 501s any request no handler claims, so a missing stub fails the test instead
// of being silently ignored (see test.js).
//
// Handlers follow docs/visit-workflow-contract.md. They keep state, so a
// check-in really moves the card, a saved draft returns what was PUT, and a
// vitals POST makes the queue report vitalsRecorded.

const F = require('./fixtures');

const API_ORIGIN = 'https://previuagenticplatform-production.up.railway.app';
const API_BASE = `${API_ORIGIN}/api`;

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
  'access-control-allow-headers': 'authorization,content-type,x-requested-with,accept',
  'access-control-max-age': '600',
};

const PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
const uid = (() => { let n = 0; return (p) => `${p}-${String(++n).padStart(4, '0')}`; })();

/** Contract ranges for POST vitals (server rejects outside with 400). */
const RANGES = {
  systolic: [50, 260], diastolic: [30, 160], pulse: [20, 250], spo2: [50, 100],
  temperatureC: [30, 45], weightKg: [1, 400], heightCm: [30, 250], waistCm: [20, 250],
};

function freshState(role, seed = {}) {
  const queue = seed.queue || F.standardQueue();
  return {
    role,
    theme: seed.theme || 'LIGHT',
    doctors: F.DOCTORS,
    patients: JSON.parse(JSON.stringify(F.PATIENTS)),
    queue,
    tokenSeq: 10,
    vitals: seed.vitals || {},                 // patientId -> VitalsReading[] newest first
    visits: {},                                // visitId -> Visit
    prescriptions: {},                         // rxId -> Prescription
    rxSeq: 0,
    notes: seed.notes || [],
    appointments: seed.appointments || {},     // appointmentId -> GET /appointments/{id} body
    drugs: F.DRUGS,
    patientVisits: seed.patientVisits || [],   // VisitListItem[] for the signed-in patient
    visitSummaries: seed.visitSummaries || {}, // visitId -> VisitSummary
    labRecommendations: seed.labRecommendations || [
      { markerName: 'HbA1c', reason: 'STALE' }, { markerName: 'LDL cholesterol', reason: 'NEVER_TESTED' },
    ],
    // Which doctor the signed-in DOCTOR is, for "own queue only" and /doctor/queue/next.
    doctorId: F.IDS.doctorA,
    ...seed.state,
  };
}

function parseBody(req) {
  const raw = req.postData();
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return raw; }
}

const json = (status, data, extra = {}) => ({ status, json: data, ...extra });
const ok = (data) => json(200, data);
const notFound = (message = 'Not found') => json(404, { status: 404, message });

/** Route table: [METHOD, RegExp on path-after-/api, handler(ctx)]. */
function buildRoutes(state) {
  const R = [];
  const add = (method, re, fn) => R.push([method, re, fn]);
  const entryById = (id) => state.queue.find((e) => e.appointmentId === id);
  const patientName = (p) => `${p.firstName} ${p.lastName}`.trim();

  // ── shell noise: calls every portal shell makes on load ────────────────
  add('GET', /^\/navigators\/me$/, () => ok({ id: F.IDS.navigatorUser, firstName: 'Nina', lastName: 'Navigator', theme: state.theme }));

  // Quiet defaults for the staff shell's background calls (inbox badge, escalation
  // badges, report-review badge, public client config). Explicit, not a catch-all.
  add('GET', /^\/(conversations|navigator\/follow-up-escalations|doctor\/critical-escalations|report-reviews\/(pending|reviewed))$/, () => ok([]));
  add('GET', /^\/report-reviews\/lifestyle$/, () => ok({ pending: [], reviewed: [], pendingTotal: 0, page: 0, size: 25 }));
  add('GET', /^\/stats\/dashboard$/, () => ok({}));
  add('GET', /^\/public\/client-config$/, () => ok({}));
  // Report switches read by the triage report view (utils/reportConfig.js): everything off.
  add('GET', /^\/config\/report$/, () => ok({ clinicalDetailEnabled: false }));

  // ── queue (navigator + doctor) ─────────────────────────────────────────
  add('GET', /^\/clinic\/queue$/, ({ query }) => {
    if (query.date && query.date !== F.todayStr()) return ok([]);
    let list = state.queue;
    if (state.role === 'DOCTOR') list = list.filter((e) => e.doctorId === state.doctorId);
    if (query.doctorId) list = list.filter((e) => e.doctorId === query.doctorId);
    return ok(list);
  });
  add('POST', /^\/clinic\/queue\/check-in$/, ({ body }) => {
    const e = entryById(body?.appointmentId);
    if (!e) return notFound('Appointment not found');
    if (!['SCHEDULED', 'CONFIRMED'].includes(e.status)) {
      return json(409, { status: 409, message: `Appointment is already ${e.status}` });
    }
    state.tokenSeq += 1;
    Object.assign(e, { status: 'ARRIVED', token: `A${String(state.tokenSeq).padStart(2, '0')}`, arrivedAt: F.localDateTime(0), waitingMinutes: 0 });
    return ok(e);
  });
  add('POST', /^\/clinic\/queue\/walk-in$/, ({ body }) => {
    const p = state.patients[body?.patientId];
    const d = state.doctors.find((x) => x.id === body?.doctorId);
    if (!p || !d) return json(400, { status: 400, message: 'Unknown patient or doctor' });
    state.tokenSeq += 1;
    const e = F.queueEntry({
      appointmentId: uid('walkin'), patientId: p.id, patientName: patientName(p), doctorId: d.id,
      doctorName: `Dr. ${d.firstName} ${d.lastName}`, status: 'ARRIVED', token: `A${state.tokenSeq}`, appointmentType: 'WALK_IN',
      reason: body.reason || null, scheduledTime: null, arrivedAt: F.localDateTime(0), waitingMinutes: 0,
    });
    state.queue.push(e);
    return json(201, e);
  });
  add('GET', /^\/doctors$/, () => ok(state.doctors));
  add('GET', /^\/patients\/search$/, ({ query }) => {
    const q = String(query.searchTerm || '').toLowerCase();
    const patients = Object.values(state.patients).filter((p) => patientName(p).toLowerCase().includes(q));
    return ok({ patients, totalElements: patients.length, totalPages: 1, page: 0 });
  });

  // ── vitals + intake (BE-2 / BE-1 staff) ────────────────────────────────
  add('GET', /^\/clinic\/patients\/([^/]+)\/vitals$/, ({ m, query }) =>
    ok((state.vitals[m[1]] || []).slice(0, Number(query.limit || 20))));
  add('POST', /^\/clinic\/patients\/([^/]+)\/vitals$/, ({ m, body }) => {
    const vals = Object.keys(RANGES).filter((k) => body?.[k] != null);
    if (!vals.length) return json(400, { status: 400, message: 'At least one value is required' });
    if ((body.systolic == null) !== (body.diastolic == null)) return json(400, { status: 400, message: 'systolic and diastolic go together' });
    for (const k of vals) {
      const [lo, hi] = RANGES[k];
      if (typeof body[k] !== 'number' || body[k] < lo || body[k] > hi) return json(400, { status: 400, message: `${k} out of range` });
    }
    const reading = F.vitalsReading({
      ...body, measuredAt: body.measuredAt || F.localDateTime(0),
      source: state.role === 'DOCTOR' ? 'CLINIC' : 'NAVIGATOR',
      recordedByName: state.role === 'DOCTOR' ? 'Dr. Priya Nair' : 'Nina Navigator',
      appointmentId: body.appointmentId || null, visitId: body.visitId || null,
    });
    (state.vitals[m[1]] = state.vitals[m[1]] || []).unshift(reading);
    const e = body.appointmentId && entryById(body.appointmentId);
    if (e) { e.vitalsRecorded = true; e.latestVitals = reading; }
    return json(201, reading);
  });
  add('PUT', /^\/clinic\/visits\/by-appointment\/([^/]+)\/intake$/, ({ m, body }) => {
    const v = getOrCreateVisit(m[1]);
    if (v.status === 'SIGNED') return json(409, { status: 409, message: 'Visit already signed' });
    Object.assign(v, body, { updatedAt: F.localDateTime(0) });
    return ok(v);
  });

  // ── doctor: queue, appointment, visit ──────────────────────────────────
  // Doctor home: the doctor's own appointment rows (patient nested), patient list + stats.
  add('GET', /^\/doctor\/appointments$/, () => ok(state.doctorAppointments || []));
  add('GET', /^\/doctor\/patients$/, () => ok({ patients: [], stats: null }));
  add('GET', /^\/doctor\/queue\/next$/, () => {
    const waiting = state.queue.filter((e) => e.status === 'ARRIVED' && e.doctorId === state.doctorId)
      .sort((a, b) => String(a.arrivedAt).localeCompare(String(b.arrivedAt)));
    return waiting.length ? ok(waiting[0]) : { status: 204, body: '' };
  });
  add('POST', /^\/doctor\/appointments\/([^/]+)\/start-consultation$/, ({ m }) => {
    const e = entryById(m[1]);
    if (!e || e.status !== 'ARRIVED') return json(409, { status: 409, message: 'Patient is not waiting' });
    Object.assign(e, { status: 'IN_CONSULTATION', consultationStartedAt: F.localDateTime(0) });
    if (state.appointments[m[1]]) state.appointments[m[1]].status = 'IN_CONSULTATION';
    return ok(e);
  });
  add('GET', /^\/appointments\/([^/]+)$/, ({ m }) => state.appointments[m[1]] ? ok(state.appointments[m[1]]) : notFound());
  add('POST', /^\/doctor\/visits$/, ({ body }) => ok(getOrCreateVisit(body?.appointmentId)));
  add('GET', /^\/doctor\/visits\/([^/]+)$/, ({ m }) => state.visits[m[1]] ? ok(state.visits[m[1]]) : notFound());
  add('PUT', /^\/doctor\/visits\/([^/]+)$/, ({ m, body }) => {
    const v = state.visits[m[1]];
    if (!v) return notFound();
    if (v.status === 'SIGNED') return json(409, { status: 409, message: 'Visit already signed' });
    for (const s of body.nextSteps || []) {
      if (!['MEDIUM', 'LOW', 'ROUTINE'].includes(s.priority)) return json(400, { status: 400, message: 'priority not allowed for visit next steps' });
    }
    Object.assign(v, body, { updatedAt: F.localDateTime(0) });
    return ok(v);
  });
  add('POST', /^\/doctor\/visits\/([^/]+)\/sign$/, ({ m }) => {
    const v = state.visits[m[1]];
    if (!v) return notFound();
    if (v.status !== 'SIGNED') {
      if (!String(v.diagnosisText || '').trim()) return json(400, { status: 400, message: 'diagnosisText is required to sign' });
      Object.assign(v, { status: 'SIGNED', signedAt: F.localDateTime(0) });
      const a = state.appointments[v.appointmentId]; if (a) a.status = 'COMPLETED';
      const e = entryById(v.appointmentId); if (e) e.status = 'COMPLETED';
    }
    return ok(v);
  });
  add('GET', /^\/doctor\/patients\/([^/]+)\/prescriptions$/, ({ m }) =>
    ok(Object.values(state.prescriptions).filter((r) => r.patientId === m[1])));

  // Doctor patient detail (DoctorDtos.PatientDetailDto) with the top-level `allergies`
  // string the backend now adds (null = none recorded). `state.omitAllergiesField`
  // simulates a backend that does not send the field at all.
  add('GET', /^\/doctor\/patients\/([^/]+)$/, ({ m }) => {
    const p = state.patients[m[1]];
    if (!p) return notFound();
    return ok({
      id: p.id, firstName: p.firstName, lastName: p.lastName, age: 41, gender: 'F', phone: p.phone, email: p.email || null,
      primaryCondition: 'Hypertension', triagePriority: 'MEDIUM', triageScore: 52, lastVisitDate: null, visitCount: 2,
      shortId: 'PRV-AAAA', patientCode: 'PRV-7K3M9Q', navigatorId: null, navigatorName: null,
      ...(state.omitAllergiesField ? {} : { allergies: p.allergies || null }),
      // Per-test overrides of the detail body (navigatorName, visitCount, lastVisitDate, …).
      ...(state.patientDetail || {}),
    });
  });
  // Staff/self read of a patient (PatientDTO.Response — has allergies; DOCTOR is allowed).
  add('GET', /^\/patients\/([^/]+)$/, ({ m }) => {
    const p = state.patients[m[1]];
    return p ? ok(p) : notFound();
  });
  add('GET', /^\/patients\/([^/]+)\/effective-panel$/, () => ok({ recommendations: state.labRecommendations }));
  add('GET', /^\/doctor\/notes$/, () => ok(state.notes));
  add('POST', /^\/doctor\/notes$/, ({ body }) => {
    const n = { id: uid('note'), patientId: body.patientId, content: body.content, authorName: 'Dr. Priya Nair', createdAt: F.localDateTime(0) };
    state.notes.unshift(n);
    return json(201, n);
  });
  // Context drawer data: seed state.triageReports / state.actionItems / state.patientVisitsStaff (default: empty).
  add('GET', /^\/doctor\/triage-reports$/, () => ok(state.triageReports || []));
  add('GET', /^\/doctor\/action-items$/, () => ok(state.actionItems || []));
  add('GET', /^\/doctor\/lifestyle-items$/, () => ok([]));
  add('PUT', /^\/doctor\/action-items\/([^/]+)$/, ({ m, body }) => {
    const it = (state.actionItems || []).find((i) => i.id === m[1]);
    if (!it) return notFound();
    Object.assign(it, body);
    return ok(it);
  });
  add('GET', /^\/doctor\/patients\/([^/]+)\/visits$/, () => ok(state.patientVisitsStaff || []));
  // Guarded close-out (complete / no-show). `state.statusRefusal` simulates the server's 409 for NO_SHOW once arrived.
  add('PATCH', /^\/doctor\/appointments\/([^/]+)\/status$/, ({ m, body }) => {
    const e = entryById(m[1]);
    if (body?.status === 'NO_SHOW' && e && ['ARRIVED', 'IN_CONSULTATION'].includes(e.status)) {
      return json(409, { status: 409, message: 'A patient who has already arrived cannot be marked as a no-show.' });
    }
    if (e) e.status = body.status;
    if (state.appointments[m[1]]) state.appointments[m[1]].status = body.status;
    return ok({ id: m[1], status: body.status });
  });

  // ── prescriptions (BE-3) ───────────────────────────────────────────────
  add('GET', /^\/doctor\/drugs$/, ({ query }) => {
    const q = String(query.q || '').trim().toLowerCase();
    if (q.length < 2) return json(400, { status: 400, message: 'q must be at least 2 characters' });
    return ok(state.drugs.filter((d) => `${d.name} ${d.genericName}`.toLowerCase().includes(q)).slice(0, 20));
  });
  const itemsFrom = (items) => items.map((it, i) => ({ id: uid('item'), position: i, ...it }));
  const bodyIssue = (b) => {
    if (!Array.isArray(b?.items) || b.items.length < 1 || b.items.length > 20) return '1-20 items required';
    for (const it of b.items) {
      if (!it.drugName || !it.dose) return 'drugName and dose required';
      if (!/^\d(\.5)?-\d(\.5)?-\d(\.5)?(-\d(\.5)?)?$/.test(it.frequency || '')) return 'bad frequency';
      if (!Number.isInteger(it.durationDays) || it.durationDays < 1 || it.durationDays > 365) return 'bad durationDays';
    }
    return null;
  };
  add('POST', /^\/doctor\/prescriptions$/, ({ body }) => {
    const bad = bodyIssue(body); if (bad) return json(400, { status: 400, message: bad });
    const rx = F.prescription({ id: uid('rx'), patientId: body.patientId, visitId: body.visitId || null, diagnosisText: body.diagnosisText || null, advice: body.advice || null, items: itemsFrom(body.items) });
    state.prescriptions[rx.id] = rx;
    return json(201, rx);
  });
  add('POST', /^\/doctor\/prescriptions\/check$/, ({ body }) => {
    const allergy = String(state.patients[body.patientId]?.allergies || '').toLowerCase();
    const allergyConflicts = allergy
      ? body.drugNames.filter((d) => allergy.split(/[,;]/).some((a) => a.trim() && (d.toLowerCase().includes(a.trim()) || a.trim().includes(d.toLowerCase()))))
        .map((drug) => ({ drug, allergy: state.patients[body.patientId].allergies }))
      : [];
    const seen = {}; const duplicates = [];
    body.drugNames.forEach((d) => { const k = d.toLowerCase(); if (seen[k] && !duplicates.includes(d)) duplicates.push(d); seen[k] = true; });
    return ok({ allergyConflicts, duplicates, disclaimer: 'Advisory only — not a substitute for clinical judgement.' });
  });
  add('PUT', /^\/doctor\/prescriptions\/([^/]+)$/, ({ m, body }) => {
    const rx = state.prescriptions[m[1]]; if (!rx) return notFound();
    if (rx.status === 'SIGNED') return json(409, { status: 409, message: 'Prescription already signed' });
    const bad = bodyIssue(body); if (bad) return json(400, { status: 400, message: bad });
    Object.assign(rx, { diagnosisText: body.diagnosisText || null, advice: body.advice || null, items: itemsFrom(body.items) });
    return ok(rx);
  });
  add('GET', /^\/doctor\/prescriptions\/([^/]+)$/, ({ m }) => state.prescriptions[m[1]] ? ok(state.prescriptions[m[1]]) : notFound());
  add('POST', /^\/doctor\/prescriptions\/([^/]+)\/sign$/, ({ m }) => {
    const rx = state.prescriptions[m[1]]; if (!rx) return notFound();
    if (rx.status !== 'SIGNED') {
      if (!rx.items.length) return json(400, { status: 400, message: 'At least one item is required' });
      state.rxSeq += 1;
      Object.assign(rx, { status: 'SIGNED', rxNumber: `RX-2026-${String(state.rxSeq).padStart(6, '0')}`, signedAt: F.localDateTime(0) });
    }
    return ok(rx);
  });
  add('GET', /^\/doctor\/prescriptions\/([^/]+)\/pdf$/, () => ({ status: 200, body: PDF_BYTES, headers: { 'content-type': 'application/pdf' } }));

  // ── patient portal ─────────────────────────────────────────────────────
  // Quiet defaults for what the patient shell / Today screen load around the visit screens.
  add('GET', /^\/patients\/([^/]+)\/(care-plan|care-team|triage-history)$/, () => ok([]));
  add('GET', /^\/patients\/([^/]+)\/symptoms$/, () => ok({ currentAnswers: Array.from({ length: 20 }, (_, i) => ({ code: `Q${i + 1}`, answer: 'No' })) }));
  add('GET', /^\/patients\/([^/]+)\/health-records$/, () => ok({ content: [], totalElements: 0, totalPages: 0 }));
  add('GET', /^\/lab-test-orders$/, () => ok({ content: [], totalElements: 0, totalPages: 0 }));
  add('GET', /^\/patients\/([^/]+)\/health-journey$/, () => ok({ timeline: [], points: [], latest: null, next: null }));
  add('GET', /^\/previu-age\/([^/]+)$/, () => ({ status: 204, body: '' }));
  add('GET', /^\/patients\/([^/]+)\/visits$/, () => ok(state.patientVisits));
  add('GET', /^\/patients\/([^/]+)\/visits\/([^/]+)$/, ({ m }) => state.visitSummaries[m[2]] ? ok(state.visitSummaries[m[2]]) : notFound('Visit not found'));
  add('GET', /^\/patients\/([^/]+)\/prescriptions\/([^/]+)\/pdf$/, () => ({ status: 200, body: PDF_BYTES, headers: { 'content-type': 'application/pdf' } }));

  function getOrCreateVisit(appointmentId) {
    let v = Object.values(state.visits).find((x) => x.appointmentId === appointmentId);
    if (!v) {
      const e = entryById(appointmentId);
      const a = state.appointments[appointmentId];
      v = F.visit({
        id: uid('visit'), appointmentId, patientId: e?.patientId || a?.patientId, chiefComplaint: e?.reason || a?.reason || null,
        currentMedicines: null,
      });
      state.visits[v.id] = v;
    }
    return v;
  }
  return R;
}

/**
 * Wire the mock backend into `page`.
 * @returns the api handle: { state, calls, unmocked, override, callsTo, waitForCall, setLatency }
 */
async function installMockApi(page, { role, ...seed } = {}) {
  const state = freshState(role, seed);
  const routes = buildRoutes(state);
  const calls = [];
  const unmocked = [];
  const overrides = [];

  const api = {
    state, calls, unmocked,
    /** Replace a route's behaviour. `fn(ctx)` may return a result or `undefined` to fall through to the stateful handler. Last call wins. */
    override(method, re, fn) { overrides.unshift([method, re, fn]); },
    callsTo(method, re) { return calls.filter((c) => c.method === method && re.test(c.path)); },
    async waitForCall(method, re, { timeout = 8000, count = 1 } = {}) {
      const start = Date.now();
      while (Date.now() - start < timeout) {
        const hits = api.callsTo(method, re);
        if (hits.length >= count) return hits[count - 1];
        await new Promise((r) => setTimeout(r, 25));
      }
      throw new Error(`Timed out waiting for ${method} ${re}. Calls so far:\n${calls.map((c) => `${c.method} ${c.path}`).join('\n')}`);
    },
  };

  // Nothing outside localhost + the API origin may be reached (Google fonts,
  // accounts.google.com, …): abort so a run is hermetic.
  await page.route((url) => !/^(127\.0\.0\.1|localhost)$/.test(url.hostname) && url.origin !== API_ORIGIN, (route) => route.abort());

  await page.route(`${API_ORIGIN}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const method = req.method();
    if (method === 'OPTIONS') { await route.fulfill({ status: 204, headers: CORS }); return; }

    const path = url.pathname.replace(/^\/api/, '');
    const query = Object.fromEntries(url.searchParams.entries());
    const body = parseBody(req);
    calls.push({ method, path, query, body, auth: req.headers().authorization || null, at: Date.now() });

    let result;
    for (const [mth, re, fn] of [...overrides, ...routes]) {
      if (mth !== method) continue;
      const m = re.exec(path);
      if (!m) continue;
      const r = await fn({ req, m, path, query, body, state });
      if (r !== undefined) { result = r; break; }
    }
    if (!result) {
      unmocked.push(`${method} ${path}${url.search}`);
      await route.fulfill({ status: 501, headers: CORS, contentType: 'application/json', body: JSON.stringify({ message: `UNMOCKED ${method} ${path}` }) });
      return;
    }
    if (result.delay) await new Promise((r) => setTimeout(r, result.delay));
    await route.fulfill({
      status: result.status,
      headers: { ...CORS, ...(result.headers || {}) },
      ...(result.json !== undefined
        ? { contentType: 'application/json', body: JSON.stringify(result.json) }
        : { body: result.body ?? '' }),
    });
  });

  return api;
}

/** Seed an authenticated session (same keys AuthContext / PatientRoute read). */
async function seedSession(context, role) {
  const s = F.SESSIONS[role];
  if (!s) throw new Error(`unknown role ${role}`);
  await context.addInitScript(({ s: sess, role: r }) => {
    try {
      localStorage.setItem('previu_token', sess.token);
      if (r === 'PATIENT') localStorage.setItem('previu_patient', JSON.stringify(sess.patient));
      else localStorage.setItem('previu_user', JSON.stringify(sess.user));
    } catch { /* storage unavailable */ }
  }, { s, role });
}

module.exports = { installMockApi, seedSession, API_ORIGIN, API_BASE };
