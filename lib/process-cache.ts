/**
 * Bounded in-memory LRU + TTL cache with in-flight request deduplication
 * for read-only cutoff and reference queries inside long-lived/warm server processes.
 */
export class ProcessTtlCache<T> {
  private readonly entries = new Map<string, { value: T; expiresAtMs: number }>();
  private readonly inflight = new Map<string, Promise<T>>();

  constructor(
    private readonly maxEntries: number,
    private readonly ttlMs: number
  ) {}

  async getOrLoad(key: string, loader: () => Promise<T>): Promise<T> {
    if (process.env.NODE_ENV === "test") {
      return loader();
    }

    const now = Date.now();
    const hit = this.entries.get(key);
    if (hit && hit.expiresAtMs > now) {
      // Refresh LRU recency
      this.entries.delete(key);
      this.entries.set(key, hit);
      return hit.value;
    }
    if (hit) {
      this.entries.delete(key);
    }

    const existingPromise = this.inflight.get(key);
    if (existingPromise) {
      return existingPromise;
    }

    const promise = (async () => {
      try {
        const value = await loader();
        if (this.entries.size >= this.maxEntries) {
          const oldestKey = this.entries.keys().next().value;
          if (oldestKey !== undefined) {
            this.entries.delete(oldestKey);
          }
        }
        this.entries.set(key, {
          value,
          expiresAtMs: Date.now() + this.ttlMs,
        });
        return value;
      } finally {
        this.inflight.delete(key);
      }
    })();

    this.inflight.set(key, promise);
    return promise;
  }

  clear(): void {
    this.entries.clear();
    this.inflight.clear();
  }
}
