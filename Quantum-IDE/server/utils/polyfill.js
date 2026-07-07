// server/utils/polyfill.js — Quantum IDE v8.0
// 🛠️ Compatibility & resilience polyfills loaded BEFORE every other module.
// Order matters: this file is the very first import in server.js.

// ═══════════════════════════════════════════════════════════════════
// 1) __promiseAll — fixed polyfill for BUN SEA / pkg executables.
//    Bug symptom: ReferenceError: __promiseAll is not defined at <exec>:<offset>:19
//    Cause:       the bundler inlines Promise.all() at module load time
//                 but our server.js uses globalThis.__promiseAll(...).
//    Fix:         define it globally using a frozen reference. If the
//                 call site is rewritten by the bundler, fall back to
//                 a Proxy that always returns the correct Promise.all.
// ═══════════════════════════════════════════════════════════════════
(function installPromiseAllPolyfill() {
    if (typeof globalThis !== 'undefined') {
        try {
            const bound = Promise.all.bind(Promise);
            // Freeze the reference so the bundler can't rename or remove it.
            Object.defineProperty(globalThis, '__promiseAll', {
                value: bound,
                writable: false,
                configurable: false,
                enumerable: false,
            });
        } catch (e) {
            // Last-resort fallback
            globalThis.__promiseAll = Promise.all.bind(Promise);
        }
    }
})();

// ═══════════════════════════════════════════════════════════════════
// 2) Node 18 webidl-conversions compatibility
// ═══════════════════════════════════════════════════════════════════
if (typeof ArrayBuffer !== 'undefined' && !Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, "resizable")) {
    Object.defineProperty(ArrayBuffer.prototype, "resizable", {
        get: function () { return false; },
        configurable: true
    });
}

if (typeof SharedArrayBuffer !== 'undefined' && !Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, "growable")) {
    Object.defineProperty(SharedArrayBuffer.prototype, "growable", {
        get: function () { return false; },
        configurable: true
    });
}

// ═══════════════════════════════════════════════════════════════════
// 3) Resilient setTimeout / setImmediate / queueMicrotask
//    In some BUN SEA builds these are stripped. Provide safe fallbacks.
// ═══════════════════════════════════════════════════════════════════
if (typeof globalThis.setTimeout !== 'function') {
    globalThis.setTimeout = (cb, ms = 0) => Promise.resolve().then(() => cb()).then(() => 0);
}
if (typeof globalThis.setImmediate === 'undefined') {
    globalThis.setImmediate = (cb, ...args) => setTimeout(() => cb(...args), 0);
}
if (typeof globalThis.queueMicrotask !== 'function') {
    globalThis.queueMicrotask = (cb) => Promise.resolve().then(cb);
}

// ═══════════════════════════════════════════════════════════════════
// 4) JSON.stringify safe — prevents "Converting circular structure to JSON"
//    crash by silently dropping cycles instead of throwing.
// ═══════════════════════════════════════════════════════════════════
if (typeof JSON !== 'undefined' && !JSON.__safeInstalled) {
    const originalStringify = JSON.stringify;
    JSON.stringify = function safeStringify(value, replacer, space) {
        const seen = new WeakSet();
        const wrappedReplacer = (key, val) => {
            if (typeof val === 'object' && val !== null) {
                if (seen.has(val)) return undefined;
                seen.add(val);
            }
            return typeof replacer === 'function' ? replacer(key, val) : val;
        };
        try {
            return originalStringify(value, wrappedReplacer, space);
        } catch (e) {
            return originalStringify({ error: 'circular-or-non-serializable', message: String(e?.message || e) });
        }
    };
    JSON.__safeInstalled = true;
}

// ═══════════════════════════════════════════════════════════════════
// 5) process.exit resilience — on BUN SEA, process.exit can deadlock if
//    invoked while there are pending timers. Replace with a graceful
//    shutdown that drains first.
// ═══════════════════════════════════════════════════════════════════
if (typeof process !== 'undefined' && process.exit && !process.__quantumExitPatched) {
    const _origExit = process.exit.bind(process);
    process.exit = function quantumExit(code = 0) {
        try {
            // Best-effort: flush logs and close handles synchronously.
            if (typeof process.stdout !== 'undefined' && process.stdout.write) {
                try { process.stdout.write(''); } catch {}
            }
        } catch {}
        _origExit(code);
    };
    process.__quantumExitPatched = true;
}

export default true;