import {
  activeMedicines, activeMedicinesSummary, itemStatus, courseEndDay, addDays, toDay,
} from './activeMedicines';

const rx = (over = {}) => ({
  id: 'rx1', status: 'SIGNED', visitId: 'v1', signedAt: '2026-10-30T10:41:00',
  items: [{ drugName: 'Paracetamol', strength: '500 mg', durationDays: 5 }],
  ...over,
});

describe('addDays / toDay', () => {
  it('adds across month and year ends', () => {
    expect(addDays('2026-10-30', 5)).toBe('2026-11-04');
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
  });
  it('accepts a Date or a day string', () => {
    expect(toDay(new Date(2026, 10, 4))).toBe('2026-11-04');
    expect(toDay('2026-11-04')).toBe('2026-11-04');
  });
});

describe('itemStatus boundaries', () => {
  const item = { drugName: 'X', durationDays: 5 };
  it('is active on the last day (ends today)', () => {
    expect(itemStatus(rx(), item, '2026-11-04')).toMatchObject({ kind: 'active', endDay: '2026-11-04' });
  });
  it('is completed the day after (ended yesterday)', () => {
    expect(itemStatus(rx(), item, '2026-11-05').kind).toBe('completed');
  });
  it('is active the day it is signed', () => {
    expect(itemStatus(rx(), item, '2026-10-30').kind).toBe('active');
  });
  it('labels the end date', () => {
    expect(itemStatus(rx(), item, '2026-10-31').label).toBe('ACTIVE · ends 4 Nov');
  });
  it.each([[undefined], [null], [0], [-2], ['']])('treats duration %p as unknown, not active', d => {
    expect(itemStatus(rx(), { drugName: 'X', durationDays: d }, '2026-10-31').kind).toBe('unknown');
  });
  it('is unknown without a signed date', () => {
    expect(courseEndDay(rx({ signedAt: null }), item)).toBeNull();
  });
});

describe('activeMedicines', () => {
  const today = '2026-11-01';
  it('ignores DRAFT prescriptions', () => {
    expect(activeMedicines([rx({ status: 'DRAFT' })], today)).toEqual([]);
  });
  it('lists active ones only, across several prescriptions', () => {
    const list = activeMedicines([
      rx(),
      rx({ id: 'rx2', signedAt: '2026-08-01T09:00:00', items: [{ drugName: 'Amlodipine', strength: '5 mg', durationDays: 30 }] }),
      rx({ id: 'rx3', items: [{ drugName: 'Pantoprazole', strength: '40 mg', durationDays: 7 }] }),
    ], today);
    expect(list.map(m => m.name)).toEqual(['Paracetamol 500 mg', 'Pantoprazole 40 mg']);
    expect(list[0].endDay).toBe('2026-11-04');
  });
  it('keeps one entry per drug name, the course that ends last', () => {
    const list = activeMedicines([
      rx(),
      rx({ id: 'rx2', signedAt: '2026-10-31T09:00:00', items: [{ drugName: 'paracetamol ', strength: '650 mg', durationDays: 10 }] }),
    ], today);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ name: 'paracetamol  650 mg'.replace('  ', ' '), endDay: '2026-11-10', rxId: 'rx2' });
  });
  it('skips rows with no name or no duration', () => {
    expect(activeMedicines([rx({ items: [{ drugName: '', durationDays: 5 }, { drugName: 'Y' }] })], today)).toEqual([]);
  });
  it('tolerates junk input', () => {
    expect(activeMedicines(undefined, today)).toEqual([]);
    expect(activeMedicines([{ status: 'SIGNED' }], today)).toEqual([]);
  });
  it('orders by earliest end', () => {
    const list = activeMedicines([rx({ items: [
      { drugName: 'B', durationDays: 20 }, { drugName: 'A', durationDays: 5 },
    ] })], today);
    expect(list.map(m => m.drugName)).toEqual(['A', 'B']);
  });
});

describe('activeMedicinesSummary', () => {
  const many = rx({ items: ['A', 'B', 'C', 'D', 'E'].map((n, i) => ({ drugName: n, durationDays: 5 + i })) });
  it('shows three names and "+n", with the earliest end', () => {
    const s = activeMedicinesSummary([many], '2026-11-01');
    expect(s).toEqual({ count: 5, names: ['A', 'B', 'C'], more: 2, earliestEnd: '2026-11-04' });
  });
  it('is empty when nothing is active', () => {
    expect(activeMedicinesSummary([many], '2027-01-01')).toEqual({ count: 0, names: [], more: 0, earliestEnd: null });
  });
});
