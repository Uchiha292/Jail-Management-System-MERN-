import { useCallback, useEffect, useRef, useState } from 'react';

// Loads a paged list (src/api/README.md) one page at a time.
//
// `fetchPage(params)` resolves to { data, pagination, ...extra }; it is called
// with { ...params, page, limit }. When `params` change (compared by value),
// the list goes back to page 1. If a page comes back past the last one (its
// only item was deleted), the last page is loaded instead.
//
// Returns { items, setItems, pagination, extra, loading, error, page, setPage,
// reload }. setItems changes the shown page at once (e.g. a decided row), and
// reload() asks the server again for the current page. While the list for new
// `params` loads, items is empty: rows for other filters are never shown.
export function usePagedList(fetchPage, params = {}, { limit = 10, initialPage = 1 } = {}) {
  const key = JSON.stringify(params);
  const [page, setPage] = useState(initialPage);
  // `key` is the params the shown items were loaded for.
  const [state, setState] = useState({ key: null, items: [], pagination: null, extra: {}, loading: true, error: false });

  // Back to page 1 when the filters change (not on the first render).
  const firstKey = useRef(key);
  useEffect(() => {
    if (firstKey.current === key) return;
    firstKey.current = null;
    setPage(1);
  }, [key]);

  // Only the answer to the latest request is shown, if several overlap.
  const latest = useRef(0);
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;

  const reload = useCallback(() => {
    const request = ++latest.current;
    const requestKey = key;
    setState((current) => ({ ...current, loading: true }));
    return fetchRef
      .current({ ...JSON.parse(key), page, limit })
      .then(({ data, pagination, ...extra }) => {
        if (request !== latest.current) return;
        if (pagination && page > pagination.totalPages) {
          setPage(pagination.totalPages);
          return;
        }
        setState({ key: requestKey, items: data ?? [], pagination, extra, loading: false, error: false });
      })
      .catch(() => {
        if (request === latest.current) setState((current) => ({ ...current, key: requestKey, loading: false, error: true }));
      });
  }, [key, page, limit]);

  useEffect(() => {
    reload();
  }, [reload]);

  const setItems = useCallback(
    (update) => setState((current) => ({ ...current, items: typeof update === 'function' ? update(current.items) : update })),
    []
  );

  if (state.key !== key) {
    return { items: [], pagination: null, extra: {}, loading: true, error: false, setItems, page, setPage, reload };
  }
  const { items, pagination, extra, loading, error } = state;
  return { items, pagination, extra, loading, error, setItems, page, setPage, reload };
}
