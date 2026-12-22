const mongoose = require("mongoose");
const Prisoner = require("../models/Prisoner");
const Cell = require("../models/Cell");
const VisitationRequest = require("../models/VisitationRequest");
const Transfer = require("../models/Transfer");
const { assignCell, moveToCell, CellAssignmentError } = require("../services/cellAssignment");
const { inTransaction } = require("../services/transaction");
const { logDeletion } = require("../services/auditLog");
const { parseSentence } = require("../services/sentence");
const { readPaging, aggregatePage } = require("../services/pagination");
const { serverError, inputProblem, isInputError } = require("../services/serverError");

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);
const { readDay, readText, readTextIfSent, TEXT_LIMITS } = require("../services/validation");

const SENTENCE_HELP = 'Enter the sentence in years and months (e.g. "2 years 6 months"), or mark it as life.';

// The sentence a request gives, as Prisoner fields: lifeSentence: true, or a
// whole number of months (sentenceMonths), or the text older clients send
// (sentenceDuration: "5 years"). Returns { fields }, { problem }, or null
// when the request gives no sentence.
const readSentence = ({ sentenceMonths, lifeSentence, sentenceDuration }) => {
  if (lifeSentence === true || lifeSentence === "true") {
    return { fields: { lifeSentence: true, sentenceMonths: undefined } };
  }
  if (sentenceMonths !== undefined && sentenceMonths !== null && sentenceMonths !== "") {
    const months = Number(sentenceMonths);
    if (!Number.isInteger(months) || months < 1) return { problem: "The sentence must be a whole number of months, at least 1." };
    return { fields: { lifeSentence: false, sentenceMonths: months } };
  }
  if (sentenceDuration !== undefined && sentenceDuration !== null && sentenceDuration !== "") {
    const parsed = parseSentence(sentenceDuration);
    if (!parsed) return { problem: SENTENCE_HELP };
    return { fields: parsed.life ? { lifeSentence: true, sentenceMonths: undefined } : { lifeSentence: false, sentenceMonths: parsed.months } };
  }
  return null;
};

// The admission day a request gives: { value }, { problem }, or null if none.
// It cannot be later than today (UTC).
const readAdmittedOn = (admittedOn) => {
  if (admittedOn === undefined || admittedOn === null || admittedOn === "") return null;
  const day = readDay(admittedOn);
  if (!day) return { problem: "Enter a valid admission date, as YYYY-MM-DD." };
  if (day > Prisoner.startOfDay(new Date())) return { problem: "The admission date cannot be in the future." };
  return { value: day };
};

// The name and crime a request gives, read with `read` (readText, or
// readTextIfSent for an update): { name, crime } or { problem }.
const readPrisonerText = (body, read) => {
  const name = read(body.name, { label: "The name", max: TEXT_LIMITS.name });
  const crime = read(body.crime, { label: "The crime", max: TEXT_LIMITS.crime });
  const problem = name.problem || crime.problem;
  return problem ? { problem } : { name: name.value, crime: crime.value };
};

// Add a new prisoner, optionally placing them in a cell
const addPrisoner = async (req, res) => {
  const { name, age, crime, cellNumber } = req.body;
  const sentence = readSentence(req.body);

  if (!name || age === undefined || age === "" || !crime || !sentence) {
    return res.status(400).json({
      message: "These fields are required: name, age, crime and sentence.",
    });
  }
  const admitted = readAdmittedOn(req.body.admittedOn);
  const text = readPrisonerText(req.body, readText);
  const badInput = text.problem || sentence.problem || admitted?.problem;
  if (badInput) return res.status(400).json({ message: badInput });
  // Checked before the lookup below, where an object would act as a query operator
  if (cellNumber != null && typeof cellNumber !== "string") {
    return res.status(400).json({ message: "The cell number must be text." });
  }

  try {
    const newPrisoner = new Prisoner({
      name: text.name,
      age,
      crime: text.crime,
      ...sentence.fields,
      ...(admitted ? { admittedOn: admitted.value } : {}),
    });
    // Saved and placed together: an unknown or full cell leaves no prisoner behind.
    await inTransaction(async () => {
      await newPrisoner.save();
      await moveToCell(newPrisoner, cellNumber);
    });

    res.status(201).json({
      message: "Prisoner added successfully!",
      prisoner: newPrisoner,
    });
  } catch (error) {
    if (error instanceof CellAssignmentError) {
      return res.status(error.status).json({ message: error.message });
    }
    if (isInputError(error)) {
      return res.status(400).json({ message: inputProblem(error) });
    }
    serverError(res, error, "An error occurred while adding the prisoner.");
  }
};

// GET /api/prisoners: the prisoner list for staff.
//
// Query (all optional):
//   q        text found in the name, crime or cell number (any letter case)
//   cell     a cell number, or "none" for prisoners in no cell
//   ageGroup "under-25", "25-44" or "45-plus" (the demographics report's groups)
//   sort     "name" (default), "age", "cell", "release" or "newest"
//   order    "asc" (default) or "desc"; "newest" is newest first either way
//   page     1, 2, ... (default 1)
//   limit    prisoners per page, 1-100 (default 10)
// The answer is one page: { data, pagination } (services/pagination.js). Prisoners
// with no release date (life sentences, unknown) come last when sorting by release.
const AGE_GROUPS = {
  "under-25": { $lt: 25 },
  "25-44": { $gte: 25, $lt: 45 },
  "45-plus": { $gte: 45 },
};
const SORTS = {
  name: ["nameKey"],
  age: ["age"],
  cell: ["noCell", "cellNumber"],
  release: ["noRelease", "releaseDate"],
  newest: ["_id"],
};
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const readListQuery = (query) => {
  const filter = {};
  const q = String(query.q ?? "").trim();
  if (q) {
    const pattern = { $regex: escapeRegExp(q), $options: "i" };
    filter.$or = [{ name: pattern }, { crime: pattern }, { cellNumber: pattern }];
  }
  if (query.cell) {
    filter.cellNumber = query.cell === "none" ? { $in: [null, ""] } : String(query.cell).trim().toUpperCase();
  }
  if (query.ageGroup) {
    if (!AGE_GROUPS[query.ageGroup]) return { problem: `ageGroup must be one of: ${Object.keys(AGE_GROUPS).join(", ")}.` };
    filter.age = AGE_GROUPS[query.ageGroup];
  }

  const sort = query.sort ?? "name";
  if (!SORTS[sort]) return { problem: `sort must be one of: ${Object.keys(SORTS).join(", ")}.` };
  const order = query.order ?? "asc";
  if (!["asc", "desc"].includes(order)) return { problem: "order must be asc or desc." };
  const direction = sort === "newest" ? -1 : order === "desc" ? -1 : 1;
  // The "no cell" / "no release date" flags always sort last; ties go by name.
  const sortStage = Object.fromEntries(SORTS[sort].map((key) => [key, key.startsWith("no") ? 1 : direction]));
  if (sort !== "name") sortStage.nameKey = 1;
  sortStage._id = sortStage._id ?? 1;

  const paging = readPaging(query);
  if (paging.problem) return { problem: paging.problem };
  return { filter, sortStage, paging };
};

const getAllPrisoners = async (req, res) => {
  const list = readListQuery(req.query);
  if (list.problem) return res.status(400).json({ message: list.problem });
  const { filter, sortStage, paging } = list;

  try {
    const pipeline = [
      { $match: filter },
      {
        $addFields: {
          nameKey: { $toLower: "$name" },
          noCell: { $cond: [{ $gt: [{ $strLenCP: { $ifNull: ["$cellNumber", ""] } }, 0] }, 0, 1] },
          noRelease: { $cond: [{ $ifNull: ["$releaseDate", false] }, 0, 1] },
        },
      },
      { $sort: sortStage },
      { $project: { nameKey: 0, noCell: 0, noRelease: 0 } },
    ];

    res.status(200).json(await aggregatePage(Prisoner, pipeline, paging));
  } catch (error) {
    serverError(res, error, "An error occurred while fetching prisoners.");
  }
};

// Find a prisoner to visit. Visitors must not be able to browse the prisoner
// list, so this answers only an exact match: the full name (any letter case,
// extra spaces ignored) or the prisoner ID. It returns just the ID and name,
// up to 10 prisoners, since two prisoners can share a name.
const lookupPrisoners = async (req, res) => {
  const query = String(req.query.q ?? "").trim().replace(/\s+/g, " ");

  if (query.length < 2) {
    return res.status(400).json({ message: "Enter the prisoner's full name or ID." });
  }

  try {
    const byName = { name: { $regex: `^\\s*${escapeRegExp(query).replace(/ /g, "\\s+")}\\s*$`, $options: "i" } };
    const filter = isValidObjectId(query) ? { $or: [byName, { _id: query }] } : byName;
    const prisoners = await Prisoner.find(filter).select("_id name").limit(10);
    res.status(200).json(prisoners);
  } catch (error) {
    serverError(res, error, "An error occurred while looking up the prisoner.");
  }
};

const getPrisonerById = async (req, res) => {
  const { id } = req.params;

  if (!isValidObjectId(id)) {
    return res.status(400).json({ message: "Invalid prisoner ID format." });
  }

  try {
    const prisoner = await Prisoner.findById(id);

    if (!prisoner) {
      return res.status(404).json({ message: "Prisoner not found." });
    }

    res.status(200).json(prisoner);
  } catch (error) {
    serverError(res, error, "An error occurred while fetching the prisoner.");
  }
};

const updatePrisoner = async (req, res) => {
  const { id } = req.params;
  const { age, cellNumber } = req.body;

  if (!isValidObjectId(id)) {
    return res.status(400).json({ message: "Invalid prisoner ID format." });
  }

  try {
    const prisoner = await Prisoner.findById(id);
    if (!prisoner) {
      return res.status(404).json({ message: "Prisoner not found." });
    }

    // All or nothing: check the new details before anything is saved, so a
    // bad age cannot leave the prisoner moved to a new cell with old details.
    const sentence = readSentence(req.body);
    const admitted = readAdmittedOn(req.body.admittedOn);
    const text = readPrisonerText(req.body, readTextIfSent);
    const badInput = text.problem || sentence?.problem || admitted?.problem;
    if (badInput) return res.status(400).json({ message: badInput });

    for (const [field, value] of Object.entries({ name: text.name, age, crime: text.crime, ...sentence?.fields })) {
      if (value !== undefined || field === "sentenceMonths") prisoner.set(field, value);
    }
    if (admitted) prisoner.admittedOn = admitted.value;
    await prisoner.validate();

    // Then move cells: if the new cell is full, nothing has changed yet.
    // assignCell saves the new details along with the cell; cellNumber is
    // never written directly, assignCell keeps it matching.
    const updatedPrisoner = cellNumber !== undefined ? await assignCell(prisoner, cellNumber) : await prisoner.save();

    res.status(200).json({
      message: "Prisoner updated successfully!",
      prisoner: updatedPrisoner,
    });
  } catch (error) {
    if (error instanceof CellAssignmentError) {
      return res.status(error.status).json({ message: error.message });
    }
    if (isInputError(error)) {
      return res.status(400).json({ message: inputProblem(error) });
    }
    if (error.name === "DocumentNotFoundError") {
      return res.status(404).json({ message: "Prisoner not found." }); // deleted meanwhile
    }
    serverError(res, error, "An error occurred while updating the prisoner.");
  }
};

const deletePrisoner = async (req, res) => {
  const { id } = req.params;

  if (!isValidObjectId(id)) {
    return res.status(400).json({ message: "Invalid prisoner ID format." });
  }

  try {
    // Deleted (hidden, see services/softDelete.js) and cleaned up in one
    // transaction: if any step fails, the prisoner is still there, rather than
    // gone but still taking a place in a cell that nothing can then free. A
    // move of the same prisoner at the same moment conflicts with this and is
    // retried, finding them gone.
    const deletedPrisoner = await inTransaction(async () => {
      const prisoner = await Prisoner.findOneAndUpdate({ _id: id }, { deletedAt: new Date() }, { returnDocument: "after" });
      if (!prisoner) return null;

      // Free their place in any cell, otherwise the cell keeps counting them
      // against its capacity. Transfers, incidents and visits are kept as
      // history, but nothing about them can still be waiting: their pending
      // visit requests are denied and their pending transfer is rejected.
      await Cell.updateMany({ prisoners: prisoner._id }, { $pull: { prisoners: prisoner._id } });
      await VisitationRequest.updateMany({ prisonerId: prisoner._id, status: "Pending" }, { status: "Denied" });
      await Transfer.updateMany({ prisoner: prisoner._id, status: "Pending" }, { status: "Rejected", decisionDate: new Date() });
      await logDeletion(req, "Prisoner", prisoner, prisoner.name);
      return prisoner;
    });

    if (!deletedPrisoner) {
      return res.status(404).json({ message: "Prisoner not found." });
    }

    res.status(200).json({
      message: "Prisoner deleted successfully!",
      prisoner: deletedPrisoner,
    });
  } catch (error) {
    serverError(res, error, "An error occurred while deleting the prisoner.");
  }
};

module.exports = {
  addPrisoner,
  getAllPrisoners,
  lookupPrisoners,
  getPrisonerById,
  updatePrisoner,
  deletePrisoner,
};
