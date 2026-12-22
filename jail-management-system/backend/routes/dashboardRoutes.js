// Mounted at /api/dashboard: the figures on the staff home pages.
const express = require("express");
const { requireRole, STAFF } = require("../middleware/authMiddleware");
const { getDashboard } = require("../controllers/dashboardController");

const router = express.Router();

router.get("/", requireRole(...STAFF), getDashboard);

module.exports = router;
