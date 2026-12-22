const mongoose = require("mongoose");

// What was deleted, by whom and when, with a copy of the record as it was,
// so a deletion can be checked and the record put back by hand. Entries are
// only ever added: no route changes or removes them.
const auditLogSchema = new mongoose.Schema({
  action: { type: String, enum: ["delete"], required: true },
  // The model of the record: Prisoner, VisitationRequest, Cell, Incident, Guideline
  entity: { type: String, required: true },
  entityId: { type: mongoose.Schema.Types.ObjectId, required: true },
  // A few words a person can read, e.g. "John Doe" or "Cell A1"
  label: { type: String, default: "" },
  // The deleted record as it was
  snapshot: { type: mongoose.Schema.Types.Mixed, required: true },
  // Who did it, as their login token said. Kept even if the account goes later.
  actor: {
    id: { type: mongoose.Schema.Types.ObjectId, required: true },
    role: { type: String, required: true },
    email: { type: String, default: "" },
  },
  at: { type: Date, default: Date.now },
});

auditLogSchema.index({ at: -1 });

module.exports = mongoose.model("AuditLog", auditLogSchema);
