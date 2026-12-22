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
