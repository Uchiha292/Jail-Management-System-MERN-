const express = require("express");
const { requireRole, STAFF, ROLES } = require("../middleware/authMiddleware");
const {
  registerVisitor,
  verifyEmail,
  resendVerification,
  googleLoginVisitor,
  getAllVisitors,
  getMyProfile,
  getVisitorById,
} = require("../controllers/visitorController");
const { loginAs } = require("../controllers/authController");
const { loginLimits, googleLoginLimits, signUpLimits, verifyEmailLimits, resendVerificationLimits } = require("../middleware/rateLimits");

const router = express.Router();

router.post("/register", signUpLimits, registerVisitor);
// Confirming the email a new account signed up with (see visitorController)
router.post("/verify-email", verifyEmailLimits, verifyEmail);
router.post("/resend-verification", resendVerificationLimits, resendVerification);
router.post("/login", loginLimits, loginAs(ROLES.VISITOR)); // older clients; the app uses /api/auth/login
router.post("/google", googleLoginLimits, googleLoginVisitor); // sign in with a Google ID token

router.get("/", requireRole(...STAFF), getAllVisitors);

// Must be declared before "/:id", otherwise Express would treat "me" as an ID.
router.get("/me", requireRole(ROLES.VISITOR), getMyProfile);

router.get("/:id", requireRole(...STAFF), getVisitorById);

module.exports = router;
