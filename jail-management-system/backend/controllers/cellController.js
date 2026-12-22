const Prisoner = require("../models/Prisoner");
const { inTransaction } = require("../services/transaction");
const { logDeletion } = require("../services/auditLog");
const Cell=require("../models/Cell");
const { assignCell, CellAssignmentError } = require("../services/cellAssignment");
const { isValidObjectId, readText, TEXT_LIMITS } = require("../services/validation");
const { findPage, pagingOr400 } = require("../services/pagination");
const { serverError, inputProblem, isInputError } = require("../services/serverError");

// Compares the digits in cell numbers as numbers.
const NUMERIC = { locale: "en", numericOrdering: true };

// The cell and prisoner IDs a request names, checked before any lookup so a
// malformed one answers 400 rather than a server error.
const badIds = (res, ...ids) => {
  if (ids.every(isValidObjectId)) return false;
  res.status(400).json({ message: "Invalid cell or prisoner ID format." });
  return true;
};

// GET /api/cells?page&limit: cells in number order (2 before 10), each with
// its prisoners. One page: { data, pagination }.
const getAllCells = async (req, res) => {
  const paging = pagingOr400(req, res);
  if (!paging) return;
  try {
    res.status(200).json(
      await findPage(Cell, {}, paging, (query) =>
        query.sort({ cellNo: 1, _id: 1 }).collation(NUMERIC).populate("prisoners")
      )
    );
  } catch (error) {
    serverError(res, error, "Error retrieving cells");
  }
};

const AddCells = async (req, res) => {
  const { capacity } = req.body;

  if (!req.body.cellNo || !capacity) {
    return res.status(400).json({ message: "cellNo and capacity are required" });
  }
  const checkedCellNo = readText(req.body.cellNo, { label: "The cell number", max: TEXT_LIMITS.cellNo });
  if (checkedCellNo.problem) return res.status(400).json({ message: checkedCellNo.problem });
  const cellNo = checkedCellNo.value;

  try {
    // Cells start empty; prisoners are added with PUT /add-prisoner.
    const cellAdded = new Cell({ cellNo, capacity, prisoners: [] });
    await cellAdded.save();
    res.status(201).json(cellAdded);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ message: `Cell ${cellNo} already exists` });
    }
    if (isInputError(error)) {
      return res.status(400).json({ message: inputProblem(error) });
    }
    serverError(res, error, "Error creating cell");
  }
};

const AddPrisonerToCell= async (req, res) => {
  try {
    const {cellID,PrisonerID} =req.body;
    if (badIds(res, cellID, PrisonerID)) return;

    const GivenCell = await Cell.findById(cellID);
    if (!GivenCell) {
      return res.status(404).json({ message: "Cell not found" });
    }

    const GivenPrisoner = await Prisoner.findById(PrisonerID);
    if (!GivenPrisoner) {
        return res.status(404).json({ message: "Prisoner not found" });
      }

      if (GivenCell.prisoners.some((id) => id.equals(GivenPrisoner._id))) {
        return res.status(400).json({ message: "Prisoner is already in this cell" });
      }

      // Moves them out of their old cell too, and checks capacity.
      await assignCell(GivenPrisoner, GivenCell.cellNo);
      const updatedCell = await Cell.findById(cellID).populate("prisoners"); // frontend renders names from this response

    res.status(200).json({message: "Prisoner Sucessfully added to cell", GivenCell: updatedCell });
  } catch (error) {
    if (error instanceof CellAssignmentError) {
      return res.status(error.status).json({ message: error.message });
    }
    if (error.name === "DocumentNotFoundError") {
      return res.status(404).json({ message: "Prisoner not found" }); // deleted meanwhile
    }
    serverError(res, error, "Error updating cell");
  }
};

const deleteCell = async (req, res) => {
  if (badIds(res, req.params.id)) return;
  try {
    // Only an empty cell can go; otherwise its prisoners would point at a
    // cell that no longer exists.
    const deletedCell = await inTransaction(async () => {
      const cell = await Cell.findOneAndUpdate({ _id: req.params.id, prisoners: { $size: 0 } }, { deletedAt: new Date() }, { returnDocument: "after" });
      if (cell) await logDeletion(req, "Cell", cell, `Cell ${cell.cellNo}`);
      return cell;
    });

    if (!deletedCell) {
      const cell = await Cell.findById(req.params.id);
      if (cell) {
        return res.status(400).json({
          message: `Cell ${cell.cellNo} still holds ${cell.prisoners.length} prisoner(s). Move them out first.`,
        });
      }
      return res.status(404).json({ message: "Cell not found" });
    }

    res.status(200).json({ message: "Cell deleted successfully" });
  } catch (error) {
    serverError(res, error, "Error deleting cell");
  }
};

// PUT /api/cells/:id { capacity }: change how many prisoners a cell holds.
// It cannot go below the number already in it.
const updateCellCapacity = async (req, res) => {
  if (badIds(res, req.params.id)) return;
  const capacity = Number(req.body.capacity);
  if (req.body.capacity === undefined || req.body.capacity === "" || !Number.isInteger(capacity) || capacity < 1) {
    return res.status(400).json({ message: "Capacity must be a whole number of at least 1." });
  }

  try {
    // Check occupancy and change capacity in one step, so a prisoner added
    // at the same moment cannot leave the cell over capacity.
    const updated = await Cell.findOneAndUpdate(
      { _id: req.params.id, $expr: { $lte: [{ $size: "$prisoners" }, capacity] } },
      { capacity },
      { new: true, runValidators: true }
    ).populate("prisoners");

    if (!updated) {
      const cell = await Cell.findById(req.params.id);
      if (!cell) return res.status(404).json({ message: "Cell not found" });
      return res.status(400).json({
        message: `Cell ${cell.cellNo} holds ${cell.prisoners.length} prisoner(s), so its capacity cannot go below ${cell.prisoners.length}.`,
      });
    }
    res.status(200).json(updated);
  } catch (error) {
    serverError(res, error, "Error updating cell");
  }
};

const RemovePrisonerFromCell= async (req, res) => {
    try {
      const {cellID,PrisonerID} =req.body;
      if (badIds(res, cellID, PrisonerID)) return;
  
      const GivenCell = await Cell.findById(cellID);
      if (!GivenCell) {
        return res.status(404).json({ message: "Cell not found" });
      }

      const GivenPrisoner = await Prisoner.findById(PrisonerID);
      if (!GivenPrisoner) {
          // A prisoner deleted before deletions were all-or-nothing can still
          // be listed in the cell, taking a place: let staff clear it.
          if (GivenCell.prisoners.some((id) => id.equals(PrisonerID))) {
            await Cell.updateOne({ _id: GivenCell._id }, { $pull: { prisoners: PrisonerID } });
            const cleared = await Cell.findById(cellID).populate("prisoners");
            return res.status(200).json({ message: "Removed a deleted prisoner from the cell", GivenCell: cleared });
          }
          return res.status(404).json({ message: "Prisoner not found in database" });
        }

        const checkPrisoner = GivenCell.prisoners.findIndex((id) => id.equals(GivenPrisoner._id));
        if (checkPrisoner === -1) {
          return res.status(400).json({ message: "Prisoner does not belong to the cell" });
        }

        await assignCell(GivenPrisoner, null); // also clears their cellNumber
        const updatedCell = await Cell.findById(cellID).populate("prisoners"); // frontend renders names from this response
  
      res.status(200).json({message: "Prisoner Sucessfully removed from cell", GivenCell: updatedCell });
    } catch (error) {
      serverError(res, error, "Error removing prisoner from cell");
    }
  };
  

module.exports={
getAllCells,
AddCells,
AddPrisonerToCell,
deleteCell,
RemovePrisonerFromCell,
updateCellCapacity,
};
