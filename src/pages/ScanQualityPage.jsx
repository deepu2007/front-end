// src/pages/ScanQualityPage.jsx
// Routes: /quality-check (queue) and /quality-check/:recordId (one report) — health navigator / admin.
//
// A report that prints one result column per draw date is also held here, so a navigator confirms each date before it is split into one
// record per draw (a digital PDF has nothing to disagree about; a scan can have both).
// A scanned report is read twice, independently (a text reader and a second, AI reader looking at a de-identified copy of the results
// table). When the two disagree the report is held back: nothing from it is shown to the patient or the doctor until a navigator settles
// every difference here. Each decision is recorded, with both original readings, in an audit trail that cannot be edited.
import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AppShell } from '../components/Layout';
import EmptyState from '../components/EmptyState';
import { scanQualityAPI, healthRecordAPI } from '../services/api';
import { useToast } from '../context/ToastContext';
import {
  KIND_LABEL, CHOICES, ACTION_LABEL, decisionError, openCount, saveState, uncheckedLabel, columnLabel, columnDatesState, latestColumnIndex, gridRowFor, cellView, withTypedDates,
} from '../utils/scanQuality';

const formatWhen = (iso) => (iso ? new Date(iso).toLocaleString() : '');

function Reading({ title, reading }) {
  return (
    <div className="card-row" style={{ flex: 1, minWidth: 200, flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}>
      <div className="field-label">{title}</div>
      {reading ? (
        <>
          <div className="field-text" style={{ fontWeight: 600 }}>{reading.name}</div>
          <div className="page-title" style={{ fontSize: 22 }}>
            {reading.value}{reading.flag ? ` ${reading.flag}` : ''} <span className="field-text">{reading.unit || ''}</span>
          </div>
          {reading.lo != null && reading.hi != null && (
            <div className="field-text">Reference range {reading.lo} – {reading.hi}</div>
          )}
        </>
      ) : (
        <div className="field-text">Not found by this reader</div>
      )}
    </div>
  );
}

const CELL_STYLE = { padding: '4px 10px', textAlign: 'left', verticalAlign: 'top' };
const OPEN_STYLE = { background: 'var(--amber-bg)', fontWeight: 600 };

/** One value cell: the agreed value, both readings when they differ, or the navigator's decision once made. */
function GridValue({ cell, reader }) {
  const v = cellView(cell);
  if (v.kind === 'none') return <span className="field-text">—</span>;
  if (v.kind === 'agreed') return <span>{reader === 'ai' ? v.ai : v.text}</span>;
  if (v.kind === 'settled') return <span>{v.settled === 'ignored' ? 'ignored' : v.settled} <span className="field-text">(decided)</span></span>;
  return <span>{reader === 'ai' ? v.ai : v.text}</span>;
}

/**
 * One marker across every draw date, with what each reader read at each: the quickest way to see which date a difference is in and what
 * the other dates say. The cell being decided is highlighted.
 */
function DateGrid({ row, columns, focusId }) {
  return (
    <div className="table-wrap" style={{ marginTop: 6 }}>
      <table>
        <thead>
          <tr><th style={CELL_STYLE}>{row.name}{row.unit ? ` (${row.unit})` : ''}{row.lo != null && row.hi != null ? ` · ${row.lo} – ${row.hi}` : ''}</th>
            {columns.map((c) => <th key={c.index} style={CELL_STYLE}>{columnLabel(columns, c.index)}</th>)}</tr>
        </thead>
        <tbody>
          {[['text', 'Text reader (OCR)'], ['ai', 'Second reader (AI)']].map(([reader, label]) => (
            <tr key={reader}>
              <td style={CELL_STYLE} className="field-label">{label}</td>
              {columns.map((c) => {
                const cell = (row.cells || []).find((x) => x.col === c.index);
                const focus = cell && cell.differenceId === focusId;
                const open = cell && cellView(cell).kind === 'open';
                return (
                  <td key={c.index} style={{ ...CELL_STYLE, ...(open ? OPEN_STYLE : {}), ...(focus ? { outline: '2px solid var(--brand-accent)' } : {}) }}>
                    <GridValue cell={cell} reader={reader} />
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DifferenceCard({ diff, decision, onChange, columns, gridRow }) {
  const open = diff.status === 'OPEN';
  const choices = CHOICES[diff.kind] || [];
  const picked = decision?.action;
  const choice = choices.find((c) => c.action === picked);
  const err = decisionError(diff.kind, decision);
  return (
    <section className="card fade-in-up" aria-label={`Difference ${diff.seq + 1}`}>
      <div className="card-title">
        Page {diff.page}{columns.length > 1 ? ` · ${columnLabel(columns, diff.col)} column` : ''} · {KIND_LABEL[diff.kind]}
        {!open && <span className="badge badge-active">Decided</span>}
      </div>
      {columns.length > 1 && gridRow ? (
        <DateGrid row={gridRow} columns={columns} focusId={diff.id} />
      ) : (
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <Reading title="Text reader (OCR)" reading={diff.ocr} />
          <Reading title="Second reader (AI, de-identified image)" reading={diff.claude} />
        </div>
      )}

      {open ? (
        <fieldset className="form-group" style={{ border: 0, padding: 0, marginTop: 12 }}>
          <legend className="form-label">What does the original report say?</legend>
          {choices.map((c) => (
            <label key={c.action} className="field-text" style={{ display: 'block', margin: '4px 0' }}>
              <input type="radio" name={`d-${diff.id}`} checked={picked === c.action}
                onChange={() => onChange({ ...decision, action: c.action })} /> {c.label}
            </label>
          ))}
          {choice?.needsValue && (
            <input className="form-input" inputMode="decimal" placeholder="Number as printed, e.g. 13.5" aria-label="Number from the report"
              value={decision?.value ?? ''} onChange={(e) => onChange({ ...decision, value: e.target.value })} style={{ marginTop: 6, maxWidth: 240 }} />
          )}
          {(choice?.needsNote || picked) && (
            <input className="form-input" placeholder={choice?.needsNote ? 'Why? (required)' : 'Note (optional)'} aria-label="Note"
              value={decision?.note ?? ''} onChange={(e) => onChange({ ...decision, note: e.target.value })} style={{ marginTop: 6 }} />
          )}
          {picked && err && <div className="alert alert-warning" role="alert" style={{ marginTop: 6 }}>{err}</div>}
        </fieldset>
      ) : (
        <div className="field-text" style={{ marginTop: 10 }}>
          {ACTION_LABEL[diff.action]}{diff.chosenValue ? `: ${diff.chosenValue}` : ''}{diff.note ? ` — “${diff.note}”` : ''}
        </div>
      )}
    </section>
  );
}

function Queue() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    scanQualityAPI.queue()
      .then((r) => live && setItems(Array.isArray(r.data) ? r.data : []))
      .catch(() => live && setError('Could not load the quality-check queue.'));
    return () => { live = false; };
  }, []);

  if (error) return <div className="alert alert-error" role="alert">{error}</div>;
  if (!items) return <div className="skeleton" style={{ height: 120 }} />;
  if (items.length === 0) {
    return <EmptyState framed icon="check" title="Nothing waiting" description="No scanned report needs a quality check right now." />;
  }
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th>Patient</th><th>Report</th><th>Waiting since</th><th>Differences</th><th>Agreed rows</th><th>Not cross-checked</th><th /></tr></thead>
        <tbody>
          {items.map((i) => (
            <tr key={i.recordId}>
              <td>{i.patientName}</td>
              <td>{i.fileName}{i.columnCount > 1 && <> <span className="badge badge-pending">{i.columnCount} draw dates</span></>}</td>
              <td>{formatWhen(i.waitingSince)}</td>
              <td><span className="badge badge-pending">{i.openCount}</span></td>
              <td>{i.agreedCount}{i.agreedConfirmed ? ' (confirmed)' : ''}</td>
              <td>{i.uncheckedCount > 0 ? `${i.uncheckedCount} page(s)` : '—'}</td>
              <td><Link className="btn btn-primary btn-sm" to={`/quality-check/${i.recordId}`}>Check</Link></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Report({ recordId }) {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');
  const [decisions, setDecisions] = useState({});
  const [saving, setSaving] = useState(false);
  const [attest, setAttest] = useState(false);
  const [dates, setDates] = useState({});
  const [attestDates, setAttestDates] = useState(false);
  const [undatedPick, setUndatedPick] = useState(null);

  const columns = withTypedDates(detail?.columns || [], dates, detail?.columnsConfirmed);
  const undatedPages = detail?.undatedPages || [];
  // the navigator's pick, else the most recent draw as the suggested home of pages that show no dates
  const undatedColumn = Number.isInteger(undatedPick) ? undatedPick : latestColumnIndex(columns, dates);
  const saveOpts = {
    agreedConfirmed: detail?.agreedConfirmed, attest, columns, columnsConfirmed: detail?.columnsConfirmed ?? true,
    columnDates: dates, attestDates, undatedPages, undatedColumn,
  };

  const load = useCallback(async () => {
    try {
      const r = await scanQualityAPI.detail(recordId);
      setDetail(r.data);
      // pre-fill each column's date from what the readers found; the navigator confirms or corrects every one
      setDates((prev) => (Object.keys(prev).length ? prev
        : Object.fromEntries((r.data.columns || []).map((c) => [c.index, c.date || '']))));
      setError('');
    } catch {
      setError('Could not load this report.');
    }
  }, [recordId]);
  useEffect(() => { load(); }, [load]);

  const openOriginal = async () => {
    try {
      const r = await healthRecordAPI.getDownloadUrl(detail.patientId, recordId);
      if (!window.open(r.data.downloadUrl, '_blank', 'noopener')) toast.error('Pop-up blocked — allow pop-ups and try again.');
    } catch {
      toast.error('Could not open the original report.');
    }
  };

  const save = async () => {
    const { resolutions, confirmNow, columnDates, canSave } = saveState(detail.differences, decisions, saveOpts);
    if (!canSave) return;
    setSaving(true);
    try {
      const r = await scanQualityAPI.resolve(recordId, resolutions, confirmNow, columnDates, saveState(detail.differences, decisions, saveOpts).undatedColumn);
      setDecisions({});
      if (r.data.released) {
        toast.success(r.data.recordsCreated > 0
          ? `Checked. The report was split into ${r.data.recordsCreated + 1} records, one per draw date, and released to the patient and doctor.`
          : 'Checked. The report has been released to the patient and doctor.');
        navigate('/quality-check');
        return;
      }
      toast.success(r.data.stillOpen > 0 ? `Saved. ${r.data.stillOpen} difference(s) still open.` : 'Saved.');
      await load();
    } catch (e) {
      toast.error(e?.response?.data?.message || 'Could not save these decisions.');
    } finally {
      setSaving(false);
    }
  };

  if (error) return <div className="alert alert-error" role="alert">{error}</div>;
  if (!detail) return <div className="skeleton" style={{ height: 160 }} />;
  const remaining = openCount(detail.differences);
  const { resolutions, confirmNow, confirmDatesNow, invalid, canSave } = saveState(detail.differences, decisions, saveOpts);
  const ready = resolutions.length;
  const trend = columns.length > 1;
  const awaitingRelease = remaining > 0 || !detail.agreedConfirmed || (trend && !detail.columnsConfirmed);
  const datesCheck = columnDatesState(columns, dates);

  return (
    <>
      <Link className="back-link" to="/quality-check">← Back to the queue</Link>
      <div className="page-header fade-in-up">
        <div>
          <div className="page-title">{detail.patientName}</div>
          <div className="page-subtitle">
            {detail.fileName} · {detail.agreedCount} row(s) read the same by both readers · {remaining} difference(s) to settle.
            The patient and doctor see nothing from this report until you have settled every difference and confirmed the rows below{trend ? ' and the date of each column' : ''}.
          </div>
        </div>
        <button type="button" className="btn btn-ghost" onClick={openOriginal}>View original report</button>
      </div>

      {detail.uncheckedPages?.length > 0 && (
        <div className="alert alert-warning" role="alert">
          <strong>{uncheckedLabel(detail.uncheckedPages)} could not be cross-checked automatically.</strong>
          <div>
            The automatic second reading could not be used for {detail.uncheckedPages.length === 1 ? 'this page' : 'these pages'} (for example a
            QR code, signatures or show-through from the back of the sheet). Open the original report and check
            {detail.uncheckedPages.length === 1 ? ' it' : ' them'} yourself before you confirm.
          </div>
        </div>
      )}

      {trend && (
        <section className="card fade-in-up" aria-label="Draw dates">
          <div className="card-title">
            This report shows {columns.length} draws side by side
            {detail.columnsConfirmed && <span className="badge badge-active">Dates confirmed</span>}
          </div>
          <div className="field-text">
            Each column is a separate blood draw. When you release the report it is split into one record per date, and each record is
            triaged and shown on the patient&apos;s timeline at its own date. The most recent date stays on the upload.
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 10 }}>
            {columns.map((c) => (
              <label key={c.index} className="form-group" style={{ minWidth: 180 }}>
                <span className="form-label">Column {c.index + 1}{c.label ? ` · printed “${c.label}”` : ''}</span>
                <input className="form-input" type="date" value={detail.columnsConfirmed ? (c.date || '') : (dates[c.index] ?? '')}
                  disabled={detail.columnsConfirmed} max={new Date().toISOString().slice(0, 10)}
                  onChange={(e) => setDates((prev) => ({ ...prev, [c.index]: e.target.value }))} />
              </label>
            ))}
          </div>
          {detail.narrowPages?.length > 0 && (
            <div className="alert alert-warning" role="alert" style={{ marginTop: 10 }}>
              {detail.narrowPages.map((n) => `Page ${n.page} shows ${n.columns} of the ${columns.length} dates`).join('; ')}. Its columns are matched to the
              dates left to right: check that against the original.
            </div>
          )}
          {undatedPages.length > 0 && (
            <label className="form-group" style={{ display: 'block', marginTop: 10 }}>
              <span className="form-label">
                {undatedPages.length === 1 ? `Page ${undatedPages[0]} shows` : `Pages ${undatedPages.join(', ')} show`} one value per marker with no date.
                Which draw {undatedPages.length === 1 ? 'does it' : 'do they'} belong to?
              </span>
              {detail.columnsConfirmed ? (
                <div className="field-text">{columnLabel(columns, detail.undatedColumn)}</div>
              ) : (
                <select className="form-input" value={undatedColumn ?? ''} onChange={(e) => setUndatedPick(Number(e.target.value))} style={{ maxWidth: 280 }}>
                  <option value="" disabled>Choose a draw</option>
                  {columns.map((c) => (
                    <option key={c.index} value={c.index}>{dates[c.index] ? columnLabel([{ ...c, date: dates[c.index] }], c.index) : `Column ${c.index + 1}`}</option>
                  ))}
                </select>
              )}
            </label>
          )}
          {!detail.columnsConfirmed && (
            <>
              {!datesCheck.valid && <div className="alert alert-warning" role="alert" style={{ marginTop: 6 }}>{datesCheck.error}</div>}
              <label className="field-text" style={{ display: 'block', marginTop: 10 }}>
                <input type="checkbox" checked={attestDates} disabled={!datesCheck.valid || (undatedPages.length > 0 && !Number.isInteger(undatedColumn))} onChange={(e) => setAttestDates(e.target.checked)} />{' '}
                I have checked each date against the original report
              </label>
            </>
          )}
        </section>
      )}

      {detail.differences.map((d) => (
        <DifferenceCard key={d.id} diff={d} decision={decisions[d.id]} columns={columns} gridRow={gridRowFor(detail.grid, d.id)}
          onChange={(x) => setDecisions((prev) => ({ ...prev, [d.id]: x }))} />
      ))}

      <section className="card fade-in-up" aria-label="Rows both readers agree on">
        <div className="card-title">
          Rows both readers agree on ({detail.agreedRows.length})
          {detail.agreedConfirmed && <span className="badge badge-active">Confirmed</span>}
        </div>
        {detail.agreedRows.length === 0 ? (
          <div className="field-text">No rows were read the same by both readers.</div>
        ) : trend && detail.grid?.length > 0 ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Page</th><th>Marker</th><th>Unit</th><th>Reference range</th>
                  {columns.map((c) => <th key={c.index}>{columnLabel(columns, c.index)}</th>)}</tr>
              </thead>
              <tbody>
                {detail.grid.filter((r) => r.cells.some((c) => c.state === 'AGREED')).map((r, i) => (
                  <tr key={`${r.page}-${r.name}-${i}`}>
                    <td>{r.page}</td><td>{r.name}</td><td>{r.unit || ''}</td>
                    <td>{r.lo != null && r.hi != null ? `${r.lo} – ${r.hi}` : ''}</td>
                    {columns.map((c) => {
                      const cell = r.cells.find((x) => x.col === c.index);
                      const v = cellView(cell);
                      return (
                        <td key={c.index} style={v.kind === 'open' || v.kind === 'settled' ? OPEN_STYLE : undefined}>
                          {v.kind === 'agreed' ? v.text
                            : v.kind === 'settled' ? `${v.settled} (decided)`
                            : v.kind === 'open' ? <span title="The readers differ: decide it above">to settle</span> : '—'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Page</th><th>Marker</th><th>Value</th><th>Unit</th><th>Reference range</th></tr></thead>
              <tbody>
                {detail.agreedRows.map((a, i) => (
                  <tr key={`${a.page}-${a.col}-${a.name}-${i}`}>
                    <td>{a.page}</td><td>{a.name}</td><td>{a.value}{a.flag ? ` ${a.flag}` : ''}</td><td>{a.unit || ''}</td>
                    <td>{a.lo != null && a.hi != null ? `${a.lo} – ${a.hi}` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!detail.agreedConfirmed && (
          <label className="field-text" style={{ display: 'block', marginTop: 10 }}>
            <input type="checkbox" checked={attest} onChange={(e) => setAttest(e.target.checked)} />{' '}
            I have checked these values against the original report and they are correct
            {detail.uncheckedPages?.length > 0 ? `, and I have reviewed ${uncheckedLabel(detail.uncheckedPages)} in the original.` : '.'}
          </label>
        )}
      </section>

      {awaitingRelease && (
        <div className="toolbar">
          <button type="button" className="btn btn-primary" onClick={save} disabled={saving || !canSave}>
            {saving ? 'Saving…' : (confirmNow || confirmDatesNow) && ready === 0 ? 'Confirm and release'
              : (confirmNow || confirmDatesNow) ? `Save ${ready} decision(s) and confirm` : `Save ${ready} decision(s)`}
          </button>
          {invalid && <span className="field-text">Finish the highlighted items first.</span>}
        </div>
      )}

      <section className="card fade-in-up" aria-label="Audit trail">
        <div className="card-title">Audit trail</div>
        {detail.audit.length === 0 ? (
          <div className="field-text">No decisions recorded yet.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>When</th><th>Marker</th><th>Text reader</th><th>Second reader</th><th>Decision</th><th>Chosen</th><th>Note</th></tr></thead>
              <tbody>
                {detail.audit.map((a, i) => (
                  <tr key={`${a.at}-${i}`}>
                    <td>{formatWhen(a.at)}</td><td>{a.marker}</td><td>{a.ocrValue || '—'}</td><td>{a.claudeValue || '—'}</td>
                    <td>{ACTION_LABEL[a.action]}</td><td>{a.chosenValue || '—'}</td><td>{a.note || ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

export default function ScanQualityPage() {
  const { recordId } = useParams();
  useEffect(() => {
    document.title = 'Quality check — Previu';
    return () => { document.title = 'Previu — Patient Management'; };
  }, []);
  return (
    <AppShell breadcrumbs={recordId
      ? [{ label: 'Quality check', to: '/quality-check' }, { label: 'Report' }]
      : [{ label: 'Quality check' }]}>
      {!recordId && (
        <div className="page-header fade-in-up">
          <div>
            <div className="page-title">Quality check</div>
            <div className="page-subtitle">
              Reports we could not read with full confidence, and reports that show results from several dates. Patients and doctors see nothing from a report until you settle it.
            </div>
          </div>
        </div>
      )}
      {recordId ? <Report recordId={recordId} /> : <Queue />}
    </AppShell>
  );
}
