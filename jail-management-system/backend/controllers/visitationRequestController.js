const mongoose = require("mongoose");
const VisitationRequest = require("../models/VisitationRequest");
const Visitor = require("../models/Visitor");
const Prisoner = require("../models/Prisoner");
const Transfer = require("../models/Transfer");
const { ROLES } = require("../middleware/authMiddleware");
const { inTransaction } = require("../services/transaction");
const { logDeletion } = require("../services/auditLog");

const { findPage, pagingOr400 } = require("../services/pagination");
const { DECISIONS, MAX_DAYS_AHEAD, MAX_OPEN_REQUESTS, VisitTransitionError, startOfToday, startOfDay, VISIT_STATUSES } = VisitationRequest;

// Reads ?status as a filter ({} for none): one status, or several separated
// by commas ("Pending,Approved"). Answers 400 and returns null for anything else.
const readStatusFilter = (req, res) => {
  const { status } = req.query;
  if (status === undefined) return {};
  const statuses = typeof status === "string" ? status.split(",") : [];
  if (statuses.length === 0 || !statuses.every((s) => VISIT_STATUSES.includes(s))) {
    res.status(400).json({ message: `status must be one or more of: ${VISIT_STATUSES.join(", ")}, separated by commas.` });
    return null;
  }
  return statuses.length === 1 ? { status: statuses[0] } : { status: { $in: statuses } };
};

// How many requests matching `filter` have each status, every status listed.
const countByStatus = async (filter) => {
  const rows = await VisitationRequest.aggregate([{ $match: filter }, { $group: { _id: "$status", count: { $sum: 1 } } }]);
  const counts = Object.fromEntries(VISIT_STATUSES.map((status) => [status, 0]));
  for (const { _id, count } of rows) if (_id in counts) counts[_id] = count;
  return counts;
};

// Which visit days ?when names: "upcoming" (today on, soonest first), "past"
// (before today, latest first), or none (all, most recently requested first).
// Answers 400 and returns null for anything else.
const WHEN = {
  upcoming: () => ({ filter: { visitDate: { $gte: startOfToday() } }, sort: { visitDate: 1, _id: 1 } }),
  past: () => ({ filter: { visitDate: { $lt: startOfToday() } }, sort: { visitDate: -1, _id: -1 } }),
  all: () => ({ filter: {}, sort: { requestDate: -1, _id: -1 } }),
};
const readWhen = (req, res) => {
  const when = req.query.when ?? "all";
  if (!Object.hasOwn(WHEN, when)) {
    res.status(400).json({ message: "when must be upcoming or past." });
    return null;
  }
  return WHEN[when]();
};

const DAY = 24 * 60 * 60 * 1000;

const DUPLICATE_VISIT = "You have already requested a visit to this prisoner on that day.";

// "Mon, 5 Jan 2027", for messages about calendar days (kept in UTC).
const dayText = (date) =>
  new Date(date).toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric" });

// Why a visit to `prisonerId` on `day` cannot happen because of an approved
// transfer (the prisoner leaves on or before that day), or null.
const transferProblem = async (prisonerId, day) => {
  const leavesOn = await Transfer.leavesOn(prisonerId);
  if (!leavesOn || startOfDay(leavesOn) > day) return null;
  return `This prisoner is transferred to another facility on ${dayText(leavesOn)}, so visits from that day cannot take place.`;
};

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

// ---------------------------------------------------------------------------
// Visitor side (mounted at /api/visitation-request)
// ---------------------------------------------------------------------------

// A signed-in visitor requests a visit for themselves. The visitor comes from
// the login token, not the request body, so nobody can book on someone else's behalf.
const createRequest = async (req, res) => {
  const { prisonerId, visitDate } = req.body;

  if (!prisonerId || !visitDate) {
    return res.status(400).json({ message: "Missing required fields." });
  }

  if (!isValidObjectId(prisonerId)) {
    return res.status(400).json({ message: "Invalid prisoner ID format." });
  }

  if (Number.isNaN(new Date(visitDate).getTime())) {
    return res.status(400).json({ message: "Invalid visit date." });
  }
  // Visits are booked by the day, in UTC: any time on a day is that day.
  const date = startOfDay(visitDate);
  const today = startOfToday();
  if (date < today) {
    return res.status(400).json({ message: "The visit date cannot be in the past." });
  }
  if (date - today > MAX_DAYS_AHEAD * DAY) {
    return res.status(400).json({ message: `Visits can be booked at most ${MAX_DAYS_AHEAD} days ahead.` });
  }

  try {
    const visitor = await Visitor.findById(req.user.id);
    if (!visitor) {
      return res.status(404).json({ message: "Visitor account not found." });
    }

    const prisoner = await Prisoner.findById(prisonerId);
    if (!prisoner) {
      return res.status(404).json({ message: "Prisoner not found with the provided ID." });
    }

    // Requests still waiting for staff, for visits yet to come. Two sent at
    // the same moment may both get in; the rate limit on this route bounds that.
    const open = await VisitationRequest.countDocuments({ visitorId: visitor._id, status: "Pending", visitDate: { $gte: today } });
    if (open >= MAX_OPEN_REQUESTS) {
      return res.status(409).json({
        message: `You already have ${open} requests waiting for a decision. Wait for staff to review them before asking for more.`,
      });
    }

    const transferred = await transferProblem(prisoner._id, date);
    if (transferred) return res.status(409).json({ message: transferred });

    // One request per visitor, prisoner and day, unless the earlier one was denied
    const same = { visitorId: visitor._id, prisonerId: prisoner._id, visitDate: date, status: { $in: ["Pending", "Approved"] } };
    if (await VisitationRequest.exists(same)) {
      return res.status(409).json({ message: DUPLICATE_VISIT });
    }

    const newRequest = new VisitationRequest({
      visitorId: visitor._id,
      prisonerId,
      visitDate: date,
      status: "Pending",
    });

    await newRequest.save();

    res.status(201).json({
      message: "Visitation request submitted successfully!",
      request: newRequest,
    });
  } catch (error) {
    if (error.code === 11000) {
      // The same request, sent twice at once: the database kept the first
      return res.status(409).json({ message: DUPLICATE_VISIT });
    }
    console.error("Error while creating visitation request:", error);
    res.status(500).json({
      message: "An error occurred while submitting the visitation request.",
      error: error.message,
    });
  }
};

// GET /api/visitation-request/history/:visitorEmail?when&status&page&limit:
// one visitor's requests, a page at a time ({ data, pagination }); `when` and
// `status` narrow them (see WHEN and readStatusFilter).
// Visitors may only see their own history; staff may look up anyone's.
const getHistoryByVisitorEmail = async (req, res) => {
  // Emails are stored in lower case: A@x.com and a@x.com are one visitor.
  const visitorEmail = String(req.params.visitorEmail ?? "").trim().toLowerCase();

  if (!visitorEmail) {
    return res.status(400).json({ message: "Visitor email is required." });
  }

  if (req.user.role === ROLES.VISITOR && String(req.user.email).toLowerCase() !== visitorEmail) {
    return res.status(403).json({ message: "You can only view your own visitation history." });
  }
  const paging = pagingOr400(req, res);
  if (!paging) return;
  const status = readStatusFilter(req, res);
  if (!status) return;
  const when = readWhen(req, res);
  if (!when) return;

  try {
    const visitor = await Visitor.findOne({ email: visitorEmail });
    if (!visitor) {
      return res.status(404).json({ message: "Visitor not found." });
    }

    const filter = { visitorId: visitor._id, ...status, ...when.filter };
    res.status(200).json(
      await findPage(VisitationRequest, filter, paging, (query) => query.populate("prisonerId", "name crime").sort(when.sort))
    );
  } catch (error) {
    res.status(500).json({ message: "An error occurred.", error: error.message });
  }
};

// ---------------------------------------------------------------------------
// Staff CRUD by ID (mounted at /api/visitation-request/requests)
// ---------------------------------------------------------------------------

// Decides request `id`. An approval is refused (409) when the prisoner is
// transferred out on or before the visit day; a denial always goes through.
const decideVisit = async (id, status) => {
  if (status === "Approved") {
    const request = await VisitationRequest.findById(id);
    const transferred = request?.status === "Pending" && (await transferProblem(request.prisonerId, startOfDay(request.visitDate)));
    if (transferred) throw new VisitTransitionError(409, `${transferred} Deny this request instead.`, request);
  }
  return VisitationRequest.decide(id, status);
};

// Sends the outcome of VisitationRequest.decide. On a 409 the body also
// carries the request as it now stands, so the page can show its real status.
const sendDecisionError = (res, error, fallbackMessage) => {
  if (error instanceof VisitTransitionError) {
    return res.status(error.status).json({ message: error.message, request: error.request });
  }
  return res.status(500).json({ message: fallbackMessage, error: error.message });
};

// GET /api/visitation-request/requests?status&page&limit: every request,
// latest visit day first.
const getAllRequests = async (req, res) => {
  const paging = pagingOr400(req, res);
  if (!paging) return;
  const status = readStatusFilter(req, res);
  if (!status) return;
  try {
    res.status(200).json(await findPage(VisitationRequest, status, paging, (query) => query.sort({ visitDate: -1, _id: -1 })));
  } catch (error) {
    res.status(500).json({ message: "An error occurred.", error: error.message });
  }
};

const getRequestById = async (req, res) => {
  const { id } = req.params;

  if (!isValidObjectId(id)) {
    return res.status(400).json({ message: "Invalid request ID format." });
  }

  try {
    const visitationRequest = await VisitationRequest.findById(id);

    if (!visitationRequest) {
      return res.status(404).json({ message: "Visitation request not found." });
    }

    res.status(200).json(visitationRequest);
  } catch (error) {
    res.status(500).json({ message: "An error occurred.", error: error.message });
  }
};

const updateRequestStatus = async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;

  if (!isValidObjectId(id)) {
    return res.status(400).json({ message: "Invalid request ID format." });
  }

  if (!DECISIONS.includes(status)) {
    return res.status(400).json({ message: `status must be one of: ${DECISIONS.join(", ")}.` });
  }

  try {
    // Same rules as the review queue: only a Pending request can be decided.
    const updatedRequest = await decideVisit(id, status);

    res.status(200).json({
      message: "Visitation request updated successfully!",
      request: updatedRequest,
    });
  } catch (error) {
    sendDecisionError(res, error, "An error occurred.");
  }
};

const deleteRequest = async (req, res) => {
  const { id } = req.params;

  if (!isValidObjectId(id)) {
    return res.status(400).json({ message: "Invalid request ID format." });
  }

  try {
    const deletedRequest = await inTransaction(async () => {
      const request = await VisitationRequest.findOneAndUpdate({ _id: id }, { deletedAt: new Date() }, { returnDocument: "after" });
      if (request) await logDeletion(req, "VisitationRequest", request, `Visit on ${dayText(request.visitDate)}`);
      return request;
    });

    if (!deletedRequest) {
      return res.status(404).json({ message: "Visitation request not found." });
    }

    res.status(200).json({
      message: "Visitation request deleted successfully!",
      request: deletedRequest,
    });
  } catch (error) {
    res.status(500).json({ message: "An error occurred.", error: error.message });
  }
};

// ---------------------------------------------------------------------------
// Staff review queue (mounted at /api/visitation-requests), used by the
// jailer's VisitationHandle page
// ---------------------------------------------------------------------------

// GET /api/visitation-requests?status&page&limit: the review queue. Pending
// requests come soonest visit first (those need deciding first), the rest
// latest visit first. Besides the page ({ data, pagination }) it answers
// counts: how many requests have each status, for the page's tabs.
const getAllRequestsWithDetails = async (req, res) => {
  const paging = pagingOr400(req, res);
  if (!paging) return;
  const status = readStatusFilter(req, res);
  if (!status) return;
  const direction = status.status === "Pending" ? 1 : -1; // one status only
  try {
    const [page, counts] = await Promise.all([
      findPage(VisitationRequest, status, paging, (query) =>
        query
          .populate("visitorId", "name email contact")
          .populate("prisonerId", "name age crime sentenceDuration cellNumber")
          .sort({ visitDate: direction, _id: direction })
      ),
      countByStatus({}),
    ]);
    res.status(200).json({ ...page, counts });
  } catch (error) {
    res.status(500).json({ message: "Error retrieving All Visitation Request", error });
  }
};

// Decide the pending request named by the body's VisitationRequestID. The
// response keeps the "GivenCell" key the frontend already reads.
const setStatusFromBody = (status, successMessage, errorMessage) => async (req, res) => {
  const { VisitationRequestID } = req.body;

  if (!isValidObjectId(VisitationRequestID)) {
    return res.status(400).json({ message: "Invalid request ID format." });
  }

  try {
    const request = await decideVisit(VisitationRequestID, status);
    res.status(200).json({ message: successMessage, GivenCell: request });
  } catch (error) {
    sendDecisionError(res, error, errorMessage);
  }
};

const approveRequest = setStatusFromBody(
  "Approved",
  "Visitation request approved",
  "Error approving visitation request"
);

const denyRequest = setStatusFromBody(
  "Denied",
  "Visitation request denied",
  "Error denying visitation request"
);

module.exports = {
  createRequest,
  getHistoryByVisitorEmail,
  getAllRequests,
  getRequestById,
  updateRequestStatus,
  deleteRequest,
  getAllRequestsWithDetails,
  approveRequest,
  denyRequest,
};
