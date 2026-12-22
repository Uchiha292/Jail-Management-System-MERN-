const express = require("express");
const router = express.Router();
const { requireRole, ROLES } = require("../middleware/authMiddleware");

// Reports are for wardens only
router.use(...requireRole(ROLES.WARDEN));
const {
  getIncidentFrequency,
  getIncidentsByMonth,
  getPrisonersInfo,
} = require("../controllers/wardenReportController");


router.get("/incident-frequency", getIncidentFrequency);
router.get("/incidents-by-month", getIncidentsByMonth);
router.get("/prisoner-demographics", getPrisonersInfo);

module.exports = router;