import { useEffect, useState } from 'react';

// Loads several things at once for a dashboard. `loaders` maps a name to a
// function returning a promise, e.g. { cells: getCells, prisoners: getPrisoners }.
// One failing source does not hide the others: its value stays undefined and
// failed[name] is true, so only the cards that need it show an error.
//
// Pass the same `loaders` object on every render (define it outside the component).
export function useDashboardData(loaders) {
  const [state, setState] = useState({ loading: true, data: {}, failed: {} });

  useEffect(() => {
    let cancelled = false;
    const names = Object.keys(loaders);

    Promise.allSettled(names.map((name) => loaders[name]())).then((results) => {
      if (cancelled) return;
      const data = {};
      const failed = {};
      results.forEach((result, i) => {
        if (result.status === 'fulfilled') data[names[i]] = result.value;
        else failed[names[i]] = true;
      });
      setState({ loading: false, data, failed });
    });

    return () => {
      cancelled = true;
    };
  }, [loaders]);

  return state;
}
