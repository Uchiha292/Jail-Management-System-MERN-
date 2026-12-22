const Guideline = require("../models/Guideline");
const { inTransaction } = require("../services/transaction");
const { logDeletion } = require("../services/auditLog");
const { findPage, pagingOr400 } = require("../services/pagination");

// A missing title or description, or an ID that is not an ID, is the
// caller's mistake (400), not a server error.
const isBadInput = (error) => error.name === "ValidationError" || error.name === "CastError";

// Title and description, trimmed; a blank one counts as missing.
const readGuideline = (body) => ({
  title: typeof body.title === "string" ? body.title.trim() : body.title,
  description: typeof body.description === "string" ? body.description.trim() : body.description,
});

const createGuideline = async (req, res) => {
  try {
    const { title, description } = readGuideline(req.body);
    if (!title || !description) {
      return res.status(400).json({ message: "A guideline needs a title and a description." });
    }

    const newGuideline = new Guideline({ title, description });
    await newGuideline.save();

    res.status(201).json({ message: "Guideline created successfully.", guideline: newGuideline });
  } catch (error) {
    if (isBadInput(error)) return res.status(400).json({ message: error.message });
    console.error(error);
    res.status(500).json({ message: "An error occurred while adding the guideline." });
  }
};

// GET /api/guidelines?page&limit: oldest first, the order they were written in.
const getAllGuidelines = async (req, res) => {
  const paging = pagingOr400(req, res);
  if (!paging) return;
  try {
    res.status(200).json(await findPage(Guideline, {}, paging, (query) => query.sort({ _id: 1 })));
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "An error occurred while fetching the guidelines." });
  }
};

const getGuidelineById = async (req, res) => {
  try {
    const { id } = req.params;

    const guideline = await Guideline.findById(id);

    if (!guideline) {
      return res.status(404).json({ message: "Guideline not found." });
    }

    res.status(200).json(guideline);
  } catch (error) {
    if (isBadInput(error)) return res.status(400).json({ message: "Invalid guideline ID." });
    console.error(error);
    res.status(500).json({ message: "An error occurred while fetching the guideline.", error: error.message });
  }
};

const updateGuideline = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, description } = readGuideline(req.body);
    if (!title || !description) {
      return res.status(400).json({ message: "A guideline needs a title and a description." });
    }

    const updatedGuideline = await Guideline.findByIdAndUpdate(
      id,
      { title, description },
      { new: true, runValidators: true }
    );

    if (!updatedGuideline) {
      return res.status(404).json({ message: "Guideline not found." });
    }

    res.status(200).json({ message: "Guideline updated successfully!", guideline: updatedGuideline });
  } catch (error) {
    if (isBadInput(error)) return res.status(400).json({ message: error.name === "CastError" ? "Invalid guideline ID." : error.message });
    console.error(error);
    res.status(500).json({ message: "An error occurred while updating the guideline.", error: error.message });
  }
};

const deleteGuideline = async (req, res) => {
  try {
    const { id } = req.params;

    const deletedGuideline = await inTransaction(async () => {
      const guideline = await Guideline.findOneAndUpdate({ _id: id }, { deletedAt: new Date() }, { returnDocument: "after" });
      if (guideline) await logDeletion(req, "Guideline", guideline, guideline.title);
      return guideline;
    });

    if (!deletedGuideline) {
      return res.status(404).json({ message: "Guideline not found." });
    }

    res.status(200).json({ message: "Guideline deleted successfully." });
  } catch (error) {
    if (isBadInput(error)) return res.status(400).json({ message: "Invalid guideline ID." });
    console.error(error);
    res.status(500).json({ message: "An error occurred while deleting the guideline.", error: error.message });
  }
};

module.exports = {
  createGuideline,
  getAllGuidelines,
  getGuidelineById,
  updateGuideline,
  deleteGuideline,
};
