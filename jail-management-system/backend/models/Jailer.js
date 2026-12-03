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
  isActive: {
    type: Boolean,
    default: true, // Active by default
  },
});

// Never send password hashes to clients, whichever route returns this document.
jailerSchema.set("toJSON", {
  transform: (doc, ret) => {
    delete ret.password;
    return ret;
  },
});

const Jailer = mongoose.model('Jailer', jailerSchema);
module.exports = Jailer;