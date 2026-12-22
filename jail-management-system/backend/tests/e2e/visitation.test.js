// Visits: a visitor books one for themselves, staff approve or deny it once.
const Prisoner = require("../../models/Prisoner");
const VisitationRequest = require("../../models/VisitationRequest");
const Transfer = require("../../models/Transfer");
const { api, createJailer, createVisitor, createWarden, dayFromToday } = require("./helpers");

let visitor;
let jailer;
let prisoner;
beforeEach(async () => {
  [visitor, jailer] = await Promise.all([createVisitor(), createJailer()]);
  prisoner = await Prisoner.create({ name: "John Doe", age: 30, crime: "Theft", sentenceDuration: "2 years", cellNumber: "A1" });
});

const book = (fields = {}, who = visitor) =>
  api()
    .post("/api/visitation-request/request")
    .set(who.auth)
    .send({ prisonerId: prisoner._id, visitDate: dayFromToday(3), ...fields });

const review = (decision, id) =>
  api().put(`/api/visitation-requests/${decision}`).set(jailer.auth).send({ VisitationRequestID: id });

test("a visitor books a visit for themselves, whatever the body says", async () => {
  const someoneElse = await createVisitor();

  const res = await book({ visitorId: someoneElse.account._id });

  expect(res.status).toBe(201);
  expect(res.body.request).toMatchObject({ status: "Pending", visitorId: String(visitor.account._id) });
});

test("today counts as a valid visit date", async () => {
  expect((await book({ visitDate: dayFromToday(0) })).status).toBe(201);
});

test.each([
  ["a date in the past", { visitDate: dayFromToday(-1) }, 400],
  ["an invalid date", { visitDate: "someday" }, 400],
  ["no date", { visitDate: undefined }, 400],
  ["a malformed prisoner ID", { prisonerId: "nope" }, 400],
  ["an unknown prisoner", { prisonerId: "64b7f0c2a1b2c3d4e5f60718" }, 404],
])("refuses %s", async (_, fields, status) => {
  expect((await book(fields)).status).toBe(status);
  expect(await VisitationRequest.countDocuments()).toBe(0);
});

describe("visit history", () => {
  test("a visitor sees their own visits, newest first, with the prisoner's name", async () => {
    await book({ visitDate: dayFromToday(1) });
    await book({ visitDate: dayFromToday(5) });

    const res = await api().get(`/api/visitation-request/history/${visitor.account.email}`).set(visitor.auth);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data[0].visitDate > res.body.data[1].visitDate).toBe(true);
    expect(res.body.data[0].prisonerId).toMatchObject({ name: "John Doe", crime: "Theft" });
    expect(res.body.pagination).toMatchObject({ total: 2, totalPages: 1 });
  });

  test("a visitor cannot see someone else's history; staff can", async () => {
    const other = await createVisitor();
    await book({}, other);
    const path = `/api/visitation-request/history/${other.account.email}`;

    expect((await api().get(path).set(visitor.auth)).status).toBe(403);
    expect((await api().get(path).set(jailer.auth)).body.data).toHaveLength(1);
    expect((await api().get("/api/visitation-request/history/nobody@test.com").set(jailer.auth)).status).toBe(404);
  });
});

describe("staff review", () => {
  test("the queue shows the visitor's and the prisoner's details", async () => {
    await book();
    const res = await api().get("/api/visitation-requests").set(jailer.auth);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].visitorId).toMatchObject({ name: visitor.account.name, email: visitor.account.email });
    expect(res.body.data[0].prisonerId).toMatchObject({ name: "John Doe", cellNumber: "A1" });
    expect(res.body.data[0].visitorId).not.toHaveProperty("password");
    expect(res.body.counts).toEqual({ Pending: 1, Approved: 0, Denied: 0, Cancelled: 0 });
  });

  test("a request is approved once and cannot then be denied", async () => {
    const id = (await book()).body.request._id;

    const approved = await review("approve", id);
    expect(approved.status).toBe(200);
    expect(approved.body.GivenCell.status).toBe("Approved");

    const denied = await review("deny", id);
    expect(denied.status).toBe(409);
    expect(denied.body.request.status).toBe("Approved");
  });

  test("two staff deciding at once: only the first decision counts", async () => {
    const id = (await book()).body.request._id;

    const results = await Promise.all([review("approve", id), review("deny", id)]);

    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const final = (await VisitationRequest.findById(id)).status;
    expect(results.find((r) => r.status === 200).body.GivenCell.status).toBe(final);
  });

  test("a visit whose date has passed can be denied but not approved", async () => {
    const old = await VisitationRequest.create({
      visitorId: visitor.account._id,
      prisonerId: prisoner._id,
      visitDate: new Date(dayFromToday(-2)),
    });

    const approve = await review("approve", old._id);
    expect(approve.status).toBe(409);
    expect(approve.body.message).toMatch(/date has passed/);

    expect((await review("deny", old._id)).status).toBe(200);
  });

  test("deciding a malformed or unknown request answers 400 or 404", async () => {
    expect((await review("approve", "nope")).status).toBe(400);
    expect((await review("deny", "64b7f0c2a1b2c3d4e5f60718")).status).toBe(404);
  });

  test("requests can also be read, decided and deleted by ID", async () => {
    const id = (await book()).body.request._id;
    const base = `/api/visitation-request/requests`;

    expect((await api().get(base).set(jailer.auth)).body.data).toHaveLength(1);
    expect((await api().get(`${base}/${id}`).set(jailer.auth)).body.status).toBe("Pending");

    expect((await api().put(`${base}/${id}`).set(jailer.auth).send({ status: "Maybe" })).status).toBe(400);
    expect((await api().put(`${base}/${id}`).set(jailer.auth).send({ status: "Denied" })).body.request.status).toBe("Denied");
    expect((await api().put(`${base}/${id}`).set(jailer.auth).send({ status: "Approved" })).status).toBe(409);

    // Deleting is for wardens
    const warden = await createWarden();
    expect((await api().delete(`${base}/${id}`).set(jailer.auth)).status).toBe(403);
    expect((await api().delete(`${base}/${id}`).set(warden.auth)).status).toBe(200);
    expect((await api().get(`${base}/${id}`).set(jailer.auth)).status).toBe(404);
    expect((await api().delete(`${base}/${id}`).set(warden.auth)).status).toBe(404);
    expect((await api().get(`${base}/nope`).set(jailer.auth)).status).toBe(400);
  });
});

describe("one request per visitor, prisoner and day", () => {
  test("a second request for the same day is refused, at any time of day", async () => {
    expect((await book({ visitDate: dayFromToday(3) })).status).toBe(201);
    const again = await book({ visitDate: `${dayFromToday(3)}T15:30:00Z` });
    expect(again.status).toBe(409);
    expect(again.body.message).toMatch(/already requested/);

    // Another day, or another visitor, is fine
    expect((await book({ visitDate: dayFromToday(4) })).status).toBe(201);
    expect((await book({}, await createVisitor())).status).toBe(201);
  });

  test("two identical requests sent at once: only one is saved", async () => {
    const statuses = (await Promise.all([book(), book(), book()])).map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409, 409]);
    expect(await VisitationRequest.countDocuments()).toBe(1);
  });

  test("an approved request blocks a new one; a denied one does not", async () => {
    const first = (await book()).body.request._id;
    await review("approve", first);
    expect((await book()).status).toBe(409);

    const other = (await book({ visitDate: dayFromToday(6) })).body.request._id;
    await review("deny", other);
    expect((await book({ visitDate: dayFromToday(6) })).status).toBe(201);
  });

  test("visit days are stored as midnight UTC", async () => {
    const res = await book({ visitDate: `${dayFromToday(2)}T22:15:00Z` });
    expect(res.body.request.visitDate).toBe(`${dayFromToday(2)}T00:00:00.000Z`);
  });
});

describe("history by email", () => {
  test("ignores letter case", async () => {
    await book();
    const res = await api().get(`/api/visitation-request/history/${visitor.account.email.toUpperCase()}`).set(visitor.auth);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
  });
});

describe("after an approved transfer", () => {
  const approveTransfer = async (days) => {
    const warden = await createWarden();
    const transfer = await Transfer.create({ prisoner: prisoner._id, fromFacility: "A", toFacility: "B", transferDate: dayFromToday(days) });
    return api().put(`/api/transfer/unapproved-transfers/approve/${transfer._id}`).set(warden.auth);
  };

  test("visits from the transfer day on are refused; earlier ones are fine", async () => {
    await approveTransfer(5);

    expect((await book({ visitDate: dayFromToday(4) })).status).toBe(201);
    const onTheDay = await book({ visitDate: dayFromToday(5) });
    expect(onTheDay.status).toBe(409);
    expect(onTheDay.body.message).toMatch(/transferred/);
    expect((await book({ visitDate: dayFromToday(9) })).status).toBe(409);
  });

  test("approving it denies pending visits from that day on, and those cannot be approved", async () => {
    const before = (await book({ visitDate: dayFromToday(2) })).body.request._id;
    const after = (await book({ visitDate: dayFromToday(6) })).body.request._id;

    const approved = await approveTransfer(5);
    expect(approved.body.visitsDenied).toBe(1);

    expect((await VisitationRequest.findById(before)).status).toBe("Pending");
    expect((await VisitationRequest.findById(after)).status).toBe("Denied");
    expect((await review("approve", before)).status).toBe(200);
  });

  test("approving it cancels approved visits from that day on and keeps earlier ones", async () => {
    const before = (await book({ visitDate: dayFromToday(2) })).body.request._id;
    const after = (await book({ visitDate: dayFromToday(6) })).body.request._id;
    await review("approve", before);
    await review("approve", after);

    const approved = await approveTransfer(5);
    expect(approved.body).toMatchObject({ visitsDenied: 0, visitsCancelled: 1 });

    expect((await VisitationRequest.findById(before)).status).toBe("Approved");
    expect((await VisitationRequest.findById(after)).status).toBe("Cancelled");
    // A cancelled visit is final
    expect((await review("deny", after)).status).toBe(409);
  });

  test("a visit approved at the same moment as the transfer does not survive it", async () => {
    for (let i = 0; i < 10; i++) {
      const visit = await VisitationRequest.create({ visitorId: visitor.account._id, prisonerId: prisoner._id, visitDate: dayFromToday(6 + i) });
      const warden = await createWarden();
      const transfer = await Transfer.create({ prisoner: prisoner._id, fromFacility: "A", toFacility: "B", transferDate: dayFromToday(5) });

      const [visitRes, transferRes] = await Promise.all([
        review("approve", visit._id),
        api().put(`/api/transfer/unapproved-transfers/approve/${transfer._id}`).set(warden.auth),
      ]);

      expect(transferRes.status).toBe(200);
      expect([200, 409]).toContain(visitRes.status);
      expect(["Denied", "Cancelled"]).toContain((await VisitationRequest.findById(visit._id)).status);
      await Transfer.deleteMany({});
    }
  });

  test("a pending visit cannot be approved once a transfer before it is approved", async () => {
    const visit = (await book({ visitDate: dayFromToday(6) })).body.request._id;
    // Approved straight in the database, so the visit stays pending
    await Transfer.create({ prisoner: prisoner._id, fromFacility: "A", toFacility: "B", transferDate: dayFromToday(5), status: "Approved" });

    const res = await review("approve", visit);
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/Deny this request instead/);
    expect((await review("deny", visit)).status).toBe(200);
  });

  test("a rejected transfer blocks nothing", async () => {
    await Transfer.create({ prisoner: prisoner._id, fromFacility: "A", toFacility: "B", transferDate: dayFromToday(1), status: "Rejected" });
    expect((await book({ visitDate: dayFromToday(3) })).status).toBe(201);
  });
});

test("staff cannot set a status other than Approved or Denied by ID", async () => {
  const id = (await book()).body.request._id;
  for (const status of ["Cancelled", "Pending"]) {
    const res = await api().put(`/api/visitation-request/requests/${id}`).set(jailer.auth).send({ status });
    expect(res.status).toBe(400);
  }
  expect((await VisitationRequest.findById(id)).status).toBe("Pending");
});

describe("limits on booking", () => {
  test("a visit can be booked up to 90 days ahead, not further", async () => {
    expect((await book({ visitDate: dayFromToday(90) })).status).toBe(201);
    const tooFar = await book({ visitDate: dayFromToday(91) });
    expect(tooFar.status).toBe(400);
    expect(tooFar.body.message).toMatch(/90 days ahead/);
  });

  test("a visitor may have 10 requests waiting; decided or past ones don't count", async () => {
    for (let i = 1; i <= 10; i++) expect((await book({ visitDate: dayFromToday(i) })).status).toBe(201);

    const eleventh = await book({ visitDate: dayFromToday(11) });
    expect(eleventh.status).toBe(409);
    expect(eleventh.body.message).toMatch(/10 requests waiting/);

    // Another visitor is not affected
    const other = await createVisitor();
    expect((await book({ visitDate: dayFromToday(11) }, other)).status).toBe(201);

    // Once one is decided, there is room again
    const first = await VisitationRequest.findOne({ visitorId: visitor.account._id, visitDate: new Date(dayFromToday(1)) });
    await review("deny", first._id);
    expect((await book({ visitDate: dayFromToday(11) })).status).toBe(201);

    // Full again; a pending request whose day has passed does not count
    expect((await book({ visitDate: dayFromToday(12) })).status).toBe(409);
    await VisitationRequest.updateOne({ visitorId: visitor.account._id, visitDate: new Date(dayFromToday(2)) }, { visitDate: new Date(dayFromToday(-2)) });
    expect((await book({ visitDate: dayFromToday(12) })).status).toBe(201);
  });
});
