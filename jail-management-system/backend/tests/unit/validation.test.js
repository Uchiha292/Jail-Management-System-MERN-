// The formats checked at sign-up and when adding accounts (services/validation.js).
const { readEmail, readCnic, readContact } = require("../../services/validation");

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
