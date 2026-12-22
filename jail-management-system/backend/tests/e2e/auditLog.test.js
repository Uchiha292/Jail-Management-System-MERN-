// The audit log: every deletion is recorded with who did it and a copy of
// the record, in the same transaction as the delete. Only wardens read it.
const AuditLog = require("../../models/AuditLog");
const Prisoner = require("../../models/Prisoner");
const Cell = require("../../models/Cell");
const VisitationRequest = require("../../models/VisitationRequest");
const { api, createJailer, createVisitor, createWarden, dayFromToday } = require("./helpers");

let warden;
let jailer;
let prisoner;
beforeEach(async () => {
  [warden, jailer] = await Promise.all([createWarden(), createJailer()]);
  prisoner = await Prisoner.create({ name: "John Doe", age: 30, crime: "Theft", sentenceDuration: "2 years" });
});

const readLog = (query = "") => api().get(`/api/audit-log${query}`).set(warden.auth);

test("deleting a prisoner records who did it and the record as it was", async () => {
  expect((await api().delete(`/api/prisoners/${prisoner._id}`).set(jailer.auth)).status).toBe(403);
  expect(await Prisoner.exists({ _id: prisoner._id })).toBeTruthy();
  expect(await AuditLog.countDocuments()).toBe(0);

  expect((await api().delete(`/api/prisoners/${prisoner._id}`).set(warden.auth)).status).toBe(200);

  const res = await readLog();
  expect(res.status).toBe(200);
  expect(res.body.entries).toHaveLength(1);
  expect(res.body.entries[0]).toMatchObject({
    action: "delete",
    entity: "Prisoner",
    entityId: String(prisoner._id),
    label: "John Doe",
    snapshot: { _id: String(prisoner._id), name: "John Doe", crime: "Theft", age: 30 },
    actor: { id: String(warden.account._id), role: "warden", email: warden.account.email },
  });
});

test("records every kind of deletion, newest first", async () => {
  const { account: visitor } = await createVisitor();
  const visit = await VisitationRequest.create({ visitorId: visitor._id, prisonerId: prisoner._id, visitDate: dayFromToday(3) });
  const cell = await Cell.create({ cellNo: "Z9", capacity: 2 });
  const incident = (await api().post("/api/incidents/add").set(jailer.auth).send({ prisoner: prisoner._id, description: "Fight", severity: "High" })).body;
  const guideline = (await api().post("/api/guidelines").set(warden.auth).send({ title: "Bring ID", description: "Original only." })).body.guideline;

  const deletes = [
    [`/api/visitation-request/requests/${visit._id}`, warden],
    [`/api/cells/${cell._id}`, jailer],
    [`/api/incidents/${incident._id}`, jailer],
    [`/api/guidelines/${guideline._id}`, warden],
  ];
  for (const [path, who] of deletes) expect((await api().delete(path).set(who.auth)).status).toBe(200);

  const { entries } = (await readLog()).body;
  expect(entries.map((e) => [e.entity, e.label, e.actor.role])).toEqual([
    ["Guideline", "Bring ID", "warden"],
    ["Incident", expect.stringMatching(/^High incident on \d{4}-\d{2}-\d{2}$/), "jailer"],
    ["Cell", "Cell Z9", "jailer"],
    ["VisitationRequest", expect.stringMatching(/^Visit on /), "warden"],
  ]);

  const cells = (await readLog("?entity=Cell")).body.entries;
  expect(cells).toHaveLength(1);
  expect(cells[0].snapshot).toMatchObject({ cellNo: "Z9", capacity: 2 });
  expect((await readLog("?limit=2")).body.entries).toHaveLength(2);
});

test("a refused or missing delete records nothing", async () => {
  const cell = await Cell.create({ cellNo: "Y1", capacity: 2, prisoners: [prisoner._id] });
  expect((await api().delete(`/api/cells/${cell._id}`).set(jailer.auth)).status).toBe(400);
  expect((await api().delete("/api/prisoners/64b7f0c2a1b2c3d4e5f60718").set(warden.auth)).status).toBe(404);
  expect(await AuditLog.countDocuments()).toBe(0);
});

test("if the log entry cannot be written, nothing is deleted", async () => {
  const save = jest.spyOn(AuditLog.prototype, "save").mockRejectedValue(new Error("disk full"));
  try {
    expect((await api().delete(`/api/prisoners/${prisoner._id}`).set(warden.auth)).status).toBe(500);
  } finally {
    save.mockRestore();
  }
  expect(await Prisoner.exists({ _id: prisoner._id })).toBeTruthy();
});

test.each([["limit=0"], ["limit=501"], ["limit=ten"], ["entity[$ne]=x"]])("refuses %s", async (query) => {
  expect((await readLog(`?${query}`)).status).toBe(400);
});

describe("soft delete", () => {
  const deletePrisoner = (id = prisoner._id) => api().delete(`/api/prisoners/${id}`).set(warden.auth);
  const lastDeletion = async () => (await readLog("?action=delete")).body.entries[0];
  const restore = (entryId) => api().post(`/api/audit-log/${entryId}/restore`).set(warden.auth);

  test("a deleted prisoner stays in the database but is gone from every list, lookup and report", async () => {
    const { auth: visitorAuth } = await createVisitor();
    await api().post("/api/incidents/add").set(jailer.auth).send({ prisoner: prisoner._id, description: "Fight", severity: "High" });
    await deletePrisoner();

    const stored = await Prisoner.collection.findOne({ _id: prisoner._id });
    expect(stored.deletedAt).toBeInstanceOf(Date);

    expect((await api().get("/api/prisoners").set(jailer.auth)).body).toEqual([]);
    expect((await api().get("/api/prisoners?page=1").set(jailer.auth)).body.total).toBe(0);
    expect((await api().get(`/api/prisoners/${prisoner._id}`).set(jailer.auth)).status).toBe(404);
    expect((await api().get(`/api/prisoners/lookup?q=${prisoner._id}`).set(visitorAuth)).body).toEqual([]);
    expect((await api().get("/api/warden-report/prisoner-demographics").set(warden.auth)).body).toEqual([]);
    expect((await api().get("/api/warden-report/incident-frequency").set(warden.auth)).body).toEqual({ data: [] });
    expect((await deletePrisoner()).status).toBe(404); // deleting twice
  });

  test("a deleted prisoner cannot be put in a cell", async () => {
    const cell = await Cell.create({ cellNo: "C1", capacity: 2 });
    await deletePrisoner();
    const res = await api().put("/api/cells/add-prisoner").set(jailer.auth).send({ cellID: cell._id, PrisonerID: prisoner._id });
    expect(res.status).toBe(404);
    expect((await api().put(`/api/prisoners/${prisoner._id}`).set(jailer.auth).send({ cellNumber: "C1" })).status).toBe(404);
    expect((await Cell.findOne({ cellNo: "C1" })).prisoners).toEqual([]);
  });

  test("a warden restores a deleted prisoner, without a cell, once", async () => {
    const cell = await Cell.create({ cellNo: "C2", capacity: 2 });
    expect((await api().put("/api/cells/add-prisoner").set(jailer.auth).send({ cellID: cell._id, PrisonerID: prisoner._id })).status).toBe(200);
    await deletePrisoner();

    const deletion = await lastDeletion();
    expect(deletion.restorable).toBe(true);
    expect((await api().post(`/api/audit-log/${deletion._id}/restore`).set(jailer.auth)).status).toBe(403);

    const res = await restore(deletion._id);
    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Restored John Doe.");

    const back = await api().get(`/api/prisoners/${prisoner._id}`).set(jailer.auth);
    expect(back.status).toBe(200);
    expect(back.body.cellNumber ?? null).toBeNull(); // their place was freed
    expect((await Cell.findOne({ cellNo: "C2" })).prisoners).toEqual([]);

    const again = await restore(deletion._id);
    expect(again.status).toBe(409);
    expect(again.body.message).toMatch(/already been undone/);

    const { entries } = (await readLog()).body;
    expect(entries[0]).toMatchObject({ action: "restore", entity: "Prisoner", entityId: String(prisoner._id), actor: { role: "warden" } });
    expect(entries.find((e) => e._id === deletion._id).restorable).toBe(false);
  });

  test("only the latest deletion of a record can be restored", async () => {
    await deletePrisoner();
    const first = await lastDeletion();
    await restore(first._id);
    await deletePrisoner();
    const second = await lastDeletion();

    const { entries } = (await readLog("?action=delete")).body;
    expect(entries.map((e) => [e._id, e.restorable])).toEqual([[second._id, true], [first._id, false]]);
    expect((await restore(first._id)).status).toBe(409);
    expect((await restore(second._id)).status).toBe(200);
  });

  test("two restores at once bring the record back once", async () => {
    await deletePrisoner();
    const deletion = await lastDeletion();
    const results = await Promise.all([restore(deletion._id), restore(deletion._id)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await AuditLog.countDocuments({ action: "restore" })).toBe(1);
  });

  test("a deleted cell's number can be used again, and then the old cell cannot come back", async () => {
    const cell = await Cell.create({ cellNo: "D4", capacity: 2 });
    await api().delete(`/api/cells/${cell._id}`).set(jailer.auth);
    const deletion = await lastDeletion();

    expect((await api().post("/api/cells/add").set(jailer.auth).send({ cellNo: "D4", capacity: 3 })).status).toBe(201);
    expect((await api().post("/api/cells/add").set(jailer.auth).send({ cellNo: "D4", capacity: 3 })).status).toBe(400);

    const res = await restore(deletion._id);
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/cell numbered D4 exists again/);
    expect(await Cell.countDocuments({ cellNo: "D4" })).toBe(1);
  });

  test("a deleted pending visit does not block asking again for the same day", async () => {
    const visitor = await createVisitor();
    const book = () => api().post("/api/visitation-request/request").set(visitor.auth).send({ prisonerId: prisoner._id, visitDate: dayFromToday(4) });
    const id = (await book()).body.request._id;
    await api().delete(`/api/visitation-request/requests/${id}`).set(warden.auth);
    const deletion = await lastDeletion();

    expect((await book()).status).toBe(201);
    const res = await restore(deletion._id);
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/asked for a visit to this prisoner on that day again/);
  });

  test("incidents and guidelines come back as they were", async () => {
    const incident = (await api().post("/api/incidents/add").set(jailer.auth).send({ prisoner: prisoner._id, description: "Fight", severity: "High" })).body;
    const guideline = (await api().post("/api/guidelines").set(warden.auth).send({ title: "Bring ID", description: "Original only." })).body.guideline;
    await api().delete(`/api/incidents/${incident._id}`).set(jailer.auth);
    await api().delete(`/api/guidelines/${guideline._id}`).set(warden.auth);
    expect((await api().get("/api/guidelines")).body).toEqual([]);

    for (const entry of (await readLog("?action=delete")).body.entries) expect((await restore(entry._id)).status).toBe(200);

    expect((await api().get("/api/guidelines")).body).toEqual([expect.objectContaining({ title: "Bring ID" })]);
    const incidents = (await api().get("/api/incidents").set(jailer.auth)).body;
    expect(incidents).toEqual([expect.objectContaining({ description: "Fight", severity: "High" })]);
  });

  test("refuses to restore what is not a deletion", async () => {
    const { account } = await createJailer();
    await api().patch(`/api/jailer/${account._id}/deactivate`).set(warden.auth);
    const entry = (await readLog()).body.entries[0];
    expect((await restore(entry._id)).status).toBe(400);
    expect((await restore("nope")).status).toBe(400);
    expect((await restore("64b7f0c2a1b2c3d4e5f60718")).status).toBe(404);
  });
});

describe("other actions in the log", () => {
  test("deactivating and reactivating a jailer, without their password", async () => {
    const { account } = await createJailer();
    await api().patch(`/api/jailer/${account._id}/deactivate`).set(warden.auth);
    await api().patch(`/api/jailer/${account._id}/deactivate`).set(warden.auth); // already inactive: not logged
    await api().patch(`/api/jailer/${account._id}/activate`).set(warden.auth);

    const { entries } = (await readLog("?entity=Jailer")).body;
    expect(entries.map((e) => e.action)).toEqual(["reactivate", "deactivate"]);
    expect(entries[1]).toMatchObject({ label: account.name, snapshot: { email: account.email, isActive: false } });
    expect(entries[1].snapshot.password).toBeUndefined();
    expect(entries[1].restorable).toBeUndefined();
  });

  test("approving and rejecting transfers, with the visits approval changed", async () => {
    const Transfer = require("../../models/Transfer");
    const { account: visitor } = await createVisitor();
    await VisitationRequest.create({ visitorId: visitor._id, prisonerId: prisoner._id, visitDate: dayFromToday(8) });
    const approved = await Transfer.create({ prisoner: prisoner._id, fromFacility: "A", toFacility: "B", transferDate: dayFromToday(5) });

    expect((await api().put(`/api/transfer/unapproved-transfers/approve/${approved._id}`).set(warden.auth)).status).toBe(200);
    const rejected = await Transfer.create({ prisoner: prisoner._id, fromFacility: "B", toFacility: "C", transferDate: dayFromToday(9) });
    expect((await api().put(`/api/transfer/unapproved-transfers/reject/${rejected._id}`).set(warden.auth)).status).toBe(200);

    const { entries } = (await readLog("?entity=Transfer")).body;
    expect(entries.map((e) => [e.action, e.label, e.details ?? null])).toEqual([
      ["reject", "John Doe: B to C", null],
      ["approve", "John Doe: A to B", { visitsDenied: 1, visitsCancelled: 0 }],
    ]);
    expect(entries[1].snapshot).toMatchObject({ status: "Approved", toFacility: "B" });
  });

  test.each([["action=destroy"], ["action[$ne]=x"]])("refuses %s", async (query) => {
    expect((await readLog(`?${query}`)).status).toBe(400);
  });
});
