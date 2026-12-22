const Incident = require("../models/Incident");
const { inTransaction } = require("../services/transaction");
const { logDeletion } = require("../services/auditLog");
const Prisoner = require("../models/Prisoner");
const { ROLES } = require("../middleware/authMiddleware");
const { isValidObjectId, readText, readTextIfSent, TEXT_LIMITS } = require("../services/validation");

const DESCRIPTION = { label: "The description", max: TEXT_LIMITS.description };
const { findPage, pagingOr400 } = require("../services/pagination");
const { serverError, inputProblem, isInputError } = require("../services/serverError");

const SEVERITIES = Incident.schema.path("severity").enumValues;

const MODEL_BY_ROLE = { [ROLES.JAILER]: "Jailer", [ROLES.WARDEN]: "Warden" };

// What every incident response carries: the prisoner, and the reporter's name.
// Works on a query and on a document alike.
const DETAILS = [{ path: "prisoner" }, { path: "reportedBy", select: "name" }];
const withDetails = (queryOrDocument) => queryOrDocument.populate(DETAILS);

// Checks the prisoner an incident names: 400 malformed ID, 404 no such prisoner.
const prisonerProblem = async (prisoner) => {
  if (!isValidObjectId(prisoner)) return { status: 400, message: "Invalid prisoner ID format." };
  if (!(await Prisoner.exists({ _id: prisoner }))) return { status: 404, message: "Prisoner not found" };
  return null;
};

// Whether the signed-in user may edit or delete `incident`: the person who
// reported it, or for an incident with no recorded reporter, a warden.
const mayChange = (incident, user) =>
  incident.reportedBy
    ? String(incident.reportedBy) === String(user.id) && incident.reporterModel === MODEL_BY_ROLE[user.role]
    : user.role === ROLES.WARDEN;

const NOT_YOURS = "Only the staff member who reported this incident can change it.";

// GET /api/incidents?severity=High&page&limit: newest first. Besides the page
// ({ data, pagination }) it answers counts: how many incidents of each
// severity there are in all, for the page's filter tabs.
const getAllIncidents = async (req, res) => {
  const paging = pagingOr400(req, res);
  if (!paging) return;
  const { severity } = req.query;
  if (severity !== undefined && !SEVERITIES.includes(severity)) {
    return res.status(400).json({ message: `severity must be one of: ${SEVERITIES.join(", ")}.` });
  }

  try {
    const filter = severity ? { severity } : {};
    const [page, bySeverity] = await Promise.all([
      findPage(Incident, filter, paging, (query) => withDetails(query.sort({ date: -1, _id: -1 }))),
      Incident.aggregate([{ $group: { _id: "$severity", count: { $sum: 1 } } }]),
    ]);
    const counts = Object.fromEntries(SEVERITIES.map((level) => [level, 0]));
    for (const { _id, count } of bySeverity) if (_id in counts) counts[_id] = count;
    res.status(200).json({ ...page, counts });
  } catch (error) {
    serverError(res, error, "Error retrieving incidents");
  }
};

const AddIncident = async (req, res) => {
  const { prisoner, severity } = req.body;
  const description = readText(req.body.description, DESCRIPTION);
  if (description.problem) return res.status(400).json({ message: description.problem });

  try {
    const problem = await prisonerProblem(prisoner);
    if (problem) return res.status(problem.status).json({ message: problem.message });

    const incidentAdded = new Incident({
      prisoner,
      description: description.value,
      severity,
      reportedBy: req.user.id,
      reporterModel: MODEL_BY_ROLE[req.user.role],
    });
    await incidentAdded.save();
    await withDetails(incidentAdded); // frontend shows the prisoner's and reporter's names
    res.status(201).json(incidentAdded);
  } catch (error) {
    if (isInputError(error)) return res.status(400).json({ message: inputProblem(error) });
    serverError(res, error, "Error creating incident");
  }
};

// Update an incident by ID: its prisoner, description and severity only.
const updateIncident = async (req, res) => {
  const { id } = req.params;
  if (!isValidObjectId(id)) return res.status(400).json({ message: "Invalid incident ID format." });

  try {
    const incident = await Incident.findById(id);
    if (!incident) {
      return res.status(404).json({ message: "Incident not found" });
    }
    if (!mayChange(incident, req.user)) return res.status(403).json({ message: NOT_YOURS });

    const { prisoner, severity } = req.body;
    const text = readTextIfSent(req.body.description, DESCRIPTION);
    if (text.problem) return res.status(400).json({ message: text.problem });
    const description = text.value;
    if (prisoner !== undefined) {
      const problem = await prisonerProblem(prisoner);
      if (problem) return res.status(problem.status).json({ message: problem.message });
    }
    for (const [field, value] of Object.entries({ prisoner, description, severity })) {
      if (value !== undefined) incident.set(field, value);
    }
    await incident.save();
    res.status(200).json(await withDetails(incident));
  } catch (error) {
    if (isInputError(error)) return res.status(400).json({ message: inputProblem(error) });
    serverError(res, error, "Error updating incident");
  }
};

// Delete an incident by ID
const deleteIncident = async (req, res) => {
  const { id } = req.params;
  if (!isValidObjectId(id)) return res.status(400).json({ message: "Invalid incident ID format." });

  try {
    const incident = await Incident.findById(id);
    if (!incident) {
      return res.status(404).json({ message: "Incident not found" });
    }
    if (!mayChange(incident, req.user)) return res.status(403).json({ message: NOT_YOURS });

    const deleted = await inTransaction(async () => {
      const gone = await Incident.findOneAndUpdate({ _id: incident._id }, { deletedAt: new Date() }, { returnDocument: "after" });
      if (gone) await logDeletion(req, "Incident", gone, `${gone.severity} incident on ${gone.date.toISOString().slice(0, 10)}`);
      return gone;
    });
    if (!deleted) return res.status(404).json({ message: "Incident not found" });
    res.status(200).json({ message: "Incident deleted successfully" });
  } catch (error) {
    serverError(res, error, "Error deleting incident");
  }
};

module.exports={
getAllIncidents,
AddIncident,
updateIncident,
deleteIncident,
};
