const Incident = require("../models/Incident");
const { inTransaction } = require("../services/transaction");
const { logDeletion } = require("../services/auditLog");
const Prisoner = require("../models/Prisoner");
const { ROLES } = require("../middleware/authMiddleware");
const { isValidObjectId } = require("../services/validation");

const MODEL_BY_ROLE = { [ROLES.JAILER]: "Jailer", [ROLES.WARDEN]: "Warden" };

// What every incident response carries: the prisoner, and the reporter's name.
// Works on a query and on a document alike.
const DETAILS = [{ path: "prisoner" }, { path: "reportedBy", select: "name" }];
const withDetails = (queryOrDocument) => queryOrDocument.populate(DETAILS);

// A missing description, an unknown severity or a malformed ID is the
// caller's mistake (400), not a server error.
const isBadInput = (error) => error.name === "ValidationError" || error.name === "CastError";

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

const getAllIncidents = async (req, res) => {
  try {
    const incidents = await withDetails(Incident.find());
    res.status(200).json(incidents);
  } catch (error) {
    res.status(500).json({ message: "Error retrieving incidents", error });
  }
};

const AddIncident = async (req, res) => {
  const { prisoner, description, severity } = req.body;

  try {
    const problem = await prisonerProblem(prisoner);
    if (problem) return res.status(problem.status).json({ message: problem.message });

    const incidentAdded = new Incident({
      prisoner,
      description,
      severity,
      reportedBy: req.user.id,
      reporterModel: MODEL_BY_ROLE[req.user.role],
    });
    await incidentAdded.save();
    await withDetails(incidentAdded); // frontend shows the prisoner's and reporter's names
    res.status(201).json(incidentAdded);
  } catch (error) {
    if (isBadInput(error)) return res.status(400).json({ message: error.message });
    res.status(500).json({ message: "Error creating incident", error });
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

    const { prisoner, description, severity } = req.body;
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
    if (isBadInput(error)) return res.status(400).json({ message: error.message });
    res.status(500).json({ message: "Error updating incident", error });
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
    res.status(500).json({ message: "Error deleting incident", error });
  }
};

module.exports={
getAllIncidents,
AddIncident,
updateIncident,
deleteIncident,
};
