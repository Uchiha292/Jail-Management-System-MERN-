const Cell = require("../models/Cell");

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
const assignCell = async (prisoner, cellNo) => {
  // Only text, or nothing: an object such as { $ne: "x" } would reach the
  // query below as an operator and pick some other cell.
  if (cellNo != null && typeof cellNo !== "string") {
    throw new CellAssignmentError(400, "The cell number must be text.");
  }
  const id = prisoner._id;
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
  await prisoner.save();
  return prisoner;
};

module.exports = { assignCell, CellAssignmentError };
