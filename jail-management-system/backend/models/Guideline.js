const mongoose = require("mongoose");
const { softDelete } = require("../services/softDelete");

const guidelineSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true
  },
  description: {
    type: String,
    required: true
  }
});

// Deleted guidelines stay, hidden, until a warden restores them (services/softDelete.js)
guidelineSchema.plugin(softDelete);

module.exports = mongoose.model("Guideline", guidelineSchema);
