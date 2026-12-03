// Mounted at /api/visitation-requests: the staff review queue, where jailers
// and wardens approve or deny pending visits.
const express = require("express");
const { requireRole, STAFF } = require("../middleware/authMiddleware");
const {
  getAllRequestsWithDetails,
  approveRequest,
  denyRequest,
} = require("../controllers/visitationRequestController");

const router = express.Router();

// Staff only (jailers and wardens)
router.use(...requireRole(...STAFF));

router.get("/", getAllRequestsWithDetails);
router.put("/approve", approveRequest);
router.put("/deny", denyRequest);

module.exports = router;
