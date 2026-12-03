// backend/models/Warden.js
const mongoose = require('mongoose');

const FIRST_WARDEN_SLOT = 'first-warden';

const wardenSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    unique: true,
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true, // so A@x.com and a@x.com are one account
    trim: true,
  },
  password: {
    type: String,
    required: true,
  },
  // Set only on the warden created by first-time setup (no login, no wardens
  // yet). Unique, so if two setup requests race, the database accepts one.
  setupSlot: {
    type: String,
    enum: [FIRST_WARDEN_SLOT],
    unique: true,
    sparse: true,
  },
}, { timestamps: true });

// Never send password hashes to clients, whichever route returns this document.
wardenSchema.set("toJSON", {
  transform: (doc, ret) => {
    delete ret.password;
    delete ret.setupSlot;
    return ret;
  },
});

const Warden = mongoose.model('Warden', wardenSchema);
module.exports = Warden;
module.exports.FIRST_WARDEN_SLOT = FIRST_WARDEN_SLOT;