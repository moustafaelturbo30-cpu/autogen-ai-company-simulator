// Tests for the public API of responseCache (no class import needed).
// Verifies FNV-1a stability, LRU eviction, TTL, tools opt-out, stats.
import { responseCache } from './core/llm.js';

let pass = 0, fail = 0;
function assert(cond, msg) {
    if (cond) { pass++; console.log(`  PASS ${msg}`); }
    else      { fail++; console.error(`  FAIL ${msg}`); }
}
function section(name) { console.log(`\n=== ${name} ===`); }

// Reset via fresh msgs to avoid pollution from earlier tests
const uniq = (n) => `__test_${n}_${Math.random().toString(36).slice(2)}`;

section('1. Cache round-trip');
{
    const m = [{ role: 'user', content: uniq(1) }];
    responseCache.invalidate(); // start clean
    responseCache.set(m, {}, 'value-A');
    const got = responseCache.get(m, {});
    assert(got === 'value-A', 'set/get round-trip');
}

section('2. TTL expiry');
{
    const m = [{ role: 'user', content: uniq(2) }];
    responseCache.set(m, {}, 'short', 30);
    assert(responseCache.get(m, {}) === 'short', 'value present before TTL');
    await new Promise(r => setTimeout(r, 80));
    assert(responseCache.get(m, {}) === null, 'value gone after TTL');
}

section('3. Tools opt-out');
{
    const m = [{ role: 'user', content: uniq(3) }];
    const before = responseCache.stats.size;
    responseCache.set(m, { tools: ['x'] }, 'should-not-store');
    const after = responseCache.stats.size;
    assert(after === before, 'set refused tool-bound entry (size unchanged)');
}

section('4. Hash stability (call _hash directly)');
{
    const m1 = [{ role: 'user', content: 'hash-stable-test' }];
    const m2 = [{ role: 'user', content: 'hash-stable-test' }];
    const h1 = responseCache._hash(m1, {});
    const h2 = responseCache._hash(m2, {});
    assert(h1 === h2, 'same input -> same hash');
    const h3 = responseCache._hash(m1, { foo: 1 });
    assert(h1 !== h3, 'different options -> different hash');
}

section('5. LRU eviction (fill past max)');
{
    // max is 1000 by default. Fill to 1001 to trigger eviction.
    const initial = responseCache._store.size;
    // Add unique items until eviction fires
    for (let i = 0; i < 1005; i++) {
        responseCache.set([{ role: 'user', content: uniq('lru' + i) }], {}, 'v' + i);
    }
    const evictions = responseCache.stats.evictions;
    assert(evictions >= 1, `evictions counter advanced (got ${evictions})`);
    assert(responseCache._store.size <= 1000, `size bounded (got ${responseCache._store.size})`);
}

section('6. Stats shape');
{
    const s = responseCache.stats;
    const keys = Object.keys(s).sort();
    const expected = ['evictions', 'hitRate', 'hits', 'max', 'misses', 'size'];
    assert(JSON.stringify(keys) === JSON.stringify(expected),
        `stats has expected keys (got ${keys.join(',')})`);
}

console.log(`\n=== RESULT ===`);
console.log(`  PASS: ${pass}`);
console.log(`  FAIL: ${fail}`);
process.exit(fail === 0 ? 0 : 1);
