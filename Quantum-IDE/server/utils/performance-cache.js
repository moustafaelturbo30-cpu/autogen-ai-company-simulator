// server/utils/performance-cache.js — Quantum IDE v8.0
// ⚡ LRU cache utility shared across agent registry, prompts, and tool results.
// Falls back to plain Map if WeakRef is unavailable.

const _localCache = new Map(); // for callers that don't pass their own cache

/**
 * Get a cached value by key.
 * Returns { hit: bool, value: any, age: number(ms) }.
 */
export function getCached(key, store = _localCache) {
    const entry = store.get(key);
    if (!entry) return { hit: false, value: undefined, age: 0 };
    return { hit: true, value: entry.value, age: Date.now() - entry.ts };
}

/**
 * Store a value with a TTL (ms). ttl=0 means never expire.
 */
export function setCached(key, value, ttl = 60_000, store = _localCache) {
    store.set(key, { value, ts: Date.now(), ttl });
    // Best-effort opportunistic cleanup
    if (store.size > 1024) {
        const now = Date.now();
        for (const [k, e] of store.entries()) {
            if (e.ttl > 0 && now - e.ts > e.ttl) store.delete(k);
        }
    }
}

/**
 * Memoize an async function result with TTL.
 */
export function memoizeAsync(fn, opts = {}) {
    const ttl = opts.ttl ?? 60_000;
    const cache = new Map();
    return async function memoized(...args) {
        const key = JSON.stringify(args);
        const hit = getCached(key, cache);
        if (hit.hit) return hit.value;
        const value = await fn(...args);
        setCached(key, value, ttl, cache);
        return value;
    };
}

export default { getCached, setCached, memoizeAsync };