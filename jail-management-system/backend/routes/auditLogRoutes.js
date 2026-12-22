// Mounted at /api/audit-log: who deleted, restored, deactivated or decided
// what, for wardens only. Wardens also restore deleted records here.
const express = require("express");
const { requireRole, ROLES } = require("../middleware/authMiddleware");
const { getAuditLog, restoreDeletion } = require("../controllers/auditLogController");

const router = express.Router();

router.use(...requireRole(ROLES.WARDEN));

router.get("/", getAuditLog);
router.post("/:id/restore", restoreDeletion);

module.exports = router;
