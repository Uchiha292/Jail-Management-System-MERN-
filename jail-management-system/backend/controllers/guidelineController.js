const Guideline = require("../models/Guideline");
const { inTransaction } = require("../services/transaction");
const { logDeletion } = require("../services/auditLog");
const { findPage, pagingOr400 } = require("../services/pagination");
const { serverError, inputProblem, isInputError } = require("../services/serverError");
const { readText, TEXT_LIMITS } = require("../services/validation");

const MISSING = "A guideline needs a title and a description.";

// Title and description, as text and trimmed: { title, description }, or
// { problem }. A blank one counts as missing.
const readGuideline = (body) => {
  const title = readText(body.title, { label: "The title", max: TEXT_LIMITS.title });
  const description = readText(body.description, { label: "The description", max: TEXT_LIMITS.description });
  if (title.value === undefined || description.value === undefined) {
    const blank = (field) => field.problem?.endsWith("is required.");
    if (blank(title) || blank(description)) return { problem: MISSING };
  }
  const problem = title.problem || description.problem;
  return problem ? { problem } : { title: title.value, description: description.value };
};

const createGuideline = async (req, res) => {
  try {
    const { title, description, problem } = readGuideline(req.body);
    if (problem) return res.status(400).json({ message: problem });

    const newGuideline = new Guideline({ title, description });
    await newGuideline.save();

    res.status(201).json({ message: "Guideline created successfully.", guideline: newGuideline });
  } catch (error) {
    if (isInputError(error)) return res.status(400).json({ message: inputProblem(error) });
    serverError(res, error, "An error occurred while adding the guideline.");
  }
};

// GET /api/guidelines?page&limit: oldest first, the order they were written in.
const getAllGuidelines = async (req, res) => {
  const paging = pagingOr400(req, res);
  if (!paging) return;
  try {
    res.status(200).json(await findPage(Guideline, {}, paging, (query) => query.sort({ _id: 1 })));
  } catch (error) {
    serverError(res, error, "An error occurred while fetching the guidelines.");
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
    if (isInputError(error)) return res.status(400).json({ message: "Invalid guideline ID." });
    serverError(res, error, "An error occurred while fetching the guideline.");
  }
};

const updateGuideline = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, description, problem } = readGuideline(req.body);
    if (problem) return res.status(400).json({ message: problem });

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
    if (isInputError(error)) return res.status(400).json({ message: error.name === "CastError" ? "Invalid guideline ID." : inputProblem(error) });
    serverError(res, error, "An error occurred while updating the guideline.");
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
    if (isInputError(error)) return res.status(400).json({ message: "Invalid guideline ID." });
    serverError(res, error, "An error occurred while deleting the guideline.");
  }
};

module.exports = {
  createGuideline,
  getAllGuidelines,
  getGuidelineById,
  updateGuideline,
  deleteGuideline,
};
