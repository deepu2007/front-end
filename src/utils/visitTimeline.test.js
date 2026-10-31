import {
  diagnosisHeadline, buildTimeline, filterTimeline, readingForVisit, followUpDay, lastSignedVisit, HEADLINE_MAX, rowForReading,
} from './visitTimeline';

const visit = (over = {}) => ({
  id: 'v1', appointmentId: 'a1', status: 'SIGNED', diagnosisText: 'Viral fever with mild throat infection',
  adviceForPatient: 'Rest.', followUpWeeks: 4, nextSteps: [], signedAt: '2026-10-30T10:41:00', createdAt: '2026-10-30T10:00:00', ...over,
});
const rx = (over = {}) => ({
  id: 'rx1', status: 'SIGNED', visitId: 'v1', rxNumber: 'RX-2026-000123', signedAt: '2026-10-30T10:41:00',
  items: [
    { id: 'i2', position: 1, drugName: 'Pantoprazole', strength: '40 mg', durationDays: 5, frequency: '1-0-0' },
    { id: 'i1', position: 0, drugName: 'Paracetamol', strength: '500 mg', durationDays: 5, frequency: '1-0-1' },
  ], ...over,
});
const reading = (over = {}) => ({ measuredAt: '2026-10-30T10:12:00', systolic: 150, diastolic: 95, flags: ['BP_HIGH'], ...over });
const TODAY = '2026-11-01';

describe('diagnosisHeadline', () => {
  it('keeps a short diagnosis', () => expect(diagnosisHeadline('Hypertension')).toBe('Hypertension'));
  it('uses the first non-blank line', () => expect(diagnosisHeadline('\n  Type 2 diabetes\nreview in 2 weeks')).toBe('Type 2 diabetes'));
  it('squashes whitespace', () => expect(diagnosisHeadline('a   b\t c')).toBe('a b c'));
  it('never exceeds 80 characters, with an ellipsis', () => {
    const long = 'Acute viral upper respiratory tract infection with mild pharyngitis and low grade fever, no red flags';
    const h = diagnosisHeadline(long);
    expect(h.length).toBeLessThanOrEqual(HEADLINE_MAX);
    expect(h.endsWith('…')).toBe(true);
    expect(long.startsWith(h.slice(0, -1))).toBe(true);
  });
  it('handles exactly 80 and blank', () => {
    expect(diagnosisHeadline('x'.repeat(80))).toHaveLength(80);
    expect(diagnosisHeadline('x'.repeat(81)).length).toBeLessThanOrEqual(80);
    expect(diagnosisHeadline(null)).toBe('');
  });
});

describe('readingForVisit', () => {
  it('matches by visitId, then appointmentId, latest first', () => {
    const byVisit = reading({ visitId: 'v1', systolic: 1 });
    const byAppt = reading({ appointmentId: 'a1', systolic: 2, measuredAt: '2026-10-30T12:00:00' });
    expect(readingForVisit(visit(), [byAppt, byVisit])).toBe(byVisit);
    expect(readingForVisit(visit(), [byAppt])).toBe(byAppt);
    expect(readingForVisit(visit(), [reading({ visitId: 'other' })])).toBeNull();
  });
});

describe('buildTimeline', () => {
  const appts = [{ id: 'a1', appointmentDate: '2026-10-30', appointmentType: 'FOLLOW_UP' }];
  it('joins visit, prescription, vitals and appointment', () => {
    const { rows, orphanCount } = buildTimeline({
      visits: [visit()], prescriptions: [rx()], vitals: [reading({ visitId: 'v1' })], appointments: appts,
    }, TODAY);
    expect(orphanCount).toBe(0);
    expect(rows).toHaveLength(1);
    const row = rows[0];
    expect(row).toMatchObject({ kind: 'visit', day: '2026-10-30', type: 'Follow-up', headline: 'Viral fever with mild throat infection', medicineCount: 2, followUpDay: '2026-11-27', pdfRxId: 'rx1' });
    expect(row.vitals.systolic).toBe(150);
    expect(row.rx[0].items.map(i => i.label)).toEqual(['Paracetamol 500 mg', 'Pantoprazole 40 mg']);
    expect(row.rx[0].items[0].status).toMatchObject({ kind: 'active', endDay: '2026-11-04' });
  });
  it('marks past courses completed', () => {
    const { rows } = buildTimeline({ visits: [visit()], prescriptions: [rx()] }, '2026-12-01');
    expect(rows[0].rx[0].items[0].status.kind).toBe('completed');
  });
  it('never shows DRAFT visits or DRAFT prescriptions', () => {
    const { rows } = buildTimeline({
      visits: [visit({ id: 'd', status: 'DRAFT' }), visit()], prescriptions: [rx({ status: 'DRAFT' })],
    }, TODAY);
    expect(rows.map(r => r.id)).toEqual(['v1']);
    expect(rows[0].medicineCount).toBe(0);
    expect(rows[0].pdfRxId).toBeNull();
  });
  it('falls back to the signed date and "Visit" without an appointment', () => {
    const { rows } = buildTimeline({ visits: [visit()] }, TODAY);
    expect(rows[0]).toMatchObject({ day: '2026-10-30', type: 'Visit' });
  });
  it('sorts newest first', () => {
    const { rows } = buildTimeline({
      visits: [visit({ id: 'old', signedAt: '2026-04-03T10:00:00' }), visit({ id: 'new', signedAt: '2026-10-30T10:00:00' })],
    }, TODAY);
    expect(rows.map(r => r.id)).toEqual(['new', 'old']);
  });
  it('keeps orphan signed prescriptions reachable as their own rows', () => {
    const { rows, orphanCount } = buildTimeline({
      visits: [visit()], prescriptions: [rx(), rx({ id: 'rx9', visitId: 'gone', signedAt: '2026-05-01T10:00:00', diagnosisText: 'Cough' }), rx({ id: 'rx8', visitId: null, signedAt: '2026-04-01T10:00:00' })],
    }, TODAY);
    expect(orphanCount).toBe(2);
    expect(rows.map(r => r.kind)).toEqual(['visit', 'prescription', 'prescription']);
    expect(rows[1]).toMatchObject({ pdfRxId: 'rx9', headline: 'Cough', type: 'Prescription only' });
  });
  it('ignores vitals of other visits and tolerates missing inputs', () => {
    expect(buildTimeline({}, TODAY)).toEqual({ rows: [], orphanCount: 0 });
    const { rows } = buildTimeline({ visits: [visit()], vitals: [reading({ visitId: 'zzz' })] }, TODAY);
    expect(rows[0].vitals).toBeNull();
  });
});

describe('followUpDay', () => {
  it('adds weeks to the signed day', () => expect(followUpDay(visit({ followUpWeeks: 2 }))).toBe('2026-11-13'));
  it('is null without weeks', () => {
    expect(followUpDay(visit({ followUpWeeks: null }))).toBeNull();
    expect(followUpDay(visit({ followUpWeeks: 0 }))).toBeNull();
  });
});

describe('filterTimeline', () => {
  const { rows } = buildTimeline({
    visits: [visit(), visit({ id: 'v2', signedAt: '2026-08-12T10:00:00', diagnosisText: 'Type 2 diabetes — review' })],
    prescriptions: [rx(), rx({ id: 'rx2', visitId: 'v2', items: [{ drugName: 'Metformin', strength: '500 mg', durationDays: 30 }] })],
  }, TODAY);
  it('keeps everything for a blank query', () => expect(filterTimeline(rows, '  ')).toHaveLength(2));
  it('matches diagnosis, case-insensitively', () => expect(filterTimeline(rows, 'DIABETES').map(r => r.id)).toEqual(['v2']));
  it('matches medicine names', () => expect(filterTimeline(rows, 'pantop').map(r => r.id)).toEqual(['v1']));
  it('matches nothing', () => expect(filterTimeline(rows, 'zzz')).toEqual([]));
});

describe('lastSignedVisit', () => {
  it('returns the newest signed visit', () => {
    expect(lastSignedVisit([visit({ id: 'd', status: 'DRAFT', signedAt: null, createdAt: '2026-11-01T09:00:00' }), visit()], []))
      .toEqual({ id: 'v1', day: '2026-10-30', headline: 'Viral fever with mild throat infection' });
  });
  it('is null with none', () => expect(lastSignedVisit([], [])).toBeNull());
});

describe('rowForReading', () => {
  const { rows } = buildTimeline({ visits: [visit()] }, TODAY);
  it('finds the visit by visitId or appointmentId', () => {
    expect(rowForReading(reading({ visitId: 'v1' }), rows).id).toBe('v1');
    expect(rowForReading(reading({ appointmentId: 'a1' }), rows).id).toBe('v1');
  });
  it('is null for an orphan reading', () => {
    expect(rowForReading(reading({ visitId: 'x', appointmentId: 'y' }), rows)).toBeNull();
    expect(rowForReading(reading(), rows)).toBeNull();
    expect(rowForReading(null, rows)).toBeNull();
  });
});
