const Prisoner = require("../models/Prisoner");
const Incident = require("../models/Incident");
const { paginationMeta, pagingOr400 } = require("../services/pagination");
const { serverError } = require("../services/serverError");

// GET /api/warden-report/incident-frequency?page&limit: how many incidents
// each prisoner was involved in, most first (ties by name), a page at a time:
// { data: [{ prisonerId, prisonerName, incidentCount }], pagination,
//   totalIncidents } where totalIncidents counts every listed prisoner's.
const getIncidentFrequency = async (req, res) => {
  const paging = pagingOr400(req, res);
  if (!paging) return;
  try {
    const [result] = await Incident.aggregate([
      { $group: { _id: "$prisoner", count: { $sum: 1 } } },
      // Deleted prisoners are left out (services/softDelete.js)
      { $lookup: { from: "prisoners", localField: "_id", foreignField: "_id", pipeline: [{ $match: { deletedAt: null } }], as: "prisonerDetails" } },
      { $unwind: "$prisonerDetails" },
      { $project: { _id: 0, prisonerId: "$_id", prisonerName: "$prisonerDetails.name", incidentCount: "$count" } },
      { $sort: { incidentCount: -1, prisonerName: 1, prisonerId: 1 } },
      {
        $facet: {
          data: [{ $skip: paging.skip }, { $limit: paging.limit }],
          totals: [{ $group: { _id: null, prisoners: { $sum: 1 }, incidents: { $sum: "$incidentCount" } } }],
        },
      },
    ]);
    const totals = result.totals[0] ?? { prisoners: 0, incidents: 0 };
    res.json({ data: result.data, pagination: paginationMeta(paging, totals.prisoners), totalIncidents: totals.incidents });
  } catch (error) {
    serverError(res, error, "Error building the incident frequency report");
  }
};

const MONTHS_SHOWN = 12;

// Whether `timeZone` is an IANA time zone name, such as "Asia/Karachi".
const isTimeZone = (timeZone) => {
  if (typeof timeZone !== "string" || timeZone.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone });
    return true;
  } catch {
    return false;
  }
};

// The year and month (1-12) `offset` months from the one `date` falls in, in
// `timeZone`, and a moment no later than that month's start there.
const monthStart = (date, offset, timeZone) => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en", { timeZone, year: "numeric", month: "numeric" })
      .formatToParts(date)
      .map((p) => [p.type, Number(p.value)])
  );
  const index = parts.year * 12 + (parts.month - 1) + offset;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  // No time zone is more than 14 hours ahead of UTC. Incidents this catches
  // from the month before fall outside the months counted and are dropped.
  return { year, month, start: new Date(Date.UTC(year, month - 1, 1) - 14 * 60 * 60 * 1000) };
};

// GET /api/warden-report/incidents-by-month?timeZone=Asia/Karachi: incidents
// in each of the last 12 months, months as `timeZone` (default UTC) counts
// them, oldest first: { data: [{ year, month (1-12), count }] }.
const getIncidentsByMonth = async (req, res) => {
  const timeZone = req.query.timeZone ?? "UTC";
  if (!isTimeZone(timeZone)) {
    return res.status(400).json({ message: "timeZone must be a time zone name, such as Asia/Karachi." });
  }
  try {
    const now = new Date();
    const first = monthStart(now, -(MONTHS_SHOWN - 1), timeZone);
    const rows = await Incident.aggregate([
      { $match: { date: { $gte: first.start } } },
      { $group: { _id: { $dateToString: { date: "$date", format: "%Y-%m", timezone: timeZone } }, count: { $sum: 1 } } },
    ]);
    const byMonth = new Map(rows.map((r) => [r._id, r.count]));
    const data = Array.from({ length: MONTHS_SHOWN }, (_, i) => {
      const { year, month } = monthStart(now, i - (MONTHS_SHOWN - 1), timeZone);
      return { year, month, count: byMonth.get(`${year}-${String(month).padStart(2, "0")}`) ?? 0 };
    });
    res.json({ data });
  } catch (error) {
    serverError(res, error, "Error counting incidents by month");
  }
};


// Get Prisoner Demographics
const getPrisonersInfo = async (req, res) => {
  try {
    // Counting prisoners by age group 
    const demographics = await Prisoner.aggregate([
      {
        $project: {
          ageGroup: {
            $cond: [
              { $lt: ["$age", 25] },
              "Under 25",
              { $cond: [{ $lt: ["$age", 45] }, "25-44", "45+"] },
            ],
          },
        },
      },
      {
        $group: {
          _id: "$ageGroup",
          count: { $sum: 1 },
        },
      },
    ]);
    res.json(demographics);
  } catch (error) {
    serverError(res, error);
  }
};

module.exports = {
  getIncidentFrequency,
  getIncidentsByMonth,
  getPrisonersInfo,
};