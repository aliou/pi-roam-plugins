const cacheLimit = 32;
const queueLimit = 12;
const workTimeout = 25_000;
const failureLifetime = 30_000;

type Job<T> = {
  controller: AbortController;
  load: (signal: AbortSignal) => Promise<T | null>;
  waiters: Set<(value: T | null) => void>;
};

export function createThumbnailQueue<T>() {
  const cache = new Map<string, { value: T | null; expires: number }>();
  const jobs = new Map<string, Job<T>>();
  const waiting = new Set<() => void>();
  let running = false;

  function release(key: string, job: Job<T>) {
    if (jobs.get(key) !== job) return;
    jobs.delete(key);
    for (const admit of waiting) {
      if (jobs.size >= queueLimit) break;
      admit();
    }
  }

  async function runNext() {
    if (running) return;
    const next = jobs.entries().next();
    if (next.done) return;
    const [key, job] = next.value;
    const { signal } = job.controller;
    running = true;
    let value: T | null;
    try {
      value = await job.load(
        AbortSignal.any([signal, AbortSignal.timeout(workTimeout)]),
      );
    } catch {
      value = null;
    }
    if (!signal.aborted) {
      cache.set(key, {
        value,
        expires: value === null ? Date.now() + failureLifetime : Infinity,
      });
      if (cache.size > cacheLimit)
        cache.delete(cache.keys().next().value ?? "");
      for (const waiter of job.waiters) waiter(value);
    }
    release(key, job);
    running = false;
    void runNext();
  }

  function waitForCapacity(
    key: string,
    load: Job<T>["load"],
    signal: AbortSignal,
  ): Promise<T | null> {
    return new Promise((resolve) => {
      function stop() {
        waiting.delete(admit);
        signal.removeEventListener("abort", cancel);
      }
      function cancel() {
        stop();
        resolve(null);
      }
      function admit() {
        stop();
        resolve(request(key, load, signal));
      }
      waiting.add(admit);
      signal.addEventListener("abort", cancel, { once: true });
    });
  }

  function request(
    key: string,
    load: Job<T>["load"],
    signal: AbortSignal,
  ): Promise<T | null> {
    if (signal.aborted) return Promise.resolve(null);
    const cached = cache.get(key);
    if (cached) {
      cache.delete(key);
      if (cached.expires > Date.now()) {
        cache.set(key, cached);
        return Promise.resolve(cached.value);
      }
    }
    const shared = jobs.get(key);
    if (!shared && jobs.size >= queueLimit)
      return waitForCapacity(key, load, signal);
    const job = shared ?? {
      controller: new AbortController(),
      load,
      waiters: new Set<(value: T | null) => void>(),
    };
    jobs.set(key, job);
    return new Promise((resolve) => {
      function settle(value: T | null) {
        signal.removeEventListener("abort", abort);
        job.waiters.delete(settle);
        resolve(value);
      }
      function abort() {
        settle(null);
        if (job.waiters.size) return;
        job.controller.abort();
        release(key, job);
      }
      job.waiters.add(settle);
      signal.addEventListener("abort", abort, { once: true });
      void runNext();
    });
  }

  return request;
}
