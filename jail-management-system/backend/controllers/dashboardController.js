// GET /api/dashboard: the figures and short lists on the staff home pages,
// counted by the database, so a dashboard never downloads whole collections.
const Cell = require("../models/Cell");
const Incident = require("../models/Incident");
const Jailer = require("../models/Jailer");
const Prisoner = require("../models/Prisoner");
const Transfer = require("../models/Transfer");
const VisitationRequest = require("../models/VisitationRequest");
const { ROLES } = require("../middleware/authMiddleware");

const DAY = 24 * 60 * 60 * 1000;
const NUMERIC = { locale: "en", numericOrdering: true };

// Visit dates are calendar days stored as midnight UTC. ?today=YYYY-MM-DD is
// the user's own date, so "today" on the dashboard is their today; it may be
// at most a day either side of the UTC date (every time zone is). Returns
// midnight UTC of that day, or null when ?today is malformed.
const readToday = (value) => {
  const utcToday = VisitationRequest.startOfToday();
  if (value === undefined) return utcToday;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const day = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== value) return null;
  return Math.abs(day - utcToday) <= DAY ? day : null;
};

// Pending visit requests: how many, how many are due within 2 days, how many
// are dated before today (those can only be denied), and the first 5, soonest first.
const visitFigures = async (today) => {
  const pending = { status: "Pending" };
  const [pendingCount, dueSoonCount, overdueCount, first] = await Promise.all([
    VisitationRequest.countDocuments(pending),
    VisitationRequest.countDocuments({ ...pending, visitDate: { $gte: today, $lt: new Date(today.getTime() + 3 * DAY) } }),
    VisitationRequest.countDocuments({ ...pending, visitDate: { $lt: today } }),
    VisitationRequest.find(pending)
      .sort({ visitDate: 1, _id: 1 })
      .limit(5)
      .populate("visitorId", "name")
      .populate("prisonerId", "name"),
  ]);
  return { pendingCount, dueSoonCount, overdueCount, pending: first };
};

// Places used and free across all cells, and the first 3 full cells in number order.
const cellFigures = async () => {
  const [[totals], full, fullCount] = await Promise.all([
    Cell.aggregate([
      { $group: { _id: null, cellCount: { $sum: 1 }, capacity: { $sum: "$capacity" }, occupied: { $sum: { $size: { $ifNull: ["$prisoners", []] } } } } },
    ]),
    Cell.find({ $expr: { $gte: [{ $size: { $ifNull: ["$prisoners", []] } }, "$capacity"] } })
      .sort({ cellNo: 1, _id: 1 })
      .collation(NUMERIC)
      .limit(3)
      .select("cellNo capacity prisoners"),
    Cell.countDocuments({ $expr: { $gte: [{ $size: { $ifNull: ["$prisoners", []] } }, "$capacity"] } }),
  ]);
  const { cellCount = 0, capacity = 0, occupied = 0 } = totals ?? {};
  return {
    cellCount,
    capacity,
    occupied,
    free: Math.max(capacity - occupied, 0),
    percent: capacity ? Math.round((occupied / capacity) * 100) : 0,
    fullCount,
    full: full.map((c) => ({ _id: c._id, cellNo: c.cellNo, capacity: c.capacity, prisonerCount: c.prisoners.length })),
  };
};

// How many prisoners, how many have no cell, and the first 3 of those by name.
const prisonerFigures = async () => {
  const noCell = { cellNumber: { $in: [null, ""] } };
  const [total, unassignedCount, unassigned] = await Promise.all([
    Prisoner.countDocuments({}),
    Prisoner.countDocuments(noCell),
    Prisoner.find(noCell).sort({ name: 1, _id: 1 }).limit(3).select("name"),
  ]);
  return { total, unassignedCount, unassigned };
};

// Incidents in the last 7 days (and how many of them high severity), and the 5 newest.
const incidentFigures = async () => {
  const lastWeek = { date: { $gte: new Date(Date.now() - 7 * DAY) } };
  const [weekCount, weekHighCount, recent] = await Promise.all([
    Incident.countDocuments(lastWeek),
    Incident.countDocuments({ ...lastWeek, severity: "High" }),
    Incident.find().sort({ date: -1, _id: -1 }).limit(5).populate("prisoner", "name"),
  ]);
  return { weekCount, weekHighCount, recent };
};

// Wardens only: transfers waiting for their decision (count and the 5 latest).
const transferFigures = async () => {
  const pending = { status: "Pending" };
  const [pendingCount, first] = await Promise.all([
    Transfer.countDocuments(pending),
    Transfer.find(pending).sort({ transferDate: -1, _id: -1 }).limit(5).populate("prisoner", "name"),
  ]);
  return { pendingCount, pending: first };
};

// Wardens only: jailer accounts, and how many are active.
const jailerFigures = async () => {
  const [total, active] = await Promise.all([Jailer.countDocuments({}), Jailer.countDocuments({ isActive: { $ne: false } })]);
  return { total, active };
};

// { visits, cells, prisoners, incidents } for every staff member, and
// { transfers, jailers } for a warden as well. A part that fails to load is
// null, so only the cards that need it show an error.
const getDashboard = async (req, res) => {
  const today = readToday(req.query.today);
  if (!today) {
    return res.status(400).json({ message: "today must be your date as YYYY-MM-DD." });
  }

  const parts = {
    visits: () => visitFigures(today),
    cells: cellFigures,
    prisoners: prisonerFigures,
    incidents: incidentFigures,
  };
  if (req.user.role === ROLES.WARDEN) {
    parts.transfers = transferFigures;
    parts.jailers = jailerFigures;
  }

  const names = Object.keys(parts);
  const results = await Promise.allSettled(names.map((name) => parts[name]()));
  const body = {};
  results.forEach((result, i) => {
    if (result.status === "rejected") console.error(`Dashboard: couldn't load ${names[i]}:`, result.reason?.message);
    body[names[i]] = result.status === "fulfilled" ? result.value : null;
  });
  res.status(200).json(body);
};

module.exports = { getDashboard };
