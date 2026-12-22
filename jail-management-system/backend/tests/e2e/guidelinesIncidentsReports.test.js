// Visiting guidelines, incident reports, and the warden's reports built from them.
const Prisoner = require("../../models/Prisoner");
const Incident = require("../../models/Incident");
const { api, createWarden, createJailer } = require("./helpers");

describe("guidelines", () => {
  test("a warden creates, edits and deletes them; anyone can read them", async () => {
    const { auth } = await createWarden();

    const created = await api().post("/api/guidelines").set(auth).send({ title: "  Bring ID ", description: "Original CNIC only." });
    expect(created.status).toBe(201);
    expect(created.body.guideline.title).toBe("Bring ID"); // trimmed
    const id = created.body.guideline._id;

    expect((await api().get("/api/guidelines")).body.data).toHaveLength(1);
    expect((await api().get(`/api/guidelines/${id}`)).body.description).toBe("Original CNIC only.");

    const edited = await api().put(`/api/guidelines/${id}`).set(auth).send({ title: "Bring ID", description: "CNIC or passport." });
    expect(edited.body.guideline.description).toBe("CNIC or passport.");

    expect((await api().delete(`/api/guidelines/${id}`).set(auth)).status).toBe(200);
    expect((await api().get(`/api/guidelines/${id}`)).status).toBe(404);
  });

  test("refuse a blank title or description", async () => {
    const { auth } = await createWarden();
    expect((await api().post("/api/guidelines").set(auth).send({ title: "   ", description: "x" })).status).toBe(400);
    expect((await api().post("/api/guidelines").set(auth).send({ title: "x" })).status).toBe(400);

    const id = (await api().post("/api/guidelines").set(auth).send({ title: "T", description: "D" })).body.guideline._id;
    expect((await api().put(`/api/guidelines/${id}`).set(auth).send({ title: "T", description: " " })).status).toBe(400);
  });

  test.each(["get", "put", "delete"])("%s with a malformed ID answers 400, an unknown one 404", async (method) => {
    const { auth } = await createWarden();
    const body = { title: "T", description: "D" };
    expect((await api()[method]("/api/guidelines/nope").set(auth).send(body)).status).toBe(400);
    expect((await api()[method]("/api/guidelines/64b7f0c2a1b2c3d4e5f60718").set(auth).send(body)).status).toBe(404);
  });
});

describe("incidents", () => {
  let auth;
  let prisoner;
  beforeEach(async () => {
    ({ auth } = await createJailer());
    prisoner = await Prisoner.create({ name: "John Doe", age: 30, crime: "Theft", sentenceDuration: "2 years" });
  });

  test("are reported, listed with the prisoner, updated and deleted", async () => {
    const created = await api().post("/api/incidents/add").set(auth).send({ prisoner: prisoner._id, description: "Fight in the yard", severity: "High" });
    expect(created.status).toBe(201);
    expect(created.body.prisoner.name).toBe("John Doe");
    expect(created.body.date).toBeDefined();
    const id = created.body._id;

    expect((await api().get("/api/incidents").set(auth)).body.data[0].prisoner.name).toBe("John Doe");

    const updated = await api().put(`/api/incidents/${id}`).set(auth).send({ severity: "Low" });
    expect(updated.body).toMatchObject({ severity: "Low", description: "Fight in the yard" });

    expect((await api().delete(`/api/incidents/${id}`).set(auth)).status).toBe(200);
    expect((await api().delete(`/api/incidents/${id}`).set(auth)).status).toBe(404);
    expect((await api().put(`/api/incidents/${id}`).set(auth).send({ severity: "Low" })).status).toBe(404);
  });

  test("need a known prisoner", async () => {
    const res = await api().post("/api/incidents/add").set(auth).send({ prisoner: "64b7f0c2a1b2c3d4e5f60718", description: "x", severity: "Low" });
    expect(res.status).toBe(404);
  });

  const report = (fields = {}, who = auth) =>
    api().post("/api/incidents/add").set(who).send({ prisoner: prisoner._id, description: "Fight in the yard", severity: "High", ...fields });

  test.each([
    ["a malformed prisoner ID", { prisoner: "x" }],
    ["no description", { description: "" }],
    ["an unknown severity", { severity: "Critical" }],
    ["a severity in the wrong case", { severity: "high" }],
  ])("refuse %s with 400", async (_, fields) => {
    expect((await report(fields)).status).toBe(400);
  });

  test("record who reported them, and only that person may change them", async () => {
    const created = await report();
    expect(created.body.reportedBy.name).toMatch(/^Jailer /);
    const id = created.body._id;

    const { auth: otherJailer } = await createJailer();
    const { auth: warden } = await createWarden();
    for (const who of [otherJailer, warden]) {
      const edit = await api().put(`/api/incidents/${id}`).set(who).send({ severity: "Low" });
      expect(edit.status).toBe(403);
      expect((await api().delete(`/api/incidents/${id}`).set(who)).status).toBe(403);
    }
    expect((await api().put(`/api/incidents/${id}`).set(auth).send({ severity: "Low" })).body.severity).toBe("Low");
  });

  test("an incident with no recorded reporter can be changed by a warden only", async () => {
    const old = await Incident.create({ prisoner: prisoner._id, description: "Old record", severity: "Low" });
    const { auth: warden } = await createWarden();

    expect((await api().put(`/api/incidents/${old._id}`).set(auth).send({ severity: "High" })).status).toBe(403);
    expect((await api().put(`/api/incidents/${old._id}`).set(warden).send({ severity: "High" })).status).toBe(200);
  });

  test("updates check the prisoner and the severity, and change nothing else", async () => {
    const id = (await report()).body._id;
    const edit = (body) => api().put(`/api/incidents/${id}`).set(auth).send(body);

    expect((await edit({ prisoner: "64b7f0c2a1b2c3d4e5f60718" })).status).toBe(404);
    expect((await edit({ prisoner: "x" })).status).toBe(400);
    expect((await edit({ severity: "Bad" })).status).toBe(400);
    expect((await api().put("/api/incidents/x").set(auth).send({ severity: "Low" })).status).toBe(400);

    const { account: someoneElse } = await createJailer();
    await edit({ reportedBy: someoneElse._id, description: "Updated" });
    const saved = await Incident.findById(id);
    expect(saved.description).toBe("Updated");
    expect(String(saved.reportedBy)).not.toBe(String(someoneElse._id));
  });
});

describe("warden reports", () => {
  test("count incidents per prisoner and prisoners per age group", async () => {
    const { auth: warden } = await createWarden();
    const { auth: jailer } = await createJailer();
    const make = (name, age) => Prisoner.create({ name, age, crime: "Theft", sentenceDuration: "1 year" });
    const [young, middle] = await Promise.all([make("Young", 20), make("Middle", 30), make("Older", 50), make("Teen", 19)]);

    const report = (prisoner) =>
      api().post("/api/incidents/add").set(jailer).send({ prisoner: prisoner._id, description: "x", severity: "Low" });
    await report(young);
    await report(young);
    await report(middle);

    const frequency = await api().get("/api/warden-report/incident-frequency").set(warden);
    expect(frequency.status).toBe(200);
    const counts = Object.fromEntries(frequency.body.data.map((d) => [d.prisonerName, d.incidentCount]));
    expect(counts).toEqual({ Young: 2, Middle: 1 });

    const ages = await api().get("/api/warden-report/prisoner-demographics").set(warden);
    const groups = Object.fromEntries(ages.body.map((g) => [g._id, g.count]));
    expect(groups).toEqual({ "Under 25": 2, "25-44": 1, "45+": 1 });
  });

  test("are empty when there is nothing to count", async () => {
    const { auth } = await createWarden();
    expect((await api().get("/api/warden-report/incident-frequency").set(auth)).body).toMatchObject({ data: [], totalIncidents: 0, pagination: { total: 0 } });
    expect((await api().get("/api/warden-report/prisoner-demographics").set(auth)).body).toEqual([]);
  });
});
