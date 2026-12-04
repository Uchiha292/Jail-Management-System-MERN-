const express = require("express");
const { login, forgotPassword, resetPassword } = require("../controllers/authController");

const router = express.Router();

// One login for wardens, jailers and visitors (the server finds the role)
router.post("/login", login);
router.post("/forgot-password", forgotPassword);
router.post("/reset-password", resetPassword);

module.exports = router;
