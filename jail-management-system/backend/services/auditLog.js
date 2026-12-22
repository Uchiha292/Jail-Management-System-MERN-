// Writes audit log entries (models/AuditLog.js). Call it inside the same
// transaction as the change it records (services/transaction.js), so a change
// is never made without its entry, nor logged without being made.
const AuditLog = require("../models/AuditLog");

// `req.user` is who is signed in. `record` is the Mongoose document as it
// is after the action, or a plain object (to leave out fields such as a
// password); `label` a few words a person can read; `details` anything else
// the action changed.
const logAction = (req, { action, entity, record, label = "", details }) =>
  new AuditLog({
    action,
    entity,
    entityId: record._id,
    label,
    snapshot: typeof record.toObject === "function" ? record.toObject({ depopulate: true }) : record,
    details,
    actor: { id: req.user.id, role: req.user.role, email: req.user.email ?? "" },
  }).save();

const logDeletion = (req, entity, record, label) => logAction(req, { action: "delete", entity, record, label });

module.exports = { logAction, logDeletion };
