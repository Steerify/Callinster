// Lightweight performance timing helper (React Native / Hermes safe)
export function measureAsync<T>(label: string, fn: () => Promise<T>): Promise<T> {
  const start = Date.now();
  return fn().finally(() => {
    if (__DEV__) {
      console.debug(`[Perf] ${label}: ${Date.now() - start}ms`);
    }
  });
}

export default { measureAsync };
