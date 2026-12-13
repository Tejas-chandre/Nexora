import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Small data-fetching hook: loading / error / data state with safe unmount.
 * Pass `skip: true` to defer the fetch (e.g. waiting for a route param).
 */
export default function useApiRequest(fetcher, { skip = false, deps = [] } = {}) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(!skip);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const run = useCallback(
    async (...args) => {
      setLoading(true);
      setError(null);
      try {
        const result = await fetcher(...args);
        if (aliveRef.current) setData(result);
        return result;
      } catch (e) {
        if (aliveRef.current) setError(e);
        return undefined;
      } finally {
        if (aliveRef.current) setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    deps
  );

  useEffect(() => {
    if (!skip) run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skip, ...deps]);

  return { data, error, loading, reload: run, setData };
}

// Named export: most call sites import { useApiRequest }.
export { useApiRequest };
