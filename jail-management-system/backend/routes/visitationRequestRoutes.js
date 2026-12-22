// Mounted at /api/visitation-request: visitors book visits and see their history;
// staff can also manage individual requests by ID.
const express = require("express");
const { requireRole, STAFF, ROLES } = require("../middleware/authMiddleware");
const { visitRequestLimits } = require("../middleware/rateLimits");
const {
  createRequest,
  getHistoryByVisitorEmail,
  getAllRequests,
  getRequestById,
  updateRequestStatus,
  deleteRequest,
} = require("../controllers/visitationRequestController");

const router = express.Router();

router.post("/request", requireRole(ROLES.VISITOR), visitRequestLimits, createRequest);
router.get("/history/:visitorEmail", requireRole(ROLES.VISITOR, ...STAFF), getHistoryByVisitorEmail);

// Managing requests is a staff job
router.get("/requests", requireRole(...STAFF), getAllRequests);
router.get("/requests/:id", requireRole(...STAFF), getRequestById);
router.put("/requests/:id", requireRole(...STAFF), updateRequestStatus);
// Deleting a request is for wardens, and is written to the audit log
router.delete("/requests/:id", requireRole(ROLES.WARDEN), deleteRequest);

module.exports = router;
