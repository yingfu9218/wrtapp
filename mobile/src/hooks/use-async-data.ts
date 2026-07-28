import { useCallback, useEffect, useRef, useState } from 'react';

export function useAsyncData<T>(
  loader: () => Promise<T>,
  key?: unknown,
) {
  const mounted = useRef(true);
  const loaderRef = useRef(loader);
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  useEffect(() => {
    loaderRef.current = loader;
  }, [loader]);

  const load = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const value = await loaderRef.current();
        if (mounted.current) setData(value);
        return value;
      } catch (reason) {
        const message = reason instanceof Error ? reason.message : '加载失败';
        if (mounted.current) setError(message);
        throw reason;
      } finally {
        if (mounted.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    const task = setTimeout(() => {
      load().catch(() => undefined);
    }, 0);
    return () => clearTimeout(task);
  }, [key, load]);

  const reload = useCallback(() => load(true), [load]);

  return {
    data,
    loading,
    refreshing,
    error,
    reload,
    setData,
  };
}
