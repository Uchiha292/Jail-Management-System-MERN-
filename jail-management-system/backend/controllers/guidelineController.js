const Guideline = require("../models/Guideline");

const createGuideline = async (req, res) => {
  try {
    const { title, description } = req.body;

    const newGuideline = new Guideline({ title, description });
    await newGuideline.save();

    res.status(201).json({ message: "Guideline created successfully." });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "An error occurred while adding the guideline." });
  }
};

const getAllGuidelines = async (req, res) => {
  try {
    const guidelines = await Guideline.find();
    res.status(200).json(guidelines);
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
    console.error(error);
    res.status(500).json({ message: "An error occurred while fetching the guideline.", error: error.message });
  }
};

const updateGuideline = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, description } = req.body;

    const updatedGuideline = await Guideline.findByIdAndUpdate(
      id,
      { title, description },
      { new: true }
    );

    if (!updatedGuideline) {
      return res.status(404).json({ message: "Guideline not found." });
    }

    res.status(200).json({ message: "Guideline updated successfully!", guideline: updatedGuideline });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "An error occurred while updating the guideline.", error: error.message });
  }
};

const deleteGuideline = async (req, res) => {
  try {
    const { id } = req.params;

    const deletedGuideline = await Guideline.findByIdAndDelete(id);

    if (!deletedGuideline) {
      return res.status(404).json({ message: "Guideline not found." });
    }

    res.status(200).json({ message: "Guideline deleted successfully." });
  } catch (error) {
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
