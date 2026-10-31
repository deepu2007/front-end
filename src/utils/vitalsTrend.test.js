import {
  newestFirst, seriesFor, bpSeries, trendAvailable, bpDelta, deltaSincePrevious, chartScale,
  isStale, latestVitalsHeading, sourcePhrase, sourceShort, signed, bpAboveBand, MAX_CHART_POINTS,
} from './vitalsTrend';

const r = (measuredAt, over = {}) => ({ measuredAt, source: 'CLINIC', recordedByName: 'Nina N.', ...over });
const READINGS = [
  r('2026-10-30T10:12:00', { systolic: 150, diastolic: 95, pulse: 104, weightKg: 70 }),
  r('2026-04-03T11:05:00', { systolic: 152, diastolic: 96, pulse: 78, weightKg: 84 }),
  r('2026-08-12T09:40:00', { systolic: 138, diastolic: 88, pulse: 82, weightKg: 76 }),
];

describe('series', () => {
  it('sorts newest first regardless of input order', () => {
    expect(newestFirst(READINGS).map(x => x.measuredAt.slice(0, 10))).toEqual(['2026-10-30', '2026-08-12', '2026-04-03']);
  });
  it('builds an oldest → newest series and skips readings without the field', () => {
    const s = seriesFor([...READINGS, r('2026-09-01T10:00:00', { spo2: 98 })], 'pulse');
    expect(s.map(p => p.value)).toEqual([78, 82, 104]);
  });
  it('bpSeries needs both numbers', () => {
    const s = bpSeries([...READINGS, r('2026-09-01T10:00:00', { systolic: 130 })]);
    expect(s.map(p => `${p.systolic}/${p.diastolic}`)).toEqual(['152/96', '138/88', '150/95']);
  });
  it('keeps only the latest MAX_CHART_POINTS', () => {
    const many = Array.from({ length: 20 }, (_, i) => r(`2026-01-${String(i + 1).padStart(2, '0')}T08:00:00`, { pulse: 60 + i }));
    const s = seriesFor(many, 'pulse');
    expect(s).toHaveLength(MAX_CHART_POINTS);
    expect(s[s.length - 1].value).toBe(79);
  });
  it('handles empty / junk', () => {
    expect(seriesFor(undefined, 'pulse')).toEqual([]);
    expect(newestFirst([null, {}])).toEqual([]);
  });
});

describe('trend availability and delta', () => {
  it('needs two points for a trend', () => {
    expect(trendAvailable(seriesFor(READINGS.slice(0, 1), 'pulse'))).toBe(false);
    expect(trendAvailable(seriesFor(READINGS, 'pulse'))).toBe(true);
    expect(trendAvailable([])).toBe(false);
  });
  it('BP delta is the latest vs the previous reading', () => {
    expect(bpDelta(bpSeries(READINGS))).toEqual({ systolic: 12, diastolic: 7, since: '2026-08-12', sinceLabel: '12 Aug' });
  });
  it('delta is null with one reading', () => {
    expect(bpDelta(bpSeries(READINGS.slice(0, 1)))).toBeNull();
    expect(deltaSincePrevious(seriesFor(READINGS.slice(0, 1), 'weightKg'))).toBeNull();
  });
  it('weight delta', () => {
    expect(deltaSincePrevious(seriesFor(READINGS, 'weightKg')).change).toBe(-6);
  });
  it('formats signs', () => {
    expect([signed(12), signed(-3), signed(0)]).toEqual(['+12', '−3', '0']);
  });
});

describe('BP reference band', () => {
  it('flags >=140 systolic or >=90 diastolic', () => {
    expect(bpAboveBand({ systolic: 140, diastolic: 80 })).toBe(true);
    expect(bpAboveBand({ systolic: 120, diastolic: 90 })).toBe(true);
    expect(bpAboveBand({ systolic: 139, diastolic: 89 })).toBe(false);
  });
  it('chartScale can be forced to include the band edge', () => {
    const s = chartScale([120, 125], { include: [140] });
    expect(s.max).toBeGreaterThan(140);
    expect(s.at(140)).toBeGreaterThan(s.at(125));
    expect(s.at(s.min)).toBeCloseTo(0);
    expect(s.at(s.max)).toBeCloseTo(1);
  });
  it('a single value still has a usable span', () => {
    const s = chartScale([70], { minSpan: 2 });
    expect(s.max - s.min).toBeGreaterThan(2);
  });
});

describe('staleness (30 days)', () => {
  it('is current up to and including 30 days', () => {
    expect(isStale('2026-10-01T09:00:00', '2026-10-31')).toBe(false);
    expect(isStale('2026-09-30T09:00:00', '2026-10-30')).toBe(false);
  });
  it('is stale from day 31', () => {
    expect(isStale('2026-09-30T09:00:00', '2026-10-31')).toBe(true);
  });
  it('heading: recent', () => {
    expect(latestVitalsHeading(READINGS[0], '2026-10-31')).toEqual({ kind: 'recent', label: 'Latest vitals · 30 Oct, 10:12' });
  });
  it('heading: stale says Last recorded', () => {
    expect(latestVitalsHeading(READINGS[2], '2026-10-31')).toEqual({ kind: 'stale', label: 'Last recorded · 12 Aug 2026' });
  });
  it('heading: none', () => {
    expect(latestVitalsHeading(null).kind).toBe('none');
  });
});

describe('source', () => {
  it('phrases', () => {
    expect(sourcePhrase('CLINIC')).toBe('Recorded at the clinic');
    expect(sourcePhrase('NAVIGATOR')).toBe('Recorded by navigator');
    expect(sourcePhrase('PATIENT')).toBe('Self-reported');
    expect(sourcePhrase('???')).toBe('');
  });
  it('short By cell', () => {
    expect(sourceShort('CLINIC', 'Nina N.')).toBe('Clinic · Nina N.');
    expect(sourceShort(null, null)).toBe('—');
  });
});
