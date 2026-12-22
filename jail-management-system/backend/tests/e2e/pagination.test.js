// Every list answers one page, { data, pagination }, never a whole collection;
const mongoose = require("mongoose");
// and the staff dashboard counts in the database instead.
const Cell = require("../../models/Cell");
const Guideline = require("../../models/Guideline");
const Incident = require("../../models/Incident");
const Jailer = require("../../models/Jailer");
const Prisoner = require("../../models/Prisoner");
const Transfer = require("../../models/Transfer");
const VisitationRequest = require("../../models/VisitationRequest");
const AuditLog = require("../../models/AuditLog");
const { api, createWarden, createJailer, createVisitor, dayFromToday } = require("./helpers");

let warden;
let jailer;
beforeEach(async () => {
  [warden, jailer] = await Promise.all([createWarden(), createJailer()]);
});

const makePrisoners = (count, fields = {}) =>
  Prisoner.insertMany(
    Array.from({ length: count }, (_, i) => ({ name: `P${String(i).padStart(2, "0")}`, age: 30, crime: "Theft", sentenceDuration: "1 year", ...fields }))
  );

const LISTS = [
  ["/api/prisoners", () => jailer.auth],
  ["/api/cells", () => jailer.auth],
  ["/api/incidents", () => jailer.auth],
  ["/api/guidelines", () => ({})],
  ["/api/jailer", () => warden.auth],
  ["/api/visitors", () => jailer.auth],
  ["/api/transfer/history", () => jailer.auth],
  ["/api/transfer/unapproved-transfers", () => jailer.auth],
  ["/api/visitation-requests", () => jailer.auth],
  ["/api/visitation-request/requests", () => jailer.auth],
  ["/api/audit-log", () => warden.auth],
  ["/api/warden-report/incident-frequency", () => warden.auth],
];

describe.each(LISTS)("GET %s", (path, auth) => {
  test("answers a page with the pagination block", async () => {
    const res = await api().get(path).set(auth());
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.pagination).toEqual({
      page: 1,
      limit: 10,
      total: expect.any(Number),
      totalPages: expect.any(Number),
      hasNextPage: expect.any(Boolean),
      hasPrevPage: false,
    });
  });

  test.each([["page=0"], ["page=x"], ["limit=0"], ["limit=101"], ["limit=1.5"]])("refuses ?%s", async (query) => {
    const res = await api().get(`${path}?${query}`).set(auth());
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/page|limit/);
  });
});

test("pages walk the whole list in order, with nothing missed or repeated", async () => {
  await makePrisoners(23);
  const seen = [];
  for (let page = 1; page <= 3; page += 1) {
    const res = await api().get(`/api/prisoners?page=${page}&limit=10`).set(jailer.auth);
    expect(res.body.pagination).toEqual({
      page,
      limit: 10,
      total: 23,
      totalPages: 3,
      hasNextPage: page < 3,
      hasPrevPage: page > 1,
    });
    seen.push(...res.body.data.map((p) => p.name));
  }
  expect(seen).toEqual(Array.from({ length: 23 }, (_, i) => `P${String(i).padStart(2, "0")}`));
  expect((await api().get("/api/prisoners?page=4&limit=10").set(jailer.auth)).body.data).toEqual([]);
});

test("the default page is 10 long and the largest is 100", async () => {
  await makePrisoners(105);
  expect((await api().get("/api/prisoners").set(jailer.auth)).body.data).toHaveLength(10);
  const big = await api().get("/api/prisoners?limit=100").set(jailer.auth);
  expect(big.body.data).toHaveLength(100);
  expect(big.body.pagination).toMatchObject({ total: 105, totalPages: 2, hasNextPage: true });
});

test("cells come in number order: 2 before 10", async () => {
  await Cell.insertMany(["10", "2", "A1", "1"].map((cellNo) => ({ cellNo, capacity: 2, prisoners: [] })));
  const res = await api().get("/api/cells").set(jailer.auth);
  expect(res.body.data.map((c) => c.cellNo)).toEqual(["1", "2", "10", "A1"]);
});

describe("visit lists", () => {
  let visitor;
  let prisoner;
  beforeEach(async () => {
    visitor = await createVisitor();
    [prisoner] = await makePrisoners(1);
  });
  const visit = (days, status = "Pending", who = visitor) =>
    VisitationRequest.create({ visitorId: who.account._id, prisonerId: prisoner._id, visitDate: dayFromToday(days), status });

  test("the review queue filters by status and counts every status", async () => {
    await visit(5);
    await visit(1);
    await visit(3, "Approved");
    await visit(-2, "Denied");

    const pending = await api().get("/api/visitation-requests?status=Pending").set(jailer.auth);
    expect(pending.body.data.map((r) => r.status)).toEqual(["Pending", "Pending"]);
    // Soonest first: those need deciding first
    expect(pending.body.data[0].visitDate < pending.body.data[1].visitDate).toBe(true);
    expect(pending.body.counts).toEqual({ Pending: 2, Approved: 1, Denied: 1, Cancelled: 0 });
    expect(pending.body.pagination.total).toBe(2);

    const all = await api().get("/api/visitation-requests").set(jailer.auth);
    expect(all.body.pagination.total).toBe(4);
    // Latest visit first
    expect(all.body.data.map((r) => r.visitDate)).toEqual([...all.body.data.map((r) => r.visitDate)].sort().reverse());

    expect((await api().get("/api/visitation-requests?status=Maybe").set(jailer.auth)).status).toBe(400);
  });

  test("a visitor's history splits into upcoming and past", async () => {
    await visit(4);
    await visit(0, "Approved");
    await visit(-1, "Denied");
    await visit(-6, "Approved");
    const history = (query) =>
      api().get(`/api/visitation-request/history/${visitor.account.email}?${query}`).set(visitor.auth);

    const upcoming = await history("when=upcoming");
    expect(upcoming.body.data.map((v) => v.status)).toEqual(["Approved", "Pending"]); // today first
    const past = await history("when=past");
    expect(past.body.data.map((v) => v.status)).toEqual(["Denied", "Approved"]); // latest first
    expect((await history("when=upcoming&status=Pending")).body.pagination.total).toBe(1);
    expect((await history("status=Pending,Approved")).body.pagination.total).toBe(3);
    expect((await history("status=Pending,Lost")).status).toBe(400);
    expect((await history("status=")).status).toBe(400);
    expect((await history("limit=1")).body.pagination).toMatchObject({ total: 4, totalPages: 4, hasNextPage: true });
    expect((await history("when=soon")).status).toBe(400);
    expect((await history("status=Lost")).status).toBe(400);
  });
});

test("incidents filter by severity and count each severity", async () => {
  const [prisoner] = await makePrisoners(1);
  const at = (days) => new Date(Date.now() - days * 86400000);
  await Incident.insertMany([
    { prisoner: prisoner._id, description: "a", severity: "High", date: at(3) },
    { prisoner: prisoner._id, description: "b", severity: "Low", date: at(1) },
    { prisoner: prisoner._id, description: "c", severity: "High", date: at(2) },
  ]);

  const high = await api().get("/api/incidents?severity=High").set(jailer.auth);
  expect(high.body.data.map((i) => i.description)).toEqual(["c", "a"]); // newest first
  expect(high.body.data[0].prisoner.name).toBe("P00");
  expect(high.body.counts).toEqual({ Low: 1, Medium: 0, High: 2 });
  expect((await api().get("/api/incidents?severity=Huge").set(jailer.auth)).status).toBe(400);
});

test("transfer history filters by status", async () => {
  const [a, b] = await makePrisoners(2);
  await Transfer.create({ prisoner: a._id, fromFacility: "X", toFacility: "Y", transferDate: dayFromToday(3) });
  await Transfer.create({ prisoner: b._id, fromFacility: "X", toFacility: "Y", transferDate: dayFromToday(5), status: "Rejected" });

  const rejected = await api().get("/api/transfer/history?status=Rejected").set(jailer.auth);
  expect(rejected.body.data.map((t) => t.prisoner.name)).toEqual(["P01"]);
  expect((await api().get(`/api/transfer/history/${a._id}?status=Pending`).set(jailer.auth)).body.pagination.total).toBe(1);
  expect((await api().get("/api/transfer/history?status=Lost").set(jailer.auth)).status).toBe(400);

  await Transfer.create({ prisoner: a._id, fromFacility: "Y", toFacility: "Adiala", transferDate: dayFromToday(9), status: "Approved" });
  expect((await api().get("/api/transfer/facilities").set(jailer.auth)).body).toEqual({ data: ["Adiala", "X", "Y"] });
});

test("the incident frequency report pages prisoners, most incidents first, and totals them all", async () => {
  const prisoners = await makePrisoners(3);
  const incidents = (prisoner, n) => Array.from({ length: n }, () => ({ prisoner: prisoner._id, description: "x", severity: "Low" }));
  await Incident.insertMany([...incidents(prisoners[0], 1), ...incidents(prisoners[1], 3), ...incidents(prisoners[2], 2)]);

  const first = await api().get("/api/warden-report/incident-frequency?limit=2").set(warden.auth);
  expect(first.body.data.map((r) => [r.prisonerName, r.incidentCount])).toEqual([["P01", 3], ["P02", 2]]);
  expect(first.body.pagination).toMatchObject({ total: 3, totalPages: 2 });
  expect(first.body.totalIncidents).toBe(6);
  const second = await api().get("/api/warden-report/incident-frequency?limit=2&page=2").set(warden.auth);
  expect(second.body.data.map((r) => r.prisonerName)).toEqual(["P00"]);
});

describe("incidents by month", () => {
  test("counts the last 12 months, oldest first, in the time zone asked for", async () => {
    const [prisoner] = await makePrisoners(1);
    const now = new Date();
    const thisMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 15));
    const lastYear = new Date(Date.UTC(now.getUTCFullYear() - 1, now.getUTCMonth(), 15)); // 12 months back: not shown
    await Incident.insertMany([
      { prisoner: prisoner._id, description: "a", severity: "Low", date: thisMonth },
      { prisoner: prisoner._id, description: "b", severity: "Low", date: thisMonth },
      { prisoner: prisoner._id, description: "c", severity: "Low", date: lastYear },
    ]);

    const res = await api().get("/api/warden-report/incidents-by-month?timeZone=UTC").set(warden.auth);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(12);
    expect(res.body.data[11]).toEqual({ year: now.getUTCFullYear(), month: now.getUTCMonth() + 1, count: 2 });
    expect(res.body.data.reduce((sum, m) => sum + m.count, 0)).toBe(2);
  });

  test("an incident just after midnight on the 1st counts in the month it was there", async () => {
    const [prisoner] = await makePrisoners(1);
    const now = new Date();
    // 1st of this month, 00:30 in Karachi (UTC+5) is still last month in UTC.
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) - 4.5 * 3600000);
    if (start > now) return; // the first half hour of a month: nothing to test yet
    await Incident.create({ prisoner: prisoner._id, description: "a", severity: "Low", date: start });

    const karachi = (await api().get("/api/warden-report/incidents-by-month?timeZone=Asia/Karachi").set(warden.auth)).body.data;
    const utc = (await api().get("/api/warden-report/incidents-by-month").set(warden.auth)).body.data;
    expect(karachi[11].count).toBe(1);
    expect(utc[11].count).toBe(0);
    expect(utc[10].count).toBe(1);
  });

  test.each([["Mars/Olympus"], ["x".repeat(65)]])("refuses the time zone %s", async (timeZone) => {
    const res = await api().get("/api/warden-report/incidents-by-month").query({ timeZone }).set(warden.auth);
    expect(res.status).toBe(400);
  });
});

describe("the dashboard", () => {
  const today = () => new Date().toISOString().slice(0, 10);

  test("is empty but complete on an empty database", async () => {
    const res = await api().get("/api/dashboard").set(jailer.auth);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      visits: { pendingCount: 0, dueSoonCount: 0, overdueCount: 0, pending: [] },
      cells: { cellCount: 0, capacity: 0, occupied: 0, free: 0, percent: 0, fullCount: 0, full: [] },
      prisoners: { total: 0, unassignedCount: 0, unassigned: [] },
      incidents: { weekCount: 0, weekHighCount: 0, recent: [] },
    });
  });

  test("counts visits, cells, prisoners and incidents", async () => {
    const visitor = await createVisitor();
    const prisoners = await makePrisoners(4);
    await Cell.create({ cellNo: "10", capacity: 2, prisoners: [prisoners[0]._id, prisoners[1]._id] });
    await Cell.create({ cellNo: "2", capacity: 1, prisoners: [prisoners[2]._id] });
    await Cell.create({ cellNo: "3", capacity: 5, prisoners: [] });
    await Prisoner.updateMany({ _id: { $in: prisoners.slice(0, 3).map((p) => p._id) } }, { cellNumber: "10" });

    const visit = (days, status = "Pending") =>
      VisitationRequest.create({ visitorId: visitor.account._id, prisonerId: prisoners[0]._id, visitDate: dayFromToday(days), status });
    await visit(0);
    await visit(2);
    await visit(3);
    await visit(-1);
    await visit(1, "Approved");

    const ago = (days) => new Date(Date.now() - days * 86400000);
    await Incident.insertMany([
      { prisoner: prisoners[0]._id, description: "a", severity: "High", date: ago(1) },
      { prisoner: prisoners[0]._id, description: "b", severity: "Low", date: ago(6) },
      { prisoner: prisoners[0]._id, description: "c", severity: "High", date: ago(10) },
    ]);

    const res = await api().get(`/api/dashboard?today=${today()}`).set(jailer.auth);
    expect(res.status).toBe(200);
    const { visits, cells, prisoners: p, incidents } = res.body;

    expect(visits).toMatchObject({ pendingCount: 4, dueSoonCount: 2, overdueCount: 1 });
    expect(visits.pending).toHaveLength(4);
    expect(visits.pending[0].visitorId.name).toBe(visitor.account.name);
    expect(visits.pending[0].prisonerId.name).toBe("P00");
    expect(visits.pending.map((v) => v.visitDate)).toEqual([...visits.pending.map((v) => v.visitDate)].sort());

    expect(cells).toEqual({
      cellCount: 3,
      capacity: 8,
      occupied: 3,
      free: 5,
      percent: 38,
      fullCount: 2,
      full: [
        expect.objectContaining({ cellNo: "2", capacity: 1, prisonerCount: 1 }),
        expect.objectContaining({ cellNo: "10", capacity: 2, prisonerCount: 2 }),
      ],
    });

    expect(p).toMatchObject({ total: 4, unassignedCount: 1, unassigned: [expect.objectContaining({ name: "P03" })] });

    expect(incidents).toMatchObject({ weekCount: 2, weekHighCount: 1 });
    expect(incidents.recent.map((i) => i.description)).toEqual(["a", "b", "c"]);
    expect(incidents.recent[0].prisoner.name).toBe("P00");

    // Transfers and jailers are the warden's
    expect(res.body).not.toHaveProperty("transfers");
    expect(res.body).not.toHaveProperty("jailers");
  });

  test("a warden also sees transfers to decide and jailer accounts", async () => {
    const [prisoner] = await makePrisoners(1);
    await Transfer.create({ prisoner: prisoner._id, fromFacility: "X", toFacility: "Y", transferDate: dayFromToday(3) });
    await Jailer.updateOne({ _id: jailer.account._id }, { isActive: false });
    await createJailer();

    const res = await api().get("/api/dashboard").set(warden.auth);
    expect(res.body.transfers).toMatchObject({ pendingCount: 1, pending: [expect.objectContaining({ fromFacility: "X" })] });
    expect(res.body.transfers.pending[0].prisoner.name).toBe("P00");
    expect(res.body.jailers).toEqual({ total: 2, active: 1 });
  });

  test("leaves out deleted records", async () => {
    const prisoners = await makePrisoners(2);
    await Prisoner.updateOne({ _id: prisoners[0]._id }, { deletedAt: new Date() });
    await Guideline.create({ title: "x", description: "y" });
    expect((await api().get("/api/dashboard").set(jailer.auth)).body.prisoners.total).toBe(1);
  });

  test.each([["yesterday"], ["2026-02-30"], ["1999-01-01"]])("refuses today=%s", async (value) => {
    expect((await api().get("/api/dashboard").query({ today: value }).set(jailer.auth)).status).toBe(400);
  });
});

test("the audit log pages its entries, newest first", async () => {
  const entries = Array.from({ length: 12 }, (_, i) => ({
    action: "delete",
    entity: "Guideline",
    entityId: new mongoose.Types.ObjectId(),
    label: `G${i}`,
    snapshot: {},
    actor: { id: warden.account._id, role: "warden" },
    at: new Date(Date.now() - (12 - i) * 1000),
  }));
  await AuditLog.insertMany(entries);
  const first = await api().get("/api/audit-log?limit=5").set(warden.auth);
  expect(first.body.data.map((e) => e.label)).toEqual(["G11", "G10", "G9", "G8", "G7"]);
  expect(first.body.pagination).toMatchObject({ total: 12, totalPages: 3, hasNextPage: true });
  const last = await api().get("/api/audit-log?limit=5&page=3").set(warden.auth);
  expect(last.body.data.map((e) => e.label)).toEqual(["G1", "G0"]);
});
