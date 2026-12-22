// Fills the database with sample data for development and demos.
//
//   npm run seed                                # only runs if the database holds no data yet
//   npm run seed -- --reset --yes-wipe <dbname> # DELETES every warden, jailer, visitor,
//                                               # prisoner, cell, transfer, incident, visit
//                                               # and guideline in <dbname> first
//
// Every account it creates signs in with the password below, so it never
// runs in production, and only against a database on this machine or one
// named in SEED_ALLOW_DB (see scripts/seedGuard.js).
require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const Warden = require("../models/Warden");
const Jailer = require("../models/Jailer");
const Visitor = require("../models/Visitor");
const Prisoner = require("../models/Prisoner");
const Cell = require("../models/Cell");
const Transfer = require("../models/Transfer");
const Incident = require("../models/Incident");
const VisitationRequest = require("../models/VisitationRequest");
const Guideline = require("../models/Guideline");
const { seedProblem } = require("./seedGuard");

const PASSWORD = "Password123!";
const MODELS = [Warden, Jailer, Visitor, Prisoner, Cell, Transfer, Incident, VisitationRequest, Guideline];
const reset = process.argv.includes("--reset");

const daysFromNow = (days) => new Date(Date.now() + days * 24 * 60 * 60 * 1000);

const cells = [
  { cellNo: "A-101", capacity: 2 },
  { cellNo: "A-102", capacity: 2 },
  { cellNo: "A-103", capacity: 3 },
  { cellNo: "B-201", capacity: 4 },
  { cellNo: "B-202", capacity: 4 },
  { cellNo: "C-301", capacity: 1 }, // solitary
];

// cellNo is where each prisoner is placed; omitted means not yet assigned.
const prisoners = [
  { name: "Imran Qureshi", age: 34, crime: "Armed robbery", sentenceDuration: "8 years", cellNo: "A-101", admittedOn: daysFromNow(-400) },
  { name: "Bilal Ahmed", age: 27, crime: "Burglary", sentenceDuration: "3 years", cellNo: "A-101", admittedOn: daysFromNow(-200) },
  { name: "Kashif Mehmood", age: 45, crime: "Fraud", sentenceDuration: "5 years", cellNo: "A-102", admittedOn: daysFromNow(-700) },
  { name: "Usman Tariq", age: 22, crime: "Drug possession", sentenceDuration: "2 years", cellNo: "A-103", admittedOn: daysFromNow(-100) },
  { name: "Faisal Iqbal", age: 39, crime: "Assault", sentenceDuration: "4 years", cellNo: "A-103", admittedOn: daysFromNow(-300) },
  { name: "Naveed Akhtar", age: 51, crime: "Embezzlement", sentenceDuration: "6 years", cellNo: "A-103", admittedOn: daysFromNow(-500) },
  { name: "Hamid Raza", age: 30, crime: "Vehicle theft", sentenceDuration: "2 years", cellNo: "B-201", admittedOn: daysFromNow(-60) },
  { name: "Zeeshan Ali", age: 25, crime: "Vandalism", sentenceDuration: "1 year", cellNo: "B-201", admittedOn: daysFromNow(-30) },
  { name: "Saad Hussain", age: 36, crime: "Smuggling", sentenceDuration: "7 years", cellNo: "B-202", admittedOn: daysFromNow(-900) },
  { name: "Tahir Mahmood", age: 58, crime: "Murder", sentenceDuration: "Life", cellNo: "C-301", admittedOn: daysFromNow(-1500) },
  { name: "Asif Javed", age: 29, crime: "Cybercrime", sentenceDuration: "3 years", admittedOn: daysFromNow(-90) },
  { name: "Rizwan Shah", age: 41, crime: "Extortion", sentenceDuration: "5 years", admittedOn: daysFromNow(-250) },
];

const seed = async () => {
  const hash = await bcrypt.hash(PASSWORD, 10);

  const [warden] = await Warden.create([{ name: "Chief Warden", email: "warden@jail.test", password: hash }]);

  const jailers = await Jailer.create([
    { name: "Ali Khan", email: "ali.khan@jail.test", password: hash },
    { name: "Sara Malik", email: "sara.malik@jail.test", password: hash },
    { name: "Omar Farooq", email: "omar.farooq@jail.test", password: hash, isActive: false },
  ]);

  const visitors = await Visitor.create([
    { name: "Ayesha Siddiqui", email: "ayesha@visitor.test", contact: "03001234567", cnic: "35202-1234567-1", password: hash },
    { name: "Hassan Raza", email: "hassan@visitor.test", contact: "03111234567", cnic: "35202-2345678-3", password: hash },
    { name: "Fatima Noor", email: "fatima@visitor.test", contact: "03211234567", cnic: "35202-3456789-5", password: hash },
  ]);

  // Prisoner.cellNumber and Cell.prisoners are written together so they agree,
  // the same invariant services/cellAssignment.js keeps at runtime.
  const savedPrisoners = await Prisoner.create(
    prisoners.map(({ cellNo, ...p }) => ({ ...p, cellNumber: cellNo }))
  );
  const byName = Object.fromEntries(savedPrisoners.map((p) => [p.name, p]));
  await Cell.create(
    cells.map((cell) => {
      const occupants = savedPrisoners.filter((p) => p.cellNumber === cell.cellNo);
      if (occupants.length > cell.capacity) throw new Error(`seed data puts too many prisoners in ${cell.cellNo}`);
      return { ...cell, prisoners: occupants.map((p) => p._id) };
    })
  );

  await Transfer.create([
    { prisoner: byName["Kashif Mehmood"]._id, fromFacility: "Central Jail Lahore", toFacility: "District Jail Faisalabad", transferDate: daysFromNow(7) },
    { prisoner: byName["Saad Hussain"]._id, fromFacility: "Central Jail Lahore", toFacility: "Adiala Jail Rawalpindi", transferDate: daysFromNow(14) },
    { prisoner: byName["Bilal Ahmed"]._id, fromFacility: "Central Jail Lahore", toFacility: "Camp Jail Lahore", transferDate: daysFromNow(-10), status: "Approved", decisionDate: daysFromNow(-12) },
  ]);

  // Who reported each incident: only they may edit or delete it.
  const by = (account, model = "Jailer") => ({ reportedBy: account._id, reporterModel: model });
  await Incident.create([
    { prisoner: byName["Faisal Iqbal"]._id, description: "Fight with another inmate in the yard.", severity: "High", date: daysFromNow(-20), ...by(jailers[0]) },
    { prisoner: byName["Faisal Iqbal"]._id, description: "Refused to return to cell after recreation.", severity: "Medium", date: daysFromNow(-5), ...by(jailers[1]) },
    { prisoner: byName["Usman Tariq"]._id, description: "Contraband found during cell inspection.", severity: "Medium", date: daysFromNow(-15), ...by(jailers[0]) },
    { prisoner: byName["Zeeshan Ali"]._id, description: "Damaged cell property.", severity: "Low", date: daysFromNow(-8), ...by(jailers[1]) },
    { prisoner: byName["Tahir Mahmood"]._id, description: "Threatened a guard during meal service.", severity: "High", date: daysFromNow(-2), ...by(warden, "Warden") },
  ]);

  await VisitationRequest.create([
    { visitorId: visitors[0]._id, prisonerId: byName["Imran Qureshi"]._id, visitDate: daysFromNow(3), status: "Pending" },
    { visitorId: visitors[1]._id, prisonerId: byName["Hamid Raza"]._id, visitDate: daysFromNow(5), status: "Pending" },
    { visitorId: visitors[0]._id, prisonerId: byName["Imran Qureshi"]._id, visitDate: daysFromNow(-14), status: "Approved", requestDate: daysFromNow(-20) },
    { visitorId: visitors[2]._id, prisonerId: byName["Tahir Mahmood"]._id, visitDate: daysFromNow(-7), status: "Denied", requestDate: daysFromNow(-10) },
  ]);

  await Guideline.create([
    { title: "Visiting hours", description: "Visits take place Tuesday to Sunday, 10:00 to 16:00. Requests must be made at least 48 hours ahead." },
    { title: "Identification", description: "Every visitor must show the original CNIC used to register." },
    { title: "Prohibited items", description: "Phones, cash, sharp objects, medicines and food are not allowed past the entrance." },
    { title: "Dress code", description: "Visitors must dress modestly. Staff may refuse entry to anyone who does not." },
  ]);

  return { warden, jailers, visitors };
};

(async () => {
  if (!process.env.MONGO_URI) {
    console.error("MONGO_URI is not set (backend/.env).");
    process.exit(1);
  }
  const problem = seedProblem({
    uri: process.env.MONGO_URI,
    nodeEnv: process.env.NODE_ENV,
    allowedDbs: process.env.SEED_ALLOW_DB,
    argv: process.argv,
  });
  if (problem) {
    console.error(problem);
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGO_URI);

  const counts = await Promise.all(MODELS.map((M) => M.countDocuments()));
  const total = counts.reduce((a, b) => a + b, 0);
  if (total > 0 && !reset) {
    console.error(
      `The database already holds ${total} document(s); nothing was changed.\n` +
        `Run \`npm run seed -- --reset --yes-wipe ${mongoose.connection.name}\` to delete them and seed from scratch.`
    );
    await mongoose.disconnect();
    process.exit(1);
  }
  if (reset) {
    await Promise.all(MODELS.map((M) => M.deleteMany({})));
    console.log(`Deleted ${total} existing document(s).`);
  }

  // Unique indexes must exist before inserting, or duplicates would slip in.
  await Promise.all(MODELS.map((M) => M.init()));
  const { warden, jailers, visitors } = await seed();

  console.log("Seeded the database. Every account's password is " + PASSWORD + "\n");
  console.log(`  warden   ${warden.email}`);
  jailers.forEach((j) => console.log(`  jailer   ${j.email}${j.isActive ? "" : " (inactive)"}`));
  visitors.forEach((v) => console.log(`  visitor  ${v.email}`));
  console.log(`\n  ${prisoners.length} prisoners, ${cells.length} cells, 3 transfers, 5 incidents, 4 visitation requests, 4 guidelines`);

  await mongoose.disconnect();
})().catch(async (error) => {
  console.error(error);
  await mongoose.disconnect();
  process.exit(1);
});
