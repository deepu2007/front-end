import { statusMeta, fmtTime, humanise, initials, minutesSince, fmtShortDay, CLOSED_STATUSES } from './appointmentDisplay';

describe('appointmentDisplay', () => {
  test('status vocabulary includes the queue statuses', () => {
    expect(statusMeta('ARRIVED')).toEqual({ label: 'Arrived', cls: 'badge-pending' });
    expect(statusMeta('IN_CONSULTATION').label).toBe('In consultation');
    expect(statusMeta('NO_SHOW').cls).toBe('badge-inactive');
    expect(statusMeta('???').label).toBe('Scheduled');
  });
  test('closed statuses', () => {
    expect(CLOSED_STATUSES).toEqual(['COMPLETED', 'NO_SHOW', 'CANCELLED']);
  });
  test('fmtTime trims seconds, humanise tidies enums, initials', () => {
    expect(fmtTime('14:30:00')).toBe('14:30');
    expect(fmtTime(null)).toBe('—');
    expect(humanise('VIDEO_CALL')).toBe('Video call');
    expect(humanise('')).toBe('—');
    expect(initials('Chitra', 'Rao')).toBe('CR');
    expect(initials()).toBe('');
  });
  test('minutesSince', () => {
    const now = new Date(2026, 9, 30, 10, 45, 0);
    expect(minutesSince('2026-10-30T10:31:00', now)).toBe(14);
    expect(minutesSince('2026-10-30T10:50:00', now)).toBeNull();
    expect(minutesSince(null, now)).toBeNull();
    expect(minutesSince('garbage', now)).toBeNull();
  });
  test('fmtShortDay', () => {
    expect(fmtShortDay('2026-10-30')).toMatch(/30/);
    expect(fmtShortDay('nope')).toBe('');
  });
});
