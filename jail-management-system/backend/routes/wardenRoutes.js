const express = require('express');
const router = express.Router();
const { 
    addWarden,
    getSetupStatus
} = require('../controllers/wardenController');
const { optionalAuthenticate, ROLES } = require('../middleware/authMiddleware');
const { loginAs } = require('../controllers/authController');
const { loginLimits, signUpLimits, setupLimits } = require('../middleware/rateLimits');



router.post('/login', loginLimits, loginAs(ROLES.WARDEN)); // older clients; the app uses /api/auth/login
router.get('/setup-status', getSetupStatus);
// Open only while no warden exists (first-time setup, which also needs the
// server's SETUP_TOKEN); after that the controller requires a warden's token.
router.post('/add', signUpLimits, optionalAuthenticate, setupLimits, addWarden);

module.exports = router;