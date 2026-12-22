const mongoose = require("mongoose");

// What staff did that cannot be seen from the records alone: deletions and
// restores, deactivating and reactivating jailers, and deciding transfers.
// Each entry says who, when, and keeps a copy of the record as it then was.
// Entries are only ever added: no route changes or removes them.
const ACTIONS = ["delete", "restore", "deactivate", "reactivate", "approve", "reject"];

const auditLogSchema = new mongoose.Schema({
  action: { type: String, enum: ACTIONS, required: true },
  // The model of the record: Prisoner, VisitationRequest, Cell, Incident,
  // Guideline, Jailer or Transfer
  entity: { type: String, required: true },
  entityId: { type: mongoose.Schema.Types.ObjectId, required: true },
  // A few words a person can read, e.g. "John Doe" or "Cell A1"
  label: { type: String, default: "" },
  // The record as it was right after the action (never a password)
  snapshot: { type: mongoose.Schema.Types.Mixed, required: true },
  // What else the action changed, e.g. { visitsDenied: 2 } for a transfer
  details: { type: mongoose.Schema.Types.Mixed },
  // Who did it, as their login token said. Kept even if the account goes later.
  actor: {
    id: { type: mongoose.Schema.Types.ObjectId, required: true },
    role: { type: String, required: true },
    email: { type: String, default: "" },
  },
  at: { type: Date, default: Date.now },
});

auditLogSchema.index({ at: -1 });
auditLogSchema.index({ entityId: 1, at: -1 });

module.exports = mongoose.model("AuditLog", auditLogSchema);
module.exports.ACTIONS = ACTIONS;
