// Formats the server checks for what people type into sign-up and account
// forms. Each read* function returns { value } with the value as it should be
// stored, or { problem } with a message to show.
const mongoose = require("mongoose");

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

// Something@something.tld, no spaces. Deliberately loose: the reset email is
// the real check that an address works.
const readEmail = (email) => {
  const value = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return { problem: "Enter a valid email address." };
  return { value };
};

// Pakistani CNIC: 13 digits, stored as 12345-1234567-1. Dashes and spaces
// are optional when typed.
const readCnic = (cnic) => {
  const digits = typeof cnic === "string" ? cnic.replace(/[\s-]/g, "") : "";
  if (!/^\d{13}$/.test(digits)) return { problem: "Enter the CNIC as 13 digits, e.g. 35202-1234567-1." };
  return { value: `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits.slice(12)}` };
};

// Pakistani mobile number: 03XXXXXXXXX or +923XXXXXXXXX, stored as
// 03XXXXXXXXX. Spaces and dashes are optional when typed.
const readContact = (contact) => {
  const compact = typeof contact === "string" ? contact.replace(/[\s-]/g, "") : "";
  const match = /^(?:\+92|0092|0)(3\d{9})$/.exec(compact);
  if (!match) return { problem: "Enter a mobile number such as 0300-1234567." };
  return { value: `0${match[1]}` };
};

module.exports = { isValidObjectId, readEmail, readCnic, readContact };
