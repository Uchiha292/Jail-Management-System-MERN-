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
    return ret;
  },
});

const Visitor = mongoose.model("Visitor", visitorSchema);

module.exports = Visitor;
