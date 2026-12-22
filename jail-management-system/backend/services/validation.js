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

// A calendar day, as the date pickers send it: "YYYY-MM-DD", optionally with
// a UTC time after it ("2027-01-05T15:30:00Z", from toISOString()), which
// counts as that day. Returns midnight UTC of the day, or null. Nothing else
// is read: new Date() would also take 0, "01/05/2027" (read in the server's
// time zone, so the day saved would depend on where the server runs) or
// "2027-01-05T00:30:00+05:00" (the 4th in UTC).
const DAY_FORMAT = /^(\d{4})-(\d{2})-(\d{2})(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?Z)?$/;
const readDay = (value) => {
  const match = typeof value === "string" ? DAY_FORMAT.exec(value.trim()) : null;
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  // Date.UTC rolls 2027-02-30 over into March: refuse days that don't exist
  if (year < 1900 || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date;
};

// Free text a person types (a name, a description): it must be text, and it
// is stored trimmed. Returns { value } (undefined when absent and not
// required), or { problem }. `label` starts the message: "The name".
const readText = (value, { label, max, required = true }) => {
  if (value === undefined || value === null || (typeof value === "string" && value.trim() === "")) {
    return required ? { problem: `${label} is required.` } : { value: undefined };
  }
  if (typeof value !== "string") return { problem: `${label} must be text.` };
  const text = value.trim();
  if (text.length > max) return { problem: `${label} can be at most ${max} characters long.` };
  return { value: text };
};

// For updates: a field left out stays as it is (value undefined), but one
// that is sent must be filled in.
const readTextIfSent = (value, options) => (value === undefined ? { value: undefined } : readText(value, options));

// The longest text each kind of field takes, here and in the schemas.
const TEXT_LIMITS = {
  name: 100,
  crime: 200,
  title: 200,
  description: 5000,
  facility: 120,
  cellNo: 20,
};

module.exports = { isValidObjectId, readEmail, readCnic, readContact, readDay, readText, readTextIfSent, TEXT_LIMITS };
