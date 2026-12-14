const mongoose = require("mongoose");

const visitorSchema = new mongoose.Schema(
  {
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
    contact: {
      type: String,
      required: true,
      unique: true, // Enforce uniqueness for the contact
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
    cnic: {
      type: String,
      required: true,
      unique: true, // Ensure CNIC is unique
    },
  },
  { timestamps: true }
);

// Never send password hashes to clients, whichever route returns this document.
visitorSchema.set("toJSON", {
  transform: (doc, ret) => {
    delete ret.password;
    delete ret.passwordResetHash;
    delete ret.passwordResetExpires;
    delete ret.sessionVersion;
    return ret;
  },
});

const Visitor = mongoose.model("Visitor", visitorSchema);

module.exports = Visitor;
