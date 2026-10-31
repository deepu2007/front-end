import {
  bucketQueue, summaryStats, waitMinutes, isLongWait, formatWait, formatClock,
  isWalkIn, todayIso, parseTimestamp, LONG_WAIT_MINUTES,
} from './clinicQueue';

// Fixed "now": 2026-10-30 10:00 local.
const NOW = new Date(2026, 9, 30, 10, 0, 0);
const at = (h, m) => `2026-10-30T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;
const e = (id, status, extra = {}) => ({ appointmentId: id, status, ...extra });

describe('bucketQueue', () => {
  test('puts every status in its column', () => {
    const b = bucketQueue([
      e('1', 'SCHEDULED'), e('2', 'CONFIRMED'), e('3', 'ARRIVED'), e('4', 'IN_CONSULTATION'),
      e('5', 'COMPLETED'), e('6', 'NO_SHOW'), e('7', 'CANCELLED'), e('8', 'SOMETHING_NEW'),
    ]);
    const ids = (k) => b[k].map((x) => x.appointmentId).sort();
    expect(ids('expected')).toEqual(['1', '2']);
    expect(ids('waiting')).toEqual(['3']);
    expect(ids('inConsultation')).toEqual(['4']);
    expect(ids('done')).toEqual(['5', '6', '7']);
    expect(ids('other')).toEqual(['8']);
  });

  test('is case-insensitive and tolerates non-arrays', () => {
    expect(bucketQueue([e('1', 'arrived')]).waiting).toHaveLength(1);
    expect(bucketQueue(null).waiting).toEqual([]);
    expect(bucketQueue(undefined).done).toEqual([]);
  });

  test('expected sorted by scheduled time', () => {
    const b = bucketQueue([
      e('late', 'SCHEDULED', { scheduledTime: '11:30:00' }),
      e('early', 'CONFIRMED', { scheduledTime: '09:15:00' }),
      e('none', 'SCHEDULED'),
    ]);
    expect(b.expected.map((x) => x.appointmentId)).toEqual(['early', 'late', 'none']);
  });

  test('waiting sorted longest-waiting first, scheduled time breaks ties, missing arrivedAt last', () => {
    const b = bucketQueue([
      e('newer', 'ARRIVED', { arrivedAt: at(9, 50), scheduledTime: '09:00:00' }),
      e('older', 'ARRIVED', { arrivedAt: at(9, 30), scheduledTime: '09:30:00' }),
      e('tieB', 'ARRIVED', { arrivedAt: at(9, 40), scheduledTime: '09:20:00' }),
      e('tieA', 'ARRIVED', { arrivedAt: at(9, 40), scheduledTime: '09:10:00' }),
      e('noArrival', 'ARRIVED'),
    ]);
    expect(b.waiting.map((x) => x.appointmentId)).toEqual(['older', 'tieA', 'tieB', 'newer', 'noArrival']);
  });

  test('in consultation sorted by start time; done most recent first', () => {
    // bucketQueue resolves a bare "HH:mm" scheduledTime against the wall clock ("today"), while the other fixtures
    // are fixed on 2026-10-30. Pin the clock so this does not depend on the day the suite runs.
    jest.useFakeTimers('modern');
    jest.setSystemTime(NOW);
    const b = bucketQueue([
      e('c2', 'IN_CONSULTATION', { consultationStartedAt: at(9, 45) }),
      e('c1', 'IN_CONSULTATION', { consultationStartedAt: at(9, 15) }),
      e('d1', 'COMPLETED', { consultationStartedAt: at(8, 30) }),
      e('d2', 'COMPLETED', { consultationStartedAt: at(9, 0) }),
      e('d3', 'NO_SHOW', { scheduledTime: '08:00:00' }),
    ]);
    expect(b.inConsultation.map((x) => x.appointmentId)).toEqual(['c1', 'c2']);
    expect(b.done.map((x) => x.appointmentId)).toEqual(['d2', 'd1', 'd3']);
  });

  afterEach(() => { jest.useRealTimers(); });

  test('does not mutate the input', () => {
    const input = [e('b', 'SCHEDULED', { scheduledTime: '10:00:00' }), e('a', 'SCHEDULED', { scheduledTime: '09:00:00' })];
    bucketQueue(input);
    expect(input[0].appointmentId).toBe('b');
  });
});

describe('waitMinutes', () => {
  test('waiting entries tick against now (floored)', () => {
    expect(waitMinutes(e('1', 'ARRIVED', { arrivedAt: at(9, 30) }), NOW)).toBe(30);
    expect(waitMinutes(e('1', 'ARRIVED', { arrivedAt: '2026-10-30T09:30:31' }), NOW)).toBe(29);
  });
  test('never negative (clock skew)', () => {
    expect(waitMinutes(e('1', 'ARRIVED', { arrivedAt: at(10, 5) }), NOW)).toBe(0);
  });
  test('in consultation = start minus arrival', () => {
    expect(waitMinutes(e('1', 'IN_CONSULTATION', { arrivedAt: at(9, 0), consultationStartedAt: at(9, 25) }), NOW)).toBe(25);
  });
  test('falls back to server waitingMinutes, else null', () => {
    expect(waitMinutes(e('1', 'ARRIVED', { waitingMinutes: 12 }), NOW)).toBe(12);
    expect(waitMinutes(e('1', 'SCHEDULED'), NOW)).toBeNull();
  });
});

describe('summaryStats', () => {
  const entries = [
    e('1', 'ARRIVED', { arrivedAt: at(9, 30) }),                                        // 30 > 20
    e('2', 'ARRIVED', { arrivedAt: at(9, 40) }),                                        // 20, not > 20
    e('3', 'ARRIVED', { arrivedAt: at(9, 55) }),                                        // 5
    e('4', 'IN_CONSULTATION', { arrivedAt: at(9, 0), consultationStartedAt: at(9, 15) }), // 15
    e('5', 'COMPLETED', { arrivedAt: at(8, 0), consultationStartedAt: at(8, 5) }),       // 5
    e('6', 'NO_SHOW'), e('7', 'NO_SHOW'), e('8', 'SCHEDULED'), e('9', 'CANCELLED'),
  ];

  test('counts and average over everyone who arrived', () => {
    const s = summaryStats(entries, NOW);
    expect(s.total).toBe(9);
    expect(s.waitingCount).toBe(3);
    expect(s.noShows).toBe(2);
    expect(s.avgWaitMinutes).toBe(15); // (30+20+5+15+5)/5 = 15
  });

  test('more than 20 minutes is strict: 20 is not flagged, 21 is', () => {
    expect(LONG_WAIT_MINUTES).toBe(20);
    expect(summaryStats(entries, NOW).waitingOver20).toBe(1);
    expect(summaryStats([e('x', 'ARRIVED', { arrivedAt: at(9, 39) })], NOW).waitingOver20).toBe(1);
    expect(summaryStats([e('x', 'ARRIVED', { arrivedAt: at(9, 40) })], NOW).waitingOver20).toBe(0);
  });

  test('average rounds to whole minutes; null when nobody arrived', () => {
    const s = summaryStats([e('a', 'ARRIVED', { arrivedAt: at(9, 59) }), e('b', 'ARRIVED', { arrivedAt: at(9, 58) })], NOW);
    expect(s.avgWaitMinutes).toBe(2); // 1.5 -> 2
    expect(summaryStats([e('a', 'SCHEDULED'), e('b', 'NO_SHOW')], NOW).avgWaitMinutes).toBeNull();
    expect(summaryStats([], NOW)).toEqual({ total: 0, waitingCount: 0, avgWaitMinutes: null, waitingOver20: 0, noShows: 0 });
  });

  test('isLongWait only applies to ARRIVED', () => {
    expect(isLongWait(e('1', 'ARRIVED', { arrivedAt: at(9, 30) }), NOW)).toBe(true);
    expect(isLongWait(e('1', 'IN_CONSULTATION', { arrivedAt: at(9, 0), consultationStartedAt: at(9, 45) }), NOW)).toBe(false);
  });
});

describe('formatting helpers', () => {
  test('formatWait', () => {
    expect(formatWait(null)).toBe('—');
    expect(formatWait(0)).toBe('<1 min');
    expect(formatWait(45)).toBe('45 min');
    expect(formatWait(60)).toBe('1 h');
    expect(formatWait(75)).toBe('1 h 15 min');
  });
  test('formatClock accepts time-only and date-time', () => {
    expect(formatClock('14:30:00')).toBe('2:30 PM');
    expect(formatClock(at(0, 5))).toBe('12:05 AM');
    expect(formatClock('')).toBe('');
    expect(formatClock('garbage')).toBe('');
  });
  test('parseTimestamp, isWalkIn, todayIso', () => {
    expect(parseTimestamp(null)).toBeNull();
    expect(isWalkIn({ appointmentType: 'WALK_IN' })).toBe(true);
    expect(isWalkIn({ appointmentType: 'FOLLOW_UP' })).toBe(false);
    expect(todayIso(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});
