const bcrypt = require('bcryptjs');
const Jailer = require("../models/Jailer");
const { inTransaction } = require("../services/transaction");
const { logAction } = require("../services/auditLog");
const { passwordProblem } = require("../services/passwordRules");
const { readEmail, isValidObjectId, readText, TEXT_LIMITS } = require("../services/validation");
const { findPage, pagingOr400 } = require("../services/pagination");
const { serverError } = require("../services/serverError");

const EMAIL_TAKEN = "Email already registered";
const BAD_ID = "Invalid jailer ID format.";

const addJailer = async (req, res) => {
  const { name, password } = req.body;

  if (!name || !req.body.email || !password) {
    return res.status(400).json({ message: "All fields are required" });
  }

  const email = readEmail(req.body.email);
  if (email.problem) return res.status(400).json({ message: email.problem });
  const checkedName = readText(name, { label: "The name", max: TEXT_LIMITS.name });
  if (checkedName.problem) return res.status(400).json({ message: checkedName.problem });

  const weak = passwordProblem(password, { email: email.value });
  if (weak) return res.status(400).json({ message: weak });

  try {
    // Only other jailers count: the same email may also have a warden or
    // visitor account (login then asks which one to use).
    if (await Jailer.exists({ email: email.value })) {
      return res.status(400).json({ message: EMAIL_TAKEN });
    }

    // Hash the password before saving
    const hashedPassword = await bcrypt.hash(password, 10); // 10 is the salt rounds

    const newJailer = new Jailer({ name: checkedName.value, email: email.value, password: hashedPassword }); // Use hashed password
    await newJailer.save();
    res.status(201).json({ message: "Jailer added successfully", jailer: newJailer });
  } catch (error) {
    if (error.code === 11000) return res.status(400).json({ message: EMAIL_TAKEN });
    console.error("Error adding jailer:", error); // Log the actual error for debugging
    serverError(res, error, "Server error");
  }
};


// Updating jailer
const updateJailer = async (req, res) => {
  const { id } = req.params;
  const { name, password } = req.body;

  if (!isValidObjectId(id)) return res.status(400).json({ message: BAD_ID });

  // Only change the fields that were sent, and never store a plain-text password
  const updates = {};
  if (name) {
    const checkedName = readText(name, { label: "The name", max: TEXT_LIMITS.name });
    if (checkedName.problem) return res.status(400).json({ message: checkedName.problem });
    updates.name = checkedName.value;
  }
  if (req.body.email) {
    const email = readEmail(req.body.email);
    if (email.problem) return res.status(400).json({ message: email.problem });
    updates.email = email.value;
  }

  // A blank password keeps the current one; a new one must follow the rules.
  if (password) {
    const weak = passwordProblem(password, { email: updates.email });
    if (weak) return res.status(400).json({ message: weak });
  }

  try {
    if (password) updates.password = await bcrypt.hash(password, 10);

    // A new password also logs the jailer out everywhere (see sessionVersion).
    const change = { $set: updates, ...(password ? { $inc: { sessionVersion: 1 } } : {}) };
    const updatedJailer = await Jailer.findByIdAndUpdate(id, change, { new: true, runValidators: true });
    if (!updatedJailer) {
      return res.status(404).json({ message: "Jailer not found" });
    }
    res.status(200).json({ message: "Jailer updated successfully", jailer: updatedJailer });
  } catch (error) {
    if (error.code === 11000) return res.status(400).json({ message: EMAIL_TAKEN });
    serverError(res, error, "Server error");
  }
};

// Deactivates or reactivates a jailer. Deactivating also ends every session
// they have open (sessionVersion), so reactivating them later does not bring
// old logins back: they log in again.
const setActive = (isActive) => async (req, res) => {
  const { id } = req.params;
  if (!isValidObjectId(id)) return res.status(400).json({ message: BAD_ID });

  try {
    const change = { $set: { isActive }, ...(isActive ? {} : { $inc: { sessionVersion: 1 } }) };
    // Changes only a jailer whose status differs, so two clicks cannot both count.
    // (A jailer saved without the field counts as active, as the schema's default says.)
    const currently = isActive ? false : { $ne: false };
    // The change and its audit log entry are one transaction.
    const jailer = await inTransaction(async () => {
      const changed = await Jailer.findOneAndUpdate({ _id: id, isActive: currently }, change, { new: true });
      if (changed) {
        await logAction(req, {
          action: isActive ? "reactivate" : "deactivate",
          entity: "Jailer",
          // Who they are, never their password or reset token
          record: { _id: changed._id, name: changed.name, email: changed.email, isActive: changed.isActive },
          label: changed.name,
        });
      }
      return changed;
    });
    if (!jailer) {
      if (!(await Jailer.exists({ _id: id }))) {
        return res.status(404).json({ message: "Jailer not found" });
      }
      return res.status(400).json({ message: isActive ? "Jailer already active" : "Jailer already inactive" });
    }

    res.status(200).json({ message: `Jailer ${isActive ? "activated" : "deactivated"} successfully`, jailer });
  } catch (error) {
    serverError(res, error, "Server error");
  }
};

const deactivateJailer = setActive(false);
const activateJailer = setActive(true);


// Get all jailers
// GET /api/jailer?page&limit: by name, with counts: { active, deactivated }
// across every jailer account.
const getAllJailers = async (req, res) => {
  const paging = pagingOr400(req, res);
  if (!paging) return;
  try {
    const [page, active, all] = await Promise.all([
      findPage(Jailer, {}, paging, (query) => query.sort({ name: 1, _id: 1 })),
      Jailer.countDocuments({ isActive: { $ne: false } }),
      Jailer.countDocuments({}),
    ]);
    res.status(200).json({ ...page, counts: { active, deactivated: all - active } });
  } catch (error) {
    serverError(res, error, "Server error");
  }
};

module.exports = {
  addJailer,
  updateJailer,
  deactivateJailer,
  activateJailer,
  getAllJailers,
};
