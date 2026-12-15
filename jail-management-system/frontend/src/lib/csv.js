import { todayKey } from './dates';

// CSV files for spreadsheets. `columns` is [{ label, value: (row) => … }].

// A value as one CSV field: quoted when needed, and text that a spreadsheet
// would run as a formula (=, +, -, @ at the start) is prefixed with '.
const field = (value) => {
  let text = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export const toCsv = (rows, columns) =>
  [columns.map((c) => field(c.label)), ...rows.map((row) => columns.map((c) => field(c.value(row))))]
    .map((line) => line.join(','))
    .join('\r\n');

// Saves the rows as `<name>-<YYYY-MM-DD>.csv`. The byte-order mark makes
// Excel read it as UTF-8 (names with accents, "→").
export const downloadCsv = (name, rows, columns) => {
  const blob = new Blob(['﻿', toCsv(rows, columns)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}-${todayKey()}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
};
