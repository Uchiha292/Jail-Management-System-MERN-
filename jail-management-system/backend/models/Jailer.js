const mongoose = require('mongoose');
const { TEXT_LIMITS } = require('../services/validation');

const jailerSchema = new mongoose.Schema({
  name: {
    type: String,
    maxlength: TEXT_LIMITS.name,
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
  // Password reset (controllers/authController.js): each link still waiting
  // to be used, as the SHA-256 hash of its token and when it stops working.
  // Asking again adds a link rather than replacing the last one, so nobody
  // can cancel someone's reset by asking for one in their name. Never returned
  // by queries unless asked for with .select("+passwordResets").
  passwordResets: {
    type: [{ _id: false, hash: String, expires: Date }],
    select: false,
    default: undefined,
  },
  // Goes up by one whenever the password changes. Login tokens carry the
  // number they were issued with (middleware/authMiddleware.js), so a change
  // ends every session that started before it.
  sessionVersion: { type: Number, default: 0 },
  isActive: {
    type: Boolean,
    default: true, // Active by default
  },
});

// Never send password hashes to clients, whichever route returns this document.
jailerSchema.set("toJSON", {
  transform: (doc, ret) => {
    delete ret.password;
    delete ret.passwordResets;
    delete ret.passwordResetHash;
    delete ret.passwordResetExpires;
    delete ret.sessionVersion;
    return ret;
  },
});

const Jailer = mongoose.model('Jailer', jailerSchema);
module.exports = Jailer;