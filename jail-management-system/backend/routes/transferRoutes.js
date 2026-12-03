const express = require("express");
const {
    createTransfer, 
    getTransferHistory, 
    getTransfers,
    approveTransfer,
    rejectTransfer,
    getUnapprovedTransfers
} = require("../controllers/transferController");
const { requireRole, STAFF, ROLES } = require("../middleware/authMiddleware");

const router = express.Router();

// Staff can request and view transfers; only a warden can approve or reject one
router.post("/", requireRole(...STAFF), createTransfer);
router.get("/history/:prisonerId?", requireRole(...STAFF), getTransferHistory);
router.get("/history/", requireRole(...STAFF), getTransfers);
router.put("/unapproved-transfers/approve/:transferId", requireRole(ROLES.WARDEN), approveTransfer);
router.put("/unapproved-transfers/reject/:transferId", requireRole(ROLES.WARDEN), rejectTransfer);
router.get("/unapproved-transfers/", requireRole(...STAFF), getUnapprovedTransfers);

module.exports = router;