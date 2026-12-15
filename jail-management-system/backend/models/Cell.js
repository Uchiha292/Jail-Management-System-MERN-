const mongoose = require('mongoose');

const cellSchema = new mongoose.Schema({
  // Stored trimmed and in capital letters, so " a-1" and "A-1" are one cell.
  // Mongoose applies both to queries too: Cell.findOne({ cellNo: "a-1" }) finds A-1.
  cellNo: {
    type: String,
    required: true,
    unique: true,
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

const Cell = mongoose.model('Cell', cellSchema);
module.exports = Cell;
