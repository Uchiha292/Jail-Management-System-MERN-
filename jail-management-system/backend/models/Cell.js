const mongoose = require('mongoose');
const { softDelete } = require('../services/softDelete');
const { TEXT_LIMITS } = require('../services/validation');

const cellSchema = new mongoose.Schema({
  // Stored trimmed and in capital letters, so " a-1" and "A-1" are one cell.
  // Mongoose applies both to queries too: Cell.findOne({ cellNo: "a-1" }) finds A-1.
  cellNo: {
    type: String,
    maxlength: TEXT_LIMITS.cellNo,
    required: true,
    trim: true,
    uppercase: true,
  },
  capacity: {
    type: Number,
    required: true,
    min: 1,
    validate: { validator: Number.isInteger, message: "Capacity must be a whole number." },
  },
  prisoners: [
    {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Prisoner',
    },
  ],
});

// Deleted cells stay, hidden, until a warden restores them (services/softDelete.js)
cellSchema.plugin(softDelete);

// No two live cells share a number. A deleted cell keeps its number without
// blocking it: deletedAt is part of the key, and is null on every live cell.
cellSchema.index({ cellNo: 1, deletedAt: 1 }, { unique: true });

const Cell = mongoose.model('Cell', cellSchema);
module.exports = Cell;
