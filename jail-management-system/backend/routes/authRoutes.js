const express = require("express");
const { login, forgotPassword, resetPassword } = require("../controllers/authController");
const { loginLimits, forgotPasswordLimits, resetPasswordLimits } = require("../middleware/rateLimits");

const router = express.Router();

// One login for wardens, jailers and visitors (the server finds the role)
router.post("/login", loginLimits, login);
router.post("/forgot-password", forgotPasswordLimits, forgotPassword);
router.post("/reset-password", resetPasswordLimits, resetPassword);

module.exports = router;
