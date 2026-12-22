const express = require("express");
const { requireRole, STAFF, ROLES } = require("../middleware/authMiddleware");
const {
  addPrisoner,
  getAllPrisoners,
  lookupPrisoners,
  getPrisonerById,
  updatePrisoner,
  deletePrisoner,
} = require("../controllers/prisonerController");

const router = express.Router();

router.post("/add", requireRole(...STAFF), addPrisoner);

// The full list (with crimes and cells) is for staff only
router.get("/", requireRole(...STAFF), getAllPrisoners);

// Visitors find the prisoner they want to visit by exact name or ID.
// Declared before "/:id" so "lookup" is not taken for an ID.
router.get("/lookup", requireRole(ROLES.VISITOR, ...STAFF), lookupPrisoners);

router.get("/:id", requireRole(...STAFF), getPrisonerById);
router.put("/:id", requireRole(...STAFF), updatePrisoner);
// Deleting a record is for wardens, and is written to the audit log
router.delete("/:id", requireRole(ROLES.WARDEN), deletePrisoner);

module.exports = router;
