// assignCell with the Cell model mocked: checks which database calls it makes.
jest.mock("../../models/Cell", () => ({
  findOne: jest.fn(),
  findOneAndUpdate: jest.fn(),
  updateMany: jest.fn(),
}));

// The prisoner exists unless a test says otherwise
jest.mock("../../models/Prisoner", () => ({ exists: jest.fn() }));

// No database here, so no transaction: run the work directly.
jest.mock("../../services/transaction", () => ({ inTransaction: (fn) => fn() }));

const mongoose = require("mongoose");
const Cell = require("../../models/Cell");
const Prisoner = require("../../models/Prisoner");
const { assignCell, CellAssignmentError } = require("../../services/cellAssignment");

const oid = () => new mongoose.Types.ObjectId();

const fakePrisoner = (cellNumber) => ({
  _id: oid(),
  cellNumber,
  save: jest.fn().mockResolvedValue(undefined),
});

beforeEach(() => {
  Cell.updateMany.mockResolvedValue({ modifiedCount: 0 });
  Prisoner.exists.mockResolvedValue({ _id: "x" });
});

test("refuses a prisoner who has been deleted, before touching any cell", async () => {
  Prisoner.exists.mockResolvedValue(null);
  const prisoner = fakePrisoner();

  await expect(assignCell(prisoner, "A1")).rejects.toMatchObject({ status: 404 });
  expect(Cell.findOne).not.toHaveBeenCalled();
  expect(Cell.updateMany).not.toHaveBeenCalled();
  expect(prisoner.save).not.toHaveBeenCalled();
});

test("puts the prisoner in the cell, checking capacity in the same update", async () => {
  const prisoner = fakePrisoner();
  const cell = { _id: oid(), cellNo: "A1", capacity: 2, prisoners: [] };
  Cell.findOne.mockResolvedValue(cell);
  Cell.findOneAndUpdate.mockResolvedValue(cell);

  await assignCell(prisoner, "A1");

  expect(Cell.findOne).toHaveBeenCalledWith({ cellNo: "A1" });
  const [filter, update] = Cell.findOneAndUpdate.mock.calls[0];
  expect(filter._id).toBe(cell._id);
  expect(filter.$expr).toEqual({ $lt: [{ $size: "$prisoners" }, "$capacity"] });
  expect(update).toEqual({ $addToSet: { prisoners: prisoner._id } });
  expect(prisoner.cellNumber).toBe("A1");
  expect(prisoner.save).toHaveBeenCalled();
});

test("takes the prisoner out of every other cell", async () => {
  const prisoner = fakePrisoner("B2");
  const cell = { _id: oid(), cellNo: "A1", capacity: 2, prisoners: [] };
  Cell.findOne.mockResolvedValue(cell);
  Cell.findOneAndUpdate.mockResolvedValue(cell);

  await assignCell(prisoner, "A1");

  expect(Cell.updateMany).toHaveBeenCalledWith(
    { _id: { $ne: cell._id }, prisoners: prisoner._id },
    { $pull: { prisoners: prisoner._id } }
  );
});

test("does not add the prisoner again to the cell they are already in", async () => {
  const prisoner = fakePrisoner("A1");
  const cell = { _id: oid(), cellNo: "A1", capacity: 1, prisoners: [prisoner._id] };
  Cell.findOne.mockResolvedValue(cell);

  await assignCell(prisoner, "A1");

  expect(Cell.findOneAndUpdate).not.toHaveBeenCalled();
  expect(prisoner.cellNumber).toBe("A1");
  expect(prisoner.save).toHaveBeenCalled();
});

test("throws 404 for a cell that does not exist, and changes nothing", async () => {
  const prisoner = fakePrisoner("B2");
  Cell.findOne.mockResolvedValue(null);

  const error = await assignCell(prisoner, "Z9").catch((e) => e);

  expect(error).toBeInstanceOf(CellAssignmentError);
  expect(error.status).toBe(404);
  expect(error.message).toBe("Cell Z9 does not exist");
  expect(Cell.updateMany).not.toHaveBeenCalled();
  expect(prisoner.save).not.toHaveBeenCalled();
  expect(prisoner.cellNumber).toBe("B2");
});

test("throws 400 when the cell is full, and leaves the prisoner where they were", async () => {
  const prisoner = fakePrisoner("B2");
  Cell.findOne.mockResolvedValue({ _id: oid(), cellNo: "A1", capacity: 1, prisoners: [oid()] });
  Cell.findOneAndUpdate.mockResolvedValue(null); // the capacity check failed

  const error = await assignCell(prisoner, "A1").catch((e) => e);

  expect(error).toBeInstanceOf(CellAssignmentError);
  expect(error.status).toBe(400);
  expect(error.message).toBe("Cell A1 is full");
  expect(Cell.updateMany).not.toHaveBeenCalled();
  expect(prisoner.save).not.toHaveBeenCalled();
});

test.each([null, undefined, ""])("an empty cell number (%p) takes the prisoner out of every cell", async (empty) => {
  const prisoner = fakePrisoner("A1");

  await assignCell(prisoner, empty);

  expect(Cell.findOne).not.toHaveBeenCalled();
  expect(Cell.updateMany).toHaveBeenCalledWith({ prisoners: prisoner._id }, { $pull: { prisoners: prisoner._id } });
  expect(prisoner.cellNumber).toBeUndefined();
  expect(prisoner.save).toHaveBeenCalled();
});

test.each([[{ $ne: "x" }], [["A1"]], [7]])("a cell number of %p is refused before any query", async (cellNo) => {
  const prisoner = fakePrisoner("B2");

  const error = await assignCell(prisoner, cellNo).catch((e) => e);

  expect(error).toBeInstanceOf(CellAssignmentError);
  expect(error.status).toBe(400);
  expect(Cell.findOne).not.toHaveBeenCalled();
  expect(Cell.updateMany).not.toHaveBeenCalled();
  expect(prisoner.save).not.toHaveBeenCalled();
});
