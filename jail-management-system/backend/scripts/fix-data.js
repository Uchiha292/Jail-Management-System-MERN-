// One-off repair for data saved before the schema fixes. Run once per database:
//
//   npm run fix:data            # dry run: only reports what it would change
//   npm run fix:data -- --apply # makes the changes
//
// It does three things:
//   1. Lowercases visitor, jailer and warden emails (logins now look up the
//      lowercased address, so a stored "A@x.com" could no longer sign in).
//   2. Makes each prisoner's cellNumber match the cell whose list holds them
//      (the cell list is the record; cellNumber is only a copy).
//   3. Reports visitation requests whose status is not Pending/Approved/Denied.
//   4. Gives transfers saved with the old `approved` flag a `status`
//      (approved -> Approved, otherwise Pending) and moves `approvalDate` to
//      `decisionDate`. Until this runs, old transfers do not show as pending.
//
// Anything it cannot decide on its own (two accounts that differ only by case,
// a prisoner listed in two cells, an unknown status, two pending transfers for
// one prisoner) is reported, not changed.
require("dotenv").config();
const mongoose = require("mongoose");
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

(async () => {
  if (!process.env.MONGO_URI) {
    console.error("MONGO_URI is not set (backend/.env).");
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGO_URI);
  console.log(apply ? "Applying fixes.\n" : "Dry run: nothing will be changed. Add --apply to make the changes.\n");

  await fixEmails(Visitor, "visitor");
  await fixEmails(Jailer, "jailer");
  await fixEmails(Warden, "warden");
  await fixCells();
  await checkVisitStatuses();
  await fixTransfers();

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
