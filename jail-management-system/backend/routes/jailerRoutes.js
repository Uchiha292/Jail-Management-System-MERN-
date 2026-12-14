const express = require("express");
const {
  addJailer,
  updateJailer,
  deactivateJailer,
  activateJailer,
  getAllJailers,
} = require("../controllers/jailerController"); // Import the controller
const { requireRole, ROLES } = require("../middleware/authMiddleware");
const { loginAs } = require("../controllers/authController");
const { loginLimits } = require("../middleware/rateLimits");

const router = express.Router();

router.post('/login', loginLimits, loginAs(ROLES.JAILER)); // older clients; the app uses /api/auth/login
// Managing jailers is a warden job
const wardenOnly = requireRole(ROLES.WARDEN);
router.post("/add", wardenOnly, addJailer);
router.put("/:id", wardenOnly, updateJailer);
router.patch("/:id/deactivate", wardenOnly, deactivateJailer);
router.patch("/:id/activate", wardenOnly, activateJailer);
router.get("/", wardenOnly, getAllJailers);

module.exports = router;