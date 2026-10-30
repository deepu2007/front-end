import { localDay, localTime, vitalsHeading, vitalChips, unplacedFlags } from './consultVitals';

describe('localDay / localTime', () => {
  test('unzoned API timestamps are read as written', () => {
    expect(localDay('2026-10-30T10:12:00')).toBe('2026-10-30');
    expect(localTime('2026-10-30T10:12:00')).toBe('10:12');
    expect(localDay('2026-10-30')).toBe('2026-10-30');
  });
  test('garbage / empty', () => {
    expect(localDay(null)).toBeNull();
    expect(localDay('soon')).toBeNull();
    expect(localTime('')).toBe('');
  });
  test('zoned timestamps convert to the local calendar day', () => {
    const d = new Date(2026, 9, 30, 23, 30); // local
    expect(localDay(d.toISOString())).toBe('2026-10-30');
    expect(localTime(d.toISOString())).toBe('23:30');
  });
});

describe('vitalsHeading — never present an old reading as today\'s', () => {
  test('measured on the appointment date → "Vitals today · HH:mm"', () => {
    expect(vitalsHeading({ measuredAt: '2026-10-30T10:12:00' }, '2026-10-30'))
      .toEqual({ kind: 'today', label: 'Vitals today · 10:12' });
  });
  test('a day earlier → "Last recorded · <date>"', () => {
    const h = vitalsHeading({ measuredAt: '2026-10-29T23:59:00' }, '2026-10-30');
    expect(h.kind).toBe('older');
    expect(h.label).toBe('Last recorded · 29 Oct 2026');
  });
  test('a reading from the future of the appointment date is not "today" either', () => {
    expect(vitalsHeading({ measuredAt: '2026-10-31T09:00:00' }, '2026-10-30').kind).toBe('older');
  });
  test('appointment date may arrive with a time part', () => {
    expect(vitalsHeading({ measuredAt: '2026-10-30T10:12:00' }, '2026-10-30T10:30:00').kind).toBe('today');
  });
  test('no reading / no timestamp', () => {
    expect(vitalsHeading(null, '2026-10-30')).toEqual({ kind: 'none', label: 'Vitals' });
    expect(vitalsHeading({}, '2026-10-30').kind).toBe('none');
  });
  test('unparseable measuredAt is never "today"', () => {
    expect(vitalsHeading({ measuredAt: 'yesterday' }, '2026-10-30')).toEqual({ kind: 'unknown', label: 'Last recorded' });
  });
});

describe('vitalChips', () => {
  const v = { systolic: 150, diastolic: 95, pulse: 104, spo2: 97, temperatureC: 38.4, weightKg: 70, bmi: 24.2, flags: ['BP_HIGH', 'FEVER', 'TACHYCARDIA'] };
  test('flagged readings carry an arrow and the flag text; others do not', () => {
    const byKey = Object.fromEntries(vitalChips(v).map(c => [c.key, c]));
    expect(byKey.bp).toMatchObject({ text: 'BP 150/95', flagged: true, arrow: '↑', flagText: 'BP high' });
    expect(byKey.temp).toMatchObject({ flagged: true, arrow: '↑', flagText: 'Fever' });
    expect(byKey.pulse).toMatchObject({ flagged: true, arrow: '↑', flagText: 'Fast pulse' });
    expect(byKey.spo2).toMatchObject({ text: 'SpO₂ 97%', flagged: false, arrow: '' });
    expect(byKey.body.text).toBe('70 kg · BMI 24.2');
  });
  test('low flags point down', () => {
    const byKey = Object.fromEntries(vitalChips({ systolic: 85, diastolic: 55, spo2: 90, pulse: 45, flags: ['BP_LOW', 'SPO2_LOW', 'BRADYCARDIA'] }).map(c => [c.key, c]));
    expect(byKey.bp.arrow).toBe('↓'); expect(byKey.spo2.arrow).toBe('↓'); expect(byKey.pulse.arrow).toBe('↓');
  });
  test('absent values and null reading', () => {
    expect(vitalChips(null)).toEqual([]);
    expect(vitalChips({ pulse: 70, flags: [] }).map(c => c.key)).toEqual(['pulse']);
  });
  test('unknown server flags are surfaced rather than dropped', () => {
    expect(unplacedFlags({ flags: ['BP_HIGH', 'NEW_FLAG'] })).toEqual(['NEW_FLAG']);
  });
});
