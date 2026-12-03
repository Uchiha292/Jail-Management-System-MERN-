const express = require('express');
const router = express.Router();
const { 
    loginWarden,
    addWarden,
    getSetupStatus
} = require('../controllers/wardenController');
const { optionalAuthenticate } = require('../middleware/authMiddleware');



router.post('/login', loginWarden);
router.get('/setup-status', getSetupStatus);
// Open only while no warden exists (first-time setup); after that the
// controller requires a warden's token.
router.post('/add', optionalAuthenticate, addWarden);

module.exports = router;