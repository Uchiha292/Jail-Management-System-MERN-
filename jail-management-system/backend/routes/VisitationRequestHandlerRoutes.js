const express = require("express");
const router = express.Router();
const {
  getAllVisitationRequest,
  ApproveVisitationRequest,
  DenyVisitationRequest,
} = require("../controllers/VisitorRequestController");

router.get("/", getAllVisitationRequest);

router.put("/approve", ApproveVisitationRequest);

router.put("/deny", DenyVisitationRequest);

module.exports = router;
