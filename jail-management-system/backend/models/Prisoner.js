const mongoose = require("mongoose");
const { softDelete } = require("../services/softDelete");
const { parseSentence, formatSentence, addMonths } = require("../services/sentence");
const { TEXT_LIMITS } = require("../services/validation");

// Midnight UTC of the day `date` falls on: admission and release are calendar days.
const startOfDay = (date) => {
  const day = new Date(date);
  day.setUTCHours(0, 0, 0, 0);
  return day;
};

const prisonerSchema = new mongoose.Schema({
  name: {
    type: String,
    maxlength: TEXT_LIMITS.name,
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
    maxlength: TEXT_LIMITS.crime,
    required: true,
  },
  // The sentence, as a number of months, or as a life sentence (no months).
  sentenceMonths: {
    type: Number,
    min: [1, "A sentence must be at least 1 month."],
    validate: { validator: Number.isInteger, message: "The sentence must be a whole number of months." },
  },
  lifeSentence: {
    type: Boolean,
    default: false,
  },
  // The sentence as text ("2 years 6 months", "Life"), written from the two
  // fields above on every save; kept for the screens that show it.
  sentenceDuration: {
    type: String,
    required: true,
  },
  // The day the prisoner was admitted. Records from before this field existed
  // take the day they were created.
  admittedOn: {
    type: Date,
    required: true,
    default() {
      return startOfDay(this._id?.getTimestamp?.() ?? new Date());
    },
  },
  // Admission day plus the sentence; empty for a life sentence. Written on
  // every save, so the list can sort and filter by it.
  releaseDate: {
    type: Date,
  },
  // Copy of the cellNo of the cell whose `prisoners` list holds this prisoner;
  // empty when they are in no cell. Only services/cellAssignment.js sets it.
  cellNumber: {
    type: String,
  },
});

prisonerSchema.pre("validate", function () {
  // Records saved with only the text (older ones, the seed data): read it.
  if (!this.lifeSentence && this.sentenceMonths == null && this.sentenceDuration) {
    const parsed = parseSentence(this.sentenceDuration);
    if (parsed?.life) this.lifeSentence = true;
    else if (parsed) this.sentenceMonths = parsed.months;
  }
  if (this.lifeSentence) this.sentenceMonths = undefined;

  const known = this.lifeSentence || this.sentenceMonths != null;
  if (known && Number.isInteger(this.sentenceMonths ?? 0)) {
    this.sentenceDuration = formatSentence({ life: this.lifeSentence, months: this.sentenceMonths });
  }
  if (this.admittedOn) this.admittedOn = startOfDay(this.admittedOn);
  this.releaseDate =
    !this.lifeSentence && Number.isInteger(this.sentenceMonths) && this.sentenceMonths > 0 && this.admittedOn
      ? addMonths(this.admittedOn, this.sentenceMonths)
      : undefined;
});

// Deleted prisoners stay, hidden, until a warden restores them (services/softDelete.js)
prisonerSchema.plugin(softDelete);

module.exports = mongoose.model("Prisoner", prisonerSchema);
module.exports.startOfDay = startOfDay;
