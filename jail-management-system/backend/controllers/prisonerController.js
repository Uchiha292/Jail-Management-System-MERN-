const mongoose = require("mongoose");
const Prisoner = require("../models/Prisoner");
const Cell = require("../models/Cell");
const VisitationRequest = require("../models/VisitationRequest");
const Transfer = require("../models/Transfer");
const { assignCell, CellAssignmentError } = require("../services/cellAssignment");

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

// Add a new prisoner, optionally placing them in a cell
const addPrisoner = async (req, res) => {
  const { name, age, crime, sentenceDuration, cellNumber } = req.body;

  if (!name || age === undefined || age === "" || !crime || !sentenceDuration) {
    return res.status(400).json({
      message: "These fields are required: name, age, crime and sentenceDuration.",
    });
  }

  try {
    // Check the cell before saving, so a bad cell number doesn't leave a
    // prisoner behind. assignCell re-checks when it actually adds them.
    if (cellNumber) {
      const cell = await Cell.findOne({ cellNo: cellNumber });
      if (!cell) {
        return res.status(404).json({ message: `Cell ${cellNumber} does not exist` });
      }
      if (cell.prisoners.length >= cell.capacity) {
        return res.status(400).json({ message: `Cell ${cellNumber} is full` });
      }
    }

    const newPrisoner = new Prisoner({ name, age, crime, sentenceDuration });
    await newPrisoner.save();

    try {
      await assignCell(newPrisoner, cellNumber);
    } catch (error) {
      await Prisoner.findByIdAndDelete(newPrisoner._id); // the cell filled up meanwhile
      throw error;
    }

    res.status(201).json({
      message: "Prisoner added successfully!",
      prisoner: newPrisoner,
    });
  } catch (error) {
    if (error instanceof CellAssignmentError) {
      return res.status(error.status).json({ message: error.message });
    }
    if (error.name === "ValidationError") {
      return res.status(400).json({ message: error.message });
    }
    res.status(500).json({
      message: "An error occurred while adding the prisoner.",
      error: error.message,
    });
  }
};

const getAllPrisoners = async (req, res) => {
  try {
    const prisoners = await Prisoner.find();
    res.status(200).json(prisoners);
  } catch (error) {
    res.status(500).json({
      message: "An error occurred while fetching prisoners.",
      error: error.message,
    });
  }
};

// Find a prisoner to visit. Visitors must not be able to browse the prisoner
// list, so this answers only an exact match: the full name (any letter case,
// extra spaces ignored) or the prisoner ID. It returns just the ID and name,
// up to 10 prisoners, since two prisoners can share a name.
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const lookupPrisoners = async (req, res) => {
  const query = String(req.query.q ?? "").trim().replace(/\s+/g, " ");

  if (query.length < 2) {
    return res.status(400).json({ message: "Enter the prisoner's full name or ID." });
  }

  try {
    const byName = { name: { $regex: `^\\s*${escapeRegExp(query).replace(/ /g, "\\s+")}\\s*$`, $options: "i" } };
    const filter = isValidObjectId(query) ? { $or: [byName, { _id: query }] } : byName;
    const prisoners = await Prisoner.find(filter).select("_id name").limit(10);
    res.status(200).json(prisoners);
  } catch (error) {
    res.status(500).json({ message: "An error occurred while looking up the prisoner." });
  }
};

const getPrisonerById = async (req, res) => {
  const { id } = req.params;

  if (!isValidObjectId(id)) {
    return res.status(400).json({ message: "Invalid prisoner ID format." });
  }

  try {
    const prisoner = await Prisoner.findById(id);

    if (!prisoner) {
      return res.status(404).json({ message: "Prisoner not found." });
    }

    res.status(200).json(prisoner);
  } catch (error) {
    res.status(500).json({
      message: "An error occurred while fetching the prisoner.",
      error: error.message,
    });
  }
};

const updatePrisoner = async (req, res) => {
  const { id } = req.params;
  const { name, age, crime, sentenceDuration, cellNumber } = req.body;

  if (!isValidObjectId(id)) {
    return res.status(400).json({ message: "Invalid prisoner ID format." });
  }

  try {
    const prisoner = await Prisoner.findById(id);
    if (!prisoner) {
      return res.status(404).json({ message: "Prisoner not found." });
    }

    // All or nothing: check the new details before anything is saved, so a
    // bad age cannot leave the prisoner moved to a new cell with old details.
    for (const [field, value] of Object.entries({ name, age, crime, sentenceDuration })) {
      if (value !== undefined) prisoner.set(field, value);
    }
    await prisoner.validate();

    // Then move cells: if the new cell is full, nothing has changed yet.
    // assignCell saves the new details along with the cell; cellNumber is
    // never written directly, assignCell keeps it matching.
    const updatedPrisoner = cellNumber !== undefined ? await assignCell(prisoner, cellNumber) : await prisoner.save();

    res.status(200).json({
      message: "Prisoner updated successfully!",
      prisoner: updatedPrisoner,
    });
  } catch (error) {
    if (error instanceof CellAssignmentError) {
      return res.status(error.status).json({ message: error.message });
    }
    if (error.name === "ValidationError" || error.name === "CastError") {
      return res.status(400).json({ message: error.message });
    }
    res.status(500).json({
      message: "An error occurred while updating the prisoner.",
      error: error.message,
    });
  }
};

const deletePrisoner = async (req, res) => {
  const { id } = req.params;

  if (!isValidObjectId(id)) {
    return res.status(400).json({ message: "Invalid prisoner ID format." });
  }

  try {
    const deletedPrisoner = await Prisoner.findByIdAndDelete(id);

    if (!deletedPrisoner) {
      return res.status(404).json({ message: "Prisoner not found." });
    }

    // Free their place in any cell, otherwise the cell keeps counting them
    // against its capacity. Transfers, incidents and visits are kept as
    // history, but nothing about them can still be waiting: their pending
    // visit requests are denied and their pending transfer is rejected.
    await Promise.all([
      Cell.updateMany({ prisoners: deletedPrisoner._id }, { $pull: { prisoners: deletedPrisoner._id } }),
      VisitationRequest.updateMany({ prisonerId: deletedPrisoner._id, status: "Pending" }, { status: "Denied" }),
      Transfer.updateMany(
        { prisoner: deletedPrisoner._id, status: "Pending" },
        { status: "Rejected", decisionDate: new Date() }
      ),
    ]);

    res.status(200).json({
      message: "Prisoner deleted successfully!",
      prisoner: deletedPrisoner,
    });
  } catch (error) {
    res.status(500).json({
      message: "An error occurred while deleting the prisoner.",
      error: error.message,
    });
  }
};

module.exports = {
  addPrisoner,
  getAllPrisoners,
  lookupPrisoners,
  getPrisonerById,
  updatePrisoner,
  deletePrisoner,
};
