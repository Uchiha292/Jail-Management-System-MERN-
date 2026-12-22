const mongoose = require("mongoose");
const { softDelete } = require("../services/softDelete");
const { TEXT_LIMITS } = require("../services/validation");

const incidentSchema = new mongoose.Schema({
  prisoner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Prisoner",
    required: true,
  },
  description: {
    type: String,
    maxlength: TEXT_LIMITS.description,
    required: true,
  },
  date: {
    type: Date,
    default: Date.now,
  },
  severity: {
    type: String,
    enum: ["Low", "Medium", "High"],
    required: true,
  },
  // Who reported it: only they may edit or delete it. Incidents reported
  // before this was recorded have none; a warden may change those.
  reportedBy: {
    type: mongoose.Schema.Types.ObjectId,
    refPath: "reporterModel",
  },
  reporterModel: {
    type: String,
    enum: ["Jailer", "Warden"],
  },
});

// Deleted incidents stay, hidden, until a warden restores them (services/softDelete.js)
incidentSchema.plugin(softDelete);

module.exports = mongoose.model("Incident", incidentSchema);