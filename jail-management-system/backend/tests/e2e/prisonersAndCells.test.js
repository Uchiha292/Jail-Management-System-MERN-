// Prisoners and cells: a prisoner's cell is recorded both in Cell.prisoners
// and as Prisoner.cellNumber, and every route must keep the two in step and
// respect each cell's capacity.
const Cell = require("../../models/Cell");
const Prisoner = require("../../models/Prisoner");
const { api, createJailer, createVisitor } = require("./helpers");

let auth;
beforeEach(async () => {
  ({ auth } = await createJailer());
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

    expect((await api().get("/api/prisoners").set(auth)).body).toHaveLength(1);
    expect((await api().get(`/api/prisoners/${id}`).set(auth)).body.name).toBe("John Doe");

    const updated = await api().put(`/api/prisoners/${id}`).set(auth).send({ age: 31, crime: "Fraud" });
    expect(updated.status).toBe(200);
    expect(updated.body.prisoner).toMatchObject({ name: "John Doe", age: 31, crime: "Fraud" });

    expect((await api().delete(`/api/prisoners/${id}`).set(auth)).status).toBe(200);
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
    expect((await api()[method]("/api/prisoners/not-an-id").set(auth).send({})).status).toBe(400);
    expect((await api()[method]("/api/prisoners/64b7f0c2a1b2c3d4e5f60718").set(auth).send({})).status).toBe(404);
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
    expect(cells.body[0].prisoners[0].name).toBe("John Doe"); // populated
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

    await api().delete(`/api/prisoners/${id}`).set(auth);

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
