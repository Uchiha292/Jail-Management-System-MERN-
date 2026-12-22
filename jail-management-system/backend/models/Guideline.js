const mongoose = require("mongoose");
const { softDelete } = require("../services/softDelete");
const { TEXT_LIMITS } = require("../services/validation");

const guidelineSchema = new mongoose.Schema({
  title: {
    type: String,
    maxlength: TEXT_LIMITS.title,
    required: true
  },
  description: {
    type: String,
    maxlength: TEXT_LIMITS.description,
    required: true
  }
});

// Deleted guidelines stay, hidden, until a warden restores them (services/softDelete.js)
guidelineSchema.plugin(softDelete);

module.exports = mongoose.model("Guideline", guidelineSchema);
