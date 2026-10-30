// e2e/mocked/fixtures.js
//
// Contract-shaped fixtures (docs/visit-workflow-contract.md) for the mocked
// browser suite. Everything here is plain data / pure builders; the stateful
// behaviour lives in mockApi.js. The process runs in Asia/Kolkata (see
// playwright.mocked.config.js) so local-time strings built here match what the
// browser parses.

const pad = (n) => String(n).padStart(2, '0');

/** Local ISO date-time (no zone), `minsAgo` minutes before now — the API's format. */
function localDateTime(minsAgo = 0, base = new Date()) {
  const d = new Date(base.getTime() - minsAgo * 60000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
function localDate(daysAgo = 0, base = new Date()) {
  const d = new Date(base.getTime() - daysAgo * 86400000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
const todayStr = () => localDate(0);

const IDS = {
  navigatorUser: 'nav-user-1',
  doctorUser: 'doc-user-1',
  doctorA: 'dddddddd-0000-4000-8000-00000000000a',
  doctorB: 'dddddddd-0000-4000-8000-00000000000b',
  patientAsha: 'pppppppp-0000-4000-8000-0000000000a1',
  patientBharat: 'pppppppp-0000-4000-8000-0000000000b2',
  patientChitra: 'pppppppp-0000-4000-8000-0000000000c3',
  patientDev: 'pppppppp-0000-4000-8000-0000000000d4',
  patientEla: 'pppppppp-0000-4000-8000-0000000000e5',
  patientFarah: 'pppppppp-0000-4000-8000-0000000000f6',
  apptExpected: 'aaaaaaaa-0000-4000-8000-000000000001',
  apptExpected2: 'aaaaaaaa-0000-4000-8000-000000000002',
  apptWaiting: 'aaaaaaaa-0000-4000-8000-000000000003',
  apptLong: 'aaaaaaaa-0000-4000-8000-000000000004',
  apptInRoom: 'aaaaaaaa-0000-4000-8000-000000000005',
  apptDone: 'aaaaaaaa-0000-4000-8000-000000000006',
  apptNoShow: 'aaaaaaaa-0000-4000-8000-000000000007',
  visit1: 'vvvvvvvv-0000-4000-8000-000000000001',
  visit2: 'vvvvvvvv-0000-4000-8000-000000000002',
  visit3: 'vvvvvvvv-0000-4000-8000-000000000003',
  rx1: 'rrrrrrrr-0000-4000-8000-000000000001',
};

// ── JWT / sessions ────────────────────────────────────────────────────────
// The client only base64-decodes the payload (AuthContext.decodeJwtId); the
// signature is never checked client-side.
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '');
const fakeJwt = (payload) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(payload)}.mock-signature`;

const SESSIONS = {
  HEALTH_NAVIGATOR: {
    token: fakeJwt({ sub: 'nina.navigator@previu.test', id: IDS.navigatorUser, role: 'HEALTH_NAVIGATOR' }),
    user: { id: IDS.navigatorUser, email: 'nina.navigator@previu.test', name: 'Nina Navigator', firstName: 'Nina', lastName: 'Navigator', role: 'HEALTH_NAVIGATOR', mustChangePassword: false },
  },
  DOCTOR: {
    token: fakeJwt({ sub: 'priya.nair@previu.test', id: IDS.doctorUser, role: 'DOCTOR' }),
    user: { id: IDS.doctorUser, email: 'priya.nair@previu.test', name: 'Priya Nair', firstName: 'Priya', lastName: 'Nair', role: 'DOCTOR', mustChangePassword: false },
  },
  PATIENT: {
    token: fakeJwt({ sub: 'asha@example.test', id: IDS.patientAsha, role: 'PATIENT' }),
    patient: { id: IDS.patientAsha, firstName: 'Asha', lastName: 'Menon', phone: '+919800000001', email: 'asha@example.test' },
  },
};

// ── People ────────────────────────────────────────────────────────────────
const DOCTORS = [
  { id: IDS.doctorA, firstName: 'Priya', lastName: 'Nair', specialty: 'General Medicine', email: 'priya.nair@previu.test', active: true },
  { id: IDS.doctorB, firstName: 'Rohan', lastName: 'Iyer', specialty: 'Cardiology', email: 'rohan.iyer@previu.test', active: true },
];

const PATIENTS = {
  [IDS.patientAsha]: { id: IDS.patientAsha, firstName: 'Asha', lastName: 'Menon', phone: '+919800000001', email: 'asha@example.test', allergies: 'Penicillin', medicalHistory: 'Conditions: Hypertension. Family history: Stroke.', planLabel: 'Record Vault Plan', status: 'ACTIVE' },
  [IDS.patientBharat]: { id: IDS.patientBharat, firstName: 'Bharat', lastName: 'Kulkarni', phone: '+919800000002', allergies: '', status: 'ACTIVE' },
  [IDS.patientChitra]: { id: IDS.patientChitra, firstName: 'Chitra', lastName: 'Rao', phone: '+919800000003', allergies: 'Sulfa drugs', status: 'ACTIVE' },
  [IDS.patientDev]: { id: IDS.patientDev, firstName: 'Dev', lastName: 'Malhotra', phone: '+919800000004', allergies: null, status: 'ACTIVE' },
  [IDS.patientEla]: { id: IDS.patientEla, firstName: 'Ela', lastName: 'Thomas', phone: '+919800000005', allergies: null, status: 'ACTIVE' },
  [IDS.patientFarah]: { id: IDS.patientFarah, firstName: 'Farah', lastName: 'Sheikh', phone: '+919800000006', allergies: null, status: 'ACTIVE' },
};

// ── Vitals ────────────────────────────────────────────────────────────────
/** Server-side flag rules from the contract (BP_HIGH >=140 or >=90 ...). */
function flagsFor(v) {
  const f = [];
  if (v.systolic != null && v.diastolic != null) {
    if (v.systolic >= 140 || v.diastolic >= 90) f.push('BP_HIGH');
    else if (v.systolic < 90 || v.diastolic < 60) f.push('BP_LOW');
  }
  if (v.spo2 != null && v.spo2 < 94) f.push('SPO2_LOW');
  if (v.temperatureC != null && v.temperatureC >= 38.0) f.push('FEVER');
  if (v.pulse != null && v.pulse > 100) f.push('TACHYCARDIA');
  if (v.pulse != null && v.pulse < 50) f.push('BRADYCARDIA');
  return f;
}
function bmiOf(v) {
  if (v.weightKg == null || v.heightCm == null) return null;
  const m = v.heightCm / 100;
  return Math.round((v.weightKg / (m * m)) * 10) / 10;
}
/** A VitalsReading exactly as the API returns it (computed flags + bmi). */
function vitalsReading(over = {}) {
  const v = {
    measuredAt: localDateTime(12), source: 'NAVIGATOR', recordedByName: 'Nina Navigator',
    appointmentId: null, visitId: null,
    systolic: null, diastolic: null, pulse: null, spo2: null, temperatureC: null,
    weightKg: null, heightCm: null, waistCm: null,
    ...over,
  };
  v.bmi = bmiOf(v);
  v.flags = flagsFor(v);
  return v;
}

// ── Queue ─────────────────────────────────────────────────────────────────
/** A QueueEntry with every contract field. */
function queueEntry(over = {}) {
  return {
    appointmentId: IDS.apptExpected, patientId: IDS.patientAsha, patientName: 'Asha Menon',
    doctorId: IDS.doctorA, doctorName: 'Dr. Priya Nair', status: 'SCHEDULED', token: null,
    appointmentType: 'CONSULTATION', reason: null, scheduledTime: '10:30:00',
    arrivedAt: null, consultationStartedAt: null, waitingMinutes: null,
    vitalsRecorded: false, latestVitals: null,
    ...over,
  };
}

/** The standard board: 2 expected, 2 waiting (one >20 min), 1 in room, done + no-show. */
function standardQueue() {
  return [
    queueEntry({ appointmentId: IDS.apptExpected, patientId: IDS.patientAsha, patientName: 'Asha Menon', status: 'CONFIRMED', scheduledTime: '10:30:00', reason: 'BP review' }),
    queueEntry({ appointmentId: IDS.apptExpected2, patientId: IDS.patientBharat, patientName: 'Bharat Kulkarni', doctorId: IDS.doctorB, doctorName: 'Dr. Rohan Iyer', status: 'SCHEDULED', scheduledTime: '11:15:00' }),
    queueEntry({ appointmentId: IDS.apptWaiting, patientId: IDS.patientChitra, patientName: 'Chitra Rao', status: 'ARRIVED', token: 'A02', arrivedAt: localDateTime(8), waitingMinutes: 8, reason: 'Fever since two days', vitalsRecorded: false }),
    queueEntry({
      appointmentId: IDS.apptLong, patientId: IDS.patientDev, patientName: 'Dev Malhotra', status: 'ARRIVED', token: 'A01',
      appointmentType: 'WALK_IN', arrivedAt: localDateTime(35), waitingMinutes: 35, reason: 'Chest tightness', vitalsRecorded: true,
      latestVitals: vitalsReading({ systolic: 152, diastolic: 96, pulse: 104, spo2: 97 }),
    }),
    queueEntry({ appointmentId: IDS.apptInRoom, patientId: IDS.patientEla, patientName: 'Ela Thomas', status: 'IN_CONSULTATION', token: 'A00', arrivedAt: localDateTime(50), consultationStartedAt: localDateTime(30), waitingMinutes: 20 }),
    queueEntry({ appointmentId: IDS.apptDone, patientId: IDS.patientFarah, patientName: 'Farah Sheikh', status: 'COMPLETED', token: 'A99', arrivedAt: localDateTime(120), consultationStartedAt: localDateTime(100), waitingMinutes: 20 }),
    queueEntry({ appointmentId: IDS.apptNoShow, patientId: IDS.patientBharat, patientName: 'Bharat Kulkarni', status: 'NO_SHOW', scheduledTime: '09:00:00' }),
  ];
}

// ── Visits ────────────────────────────────────────────────────────────────
function visit(over = {}) {
  return {
    id: IDS.visit1, patientId: IDS.patientChitra, appointmentId: IDS.apptWaiting, doctorId: IDS.doctorA, doctorName: 'Dr. Priya Nair',
    status: 'DRAFT', chiefComplaint: 'Fever since two days', currentMedicines: 'None',
    diagnosisText: null, diagnosisCodes: [], adviceForPatient: null, followUpWeeks: null, nextSteps: [],
    signedAt: null, createdAt: localDateTime(5), updatedAt: localDateTime(5),
    ...over,
  };
}

// ── Prescriptions ─────────────────────────────────────────────────────────
function prescription(over = {}) {
  return {
    id: IDS.rx1, rxNumber: null, status: 'DRAFT', patientId: IDS.patientChitra, visitId: IDS.visit1,
    doctorId: IDS.doctorA, doctorName: 'Dr. Priya Nair', doctorLicenseNumber: 'KMC-12345',
    diagnosisText: null, advice: null,
    items: [], signedAt: null, createdAt: localDateTime(3),
    ...over,
  };
}
const DRUGS = [
  { id: 'drug-1', name: 'Paracetamol', strength: '500 mg', form: 'Tablet', genericName: 'Acetaminophen' },
  { id: 'drug-2', name: 'Paracetamol', strength: '650 mg', form: 'Tablet', genericName: 'Acetaminophen' },
  { id: 'drug-3', name: 'Pantoprazole', strength: '40 mg', form: 'Tablet', genericName: 'Pantoprazole' },
  { id: 'drug-4', name: 'Amoxicillin', strength: '500 mg', form: 'Capsule', genericName: 'Amoxicillin' },
];

// ── Doctor's appointment (GET /appointments/{id}) ─────────────────────────
function appointment(over = {}) {
  return {
    id: IDS.apptWaiting, patientId: IDS.patientChitra, patientName: 'Chitra Rao', doctorName: 'Dr. Priya Nair', doctorSpecialty: 'General Medicine',
    appointmentDate: todayStr(), appointmentTime: '10:30:00', appointmentType: 'CONSULTATION', consultationMode: 'IN_PERSON',
    location: 'Previu Clinic, Indiranagar', status: 'ARRIVED', reason: 'Fever since two days', notes: null,
    createdAt: localDateTime(60 * 24), updatedAt: localDateTime(60 * 24),
    ...over,
  };
}

// ── Patient-side visit summary ────────────────────────────────────────────
function visitSummary(over = {}) {
  return {
    visitId: IDS.visit1, date: localDate(1), doctorName: 'Dr. Priya Nair', doctorSpecialty: 'General Medicine', clinicName: 'Previu Clinic',
    diagnosis: 'Viral fever with mild throat infection', adviceForPatient: 'Rest, drink plenty of fluids.\nReturn if the fever lasts beyond 3 days.',
    vitals: vitalsReading({ systolic: 148, diastolic: 92, pulse: 88, spo2: 98, temperatureC: 38.4, weightKg: 70, heightCm: 170, measuredAt: localDateTime(60 * 26) }),
    prescription: {
      id: IDS.rx1, rxNumber: 'RX-2026-000123', signedAt: localDateTime(60 * 24),
      items: [
        { drugName: 'Paracetamol', strength: '500 mg', dose: '1 tablet', frequency: '1-0-1', durationDays: 5, instructions: 'After food', plainTiming: 'Morning and night' },
        { drugName: 'Pantoprazole', strength: '40 mg', dose: '1 tablet', frequency: '1-0-0', durationDays: 7, instructions: null, plainTiming: 'Morning' },
      ],
      pdfPath: `/api/patients/${IDS.patientAsha}/prescriptions/${IDS.rx1}/pdf`,
    },
    nextSteps: [
      { id: 'ns-1', description: 'Lab tests suggested: CBC, CRP — repeat in 2 weeks', priority: 'MEDIUM', dueDate: localDate(-14), completed: false },
      { id: 'ns-2', description: 'Drink 3 litres of water a day', priority: 'LOW', dueDate: null, completed: false },
      { id: 'ns-3', description: 'Book follow-up appointment (in 2 weeks)', priority: 'MEDIUM', dueDate: null, completed: false },
    ],
    followUpWeeks: 2, allergies: 'Penicillin',
    ...over,
  };
}

module.exports = {
  IDS, SESSIONS, DOCTORS, PATIENTS, DRUGS,
  localDateTime, localDate, todayStr, flagsFor, bmiOf,
  vitalsReading, queueEntry, standardQueue, visit, prescription, appointment, visitSummary,
};
