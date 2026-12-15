import { describe, expect, it } from 'vitest';
import { toCsv } from './csv';

const columns = [
  { label: 'Name', value: (r) => r.name },
  { label: 'Note', value: (r) => r.note },
];
const body = (rows) => toCsv(rows, columns).split('\r\n').slice(1);

describe('toCsv', () => {
  it('writes a header and one line per row, with Windows line endings', () => {
    expect(toCsv([{ name: 'Ali', note: 'ok' }], columns)).toBe('Name,Note\r\nAli,ok');
  });

  it('writes only the header when there are no rows', () => {
    expect(toCsv([], columns)).toBe('Name,Note');
  });

  it('leaves missing values empty but keeps zero and false', () => {
    expect(body([{ name: null, note: undefined }])).toEqual([',']);
    expect(body([{ name: 0, note: false }])).toEqual(['0,false']);
  });

  it('quotes fields with commas, quotes or line breaks', () => {
    expect(body([{ name: 'Khan, Ali', note: 'said "hi"' }])).toEqual(['"Khan, Ali","said ""hi"""']);
    const csv = toCsv([{ name: 'a\nb', note: 'c\rd' }], columns);
    expect(csv).toBe('Name,Note\r\n"a\nb","c\rd"');
  });

  it('stops spreadsheets from running text as a formula', () => {
    const rows = [
      { name: '=SUM(A1:A2)', note: '+1' },
      { name: '-2', note: '@cmd' },
      { name: '\tx', note: '=HYPERLINK("http://x","y")' },
    ];
    expect(body(rows)).toEqual([
      "'=SUM(A1:A2),'+1",
      "'-2,'@cmd",
      `'\tx,"'=HYPERLINK(""http://x"",""y"")"`,
    ]);
  });

  it('leaves text with a formula character later on alone', () => {
    expect(body([{ name: 'A-12', note: 'a@b.com' }])).toEqual(['A-12,a@b.com']);
  });

  it('keeps accents and arrows as they are', () => {
    expect(body([{ name: 'Zoë', note: 'Cell 1 → Cell 2' }])).toEqual(['Zoë,Cell 1 → Cell 2']);
  });
});
