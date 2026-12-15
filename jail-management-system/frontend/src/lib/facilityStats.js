// Figures for the staff dashboards, worked out from the lists the API returns.
import { daysFromToday, isWithinLastDays } from './dates';

// Pending visit requests, soonest first. Those dated in the past can only be
// denied, so they are counted apart from the ones still to decide in time.
export function visitStats(requests = []) {
  const pending = requests
    .filter((r) => r.status === 'Pending')
    .sort((a, b) => new Date(a.visitDate) - new Date(b.visitDate));
  const upcoming = pending.filter((r) => daysFromToday(r.visitDate) >= 0);
  return {
    pending,
    pendingCount: pending.length,
    dueSoonCount: upcoming.filter((r) => daysFromToday(r.visitDate) <= 2).length,
    overdueCount: pending.length - upcoming.length,
  };
}

// Beds used and free across all cells, and the cells that are full.
export function cellStats(cells = []) {
  const capacity = cells.reduce((sum, c) => sum + (c.capacity || 0), 0);
  const occupied = cells.reduce((sum, c) => sum + (c.prisoners?.length || 0), 0);
  const full = cells
    .filter((c) => (c.prisoners?.length || 0) >= c.capacity)
    .sort((a, b) => String(a.cellNo).localeCompare(String(b.cellNo), undefined, { numeric: true }));
  return {
    cellCount: cells.length,
    capacity,
    occupied,
    free: Math.max(capacity - occupied, 0),
    percent: capacity ? Math.round((occupied / capacity) * 100) : 0,
    full,
  };
}

// Incidents in the last week, and the newest ones first.
export function incidentStats(incidents = []) {
  const newestFirst = [...incidents].sort((a, b) => new Date(b.date) - new Date(a.date));
  const lastWeek = newestFirst.filter((i) => isWithinLastDays(i.date, 7));
  return {
    recent: newestFirst,
    weekCount: lastWeek.length,
    weekHighCount: lastWeek.filter((i) => i.severity === 'High').length,
  };
}

// Prisoners not assigned to any cell.
export const unassignedPrisoners = (prisoners = []) => prisoners.filter((p) => !p.cellNumber);
