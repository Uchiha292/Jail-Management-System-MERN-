const AuditLog = require("../models/AuditLog");

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 500;

// GET /api/audit-log?limit=100&entity=Prisoner: the latest deletions, newest first.
const getAuditLog = async (req, res) => {
  const limit = req.query.limit === undefined ? DEFAULT_LIMIT : Number(req.query.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    return res.status(400).json({ message: `limit must be a whole number from 1 to ${MAX_LIMIT}.` });
  }
  const { entity } = req.query;
  if (entity !== undefined && typeof entity !== "string") {
    return res.status(400).json({ message: "entity must be text." });
  }

  try {
    const entries = await AuditLog.find(entity ? { entity } : {}).sort({ at: -1, _id: -1 }).limit(limit).lean();
    res.status(200).json({ entries });
  } catch (error) {
    res.status(500).json({ message: "Error loading the audit log" });
  }
};

module.exports = { getAuditLog };
