// server/utils/error-aggregator.js — Quantum IDE v8.0
// 🛡️ Centralized error handling, deduplication, and resilience for the whole server.
// Replaces scattered try/catch blocks with one consistent pipeline.

import { EventEmitter } from 'events';
import { log } from './logging.js';

/**
 * 🛡️ ErrorAggregator
 * - Dedupes identical errors (same code+message within 60s)
 * - Tracks error frequency per category
 * - Emits 'circuit-trip' when an error category exceeds threshold
 * - Provides a `safe()` wrapper for sync/async routes
 */
class ErrorAggregator extends EventEmitter {
    constructor() {
        super();
        this._seen = new Map(); // fingerprint -> { count, lastTs, category, code }
        this._byCategory = new Map(); // category -> count
        this._tripped = new Set(); // categories currently tripped
        this._dedupeWindowMs = 60_000;
        this._tripThreshold = 5; // 5 errors/minute trips the circuit
        this._recoveryMs = 30_000; // auto-recover after 30s
        this._metrics = { total: 0, deduped: 0, recovered: 0, fatal: 0 };
    }

    /**
     * Fingerprint an error for dedup purposes.
     */
    _fingerprint(err) {
        const msg = (err?.message || String(err) || '').slice(0, 200);
        const code = err?.code || err?.name || 'unknown';
        return code + '::' + msg;
    }

    /**
     * Categorize an error into one of:
     *   rate_limit | timeout | auth | model_invalid | server_busy | network | parse | unknown
     */
    _categorize(err) {
        const msg = (err?.message || String(err) || '').toLowerCase();
        const code = err?.code || '';
        if (/rate.?limit|429|quota|exceeded/i.test(msg) || code === 'RATE_LIMIT') return 'rate_limit';
        if (/timeout|econnreset|etimedout|aborted/i.test(msg) || code === 'TIMEOUT') return 'timeout';
        if (/auth|401|403|invalid.*key|api.?key/i.test(msg) || code === 'HTTP_ERROR') return 'auth';
        if (/model.*not.*found|model.*not.*support|invalid.*model|400.*model/i.test(msg)) return 'model_invalid';
        if (/overloaded|503|502|504|server.*error/i.test(msg) || code === 'SERVER_ERROR') return 'server_busy';
        if (/enotfound|econnrefused|network|dns/i.test(msg) || code === 'NETWORK_ERROR') return 'network';
        if (/parse|json|unexpected.*token/i.test(msg)) return 'parse';
        return 'unknown';
    }

    /**
     * Record an error and return whether it should be propagated to the user.
     */
    record(err) {
        this._metrics.total++;
        const fp = this._fingerprint(err);
        const cat = this._categorize(err);
        const now = Date.now();

        const seen = this._seen.get(fp);
        if (seen && (now - seen.lastTs) < this._dedupeWindowMs) {
            this._metrics.deduped++;
            return { propagated: false, deduped: true, category: cat };
        }

        if (!seen) {
            this._seen.set(fp, { count: 1, lastTs: now, category: cat });
        } else {
            seen.count++;
            seen.lastTs = now;
        }

        const catCount = (this._byCategory.get(cat) || 0) + 1;
        this._byCategory.set(cat, catCount);

        if (catCount === this._tripThreshold && !this._tripped.has(cat)) {
            this._tripped.add(cat);
            log(`[ErrorAggregator] ⚡ Circuit tripped for category '${cat}' (${catCount} in ${this._dedupeWindowMs / 1000}s)`);
            this.emit('circuit-trip', { category: cat, count: catCount });
            setTimeout(() => {
                this._tripped.delete(cat);
                this._metrics.recovered++;
                log(`[ErrorAggregator] ✅ Circuit auto-recovered for '${cat}'`);
                this.emit('circuit-recover', { category: cat });
            }, this._recoveryMs);
        }

        // Periodic cleanup
        if (this._seen.size > 5000) {
            for (const [k, v] of this._seen.entries()) {
                if (now - v.lastTs > this._dedupeWindowMs * 2) this._seen.delete(k);
            }
        }

        return { propagated: true, deduped: false, category: cat };
    }

    /**
     * Check if a category is currently tripped (suppressed).
     */
    isTripped(category) {
        return this._tripped.has(category);
    }

    /**
     * Wrap a route handler with safe error handling.
     */
    safe(handler) {
        return async (req, res, next) => {
            try {
                await handler(req, res, next);
            } catch (err) {
                const rec = this.record(err);
                if (!rec.propagated) {
                    // Deduped — log once and respond with a generic message.
                    log(`[SafeRoute] 🔁 Suppressed duplicate error in ${req.path}: ${err.message?.slice(0, 80)}`);
                    if (!res.headersSent) {
                        res.status(200).json({ ok: true, deduped: true, message: 'Request suppressed — duplicate of recent error' });
                    }
                    return;
                }
                if (rec.category === 'auth') {
                    this._metrics.fatal++;
                    if (!res.headersSent) res.status(401).json({ ok: false, error: 'Authentication failed', code: 'AUTH_ERROR' });
                } else if (rec.category === 'model_invalid') {
                    if (!res.headersSent) res.status(400).json({ ok: false, error: 'Invalid model requested', code: 'MODEL_INVALID' });
                } else if (!res.headersSent) {
                    res.status(500).json({ ok: false, error: err.message || 'Server error', category: rec.category });
                }
                if (typeof next === 'function') next(err);
            }
        };
    }

    /**
     * Get aggregated stats — exposed at /api/_debug/errors
     */
    stats() {
        const now = Date.now();
        let active = 0;
        for (const v of this._seen.values()) {
            if (now - v.lastTs < this._dedupeWindowMs) active++;
        }
        return {
            ...this._metrics,
            uniqueErrors: this._seen.size,
            activeErrors: active,
            byCategory: Object.fromEntries(this._byCategory),
            tripped: Array.from(this._tripped),
        };
    }

    /**
     * Reset all counters (admin endpoint).
     */
    reset() {
        this._seen.clear();
        this._byCategory.clear();
        this._tripped.clear();
        this._metrics = { total: 0, deduped: 0, recovered: 0, fatal: 0 };
        log('[ErrorAggregator] 🔄 State reset');
    }
}

export const errorAggregator = new ErrorAggregator();
export default errorAggregator;