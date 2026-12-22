// Visit and transfer dates come from a date picker and are stored as midnight
// UTC, so they are read as calendar days in UTC. Comparing them with the
// user's own "today" keeps a visit dated today counted as today everywhere.

const pad = (n) => String(n).padStart(2, '0');

// "YYYY-MM-DD" of a stored calendar date.
export const dayKey = (date) => new Date(date).toISOString().slice(0, 10);

// "YYYY-MM-DD" of today in the user's own time zone.
export const todayKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

// "YYYY-MM-DD" of today in UTC: the calendar the jail books visits by. The
// server refuses a visit dated before this day, wherever the visitor is.
export const todayUtcKey = () => new Date().toISOString().slice(0, 10);

// The same for the day `days` after today (UTC).
export const utcKeyInDays = (days) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

// "Tue, 12 Dec 2026" for a stored calendar date.
export const formatDay = (date) =>
  new Date(date).toLocaleDateString(undefined, {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

// Days from today to a stored calendar date: 0 today, 1 tomorrow, -1 yesterday.
export const daysFromToday = (date) =>
  Math.round((Date.parse(dayKey(date)) - Date.parse(todayKey())) / 86400000);

// "Today", "Tomorrow", "In 5 days", or the date itself.
export const relativeDay = (date) => {
  const days = daysFromToday(date);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days > 1 && days <= 14) return `In ${days} days`;
  return formatDay(date);
};

// "Fri, Dec 4" for an event time (e.g. when an incident was recorded), in the user's time zone.
export const formatEventDay = (time) =>
  new Date(time).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

// An event time (e.g. when an incident was recorded) within the last `days` days.
export const isWithinLastDays = (time, days) =>
  Date.now() - new Date(time).getTime() <= days * 86400000;

// "Good morning" / "Good afternoon" / "Good evening" by the user's clock.
export const greeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
};
