const mongoose = require("mongoose");
const { TEXT_LIMITS } = require("../services/validation");

const visitorSchema = new mongoose.Schema(
  {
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
    contact: {
      type: String,
      required: true,
      unique: true, // Enforce uniqueness for the contact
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
    cnic: {
      type: String,
      required: true,
      unique: true, // Ensure CNIC is unique
    },
    // Whether the visitor has shown the email is theirs, by opening the link
    // sent when they signed up (or by signing up with Google). An account
    // whose email is not confirmed cannot log in, so nobody can sign up with
    // someone else's address and use it. Accounts from before this existed
    // count as confirmed: the default fills in the missing field.
    emailVerified: { type: Boolean, default: true },
    // The SHA-256 hash of the emailed confirmation token, and when the link
    // stops working. An unconfirmed account past that time can be replaced by
    // a new sign-up (controllers/visitorController.js). Never returned by
    // queries unless asked for.
    emailVerifyHash: { type: String, select: false },
    emailVerifyExpires: { type: Date, select: false },
  },
  { timestamps: true }
);

// Never send password hashes to clients, whichever route returns this document.
visitorSchema.set("toJSON", {
  transform: (doc, ret) => {
    delete ret.password;
    delete ret.passwordResets;
    delete ret.passwordResetHash;
    delete ret.passwordResetExpires;
    delete ret.sessionVersion;
    delete ret.emailVerifyHash;
    delete ret.emailVerifyExpires;
    return ret;
  },
});

const Visitor = mongoose.model("Visitor", visitorSchema);

module.exports = Visitor;
