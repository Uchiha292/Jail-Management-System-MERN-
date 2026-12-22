// Prisoners and cells: a prisoner's cell is recorded both in Cell.prisoners
// and as Prisoner.cellNumber, and every route must keep the two in step and
// respect each cell's capacity.
const Cell = require("../../models/Cell");
const Prisoner = require("../../models/Prisoner");
const VisitationRequest = require("../../models/VisitationRequest");
const Transfer = require("../../models/Transfer");
const { api, createJailer, createVisitor, createWarden } = require("./helpers");

// Jailers do the daily work; deleting a prisoner is for wardens.
let auth;
let wardenAuth;
beforeEach(async () => {
  [{ auth }, { auth: wardenAuth }] = await Promise.all([createJailer(), createWarden()]);
});

const addCell = (cellNo, capacity) => api().post("/api/cells/add").set(auth).send({ cellNo, capacity });
const addPrisoner = (fields = {}) =>
  api()
    .post("/api/prisoners/add")
    .set(auth)
    .send({ name: "John Doe", age: 30, crime: "Theft", sentenceDuration: "2 years", ...fields });

// The cell's prisoner IDs and each prisoner's cellNumber, from the database
const cellOf = async (prisonerId) => (await Prisoner.findById(prisonerId)).cellNumber;
const occupants = async (cellNo) => (await Cell.findOne({ cellNo })).prisoners.map(String);

describe("prisoners", () => {
  test("are added, listed, read, updated and deleted", async () => {
    const created = await addPrisoner();
    expect(created.status).toBe(201);
    const id = created.body.prisoner._id;

    expect((await api().get("/api/prisoners").set(auth)).body.data).toHaveLength(1);
    expect((await api().get(`/api/prisoners/${id}`).set(auth)).body.name).toBe("John Doe");

    const updated = await api().put(`/api/prisoners/${id}`).set(auth).send({ age: 31, crime: "Fraud" });
    expect(updated.status).toBe(200);
    expect(updated.body.prisoner).toMatchObject({ name: "John Doe", age: 31, crime: "Fraud" });

    expect((await api().delete(`/api/prisoners/${id}`).set(wardenAuth)).status).toBe(200);
    expect((await api().get(`/api/prisoners/${id}`).set(auth)).status).toBe(404);
  });

  test.each([
    ["a missing name", { name: "" }],
    ["a missing age", { age: "" }],
    ["a negative age", { age: -5 }],
    ["an age that is not a number", { age: "old" }],
  ])("refuse %s", async (_, fields) => {
    const res = await addPrisoner(fields);
    expect(res.status).toBe(400);
    expect(await Prisoner.countDocuments()).toBe(0);
  });

  test("refuse a negative age on update", async () => {
    const { body } = await addPrisoner();
    const res = await api().put(`/api/prisoners/${body.prisoner._id}`).set(auth).send({ age: -1 });
    expect(res.status).toBe(400);
    expect((await Prisoner.findById(body.prisoner._id)).age).toBe(30);
  });

  test.each(["get", "put", "delete"])("%s with a malformed ID answers 400, an unknown one 404", async (method) => {
    const as = method === "delete" ? wardenAuth : auth;
    expect((await api()[method]("/api/prisoners/not-an-id").set(as).send({})).status).toBe(400);
    expect((await api()[method]("/api/prisoners/64b7f0c2a1b2c3d4e5f60718").set(as).send({})).status).toBe(404);
  });
});

describe("prisoner lookup (for visitors booking a visit)", () => {
  let visitorAuth;
  beforeEach(async () => {
    ({ auth: visitorAuth } = await createVisitor());
    await addPrisoner({ name: "Ahmed Khan" });
    await addPrisoner({ name: "Ahmed Khan Junior" });
    await addPrisoner({ name: "Sara (A.K.A.) Bibi" });
  });

  const lookup = (q) => api().get(`/api/prisoners/lookup?q=${encodeURIComponent(q)}`).set(visitorAuth);

  test("finds an exact full name, in any letter case and spacing, and returns only ID and name", async () => {
    const res = await lookup("  ahmed   KHAN ");
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(Object.keys(res.body[0]).sort()).toEqual(["_id", "name"]);
    expect(res.body[0].name).toBe("Ahmed Khan");
  });

  test("does not match part of a name, so visitors cannot browse the list", async () => {
    expect((await lookup("Ahmed")).body).toEqual([]);
    expect((await lookup(".*")).body).toEqual([]);
  });

  test("treats regular-expression characters literally", async () => {
    expect((await lookup("Sara (A.K.A.) Bibi")).body).toHaveLength(1);
    expect((await lookup("Sara (AxKxAx) Bibi")).body).toEqual([]);
  });

  test("finds a prisoner by ID", async () => {
    const prisoner = await Prisoner.findOne({ name: "Ahmed Khan Junior" });
    const res = await lookup(String(prisoner._id));
    expect(res.body.map((p) => p.name)).toEqual(["Ahmed Khan Junior"]);
  });

  test("needs at least 2 characters", async () => {
    expect((await lookup("A")).status).toBe(400);
  });
});

describe("cells", () => {
  test("are created empty, and refuse a duplicate number or a bad capacity", async () => {
    const res = await addCell("A1", 2);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ cellNo: "A1", capacity: 2, prisoners: [] });

    expect((await addCell("A1", 3)).body.message).toBe("Cell A1 already exists");
    expect((await addCell("A2", 0)).status).toBe(400);
    expect((await addCell("", 2)).status).toBe(400);
    expect(await Cell.countDocuments()).toBe(1);
  });

  test("a prisoner added with a cell number is placed in that cell", async () => {
    await addCell("A1", 2);
    const { body } = await addPrisoner({ cellNumber: "A1" });

    expect(body.prisoner.cellNumber).toBe("A1");
    expect(await occupants("A1")).toEqual([body.prisoner._id]);

    const cells = await api().get("/api/cells").set(auth);
    expect(cells.body.data[0].prisoners[0].name).toBe("John Doe"); // populated
  });

  test("a prisoner is not added at all when the cell is full or does not exist", async () => {
    await addCell("A1", 1);
    await addPrisoner({ cellNumber: "A1" });

    const full = await addPrisoner({ name: "Second", cellNumber: "A1" });
    expect(full.status).toBe(400);
    expect(full.body.message).toBe("Cell A1 is full");

    const missing = await addPrisoner({ name: "Third", cellNumber: "Z9" });
    expect(missing.status).toBe(404);

    expect(await Prisoner.countDocuments()).toBe(1);
  });

  test("moving a prisoner takes them out of the old cell", async () => {
    const a1 = (await addCell("A1", 2)).body;
    const b1 = (await addCell("B1", 2)).body;
    const id = (await addPrisoner({ cellNumber: "A1" })).body.prisoner._id;

    const moved = await api().put("/api/cells/add-prisoner").set(auth).send({ cellID: b1._id, PrisonerID: id });
    expect(moved.status).toBe(200);
    expect(moved.body.GivenCell.prisoners[0].name).toBe("John Doe");
    expect(await occupants("A1")).toEqual([]);
    expect(await occupants("B1")).toEqual([id]);
    expect(await cellOf(id)).toBe("B1");

    const again = await api().put("/api/cells/add-prisoner").set(auth).send({ cellID: b1._id, PrisonerID: id });
    expect(again.status).toBe(400);

    // Moving through the prisoner update does the same
    await api().put(`/api/prisoners/${id}`).set(auth).send({ cellNumber: "A1" });
    expect(await occupants("A1")).toEqual([id]);
    expect(await occupants("B1")).toEqual([]);
    expect(a1.cellNo).toBe("A1");
  });

  test("a move into a full cell changes nothing", async () => {
    await addCell("A1", 1);
    const b1 = (await addCell("B1", 1)).body;
    const first = (await addPrisoner({ cellNumber: "A1" })).body.prisoner._id;
    await addPrisoner({ name: "Occupant", cellNumber: "B1" });

    const res = await api().put("/api/cells/add-prisoner").set(auth).send({ cellID: b1._id, PrisonerID: first });
    expect(res.status).toBe(400);

    const viaUpdate = await api().put(`/api/prisoners/${first}`).set(auth).send({ cellNumber: "B1", name: "Renamed" });
    expect(viaUpdate.status).toBe(400);

    expect(await occupants("A1")).toEqual([first]);
    expect(await cellOf(first)).toBe("A1");
    expect((await Prisoner.findById(first)).name).toBe("John Doe");
  });

  test("two prisoners racing for the last place: only one gets it", async () => {
    const cell = (await addCell("A1", 1)).body;
    const p1 = (await addPrisoner({ name: "One" })).body.prisoner._id;
    const p2 = (await addPrisoner({ name: "Two" })).body.prisoner._id;

    const results = await Promise.all([
      api().put("/api/cells/add-prisoner").set(auth).send({ cellID: cell._id, PrisonerID: p1 }),
      api().put("/api/cells/add-prisoner").set(auth).send({ cellID: cell._id, PrisonerID: p2 }),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
    expect(await occupants("A1")).toHaveLength(1);
  });

  // Before moves were transactions, 28 runs in 30 left the prisoner in no
  // cell, or in a cell their cellNumber did not name.
  test("two moves of one prisoner at once leave them in exactly the cell their record names", async () => {
    await addCell("B1", 50);
    await addCell("C1", 50);
    for (let i = 0; i < 10; i++) {
      const id = (await addPrisoner({ name: `Racer ${i}` })).body.prisoner._id;
      const results = await Promise.all(
        ["B1", "C1"].map((cellNumber) => api().put(`/api/prisoners/${id}`).set(auth).send({ cellNumber }))
      );
      expect(results.map((r) => r.status)).toEqual([200, 200]);

      const holding = await Cell.find({ prisoners: id });
      expect(holding.map((c) => c.cellNo)).toEqual([await cellOf(id)]);
    }
  });

  test("a delete and a move of one prisoner at once leave no trace of them in any cell", async () => {
    await addCell("B1", 50);
    for (let i = 0; i < 10; i++) {
      const id = (await addPrisoner({ name: `Leaver ${i}` })).body.prisoner._id;
      const [moved, deleted] = await Promise.all([
        api().put(`/api/prisoners/${id}`).set(auth).send({ cellNumber: "B1" }),
        api().delete(`/api/prisoners/${id}`).set(wardenAuth),
      ]);
      expect(deleted.status).toBe(200);
      expect([200, 404]).toContain(moved.status);
      expect(await Cell.countDocuments({ prisoners: id })).toBe(0);
    }
  });

  test("a deleted prisoner still listed in a cell (from before deletes were all or nothing) can be removed", async () => {
    const cell = (await addCell("A1", 1)).body;
    const ghost = "64b7f0c2a1b2c3d4e5f60718";
    await Cell.updateOne({ cellNo: "A1" }, { $push: { prisoners: ghost } });

    const res = await api().put("/api/cells/remove-prisoner").set(auth).send({ cellID: cell._id, PrisonerID: ghost });
    expect(res.status).toBe(200);
    expect(await occupants("A1")).toEqual([]);
    expect((await addPrisoner({ cellNumber: "A1" })).status).toBe(201);
  });

  // An object would reach Cell.findOne as a query operator and pick any cell
  test.each([[{ $ne: "NOPE" }], [{ $regex: "." }], [["A1"]], [7]])("a cell number of %p is refused", async (cellNumber) => {
    await addCell("A1", 5);
    const added = await addPrisoner({ cellNumber });
    expect(added.status).toBe(400);
    expect(await Prisoner.countDocuments()).toBe(0);

    const id = (await addPrisoner()).body.prisoner._id;
    const moved = await api().put(`/api/prisoners/${id}`).set(auth).send({ cellNumber });
    expect(moved.status).toBe(400);
    expect(await occupants("A1")).toEqual([]);
    expect(await cellOf(id)).toBeUndefined();
  });

  test("removing a prisoner from a cell clears their cell number", async () => {
    const cell = (await addCell("A1", 2)).body;
    const id = (await addPrisoner({ cellNumber: "A1" })).body.prisoner._id;

    const res = await api().put("/api/cells/remove-prisoner").set(auth).send({ cellID: cell._id, PrisonerID: id });
    expect(res.status).toBe(200);
    expect(await occupants("A1")).toEqual([]);
    expect(await cellOf(id)).toBeUndefined();

    const again = await api().put("/api/cells/remove-prisoner").set(auth).send({ cellID: cell._id, PrisonerID: id });
    expect(again.status).toBe(400);
  });

  test("an unknown cell or prisoner answers 404", async () => {
    const cell = (await addCell("A1", 2)).body;
    const id = (await addPrisoner()).body.prisoner._id;
    const unknown = "64b7f0c2a1b2c3d4e5f60718";

    for (const route of ["/api/cells/add-prisoner", "/api/cells/remove-prisoner"]) {
      expect((await api().put(route).set(auth).send({ cellID: unknown, PrisonerID: id })).status).toBe(404);
      expect((await api().put(route).set(auth).send({ cellID: cell._id, PrisonerID: unknown })).status).toBe(404);
    }
  });

  test("deleting a prisoner frees their place", async () => {
    await addCell("A1", 1);
    const id = (await addPrisoner({ cellNumber: "A1" })).body.prisoner._id;

    await api().delete(`/api/prisoners/${id}`).set(wardenAuth);

    expect(await occupants("A1")).toEqual([]);
    expect((await addPrisoner({ name: "Next", cellNumber: "A1" })).status).toBe(201);
  });

  test("only an empty cell can be deleted", async () => {
    const cell = (await addCell("A1", 2)).body;
    const id = (await addPrisoner({ cellNumber: "A1" })).body.prisoner._id;

    const refused = await api().delete(`/api/cells/${cell._id}`).set(auth);
    expect(refused.status).toBe(400);
    expect(refused.body.message).toMatch(/still holds 1 prisoner/);

    await api().put("/api/cells/remove-prisoner").set(auth).send({ cellID: cell._id, PrisonerID: id });
    expect((await api().delete(`/api/cells/${cell._id}`).set(auth)).status).toBe(200);
    expect((await api().delete(`/api/cells/${cell._id}`).set(auth)).status).toBe(404);
  });
});

describe("whole numbers, cell numbers and capacity", () => {
  test.each([
    ["age 25.5", { age: 25.5 }],
    ["age -1", { age: -1 }],
    ["age 'abc'", { age: "abc" }],
  ])("a prisoner with %s is refused", async (_, fields) => {
    expect((await addPrisoner(fields)).status).toBe(400);
    expect(await Prisoner.countDocuments()).toBe(0);
  });

  test("any whole age of 0 or more is accepted, with no upper limit", async () => {
    expect((await addPrisoner({ age: 0 })).status).toBe(201);
    expect((await addPrisoner({ age: 130 })).status).toBe(201);
  });

  test.each([[0], [-1], [1.5], ["abc"]])("a cell with capacity %p is refused", async (capacity) => {
    expect((await addCell("A1", capacity)).status).toBe(400);
  });

  test("cell numbers ignore spaces and letter case", async () => {
    const created = await addCell("  a-1 ", 2);
    expect(created.body.cellNo).toBe("A-1");
    expect((await addCell("A-1", 2)).status).toBe(400);

    const prisoner = await addPrisoner({ cellNumber: "a-1" });
    expect(prisoner.status).toBe(201);
    expect(prisoner.body.prisoner.cellNumber).toBe("A-1");
    expect(await occupants("A-1")).toEqual([prisoner.body.prisoner._id]);
  });

  test("capacity can be changed, but not below the prisoners in the cell", async () => {
    const cell = (await addCell("A1", 3)).body;
    await addPrisoner({ cellNumber: "A1" });
    await addPrisoner({ name: "Second", cellNumber: "A1" });
    const setCapacity = (capacity, id = cell._id) => api().put(`/api/cells/${id}`).set(auth).send({ capacity });

    const lowered = await setCapacity(2);
    expect(lowered.status).toBe(200);
    expect(lowered.body.capacity).toBe(2);

    const tooLow = await setCapacity(1);
    expect(tooLow.status).toBe(400);
    expect(tooLow.body.message).toMatch(/holds 2 prisoner/);

    for (const bad of [0, 1.5, "abc", undefined]) expect((await setCapacity(bad)).status).toBe(400);
    expect((await setCapacity(5, "64b7f0c2a1b2c3d4e5f60718")).status).toBe(404);
    expect((await setCapacity(5, "x")).status).toBe(400);
    expect((await Cell.findById(cell._id)).capacity).toBe(2);
  });

  test("a malformed cell or prisoner ID answers 400", async () => {
    const cell = (await addCell("A1", 2)).body;
    const id = (await addPrisoner()).body.prisoner._id;
    for (const route of ["/api/cells/add-prisoner", "/api/cells/remove-prisoner"]) {
      expect((await api().put(route).set(auth).send({ cellID: "x", PrisonerID: id })).status).toBe(400);
      expect((await api().put(route).set(auth).send({ cellID: cell._id, PrisonerID: "x" })).status).toBe(400);
    }
    expect((await api().delete("/api/cells/x").set(auth)).status).toBe(400);
  });
});

describe("updating a prisoner is all or nothing", () => {
  test("a bad detail leaves the prisoner in their old cell with their old details", async () => {
    await addCell("A1", 2);
    await addCell("B1", 2);
    const id = (await addPrisoner({ cellNumber: "A1" })).body.prisoner._id;

    const res = await api().put(`/api/prisoners/${id}`).set(auth).send({ cellNumber: "B1", age: -5, name: "Renamed" });
    expect(res.status).toBe(400);

    expect(await cellOf(id)).toBe("A1");
    expect(await occupants("A1")).toEqual([id]);
    expect(await occupants("B1")).toEqual([]);
    expect((await Prisoner.findById(id)).name).toBe("John Doe");
  });

  test("a full cell leaves the details unchanged too", async () => {
    await addCell("A1", 2);
    await addCell("B1", 1);
    await addPrisoner({ name: "Occupant", cellNumber: "B1" });
    const id = (await addPrisoner({ cellNumber: "A1" })).body.prisoner._id;

    const res = await api().put(`/api/prisoners/${id}`).set(auth).send({ cellNumber: "B1", name: "Renamed" });
    expect(res.status).toBe(400);
    expect((await Prisoner.findById(id)).name).toBe("John Doe");
    expect(await cellOf(id)).toBe("A1");
  });

  test("good details and a move are saved together", async () => {
    await addCell("A1", 2);
    await addCell("B1", 2);
    const id = (await addPrisoner({ cellNumber: "A1" })).body.prisoner._id;

    const res = await api().put(`/api/prisoners/${id}`).set(auth).send({ cellNumber: "B1", age: 31 });
    expect(res.status).toBe(200);
    expect(res.body.prisoner).toMatchObject({ cellNumber: "B1", age: 31, name: "John Doe" });
    expect(await occupants("A1")).toEqual([]);
  });
});

describe("deleting a prisoner", () => {
  test("denies their pending visits and rejects their pending transfer, and keeps the rest", async () => {
    const id = (await addPrisoner()).body.prisoner._id;
    const { account: visitor } = await createVisitor();
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const [pending, approved] = await VisitationRequest.create([
      { visitorId: visitor._id, prisonerId: id, visitDate: today, status: "Pending" },
      { visitorId: visitor._id, prisonerId: id, visitDate: new Date(today.getTime() + 86400000), status: "Approved" },
    ]);
    const transfer = await Transfer.create({ prisoner: id, fromFacility: "A", toFacility: "B", transferDate: today });

    expect((await api().delete(`/api/prisoners/${id}`).set(wardenAuth)).status).toBe(200);

    expect((await VisitationRequest.findById(pending._id)).status).toBe("Denied");
    expect((await VisitationRequest.findById(approved._id)).status).toBe("Approved");
    const rejected = await Transfer.findById(transfer._id);
    expect(rejected.status).toBe("Rejected");
    expect(rejected.decisionDate).toBeInstanceOf(Date);
  });
});

describe("sentences and release dates", () => {
  const day = (offset) => {
    const date = new Date();
    date.setUTCHours(0, 0, 0, 0);
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0, 10);
  };

  test("a sentence in months gives the text and the release date", async () => {
    const res = await addPrisoner({ sentenceDuration: undefined, sentenceMonths: 30, admittedOn: "2026-01-31" });
    expect(res.status).toBe(201);
    expect(res.body.prisoner).toMatchObject({
      sentenceMonths: 30,
      lifeSentence: false,
      sentenceDuration: "2 years 6 months",
      admittedOn: "2026-01-31T00:00:00.000Z",
      releaseDate: "2028-07-31T00:00:00.000Z",
    });
  });

  test("sentence text from older clients is read into months; life has no release date", async () => {
    const text = await addPrisoner({ sentenceDuration: "1 year 6 months" });
    expect(text.body.prisoner).toMatchObject({ sentenceMonths: 18, sentenceDuration: "1 year 6 months" });

    const life = await addPrisoner({ sentenceDuration: undefined, lifeSentence: true });
    expect(life.body.prisoner).toMatchObject({ lifeSentence: true, sentenceDuration: "Life" });
    expect(life.body.prisoner.releaseDate).toBeUndefined();
    expect(life.body.prisoner.sentenceMonths).toBeUndefined();
  });

  test("admission defaults to today", async () => {
    const res = await addPrisoner();
    expect(res.body.prisoner.admittedOn).toBe(`${day(0)}T00:00:00.000Z`);
  });

  test.each([
    ["an unreadable sentence", { sentenceDuration: "ten years" }],
    ["no sentence", { sentenceDuration: undefined }],
    ["0 months", { sentenceDuration: undefined, sentenceMonths: 0 }],
    ["2.5 months", { sentenceDuration: undefined, sentenceMonths: 2.5 }],
    ["an admission date in the future", { admittedOn: day(1) }],
    ["an invalid admission date", { admittedOn: "someday" }],
  ])("%s is refused", async (_, fields) => {
    expect((await addPrisoner(fields)).status).toBe(400);
    expect(await Prisoner.countDocuments()).toBe(0);
  });

  test("updating the sentence or admission day moves the release date; life clears it", async () => {
    const id = (await addPrisoner({ sentenceDuration: "2 years", admittedOn: "2025-03-10" })).body.prisoner._id;
    const edit = (body) => api().put(`/api/prisoners/${id}`).set(auth).send(body);

    expect((await edit({ sentenceMonths: 36 })).body.prisoner).toMatchObject({ sentenceDuration: "3 years", releaseDate: "2028-03-10T00:00:00.000Z" });
    expect((await edit({ admittedOn: "2025-04-10" })).body.prisoner.releaseDate).toBe("2028-04-10T00:00:00.000Z");
    expect((await edit({ sentenceDuration: "5 years" })).body.prisoner.sentenceMonths).toBe(60);

    const life = (await edit({ lifeSentence: true })).body.prisoner;
    expect(life).toMatchObject({ lifeSentence: true, sentenceDuration: "Life" });
    expect(life.releaseDate).toBeUndefined();

    expect((await edit({ sentenceDuration: "soon" })).status).toBe(400);
    expect((await edit({ name: "Renamed" })).body.prisoner).toMatchObject({ name: "Renamed", lifeSentence: true });
  });

  test("a record saved with only the text gets months and a release date on its next save", async () => {
    const [old] = await Prisoner.collection.insertMany([{ name: "Old", age: 40, crime: "Theft", sentenceDuration: "4 years" }]).then((r) => Object.values(r.insertedIds));
    const res = await api().put(`/api/prisoners/${old}`).set(auth).send({ age: 41 });
    expect(res.body.prisoner).toMatchObject({ sentenceMonths: 48, age: 41 });
    expect(res.body.prisoner.admittedOn).toBeDefined(); // the day the record was created
    expect(res.body.prisoner.releaseDate).toBeDefined();
  });
});

describe("the prisoner list", () => {
  const seed = async () => {
    await addCell("A1", 5);
    await addCell("B1", 5);
    await addPrisoner({ name: "ali khan", age: 24, crime: "Theft", sentenceDuration: "2 years", admittedOn: "2025-01-01", cellNumber: "B1" });
    await addPrisoner({ name: "Bilal", age: 25, crime: "Fraud", sentenceDuration: "1 year", admittedOn: "2025-01-01", cellNumber: "A1" });
    await addPrisoner({ name: "Chand", age: 44, crime: "Murder", sentenceDuration: "Life" });
    await addPrisoner({ name: "Daud", age: 45, crime: "Car theft", sentenceDuration: "6 months", admittedOn: "2025-01-01" });
  };
  const list = (query) => api().get("/api/prisoners").query(query).set(auth);
  const names = (res) => res.body.data.map((p) => p.name);

  test("answers the first page by name when no page is asked for", async () => {
    await seed();
    const res = await list({});
    expect(names(res)).toEqual(["ali khan", "Bilal", "Chand", "Daud"]); // letter case ignored
    expect(res.body.pagination).toEqual({ page: 1, limit: 10, total: 4, totalPages: 1, hasNextPage: false, hasPrevPage: false });
  });

  test("searches name, crime and cell", async () => {
    await seed();
    expect(names(await list({ q: "THEFT" }))).toEqual(["ali khan", "Daud"]);
    expect(names(await list({ q: "b1" }))).toEqual(["ali khan"]);
    expect(names(await list({ q: ".*" }))).toEqual([]);
  });

  test("filters by cell, no cell, and age group", async () => {
    await seed();
    expect(names(await list({ cell: "a1" }))).toEqual(["Bilal"]);
    expect(names(await list({ cell: "none" }))).toEqual(["Chand", "Daud"]);
    expect(names(await list({ ageGroup: "under-25" }))).toEqual(["ali khan"]);
    expect(names(await list({ ageGroup: "25-44" }))).toEqual(["Bilal", "Chand"]);
    expect(names(await list({ ageGroup: "45-plus", cell: "none" }))).toEqual(["Daud"]);
  });

  test("sorts by age, cell, release date and newest", async () => {
    await seed();
    expect(names(await list({ sort: "age", order: "desc" }))).toEqual(["Daud", "Chand", "Bilal", "ali khan"]);
    expect(names(await list({ sort: "cell" }))).toEqual(["Bilal", "ali khan", "Chand", "Daud"]); // no cell last
    expect(names(await list({ sort: "release" }))).toEqual(["Daud", "Bilal", "ali khan", "Chand"]); // life last
    expect(names(await list({ sort: "release", order: "desc" }))).toEqual(["ali khan", "Bilal", "Daud", "Chand"]);
    expect(names(await list({ sort: "newest" }))).toEqual(["Daud", "Chand", "Bilal", "ali khan"]);
  });

  test("pages", async () => {
    await seed();
    const first = await list({ page: 1, limit: 3 });
    expect(first.body.pagination).toEqual({ page: 1, limit: 3, total: 4, totalPages: 2, hasNextPage: true, hasPrevPage: false });
    expect(names(first)).toEqual(["ali khan", "Bilal", "Chand"]);
    const second = await list({ page: 2, limit: 3 });
    expect(names(second)).toEqual(["Daud"]);
    expect(second.body.pagination).toMatchObject({ page: 2, hasNextPage: false, hasPrevPage: true });
    expect(names(await list({ page: 3, limit: 3 }))).toEqual([]);

    const filtered = await list({ page: 1, cell: "none" });
    expect(filtered.body.pagination).toMatchObject({ total: 2, limit: 10, totalPages: 1 });

    const empty = await list({ page: 1, q: "nobody" });
    expect(empty.body).toEqual({ data: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 1, hasNextPage: false, hasPrevPage: false } });
  });

  test.each([
    [{ sort: "height" }],
    [{ order: "up" }],
    [{ ageGroup: "old" }],
    [{ page: 0 }],
    [{ page: "x" }],
    [{ page: 100001 }],
    [{ page: 1.5 }],
    [{ limit: 101 }],
    [{ limit: 0 }],
    [{ limit: "ten" }],
  ])("refuses %p", async (query) => {
    expect((await list(query)).status).toBe(400);
  });
});
