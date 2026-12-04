const express = require("express");
const { requireRole, STAFF, ROLES } = require("../middleware/authMiddleware");
const {
  registerVisitor,
  googleLoginVisitor,
  getAllVisitors,
  getMyProfile,
  getVisitorById,
} = require("../controllers/visitorController");
const { loginAs } = require("../controllers/authController");

const router = express.Router();

router.post("/register", registerVisitor);
router.post("/login", loginAs(ROLES.VISITOR)); // older clients; the app uses /api/auth/login
router.post("/google", googleLoginVisitor); // sign in with a Google ID token

router.get("/", requireRole(...STAFF), getAllVisitors);

// Must be declared before "/:id", otherwise Express would treat "me" as an ID.
router.get("/me", requireRole(ROLES.VISITOR), getMyProfile);

router.get("/:id", requireRole(...STAFF), getVisitorById);

module.exports = router;
