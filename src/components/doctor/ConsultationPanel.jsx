// src/components/doctor/ConsultationPanel.jsx
//
// The doctor's consultation on the appointment page: intake (complaint,
// medicines, latest vitals), diagnosis, advice for the patient, private
// notes, next steps, follow-up, the prescription, and "Sign & complete".
//
// Visit data lives in the Visit (PUT /doctor/visits/{id}, autosaved while
// DRAFT); private notes stay in doctor_notes via doctorNoteAPI and are never
// part of the visit. Signing runs prescriptions first, then the visit
// (utils/consultation.js → signConsultation); after that the page is read-only.
// Pure rules live in utils/consultation.js and utils/prescription.js.

import React, {
  useCallback, useEffect, useMemo, useRef, useState,
} from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { doctorNoteAPI } from '../../services/doctorApi';
import {
  ensureVisit, updateVisit, signVisit, startConsultation, getPatientVitals, getPatientAllergies,
} from '../../services/visitApi';
import { listPatientPrescriptions, signPrescription } from '../../services/prescriptionApi';
import {
  FOLLOW_UP_WEEKS, NEXT_STEP_PRIORITIES, NEXT_STEP_MAX_CHARS, buildDraftPayload, buildNextStep,
  createDebouncer, describeSignFailure, draftKey, formFromVisit, isDraftDirty, isLabSuggestionStep,
  signConsultation,
} from '../../utils/consultation';
import useDialogFocus from '../../hooks/useDialogFocus';
import LabTestSuggestionPicker from './LabTestSuggestionPicker';
import PrescriptionBuilder from './PrescriptionBuilder';
import { VitalsLine } from './NextPatientCard';

const AUTOSAVE_MS = 1000;
const PRIORITY_LABEL = { MEDIUM: 'Medium', LOW: 'Low', ROUTINE: 'Routine' };
const AUTO_START = ['SCHEDULED', 'CONFIRMED', 'IN_CONSULTATION', 'PENDING'];

const fmtDate = v => (v
  ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
  : '—');
const unwrap = res => res?.data?.content || res?.data || [];

function SaveIndicator({ state, savedAt, onRetry }) {
  if (state === 'error') {
    return (
      <span role="status" style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
        <span className="badge badge-critical">Not saved</span>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>Retry</button>
      </span>
    );
  }
  const map = {
    saving: ['badge-pending', 'Saving…'],
    dirty: ['badge-pending', 'Unsaved changes'],
    saved: ['badge-active', savedAt ? `Saved ${savedAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : 'Saved'],
  };
  const [cls, label] = map[state] || map.saved;
  return <span role="status" className={`badge ${cls}`}>{label}</span>;
}

function ConfirmSignDialog({ busy, diagnosis, problem, onCancel, onConfirm }) {
  const confirmRef = useRef(null);
  const dialogRef = useRef(null);
  useDialogFocus(dialogRef);
  useEffect(() => { confirmRef.current?.focus(); }, []);
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape' && !busy) onCancel(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy, onCancel]);
  return (
    <div className="dialog-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onCancel(); }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="sign-title" ref={dialogRef}>
        <div className="dialog-title" id="sign-title">Sign &amp; complete this visit?</div>
        <div className="dialog-sub">
          Signing locks the diagnosis, advice, next steps and any prescription. The patient will be able to see the
          advice, the prescription and the next steps. Your private notes stay private.
        </div>
        <div className="field-group"><div className="field-label">Diagnosis</div><div className="field-text">{diagnosis}</div></div>
        {problem && <div className="alert alert-error" role="alert"><div className="grow">{problem}</div></div>}
        <div className="dialog-actions">
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={onCancel}>Keep editing</button>
          <button type="button" ref={confirmRef} className="btn btn-primary" disabled={busy} onClick={onConfirm}>
            {busy ? 'Signing…' : problem ? 'Try again' : 'Sign & complete'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function ConsultationPanel({ appointment, patientId, onStatusChange }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const status = appointment.status;
  const appointmentId = appointment.id;

  const [phase, setPhase] = useState(AUTO_START.includes(status) ? 'loading' : 'idle'); // idle|loading|ready|error
  const [loadError, setLoadError] = useState(null);
  const [visit, setVisit] = useState(null);
  const [form, setForm] = useState(() => formFromVisit(null));
  const [saveState, setSaveState] = useState('saved');
  const [savedAt, setSavedAt] = useState(null);
  const [vitals, setVitals] = useState(undefined);        // undefined=loading, null=none/unavailable
  const [allergies, setAllergies] = useState(undefined);   // undefined = loading, null = not available, '' = none recorded
  const [rxList, setRxList] = useState(null);             // null = loading
  const [notes, setNotes] = useState([]);
  const [noteDraft, setNoteDraft] = useState('');
  const [noteSaving, setNoteSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [signing, setSigning] = useState(false);
  const [signProblem, setSignProblem] = useState(null);

  const locked = visit?.status === 'SIGNED';
  const visitTag = `Visit ${fmtDate(appointment.appointmentDate)}`;
  const builderRef = useRef(null);
  const formRef = useRef(form);
  formRef.current = form;
  const savedKey = useRef(null);

  // ── Load / ensure the visit ───────────────────────────────────────────────
  const openVisit = useCallback(async ({ start = false } = {}) => {
    setPhase('loading'); setLoadError(null);
    try {
      if (start) {
        await startConsultation(appointmentId);
        onStatusChange?.('IN_CONSULTATION');
      }
      const v = await ensureVisit(appointmentId);
      const f = formFromVisit(v);
      savedKey.current = draftKey(f);
      setVisit(v); setForm(f); setSaveState('saved'); setPhase('ready');
    } catch (err) {
      setLoadError(err?.response?.status === 403
        ? 'This appointment belongs to another doctor.'
        : err?.response?.status === 409
          ? 'This patient is no longer waiting to be called in.'
          : "Couldn't open the consultation.");
      setPhase('error');
    }
  }, [appointmentId, onStatusChange]);

  useEffect(() => {
    if (AUTO_START.includes(status) && !visit && phase === 'loading') openVisit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Intake context + prescriptions + notes once we have a visit.
  const visitId = visit?.id;
  const loadRx = useCallback(async () => {
    try {
      const all = await listPatientPrescriptions(patientId);
      setRxList(all.filter(r => r.visitId === visitId));
    } catch { setRxList([]); }
  }, [patientId, visitId]);

  useEffect(() => {
    if (!visitId || !patientId) return undefined;
    let live = true;
    loadRx();
    getPatientVitals(patientId, 1).then(r => live && setVitals(r[0] || null)).catch(() => live && setVitals(null));
    getPatientAllergies(patientId, user?.email)
      .then(a => live && setAllergies(a))
      .catch(() => live && setAllergies(null));
    doctorNoteAPI.listByPatient(patientId).then(res => live && setNotes(unwrap(res))).catch(() => {});
    return () => { live = false; };
  }, [visitId, patientId, user?.email, loadRx]);

  // ── Autosave ───────────────────────────────────────────────────────────────
  const saveDraft = useCallback(async () => {
    if (!visitId || locked) return true;
    const payload = buildDraftPayload(formRef.current);
    const key = JSON.stringify(payload);
    if (key === savedKey.current) { setSaveState('saved'); return true; }
    setSaveState('saving');
    try {
      await updateVisit(visitId, payload);
      savedKey.current = key;
      setSavedAt(new Date());
      setSaveState(isDraftDirty(formRef.current, key) ? 'dirty' : 'saved');
      return true;
    } catch (err) {
      setSaveState('error');
      if (err?.response?.status === 409) toast.error('This visit was already signed elsewhere — reload the page');
      return false;
    }
  }, [visitId, locked, toast]);
  const saveRef = useRef(saveDraft);
  saveRef.current = saveDraft;
  const debouncer = useMemo(() => createDebouncer(() => saveRef.current(), AUTOSAVE_MS), []);

  useEffect(() => {
    if (!visitId || locked) return;
    if (isDraftDirty(form, savedKey.current)) { setSaveState(s => (s === 'saving' ? s : 'dirty')); debouncer.call(); }
  }, [form, visitId, locked, debouncer]);
  useEffect(() => () => { debouncer.flush(); }, [debouncer]);

  const setField = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const setStep = (i, patch) => setForm(f => ({ ...f, nextSteps: f.nextSteps.map((s, idx) => (idx === i ? { ...s, ...patch } : s)) }));
  const addStep = step => setForm(f => ({ ...f, nextSteps: [...f.nextSteps, step || { description: '', priority: 'MEDIUM', dueDate: '' }] }));
  const addLabSuggestion = item => {
    const step = buildNextStep(item);
    if (step) addStep({ dueDate: '', ...step });
  };

  // ── Private notes ──────────────────────────────────────────────────────────
  const visitNotes = notes.filter(n => (n.content || '').startsWith(`${visitTag}:`));
  const saveNote = async () => {
    const text = noteDraft.trim();
    if (!text) return;
    setNoteSaving(true);
    try {
      const res = await doctorNoteAPI.create({ patientId, doctorEmail: user?.email, content: `${visitTag}: ${text}` });
      setNotes(prev => [res.data, ...prev]); setNoteDraft('');
      toast.success('Private note saved');
    } catch { toast.error("Couldn't save the note — please try again"); }
    finally { setNoteSaving(false); }
  };

  // ── Sign ───────────────────────────────────────────────────────────────────
  const diagnosisBlank = !form.diagnosisText.trim();
  const askToSign = () => {
    if (diagnosisBlank) { toast.warning('Add a diagnosis before signing'); return; }
    if (builderRef.current?.hasUnsavedProblems()) { toast.warning('Fix the highlighted medicine rows (or remove them) before signing'); return; }
    setSignProblem(null); setConfirming(true);
  };

  const doSign = async () => {
    setSigning(true); setSignProblem(null);
    try {
      debouncer.cancel();
      if (!(await saveDraft())) { setSignProblem('Your latest edits could not be saved, so nothing was signed. Use Retry, then sign again.'); return; }
      const rxId = await builderRef.current?.ensureSaved();
      const drafts = (rxList || []).filter(r => r.status === 'DRAFT').map(r => r.id);
      const prescriptionIds = [...new Set([...drafts, rxId].filter(Boolean))];
      let signedVisit = null;
      const result = await signConsultation({
        prescriptionIds,
        signPrescription,
        signVisit: async () => { signedVisit = await signVisit(visitId); },
      });
      if (!result.ok) {
        setSignProblem(describeSignFailure(result));
        loadRx();
        return;
      }
      setVisit(v => ({ ...v, ...(signedVisit || {}), status: 'SIGNED' }));
      setConfirming(false);
      onStatusChange?.('COMPLETED');
      toast.success('Visit signed and completed');
      loadRx();
    } catch (err) {
      setSignProblem(err?.validation ? err.message : "Couldn't prepare the visit for signing — please try again.");
    } finally { setSigning(false); }
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  if (status === 'CANCELLED' || status === 'NO_SHOW') return null;

  if (phase === 'idle') {
    return (
      <div className="card fade-in-up delay-2" data-testid="consultation-gate">
        <div className="card-title">Consultation</div>
        {status === 'ARRIVED' ? (
          <>
            <div className="field-text" style={{ marginBottom: 12 }}>This patient has checked in and is waiting.</div>
            <button className="btn btn-accent" onClick={() => openVisit({ start: true })}>Call in &amp; start consultation</button>
          </>
        ) : (
          <>
            <div className="field-text" style={{ marginBottom: 12 }}>This visit is {status.replace(/_/g, ' ').toLowerCase()}.</div>
            <button className="btn btn-secondary" onClick={() => openVisit()}>Open visit summary</button>
          </>
        )}
      </div>
    );
  }
  if (phase === 'loading') {
    return <div className="card"><div className="card-title">Consultation</div><div className="skeleton skeleton--body" /></div>;
  }
  if (phase === 'error') {
    return (
      <div className="card"><div className="card-title">Consultation</div>
        <div className="alert alert-error"><div className="grow">{loadError}</div>
          <button className="btn btn-secondary btn-sm" onClick={() => openVisit()}>Retry</button></div>
      </div>
    );
  }

  const rxInitial = rxList && (rxList.find(r => r.status === 'DRAFT') || rxList[0] || null);

  return (
    <div data-testid="consultation-panel">
      <div className="card fade-in-up delay-2">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div className="card-title" style={{ marginBottom: 0 }}>Consultation</div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span className={`badge ${locked ? 'badge-active' : 'badge-pending'}`}>{locked ? 'Signed' : 'Draft'}</span>
            {!locked && <SaveIndicator state={saveState} savedAt={savedAt} onRetry={saveDraft} />}
          </div>
        </div>
        {locked && (
          <div className="alert alert-success" style={{ marginTop: 12 }}>
            <div className="grow">Signed {visit.signedAt ? new Date(visit.signedAt).toLocaleString('en-IN') : ''}. This visit is now read-only.</div>
          </div>
        )}
        {allergies && (
          <div className="alert alert-warning" style={{ marginTop: 12 }} role="note">
            <div className="grow"><strong>Allergies:</strong> {allergies}</div>
          </div>
        )}
        {allergies === null && (
          <div className="alert alert-warning" style={{ marginTop: 12 }} role="note">
            <div className="grow"><strong>Allergies:</strong> not available — check the patient record before prescribing.</div>
          </div>
        )}
        {allergies === '' && (
          <div className="alert alert-info" style={{ marginTop: 12 }} role="note">
            <div className="grow"><strong>Allergies:</strong> No allergies recorded</div>
          </div>
        )}
      </div>

      <div className="card fade-in-up delay-2">
        <div className="card-title">Intake</div>
        <div className="form-grid">
          <div className="field-group"><div className="field-label">Chief complaint</div>
            <div className="field-text">{visit.chiefComplaint || appointment.reason || 'Not recorded'}</div></div>
          <div className="field-group"><div className="field-label">Current medicines</div>
            <div className="field-text">{visit.currentMedicines || 'Not recorded'}</div></div>
        </div>
        <div className="field-group">
          <div className="field-label">Latest vitals{vitals?.measuredAt ? ` · ${fmtDate(vitals.measuredAt)}` : ''}</div>
          {vitals === undefined ? <div className="skeleton skeleton--row" /> : <VitalsLine vitals={vitals} />}
        </div>
      </div>

      <div className="card fade-in-up delay-3">
        <div className="card-title">Diagnosis &amp; advice</div>
        <div className="form-group">
          <label className="form-label" htmlFor="visit-dx">Diagnosis (required to sign)</label>
          <textarea id="visit-dx" className="form-textarea" disabled={locked} value={form.diagnosisText}
            onChange={e => setField('diagnosisText', e.target.value)} placeholder="Working or final diagnosis" />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="visit-codes">Diagnosis codes (optional)</label>
          <input id="visit-codes" className="form-input" disabled={locked} value={form.diagnosisCodes}
            onChange={e => setField('diagnosisCodes', e.target.value)} placeholder="Comma separated, e.g. E11.9, I10" />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="visit-advice">Advice for the patient <span className="badge badge-purple">Visible to patient</span></label>
          <textarea id="visit-advice" className="form-textarea" disabled={locked} value={form.adviceForPatient}
            onChange={e => setField('adviceForPatient', e.target.value)}
            placeholder="Plain-language advice the patient will read after you sign" />
        </div>
      </div>

      <div className="card fade-in-up delay-3">
        <div className="card-title">Next steps <span className="badge badge-purple">Visible to patient</span></div>
        {form.nextSteps.length === 0 && <div className="field-text" style={{ marginBottom: 10 }}>No next steps yet.</div>}
        {form.nextSteps.map((s, i) => (
          <div key={i} className="form-group step-row">
            <div className="step-row-desc">
              <input className="form-input" disabled={locked} maxLength={NEXT_STEP_MAX_CHARS} aria-label={`Next step ${i + 1}`}
                value={s.description} onChange={e => setStep(i, { description: e.target.value })} placeholder="What should the patient do?" />
              {isLabSuggestionStep(s) && <div className="form-hint">Lab-test suggestion — the patient gets a one-tap order link.</div>}
            </div>
            <select className="form-select" style={{ width: 'auto' }} disabled={locked} aria-label={`Priority for step ${i + 1}`}
              value={s.priority} onChange={e => setStep(i, { priority: e.target.value })}>
              {NEXT_STEP_PRIORITIES.map(p => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
            </select>
            <input className="form-input" style={{ width: 'auto' }} type="date" disabled={locked} aria-label={`Due date for step ${i + 1}`}
              value={s.dueDate} onChange={e => setStep(i, { dueDate: e.target.value })} />
            {!locked && (
              <button type="button" className="btn btn-ghost btn-sm" aria-label={`Remove next step ${i + 1}`}
                onClick={() => setForm(f => ({ ...f, nextSteps: f.nextSteps.filter((_, idx) => idx !== i) }))}>Remove</button>
            )}
          </div>
        ))}
        {!locked && (
          <>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => addStep()}>+ Add next step</button>
            <div style={{ marginTop: 16 }}>
              <LabTestSuggestionPicker patientId={patientId} priority="MEDIUM" onAddItem={addLabSuggestion} />
            </div>
          </>
        )}
        <div className="form-group" style={{ marginTop: 8 }}>
          <label className="form-label" htmlFor="visit-followup">Follow-up</label>
          <select id="visit-followup" className="form-select" style={{ width: 'auto' }} disabled={locked}
            value={form.followUpWeeks} onChange={e => setField('followUpWeeks', e.target.value)}>
            <option value="">No follow-up needed</option>
            {FOLLOW_UP_WEEKS.map(w => <option key={w} value={w}>In {w} weeks</option>)}
          </select>
          <div className="form-hint">Signing adds a “Book follow-up appointment” item for the care team; it doesn't create the appointment.</div>
        </div>
      </div>

      {rxList === null ? (
        <div className="card"><div className="card-title">Prescription</div><div className="skeleton skeleton--body" /></div>
      ) : (
        <PrescriptionBuilder ref={builderRef} key={visitId} patientId={patientId} visitId={visitId}
          diagnosisText={form.diagnosisText} advice={form.adviceForPatient} allergies={allergies}
          initial={rxInitial} readOnly={locked} />
      )}

      <div className="card fade-in-up delay-4">
        <div className="card-title">Private notes <span className="badge badge-inactive">Never shown to the patient</span></div>
        {visitNotes.map(n => (
          <div key={n.id} className="field-group">
            <div className="field-text">{n.content.slice(visitTag.length + 1).trim()}</div>
            <div className="card-row-meta">{n.authorName} · {fmtDate(n.createdAt)}</div>
          </div>
        ))}
        <div className="field-group">
          <label className="form-label" htmlFor="consult-note">Add a private note</label>
          <textarea id="consult-note" className="form-textarea" value={noteDraft} onChange={e => setNoteDraft(e.target.value)}
            placeholder="For your own records and the care team — not for the patient" />
        </div>
        <button className="btn btn-primary btn-sm" disabled={noteSaving || !noteDraft.trim()} onClick={saveNote}>
          {noteSaving ? 'Saving…' : 'Save note'}
        </button>
      </div>

      {!locked && (
        <div className="card fade-in-up delay-4">
          <div className="card-title">Finish</div>
          {signProblem && !confirming && (
            <div className="alert alert-error" role="alert" style={{ marginBottom: 12 }}><div className="grow">{signProblem}</div></div>
          )}
          <button className="btn btn-accent" disabled={signing || saveState === 'saving'} onClick={askToSign}>Sign &amp; complete visit</button>
          {diagnosisBlank && <div className="form-hint" style={{ marginTop: 8 }}>Add a diagnosis to enable signing.</div>}
        </div>
      )}

      {confirming && (
        <ConfirmSignDialog busy={signing} diagnosis={form.diagnosisText} problem={signProblem}
          onCancel={() => { setConfirming(false); }} onConfirm={doSign} />
      )}
    </div>
  );
}
