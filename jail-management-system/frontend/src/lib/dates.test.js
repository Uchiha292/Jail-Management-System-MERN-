import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  dayKey,
  daysFromToday,
  formatDay,
  greeting,
  isWithinLastDays,
  relativeDay,
  todayKey,
  todayUtcKey,
} from './dates';

// Times are built with local Date parts so the tests pass in any time zone.
const setNow = (...parts) => vi.setSystemTime(new Date(...parts));
// A stored calendar date: midnight UTC, as the date picker saves it.
const stored = (key) => `${key}T00:00:00.000Z`;

beforeEach(() => {
  vi.useFakeTimers();
  setNow(2026, 11, 15, 10, 0); // 15 Dec 2026, 10:00 local
});
afterEach(() => vi.useRealTimers());

describe('dayKey', () => {
  it('reads a stored date as its UTC calendar day', () => {
    expect(dayKey(stored('2026-12-15'))).toBe('2026-12-15');
    expect(dayKey(new Date(Date.UTC(2026, 0, 1)))).toBe('2026-01-01');
  });
});

describe('todayKey', () => {
  it('is the local calendar day, padded', () => {
    setNow(2026, 0, 5, 9, 0);
    expect(todayKey()).toBe('2026-01-05');
  });

  it('stays on the local day late in the evening', () => {
    setNow(2026, 11, 15, 23, 59);
    expect(todayKey()).toBe('2026-12-15');
  });
});

describe('todayUtcKey', () => {
  it('is the calendar day in UTC, whatever the local time zone', () => {
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 15, 23, 30)));
    expect(todayUtcKey()).toBe('2026-12-15');
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 16, 0, 30)));
    expect(todayUtcKey()).toBe('2026-12-16');
  });
});

describe('daysFromToday', () => {
  it('counts calendar days from today', () => {
    expect(daysFromToday(stored('2026-12-15'))).toBe(0);
    expect(daysFromToday(stored('2026-12-16'))).toBe(1);
    expect(daysFromToday(stored('2026-12-14'))).toBe(-1);
    expect(daysFromToday(stored('2027-01-15'))).toBe(31);
  });

  it('keeps a visit dated today at 0 just before midnight', () => {
    setNow(2026, 11, 15, 23, 59);
    expect(daysFromToday(stored('2026-12-15'))).toBe(0);
  });
});

describe('relativeDay', () => {
  it('names today and tomorrow', () => {
    expect(relativeDay(stored('2026-12-15'))).toBe('Today');
    expect(relativeDay(stored('2026-12-16'))).toBe('Tomorrow');
  });

  it('counts days up to two weeks ahead', () => {
    expect(relativeDay(stored('2026-12-17'))).toBe('In 2 days');
    expect(relativeDay(stored('2026-12-29'))).toBe('In 14 days');
  });

  it('shows the date for past days and beyond two weeks', () => {
    expect(relativeDay(stored('2026-12-30'))).toBe(formatDay(stored('2026-12-30')));
    expect(relativeDay(stored('2026-12-14'))).toBe(formatDay(stored('2026-12-14')));
  });
});

describe('formatDay', () => {
  it('shows the stored calendar day, not the local one', () => {
    const text = formatDay(stored('2026-12-15'));
    expect(text).toMatch(/15/);
    expect(text).toMatch(/2026/);
  });
});

describe('isWithinLastDays', () => {
  it('includes times up to exactly `days` days ago', () => {
    const now = Date.now();
    expect(isWithinLastDays(new Date(now - 7 * 86400000), 7)).toBe(true);
    expect(isWithinLastDays(new Date(now - 7 * 86400000 - 1), 7)).toBe(false);
    expect(isWithinLastDays(new Date(now), 7)).toBe(true);
  });
});

describe('greeting', () => {
  it.each([
    [0, 'Good morning'],
    [11, 'Good morning'],
    [12, 'Good afternoon'],
    [17, 'Good afternoon'],
    [18, 'Good evening'],
    [23, 'Good evening'],
  ])('at %i:00 says %s', (hour, text) => {
    setNow(2026, 11, 15, hour, 0);
    expect(greeting()).toBe(text);
  });
});
