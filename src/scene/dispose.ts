import { useEffect, useMemo, type DependencyList } from 'react';

type Disposable = { dispose: () => void };

/**
 * Like useMemo, but frees the old value (geometry, material, texture) when a new one is made
 * or the component goes away. Three.js keeps GPU memory until dispose() is called.
 */
export function useDisposable<T>(make: () => T, deps: DependencyList, free: (v: T) => void = (v) => (v as Disposable).dispose()): T {
  const value = useMemo(make, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => free(value), [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return value;
}
