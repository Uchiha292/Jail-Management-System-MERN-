const Cell = require("../models/Cell");
const Prisoner = require("../models/Prisoner");
const { inTransaction } = require("./transaction");

// Which cell a prisoner is in is recorded once: in Cell.prisoners.
// Prisoner.cellNumber is a copy of that cell's cellNo, kept so screens can show
// it without loading cells. Every move goes through assignCell so the two
// never disagree and a cell's capacity is always respected.

class CellAssignmentError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Puts `prisoner` (a saved Prisoner document) in the cell numbered `cellNo`,
// taking them out of any other cell. An empty cellNo takes them out of every
// cell. Throws CellAssignmentError (404 no such cell, 400 cell full).
//
// Must run inside a transaction (assignCell below starts one): it is several
// writes, and two moves of one prisoner at once would otherwise interleave
// and leave them in no cell, or in a cell their cellNumber does not name.
const moveToCell = async (prisoner, cellNo) => {
  // Only text, or nothing: an object such as { $ne: "x" } would reach the
  // query below as an operator and pick some other cell.
  if (cellNo != null && typeof cellNo !== "string") {
    throw new CellAssignmentError(400, "The cell number must be text.");
  }
  const id = prisoner._id;
  // Deleted prisoners stay in the database (soft delete), so saving one below
  // would still work and put a deleted prisoner in a cell. Checked inside the
  // transaction: a delete at the same moment conflicts with the save below,
  // and the retry finds them gone.
  if (!(await Prisoner.exists({ _id: id }))) {
    throw new CellAssignmentError(404, "Prisoner not found.");
  }
  let storedCellNo; // as the cell spells it ("a-1" was asked, "A-1" is stored)

  if (cellNo?.trim()) {
    const cell = await Cell.findOne({ cellNo });
    if (!cell) {
      throw new CellAssignmentError(404, `Cell ${cellNo} does not exist`);
    }

    if (!cell.prisoners.some((p) => p.equals(id))) {
      // Check capacity and add in one step, so two requests at once cannot
      // both take the last place.
      const added = await Cell.findOneAndUpdate(
        { _id: cell._id, $expr: { $lt: [{ $size: "$prisoners" }, "$capacity"] } },
        { $addToSet: { prisoners: id } }
      );
      if (!added) {
        throw new CellAssignmentError(400, `Cell ${cellNo} is full`);
      }
    }

    await Cell.updateMany({ _id: { $ne: cell._id }, prisoners: id }, { $pull: { prisoners: id } });
    storedCellNo = cell.cellNo;
  } else {
    await Cell.updateMany({ prisoners: id }, { $pull: { prisoners: id } });
  }

  prisoner.cellNumber = storedCellNo;
  // Always written, even when it looks unchanged: the copy in memory may be
  // older than the database. Writing the prisoner also makes two moves of
  // the same prisoner conflict, so MongoDB runs them one after the other.
  prisoner.markModified?.("cellNumber");
  await prisoner.save();
  return prisoner;
};

// moveToCell in a transaction of its own: all of the move happens, or none.
const assignCell = (prisoner, cellNo) => inTransaction(() => moveToCell(prisoner, cellNo));

module.exports = { assignCell, moveToCell, CellAssignmentError };
