/** Coalesce only overlapping requests for the same key. Never retry implicitly. */
export function singleFlight<T>(inflight: Map<string, Promise<T>>, key: string, send: () => Promise<T>): Promise<T> {
  const pending = inflight.get(key)
  if (pending) return pending

  const result = Promise.resolve().then(send).finally(() => inflight.delete(key))
  inflight.set(key, result)
  return result
}
