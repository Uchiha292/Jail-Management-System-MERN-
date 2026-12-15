import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cellStats, incidentStats, unassignedPrisoners, visitStats } from './facilityStats';

const stored = (key) => `${key}T00:00:00.000Z`;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 15, 10, 0)); // 15 Dec 2026, 10:00 local
});
afterEach(() => vi.useRealTimers());

describe('visitStats', () => {
  const requests = [
    { _id: 'later', status: 'Pending', visitDate: stored('2026-12-20') },
    { _id: 'today', status: 'Pending', visitDate: stored('2026-12-15') },
    { _id: 'inTwo', status: 'Pending', visitDate: stored('2026-12-17') },
    { _id: 'inThree', status: 'Pending', visitDate: stored('2026-12-18') },
    { _id: 'passed', status: 'Pending', visitDate: stored('2026-12-10') },
    { _id: 'approved', status: 'Approved', visitDate: stored('2026-12-15') },
    { _id: 'denied', status: 'Denied', visitDate: stored('2026-12-16') },
  ];

  it('keeps only pending requests, soonest first', () => {
    const { pending, pendingCount } = visitStats(requests);
    expect(pending.map((r) => r._id)).toEqual(['passed', 'today', 'inTwo', 'inThree', 'later']);
    expect(pendingCount).toBe(5);
  });

  it('counts the ones due within two days and the ones already passed', () => {
    const { dueSoonCount, overdueCount } = visitStats(requests);
    expect(dueSoonCount).toBe(2); // today and in two days
    expect(overdueCount).toBe(1);
  });

  it('does not change the list it was given', () => {
    const copy = [...requests];
    visitStats(requests);
    expect(requests).toEqual(copy);
  });

  it('handles no requests', () => {
    expect(visitStats()).toEqual({ pending: [], pendingCount: 0, dueSoonCount: 0, overdueCount: 0 });
  });
});

describe('cellStats', () => {
  const cells = [
    { cellNo: '10', capacity: 2, prisoners: ['a', 'b'] },
    { cellNo: '2', capacity: 2, prisoners: ['c', 'd', 'e'] }, // over capacity
    { cellNo: '1', capacity: 4, prisoners: ['f'] },
    { cellNo: '3', capacity: 2 }, // no prisoners field
  ];

  it('adds up beds and occupants', () => {
    const stats = cellStats(cells);
    expect(stats).toMatchObject({ cellCount: 4, capacity: 10, occupied: 6, free: 4, percent: 60 });
  });

  it('lists full cells in natural order', () => {
    expect(cellStats(cells).full.map((c) => c.cellNo)).toEqual(['2', '10']);
  });

  it('never reports negative free beds', () => {
    const stats = cellStats([{ cellNo: '1', capacity: 1, prisoners: ['a', 'b'] }]);
    expect(stats.free).toBe(0);
    expect(stats.percent).toBe(200);
  });

  it('handles no cells without dividing by zero', () => {
    expect(cellStats()).toEqual({ cellCount: 0, capacity: 0, occupied: 0, free: 0, percent: 0, full: [] });
  });
});

describe('incidentStats', () => {
  const daysAgo = (n, extra = {}) => ({ date: new Date(Date.now() - n * 86400000).toISOString(), ...extra });

  it('sorts newest first and counts the last week', () => {
    const incidents = [
      daysAgo(10, { id: 'old', severity: 'High' }),
      daysAgo(1, { id: 'new', severity: 'High' }),
      daysAgo(3, { id: 'mid', severity: 'Low' }),
    ];
    const stats = incidentStats(incidents);
    expect(stats.recent.map((i) => i.id)).toEqual(['new', 'mid', 'old']);
    expect(stats.weekCount).toBe(2);
    expect(stats.weekHighCount).toBe(1);
    expect(incidents[0].id).toBe('old'); // input left as it was
  });

  it('handles no incidents', () => {
    expect(incidentStats()).toEqual({ recent: [], weekCount: 0, weekHighCount: 0 });
  });
});

describe('unassignedPrisoners', () => {
  it('keeps prisoners without a cell', () => {
    const prisoners = [{ id: 1, cellNumber: '4' }, { id: 2, cellNumber: null }, { id: 3 }, { id: 4, cellNumber: '' }];
    expect(unassignedPrisoners(prisoners).map((p) => p.id)).toEqual([2, 3, 4]);
    expect(unassignedPrisoners()).toEqual([]);
  });
});
