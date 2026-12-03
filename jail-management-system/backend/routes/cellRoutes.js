const express = require("express");
const router = express.Router();
const { requireRole, STAFF } = require("../middleware/authMiddleware");

// Staff only (jailers and wardens)
router.use(...requireRole(...STAFF));
const {
  getAllCells,
  AddCells,
  AddPrisonerToCell,
  deleteCell,
  RemovePrisonerFromCell,
} = require("../controllers/CellController");

router.get("/", getAllCells);

router.post("/add", AddCells);

router.put("/add-prisoner", AddPrisonerToCell);

router.put("/remove-prisoner", RemovePrisonerFromCell);

router.delete("/:id", deleteCell);

module.exports = router;
