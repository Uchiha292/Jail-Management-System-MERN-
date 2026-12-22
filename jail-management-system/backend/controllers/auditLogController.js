const mongoose = require("mongoose");
const AuditLog = require("../models/AuditLog");
const Prisoner = require("../models/Prisoner");
const VisitationRequest = require("../models/VisitationRequest");
const Cell = require("../models/Cell");
const Incident = require("../models/Incident");
const Guideline = require("../models/Guideline");
const { inTransaction } = require("../services/transaction");
const { logAction } = require("../services/auditLog");

const { ACTIONS } = AuditLog;
const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 500;

// The kinds of record that are soft deleted (services/softDelete.js), so can be restored.
const RESTORABLE = { Prisoner, VisitationRequest, Cell, Incident, Guideline };

// Why a record cannot come back because a live one now takes its place
// (a unique index refused it), by kind.
const TAKEN = {
  Cell: (record) => `A cell numbered ${record.cellNo} exists again. Delete or renumber it before restoring this one.`,
  VisitationRequest: () => "The visitor has asked for a visit to this prisoner on that day again, so this request cannot come back.",
};

class RestoreError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Marks which deletions in `entries` can still be undone: the deletion must
// be the latest delete or restore of its record (an earlier one was undone
// already, or the record was restored and deleted again since).
const markRestorable = async (entries) => {
  const deletions = entries.filter((e) => e.action === "delete" && RESTORABLE[e.entity]);
  if (deletions.length === 0) return;
  const latest = await AuditLog.aggregate([
    { $match: { entityId: { $in: deletions.map((e) => e.entityId) }, action: { $in: ["delete", "restore"] } } },
    { $sort: { at: -1, _id: -1 } },
    { $group: { _id: "$entityId", last: { $first: "$_id" } } },
  ]);
  const lastIds = new Set(latest.map((l) => String(l.last)));
  for (const entry of deletions) entry.restorable = lastIds.has(String(entry._id));
};

// GET /api/audit-log?limit=100&entity=Prisoner&action=delete: the latest
// entries, newest first. Each deletion says whether it can be restored.
const getAuditLog = async (req, res) => {
  const limit = req.query.limit === undefined ? DEFAULT_LIMIT : Number(req.query.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    return res.status(400).json({ message: `limit must be a whole number from 1 to ${MAX_LIMIT}.` });
  }
  const { entity, action } = req.query;
  if (entity !== undefined && typeof entity !== "string") {
    return res.status(400).json({ message: "entity must be text." });
  }
  if (action !== undefined && !ACTIONS.includes(action)) {
    return res.status(400).json({ message: `action must be one of: ${ACTIONS.join(", ")}.` });
  }

  try {
    const filter = {};
    if (entity) filter.entity = entity;
    if (action) filter.action = action;
    const entries = await AuditLog.find(filter).sort({ at: -1, _id: -1 }).limit(limit).lean();
    await markRestorable(entries);
    res.status(200).json({ entries });
  } catch (error) {
    res.status(500).json({ message: "Error loading the audit log" });
  }
};

// POST /api/audit-log/:id/restore: brings back the record a deletion entry
// names, and logs that. A restored prisoner comes back without a cell (their
// place was freed when they were deleted); visits denied and transfers
// rejected at the time stay as they are.
const restoreDeletion = async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ message: "Invalid audit log entry ID." });
  }

  let entry;
  try {
    entry = await AuditLog.findById(id);
    if (!entry) return res.status(404).json({ message: "Audit log entry not found." });
    const Model = RESTORABLE[entry.entity];
    if (entry.action !== "delete" || !Model) {
      return res.status(400).json({ message: "Only a deleted record can be restored." });
    }

    const restored = await inTransaction(async () => {
      // Only the latest deletion of a record undoes it (see markRestorable)
      const last = await AuditLog.findOne({ entityId: entry.entityId, action: { $in: ["delete", "restore"] } }).sort({ at: -1, _id: -1 });
      if (!last._id.equals(entry._id)) {
        throw new RestoreError(409, "This deletion has already been undone.");
      }

      const change = { deletedAt: null };
      if (entry.entity === "Prisoner") change.cellNumber = null;
      // Naming deletedAt reaches the deleted record (services/softDelete.js)
      const record = await Model.findOneAndUpdate({ _id: entry.entityId, deletedAt: { $ne: null } }, change, { returnDocument: "after" });
      if (!record) throw new RestoreError(409, "This record is not deleted any more.");

      await logAction(req, { action: "restore", entity: entry.entity, record, label: entry.label });
      return record;
    });

    res.status(200).json({ message: `Restored ${entry.label || "the record"}.`, record: restored });
  } catch (error) {
    if (error instanceof RestoreError) return res.status(error.status).json({ message: error.message });
    if (error.code === 11000) {
      const taken = TAKEN[entry?.entity];
      return res.status(409).json({ message: taken ? taken(error.keyValue ?? {}) : "A record like this one exists again, so it cannot come back." });
    }
    res.status(500).json({ message: "Error restoring the record" });
  }
};

module.exports = { getAuditLog, restoreDeletion };
