const Prisoner = require("../models/Prisoner");
const Cell=require("../models/Cell");

const getAllCells = async (req, res) => {
  try {
    const AllCells = await Cell.find().populate("prisoners");
    res.status(200).json(AllCells);
  } catch (error) {
    res.status(500).json({ message: "Error retrieving cells", error });
  }
};

const AddCells = async (req, res) => {
  const { cellNo, capacity } = req.body;

  if (!cellNo || !capacity) {
    return res.status(400).json({ message: "cellNo and capacity are required" });
  }

  try {
    // Cells start empty; prisoners are added with PUT /add-prisoner.
    const cellAdded = new Cell({ cellNo, capacity, prisoners: [] });
    await cellAdded.save();
    res.status(201).json(cellAdded);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ message: `Cell ${cellNo} already exists` });
    }
    if (error.name === "ValidationError") {
      return res.status(400).json({ message: error.message });
    }
    res.status(500).json({ message: "Error creating cell", error });
  }
};

const AddPrisonerToCell= async (req, res) => {
  try {
    const {cellID,PrisonerID} =req.body;

    const GivenCell = await Cell.findById(cellID);
    if (!GivenCell) {
      return res.status(404).json({ message: "Cell not found" });
    }

    if (GivenCell.prisoners.length >= GivenCell.capacity) {
        return res.status(400).json({ message: "Cell has reached MAX capacity",GivenCell });
      }

    const GivenPrisoner = await Prisoner.findById(PrisonerID);
    if (!GivenPrisoner) {
        return res.status(404).json({ message: "Prisoner not found" });
      }

      if (GivenCell.prisoners.some((id) => id.equals(GivenPrisoner._id))) {
        return res.status(400).json({ message: "Prisoner is already in this cell" });
      }

      GivenCell.prisoners.push(GivenPrisoner._id);
      await GivenCell.save();
      await GivenCell.populate("prisoners"); // frontend renders names from this response

    res.status(200).json({message: "Prisoner Sucessfully added to cell", GivenCell });
  } catch (error) {
    res.status(500).json({ message: "Error updating cell", error });
  }
};

const deleteCell = async (req, res) => {
  try {
    const deletedCell = await Cell.findByIdAndDelete(req.params.id);

    if (!deletedCell) {
      return res.status(404).json({ message: "Cell not found" });
    }

    res.status(200).json({ message: "Cell deleted successfully" });
  } catch (error) {
    res.status(500).json({ message: "Error deleting cell", error });
  }
};

const RemovePrisonerFromCell= async (req, res) => {
    try {
      const {cellID,PrisonerID} =req.body;
  
      const GivenCell = await Cell.findById(cellID);
      if (!GivenCell) {
        return res.status(404).json({ message: "Cell not found" });
      }

      const GivenPrisoner = await Prisoner.findById(PrisonerID);
      if (!GivenPrisoner) {
          return res.status(404).json({ message: "Prisoner not found in database" });
        }

        const checkPrisoner = GivenCell.prisoners.findIndex((id) => id.equals(GivenPrisoner._id));
        if (checkPrisoner === -1) {
          return res.status(400).json({ message: "Prisoner does not belong to the cell" });
        }

        GivenCell.prisoners.splice(checkPrisoner, 1);
        await GivenCell.save();
        await GivenCell.populate("prisoners"); // frontend renders names from this response
  
      res.status(200).json({message: "Prisoner Sucessfully removed from cell", GivenCell });
    } catch (error) {
      res.status(500).json({ message: "Error removing prisoner from cell", error });
    }
  };
  

module.exports={
getAllCells,
AddCells,
AddPrisonerToCell,
deleteCell,
RemovePrisonerFromCell,
};
