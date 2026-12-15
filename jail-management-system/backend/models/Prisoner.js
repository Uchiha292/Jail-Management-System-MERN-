const mongoose = require("mongoose");

const prisonerSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
  },
  age: {
    type: Number,
    required: true,
    min: 0, // no upper limit
    validate: { validator: Number.isInteger, message: "Age must be a whole number." },
  },
  crime: {
    type: String,
    required: true,
  },
  sentenceDuration: {
    type: String, // Example: "10 years"
    required: true,
  },
  // Copy of the cellNo of the cell whose `prisoners` list holds this prisoner;
  // empty when they are in no cell. Only services/cellAssignment.js sets it.
  cellNumber: {
    type: String,
  },
});

module.exports = mongoose.model("Prisoner", prisonerSchema);
