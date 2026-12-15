// Sentences are kept as a number of months, or as a life sentence, so the
// prisoner list can sort by them and show release dates. Prisoner.sentenceDuration
// stays as the readable text ("2 years 6 months", "Life") that older screens show.

const MONTHS_PER_YEAR = 12;

// "8 years", "1 year 6 months", "18 months", "2 years and 3 months", "Life".
// Returns { life: true }, { months }, or null when the text is not a sentence.
const parseSentence = (text) => {
  if (typeof text !== "string") return null;
  const value = text.trim().toLowerCase();
  if (/^life( imprisonment| sentence)?$/.test(value)) return { life: true };

  const match = /^(?:(\d+)\s*(?:years?|yrs?|y))?\s*(?:,|and)?\s*(?:(\d+)\s*(?:months?|mos?|m))?$/.exec(value);
  if (!match || (match[1] === undefined && match[2] === undefined)) return null;
  const months = Number(match[1] ?? 0) * MONTHS_PER_YEAR + Number(match[2] ?? 0);
  return months > 0 ? { months } : null;
};

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// The readable text for a sentence: "Life", "2 years 6 months", "8 months".
const formatSentence = ({ life, months }) => {
  if (life) return "Life";
  const years = Math.floor(months / MONTHS_PER_YEAR);
  const rest = months % MONTHS_PER_YEAR;
  return [years && plural(years, "year"), rest && plural(rest, "month")].filter(Boolean).join(" ");
};

// The day `months` after `start` (both calendar days, in UTC). A day past the
// end of the target month lands on its last day: 31 Jan + 1 month = 28/29 Feb.
const addMonths = (start, months) => {
  const date = new Date(start);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay));
  return date;
};

module.exports = { parseSentence, formatSentence, addMonths };
