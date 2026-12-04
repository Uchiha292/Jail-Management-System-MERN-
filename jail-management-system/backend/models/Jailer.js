const mongoose = require('mongoose');

const jailerSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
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
  isActive: {
    type: Boolean,
    default: true, // Active by default
  },
});

// Never send password hashes to clients, whichever route returns this document.
jailerSchema.set("toJSON", {
  transform: (doc, ret) => {
    delete ret.password;
    delete ret.passwordResetHash;
    delete ret.passwordResetExpires;
    return ret;
  },
});

const Jailer = mongoose.model('Jailer', jailerSchema);
module.exports = Jailer;