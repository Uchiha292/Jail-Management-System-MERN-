const express = require("express");
const { requireRole, ROLES } = require("../middleware/authMiddleware");
const {
  createGuideline,
  getAllGuidelines,
  getGuidelineById,
  updateGuideline,
  deleteGuideline,
} = require("../controllers/guidelineController");

const router = express.Router();

// Anyone can read guidelines; only a warden can change them
const wardenOnly = requireRole(ROLES.WARDEN);

router.post("/", wardenOnly, createGuideline);
router.get("/", getAllGuidelines);
router.get("/:id", getGuidelineById);
router.put("/:id", wardenOnly, updateGuideline);
router.delete("/:id", wardenOnly, deleteGuideline);

module.exports = router;
