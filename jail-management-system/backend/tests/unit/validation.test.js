// The formats checked at sign-up and when adding accounts (services/validation.js).
const { readEmail, readCnic, readContact, readDay, readText, readTextIfSent } = require("../../services/validation");

describe("readEmail", () => {
  test.each([
    ["  Ali@Example.COM ", "ali@example.com"],
    ["a.b+c@mail.co.uk", "a.b+c@mail.co.uk"],
  ])("accepts %p as %p", (input, value) => {
    expect(readEmail(input)).toEqual({ value });
  });

  test.each([[""], ["ali"], ["ali@"], ["ali@example"], ["a li@example.com"], [undefined], [42]])("refuses %p", (input) => {
    expect(readEmail(input).problem).toBe("Enter a valid email address.");
  });
});

describe("readCnic", () => {
  test.each([["35202-1234567-1"], ["3520212345671"], ["35202 1234567 1"]])("accepts %p, stored with dashes", (input) => {
    expect(readCnic(input)).toEqual({ value: "35202-1234567-1" });
  });

  test.each([["35202-1234567"], ["35202-1234567-12"], ["abcde-fghijkl-m"], [""], [undefined]])("refuses %p", (input) => {
    expect(readCnic(input).problem).toMatch(/13 digits/);
  });
});

describe("readContact", () => {
  test.each([["03001234567"], ["0300-1234567"], ["+92 300 1234567"], ["00923001234567"]])("accepts %p, stored as 03XXXXXXXXX", (input) => {
    expect(readContact(input)).toEqual({ value: "03001234567" });
  });

  test.each([["0300123456"], ["030012345678"], ["04212345678"], ["+923001234"], ["x"], [undefined]])("refuses %p", (input) => {
    expect(readContact(input).problem).toMatch(/mobile number/);
  });
});

describe("readDay", () => {
  test.each([
    ["2027-01-05", "2027-01-05T00:00:00.000Z"],
    [" 2027-01-05 ", "2027-01-05T00:00:00.000Z"],
    ["2027-01-05T23:59:59.999Z", "2027-01-05T00:00:00.000Z"],
    ["2027-01-05T08:30Z", "2027-01-05T00:00:00.000Z"],
    ["2028-02-29", "2028-02-29T00:00:00.000Z"],
  ])("reads %p as %s", (value, iso) => {
    expect(readDay(value).toISOString()).toBe(iso);
  });

  test.each([
    0, 1767225600000, "", "01/05/2027", "5 Jan 2027", "2027-1-5", "2027-02-29", "2027-13-01", "2027-00-10",
    "2027-01-05T00:30:00+05:00", "2027-01-05T10:00:00", "1899-12-31", null, undefined, ["2027-01-05"], { $gt: "" },
  ])("refuses %p", (value) => {
    expect(readDay(value)).toBeNull();
  });

  test("gives the same day whatever the server's time zone", () => {
    // Only the text decides the day: no local-time parsing is involved
    expect(readDay("2027-03-01").getTime()).toBe(Date.UTC(2027, 2, 1));
  });
});

describe("readText", () => {
  const NAME = { label: "The name", max: 5 };

  test("trims text", () => {
    expect(readText("  Ali ", NAME)).toEqual({ value: "Ali" });
  });

  test.each([undefined, null, "", "   "])("calls %p missing", (value) => {
    expect(readText(value, NAME)).toEqual({ problem: "The name is required." });
    expect(readText(value, { ...NAME, required: false })).toEqual({ value: undefined });
  });

  test.each([42, true, ["Ali"], { $ne: "" }])("refuses %p, which is not text", (value) => {
    expect(readText(value, NAME)).toEqual({ problem: "The name must be text." });
  });

  test("refuses text over the limit, counted after trimming", () => {
    expect(readText("abcdef", NAME)).toEqual({ problem: "The name can be at most 5 characters long." });
    expect(readText("  abcde  ", NAME)).toEqual({ value: "abcde" });
  });

  test("readTextIfSent keeps a field left out, but checks one that is sent", () => {
    expect(readTextIfSent(undefined, NAME)).toEqual({ value: undefined });
    expect(readTextIfSent("", NAME)).toEqual({ problem: "The name is required." });
    expect(readTextIfSent({}, NAME)).toEqual({ problem: "The name must be text." });
  });
});
