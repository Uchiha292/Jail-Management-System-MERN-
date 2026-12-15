// Transfers: staff request one, it waits as Pending, a warden decides it once.
const Prisoner = require("../../models/Prisoner");
const Transfer = require("../../models/Transfer");
const { api, createWarden, createJailer, dayFromToday } = require("./helpers");

let jailer;
let warden;
let prisoner;
beforeEach(async () => {
  [jailer, warden] = await Promise.all([createJailer(), createWarden()]);
  prisoner = await Prisoner.create({ name: "John Doe", age: 30, crime: "Theft", sentenceDuration: "2 years" });
});

const request = (fields = {}) =>
  api()
    .post("/api/transfer")
    .set(jailer.auth)
    .send({ prisonerId: prisoner._id, fromFacility: "Adiala", toFacility: "Kot Lakhpat", transferDate: dayFromToday(7), ...fields });

const decide = (decision, id, who = warden) =>
  api().put(`/api/transfer/unapproved-transfers/${decision}/${id}`).set(who.auth);

test("a jailer requests a transfer; it shows as pending with the prisoner's details", async () => {
  const res = await request();

  expect(res.status).toBe(201);
  expect(res.body.transfer).toMatchObject({
    status: "Pending",
    fromFacility: "Adiala",
    toFacility: "Kot Lakhpat",
    prisoner: { name: "John Doe", crime: "Theft" },
  });

  const pending = await api().get("/api/transfer/unapproved-transfers").set(jailer.auth);
  expect(pending.body.transfers).toHaveLength(1);
});

test.each([
  ["a malformed prisoner ID", { prisonerId: "nope" }, 400],
  ["an unknown prisoner", { prisonerId: "64b7f0c2a1b2c3d4e5f60718" }, 404],
  ["no destination", { toFacility: "  " }, 400],
  ["the same facility twice", { toFacility: " adiala " }, 400],
  ["an invalid date", { transferDate: "next week" }, 400],
])("refuses %s", async (_, fields, status) => {
  expect((await request(fields)).status).toBe(status);
  expect(await Transfer.countDocuments()).toBe(0);
});

test("allows one pending transfer per prisoner, even for simultaneous requests", async () => {
  const results = await Promise.all([request(), request({ toFacility: "Camp Jail" })]);
  expect(results.map((r) => r.status).sort()).toEqual([201, 409]);

  expect((await request({ toFacility: "Central Jail" })).status).toBe(409);
  expect(await Transfer.countDocuments()).toBe(1);
});

test("a warden approves a transfer once; a jailer cannot", async () => {
  const id = (await request()).body.transfer._id;

  expect((await decide("approve", id, jailer)).status).toBe(403);

  const approved = await decide("approve", id);
  expect(approved.status).toBe(200);
  expect(approved.body.transfer.status).toBe("Approved");
  expect(approved.body.transfer.decisionDate).toBeDefined();

  const again = await decide("reject", id);
  expect(again.status).toBe(409);
  expect(again.body.transfer.status).toBe("Approved");

  expect((await api().get("/api/transfer/unapproved-transfers").set(jailer.auth)).body.transfers).toEqual([]);
});

test("after a decision, a new transfer can be requested; history keeps both, newest first", async () => {
  const first = (await request({ transferDate: dayFromToday(1) })).body.transfer._id;
  await decide("reject", first);
  expect((await request({ transferDate: dayFromToday(10) })).status).toBe(201);

  const history = await api().get(`/api/transfer/history/${prisoner._id}`).set(jailer.auth);
  expect(history.body.transfers.map((t) => t.status)).toEqual(["Pending", "Rejected"]);

  const all = await api().get("/api/transfer/history").set(jailer.auth);
  expect(all.body.transfers).toHaveLength(2);
});

test("history of a malformed prisoner ID answers 400", async () => {
  expect((await api().get("/api/transfer/history/nope").set(jailer.auth)).status).toBe(400);
});

test("deciding a malformed or unknown transfer answers 400 or 404", async () => {
  expect((await decide("approve", "nope")).status).toBe(400);
  expect((await decide("approve", "64b7f0c2a1b2c3d4e5f60718")).status).toBe(404);
});

test("a transfer may be dated in the past, to record one that already happened", async () => {
  expect((await request({ transferDate: dayFromToday(-30) })).status).toBe(201);
});
