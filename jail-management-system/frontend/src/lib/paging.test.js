import { describe, expect, it, vi } from 'vitest';
import { fetchAllPages, rangeText } from './paging';

const pages = (total, limit = 100) => (params) => {
  const start = (params.page - 1) * params.limit;
  const data = Array.from({ length: Math.max(0, Math.min(params.limit, total - start)) }, (_, i) => start + i);
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return Promise.resolve({ data, pagination: { page: params.page, limit, total, totalPages, hasNextPage: params.page < totalPages } });
};

describe('fetchAllPages', () => {
  it('collects every page in order, 100 at a time', async () => {
    const fetchPage = vi.fn(pages(250));
    const items = await fetchAllPages(fetchPage);
    expect(items).toEqual(Array.from({ length: 250 }, (_, i) => i));
    expect(fetchPage.mock.calls.map(([p]) => p)).toEqual([
      { page: 1, limit: 100 },
      { page: 2, limit: 100 },
      { page: 3, limit: 100 },
    ]);
  });

  it('asks once for an empty list', async () => {
    const fetchPage = vi.fn(pages(0));
    expect(await fetchAllPages(fetchPage)).toEqual([]);
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it('refuses a list too long to collect', async () => {
    await expect(fetchAllPages(pages(6000))).rejects.toThrow(/More than 5000/);
  });
});

describe('rangeText', () => {
  it('describes the page shown', () => {
    expect(rangeText({ page: 2, limit: 10, total: 45 }, 10)).toBe('11–20 of 45');
    expect(rangeText({ page: 5, limit: 10, total: 45 }, 5)).toBe('41–45 of 45');
    expect(rangeText({ page: 1, limit: 10, total: 0 }, 0)).toBe('0 of 0');
  });
});
