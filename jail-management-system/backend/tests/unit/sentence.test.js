// Sentences as months, and release dates (services/sentence.js).
const { parseSentence, formatSentence, addMonths } = require("../../services/sentence");

describe("parseSentence", () => {
  test.each([
    ["8 years", { months: 96 }],
    ["1 year", { months: 12 }],
    ["18 months", { months: 18 }],
    ["1 year 6 months", { months: 18 }],
    ["2 years and 3 months", { months: 27 }],
    ["2 Years, 1 Month", { months: 25 }],
    ["3y 2m", { months: 38 }],
    ["Life", { life: true }],
    ["life imprisonment", { life: true }],
  ])("reads %p", (text, expected) => {
    expect(parseSentence(text)).toEqual(expected);
  });

  test.each([["5"], ["ten years"], ["0 years"], ["0 months"], [""], ["death"], [undefined]])("refuses %p", (text) => {
    expect(parseSentence(text)).toBeNull();
  });
});

describe("formatSentence", () => {
  test.each([
    [{ months: 96 }, "8 years"],
    [{ months: 12 }, "1 year"],
    [{ months: 1 }, "1 month"],
    [{ months: 30 }, "2 years 6 months"],
    [{ life: true }, "Life"],
  ])("writes %p as %p", (sentence, text) => {
    expect(formatSentence(sentence)).toBe(text);
  });
});

describe("addMonths", () => {
  const day = (text) => new Date(`${text}T00:00:00.000Z`);
  test.each([
    ["2026-01-15", 1, "2026-02-15"],
    ["2026-01-31", 1, "2026-02-28"],
    ["2028-01-31", 1, "2028-02-29"],
    ["2026-11-30", 3, "2027-02-28"],
    ["2026-05-10", 120, "2036-05-10"],
  ])("%s + %i months is %s", (start, months, end) => {
    expect(addMonths(day(start), months).toISOString().slice(0, 10)).toBe(end);
  });
});
