// Helpers for the API's paged lists: { data, pagination } (see src/api/README.md).

// The largest page the API gives.
export const MAX_LIMIT = 100;

// More pages than this is a list too long to collect in the browser.
const MAX_PAGES = 50;

// Every item of a paged list, collected 100 at a time. `fetchPage` takes
// { page, limit } and resolves to { data, pagination }. For a CSV download of
// the whole list, or a list that stays short (cells). Throws if the list has
// more than 5,000 items rather than loading them all.
export async function fetchAllPages(fetchPage) {
  const items = [];
  for (let page = 1; ; page += 1) {
    const { data, pagination } = await fetchPage({ page, limit: MAX_LIMIT });
    items.push(...data);
    if (!pagination?.hasNextPage) return items;
    if (page >= MAX_PAGES) throw new Error(`More than ${MAX_PAGES * MAX_LIMIT} items to collect.`);
  }
}

// "11–20 of 45" for the page `pagination` describes, holding `shown` items.
export function rangeText(pagination, shown) {
  if (!pagination || pagination.total === 0) return '0 of 0';
  const first = (pagination.page - 1) * pagination.limit + 1;
  return `${first}–${first + shown - 1} of ${pagination.total}`;
}
