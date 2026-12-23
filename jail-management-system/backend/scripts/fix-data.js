// One-off repair for data saved before the schema fixes. Run once per database:
//
//   npm run fix:data            # dry run: only reports what it would change
//   npm run fix:data -- --apply # makes the changes
//
// It does these things:
//   1. Lowercases visitor, jailer and warden emails (logins now look up the
//      lowercased address, so a stored "A@x.com" could no longer sign in).
//   2. Makes each prisoner's cellNumber match the cell whose list holds them
//      (the cell list is the record; cellNumber is only a copy).
//   3. Reports visitation requests whose status is not Pending/Approved/Denied.
//   4. Gives transfers saved with the old `approved` flag a `status`
//      (approved -> Approved, otherwise Pending) and moves `approvalDate` to
//      `decisionDate`. Until this runs, old transfers do not show as pending.
//   5. Drops the unique index on warden names (two wardens may share a name).
//   6. Writes cell numbers trimmed and in capital letters, as new cells are
//      saved, along with each prisoner's copy of it.
//   7. Reports ages and cell capacities that are not whole numbers, and a
//      visitor's duplicate pending requests for one prisoner and day (the
//      database refuses to build its index on them until one is decided).
//   8. Reads each prisoner's sentence text ("5 years", "Life") into months,
//      sets the admission day to the day the record was created where none is
//      recorded, and works out the release date. A sentence it cannot read is
//      reported; set it from the Prisoners page.
//   9. Drops the old unique indexes on cell numbers and on a visitor's
//      pending request per prisoner and day. Their replacements also hold
//      deletedAt, so a deleted cell or request no longer blocks a new one;
//      the server builds them when it starts.
//
// Anything it cannot decide on its own (two accounts that differ only by case,
// a prisoner listed in two cells, an unknown status, two pending transfers for
// one prisoner) is reported, not changed.
require("dotenv").config();
const mongoose = require("mongoose");
const { connectMongo } = require("../config/db");
const Visitor = require("../models/Visitor");
const Jailer = require("../models/Jailer");
const Warden = require("../models/Warden");
const Prisoner = require("../models/Prisoner");
const Cell = require("../models/Cell");
const VisitationRequest = require("../models/VisitationRequest");
const Transfer = require("../models/Transfer");

const apply = process.argv.includes("--apply");
const problems = [];
let changes = 0;

const change = async (description, action) => {
  changes++;
  console.log(`${apply ? "fix " : "would fix "} ${description}`);
  if (apply) await action();
};

const fixEmails = async (Model, label) => {
  // .lean() reads the stored value; the schema's lowercase setter would hide it.
  const docs = await Model.find({}, { email: 1 }).lean();
  const byLower = new Map();
  for (const doc of docs) {
    const lower = doc.email.trim().toLowerCase();
    byLower.set(lower, [...(byLower.get(lower) || []), doc]);
  }
  for (const [lower, group] of byLower) {
    if (group.length > 1) {
      problems.push(`${label}: ${group.length} accounts share the email ${lower} (ids ${group.map((d) => d._id).join(", ")}); merge or delete by hand`);
      continue;
    }
    const [doc] = group;
    if (doc.email !== lower) {
      await change(`${label} ${doc._id}: email "${doc.email}" -> "${lower}"`, () =>
        Model.collection.updateOne({ _id: doc._id }, { $set: { email: lower } })
      );
    }
  }
};

const fixCells = async () => {
  const cells = await Cell.find().lean();
  const cellsByPrisoner = new Map();
  for (const cell of cells) {
    for (const id of cell.prisoners) {
      const key = String(id);
      cellsByPrisoner.set(key, [...(cellsByPrisoner.get(key) || []), cell.cellNo]);
    }
    if (cell.prisoners.length > cell.capacity) {
      problems.push(`cell ${cell.cellNo} holds ${cell.prisoners.length} prisoners but its capacity is ${cell.capacity}`);
    }
  }

  const prisoners = await Prisoner.find({}, { cellNumber: 1, name: 1 }).lean();
  const prisonerIds = new Set(prisoners.map((p) => String(p._id)));

  for (const prisoner of prisoners) {
    const inCells = cellsByPrisoner.get(String(prisoner._id)) || [];
    if (inCells.length > 1) {
      problems.push(`prisoner ${prisoner.name} (${prisoner._id}) is listed in cells ${inCells.join(", ")}; remove them from all but one`);
      continue;
    }
    const actual = inCells[0];
    if ((prisoner.cellNumber || undefined) !== actual) {
      const note = !actual && prisoner.cellNumber ? " (no cell lists them; use Cell Manager to place them)" : "";
      await change(`prisoner ${prisoner.name} (${prisoner._id}): cellNumber "${prisoner.cellNumber ?? ""}" -> "${actual ?? ""}"${note}`, () =>
        Prisoner.collection.updateOne(
          { _id: prisoner._id },
          actual ? { $set: { cellNumber: actual } } : { $unset: { cellNumber: "" } }
        )
      );
    }
  }

  // Cells listing prisoners that were deleted before deletes cleaned up after themselves.
  for (const cell of cells) {
    const missing = cell.prisoners.filter((id) => !prisonerIds.has(String(id)));
    if (missing.length > 0) {
      await change(`cell ${cell.cellNo}: drop ${missing.length} deleted prisoner(s) from its list`, () =>
        Cell.collection.updateOne({ _id: cell._id }, { $pullAll: { prisoners: missing } })
      );
    }
  }
};

const checkVisitStatuses = async () => {
  const { VISIT_STATUSES } = VisitationRequest;
  const bad = await VisitationRequest.find({ status: { $nin: VISIT_STATUSES } }, { status: 1 }).lean();
  for (const request of bad) {
    problems.push(`visitation request ${request._id} has status "${request.status}"; set it to one of ${VISIT_STATUSES.join(", ")}`);
  }
};

const fixTransfers = async () => {
  const all = await Transfer.find({}, { prisoner: 1, status: 1, approved: 1, approvalDate: 1 }).lean();
  const statusOf = (t) => t.status ?? (t.approved ? "Approved" : "Pending");

  // Only one transfer per prisoner may be Pending (the database enforces it),
  // so prisoners with several are left for a person to decide.
  const pendingByPrisoner = new Map();
  for (const t of all) {
    if (statusOf(t) !== "Pending") continue;
    const key = String(t.prisoner);
    pendingByPrisoner.set(key, [...(pendingByPrisoner.get(key) || []), t._id]);
  }
  const clashing = new Set();
  for (const [prisoner, ids] of pendingByPrisoner) {
    if (ids.length > 1) {
      clashing.add(prisoner);
      problems.push(
        `prisoner ${prisoner} has ${ids.length} pending transfers (ids ${ids.join(", ")}). ` +
          `Keep one: set the others' status to "Rejected" by hand, then run this again`
      );
    }
  }

  for (const transfer of all.filter((t) => t.status === undefined)) {
    const status = statusOf(transfer);
    if (status === "Pending" && clashing.has(String(transfer.prisoner))) continue; // reported above
    const set = { status };
    if (transfer.approved && transfer.approvalDate) set.decisionDate = transfer.approvalDate;
    await change(`transfer ${transfer._id}: approved=${Boolean(transfer.approved)} -> status "${status}"`, () =>
      Transfer.collection.updateOne({ _id: transfer._id }, { $set: set, $unset: { approved: "", approvalDate: "" } })
    );
  }
};

const dropWardenNameIndex = async () => {
  const indexes = await Warden.collection.indexes();
  const byName = indexes.find((index) => index.unique && Object.keys(index.key).join() === "name");
  if (byName) {
    await change(`wardens: drop the unique index "${byName.name}" on names`, () => Warden.collection.dropIndex(byName.name));
  }
};

// Indexes replaced by ones that also hold deletedAt (soft delete).
const dropPreSoftDeleteIndexes = async () => {
  const old = [
    [Cell, "cellNo"],
    [VisitationRequest, "visitorId,prisonerId,visitDate"],
  ];
  for (const [Model, key] of old) {
    const indexes = await Model.collection.indexes();
    const index = indexes.find((i) => i.unique && Object.keys(i.key).join() === key);
    if (index) {
      await change(`${Model.collection.name}: drop the unique index "${index.name}" (replaced by one that ignores deleted records)`, () =>
        Model.collection.dropIndex(index.name)
      );
    }
  }
};

const fixCellNumbers = async () => {
  const cells = await Cell.find({}, { cellNo: 1 }).lean();
  const byNormal = new Map();
  for (const cell of cells) {
    const normal = cell.cellNo.trim().toUpperCase();
    byNormal.set(normal, [...(byNormal.get(normal) || []), cell]);
  }
  for (const [normal, group] of byNormal) {
    if (group.length > 1) {
      problems.push(`cells ${group.map((c) => `"${c.cellNo}"`).join(", ")} are one cell once case and spaces are ignored; move the prisoners into one and delete the others`);
      continue;
    }
    const [cell] = group;
    if (cell.cellNo !== normal) {
      await change(`cell "${cell.cellNo}" -> "${normal}"`, async () => {
        await Cell.collection.updateOne({ _id: cell._id }, { $set: { cellNo: normal } });
        await Prisoner.collection.updateMany({ cellNumber: cell.cellNo }, { $set: { cellNumber: normal } });
      });
    }
  }
};

const checkWholeNumbers = async () => {
  const notWhole = { $not: { $type: "int" }, $exists: true };
  const fractional = (field) => ({ $expr: { $ne: [`$${field}`, { $trunc: `$${field}` }] }, [field]: notWhole });
  for (const p of await Prisoner.find(fractional("age"), { name: 1, age: 1 }).lean()) {
    problems.push(`prisoner ${p.name} (${p._id}) has age ${p.age}; ages must be whole numbers`);
  }
  for (const c of await Cell.find(fractional("capacity"), { cellNo: 1, capacity: 1 }).lean()) {
    problems.push(`cell ${c.cellNo} has capacity ${c.capacity}; capacities must be whole numbers`);
  }
};

const checkDuplicateVisits = async () => {
  const duplicates = await VisitationRequest.aggregate([
    { $match: { status: "Pending" } },
    { $group: { _id: { visitorId: "$visitorId", prisonerId: "$prisonerId", visitDate: "$visitDate" }, ids: { $push: "$_id" } } },
    { $match: { "ids.1": { $exists: true } } },
  ]);
  for (const { _id, ids } of duplicates) {
    problems.push(`visitor ${_id.visitorId} has ${ids.length} pending requests to visit prisoner ${_id.prisonerId} on the same day (ids ${ids.join(", ")}); deny all but one`);
  }
};

const fixSentences = async () => {
  const missing = { $or: [{ admittedOn: { $exists: false } }, { lifeSentence: { $exists: false } }] };
  for (const prisoner of await Prisoner.find(missing)) {
    // The schema's validate hook reads the text and works out the dates.
    await prisoner.validate().catch(() => {});
    if (!prisoner.lifeSentence && prisoner.sentenceMonths == null) {
      problems.push(`prisoner ${prisoner.name} (${prisoner._id}): can't read the sentence "${prisoner.sentenceDuration}"; edit it on the Prisoners page`);
    }
    const set = { admittedOn: prisoner.admittedOn, lifeSentence: prisoner.lifeSentence, sentenceDuration: prisoner.sentenceDuration };
    if (prisoner.sentenceMonths != null) set.sentenceMonths = prisoner.sentenceMonths;
    if (prisoner.releaseDate) set.releaseDate = prisoner.releaseDate;
    const release = prisoner.lifeSentence ? "life" : prisoner.releaseDate?.toISOString().slice(0, 10) ?? "unknown";
    await change(`prisoner ${prisoner.name} (${prisoner._id}): sentence "${prisoner.sentenceDuration}", admitted ${set.admittedOn.toISOString().slice(0, 10)}, release ${release}`, () =>
      Prisoner.collection.updateOne({ _id: prisoner._id }, { $set: set })
    );
  }
};

(async () => {
  if (!process.env.MONGO_URI) {
    console.error("MONGO_URI is not set (backend/.env).");
    process.exit(1);
  }
  await connectMongo(process.env.MONGO_URI);
  console.log(apply ? "Applying fixes.\n" : "Dry run: nothing will be changed. Add --apply to make the changes.\n");

  await fixEmails(Visitor, "visitor");
  await fixEmails(Jailer, "jailer");
  await fixEmails(Warden, "warden");
  await fixCells();
  await checkVisitStatuses();
  await fixTransfers();
  await dropWardenNameIndex();
  await dropPreSoftDeleteIndexes();
  await fixCellNumbers();
  await checkWholeNumbers();
  await checkDuplicateVisits();
  await fixSentences();

  console.log(`\n${changes} change(s) ${apply ? "made" : "to make"}.`);
  if (problems.length > 0) {
    console.log(`\n${problems.length} problem(s) to fix by hand:`);
    problems.forEach((p) => console.log(`  - ${p}`));
  }
  await mongoose.disconnect();
  process.exit(problems.length > 0 ? 1 : 0);
})().catch(async (error) => {
  console.error(error);
  await mongoose.disconnect();
  process.exit(1);
});
