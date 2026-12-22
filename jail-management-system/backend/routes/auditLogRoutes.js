// Mounted at /api/audit-log: who deleted what, for wardens only.
const express = require("express");
const { requireRole, ROLES } = require("../middleware/authMiddleware");
const { getAuditLog } = require("../controllers/auditLogController");

const router = express.Router();

router.get("/", requireRole(ROLES.WARDEN), getAuditLog);

module.exports = router;
