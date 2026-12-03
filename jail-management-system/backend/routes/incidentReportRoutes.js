const express = require("express");
const router = express.Router();
const { requireRole, STAFF } = require("../middleware/authMiddleware");

// Staff only (jailers and wardens)
router.use(...requireRole(...STAFF));
const {
  getAllIncidents,
  AddIncident,
  updateIncident,
  deleteIncident,
} = require("../controllers/incidentReportController");

router.get("/", getAllIncidents);

router.post("/add", AddIncident);

router.put("/:id", updateIncident);

router.delete("/:id", deleteIncident);

module.exports = router;
