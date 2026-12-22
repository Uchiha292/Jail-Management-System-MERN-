// Records deletions in the audit log (models/AuditLog.js). Call it inside
// the same transaction as the delete (services/transaction.js), so a record
// is never gone without its log entry, nor logged without being gone.
const AuditLog = require("../models/AuditLog");

// `req.user` is who is signed in; `doc` the deleted Mongoose document.
const logDeletion = (req, entity, doc, label = "") =>
  new AuditLog({
    action: "delete",
    entity,
    entityId: doc._id,
    label,
    snapshot: doc.toObject({ depopulate: true }),
    actor: { id: req.user.id, role: req.user.role, email: req.user.email ?? "" },
  }).save();

module.exports = { logDeletion };
