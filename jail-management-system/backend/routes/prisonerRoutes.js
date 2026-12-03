const express = require("express");
const { requireRole, STAFF, ROLES } = require("../middleware/authMiddleware");
const {
  addPrisoner,
  getAllPrisoners,
  getPrisonerById,
  updatePrisoner,
  deletePrisoner,
} = require("../controllers/prisonerController");

const router = express.Router();

router.post("/add", requireRole(...STAFF), addPrisoner);

// Any signed-in user: visitors need the list to pick who to visit
router.get("/", requireRole(ROLES.VISITOR, ...STAFF), getAllPrisoners);

router.get("/:id", requireRole(...STAFF), getPrisonerById);
router.put("/:id", requireRole(...STAFF), updatePrisoner);
router.delete("/:id", requireRole(...STAFF), deletePrisoner);

module.exports = router;
