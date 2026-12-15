// backend/models/Warden.js
const mongoose = require('mongoose');

const FIRST_WARDEN_SLOT = 'first-warden';

const wardenSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true, // not unique: two wardens may share a name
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
  // Password reset (controllers/authController.js): the SHA-256 hash of the
  // emailed token, and when it stops working. Never returned by queries
  // unless asked for with .select("+passwordResetHash").
  passwordResetHash: { type: String, select: false },
  passwordResetExpires: { type: Date, select: false },
  // Goes up by one whenever the password changes. Login tokens carry the
  // number they were issued with (middleware/authMiddleware.js), so a change
  // ends every session that started before it.
  sessionVersion: { type: Number, default: 0 },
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
    delete ret.passwordResetHash;
    delete ret.passwordResetExpires;
    delete ret.sessionVersion;
    delete ret.setupSlot;
    return ret;
  },
});

const Warden = mongoose.model('Warden', wardenSchema);
module.exports = Warden;
module.exports.FIRST_WARDEN_SLOT = FIRST_WARDEN_SLOT;