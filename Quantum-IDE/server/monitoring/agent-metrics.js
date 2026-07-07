// server/monitoring/agent-metrics.js
// ____________________________________________________________________________
// [METRICS] AGENT METRICS + OBSERVABILITY
// ____________________________________________________________________________

import { log } from '../utils/logging.js';

const TOOL_LIMIT = 5000;
const ERROR_LIMIT = 2000;

class RingBuffer {
    constructor(cap) { this.cap = cap; this.buf = []; }
    push(item) {
        this.buf.push(item);
        if (this.buf.length > this.cap) this.buf.shift();
    }
    toArray() { return this.buf.slice(); }
    clear() { this.buf.length = 0; }
}

const _state = {
    toolCalls: new RingBuffer(TOOL_LIMIT),
    llmCalls: new RingBuffer(TOOL_LIMIT),
    errors: new RingBuffer(ERROR_LIMIT),
    startedAt: Date.now(),
    sessions: 0,
};

export function trackTool({ tool, success, duration, errorType = null }) {
    _state.toolCalls.push({
        tool, success: !!success, duration: Math.round(duration || 0),
        errorType, ts: Date.now(),
    });
}

export function trackLLM({ provider, model, success, duration, tokens = null, errorType = null }) {
    _state.llmCalls.push({
        provider, model, success: !!success, duration: Math.round(duration || 0),
        tokens: tokens || null, errorType, ts: Date.now(),
    });
}

export function trackError({ source, message, stack = null }) {
    _state.errors.push({ source, message: String(message || '').slice(0, 500), stack: stack || null, ts: Date.now() });
    log('[Metrics] Error from ' + source + ': ' + String(message || '').slice(0, 200));
}

export function incSession() { _state.sessions += 1; }

function _aggSuccessRate(entries) {
    if (entries.length === 0) return 1;
    const ok = entries.filter(e => e.success).length;
    return ok / entries.length;
}

function _aggAvg(items, getter) {
    if (items.length === 0) return 0;
    return Math.round(items.reduce((s, x) => s + getter(x), 0) / items.length);
}

function _topErrors(items, n) {
    const counts = new Map();
    for (const it of items) {
        const k = it.errorType || (it.success ? 'OK' : 'UNKNOWN');
        counts.set(k, (counts.get(k) || 0) + 1);
    }
    return [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, n)
        .map(([k, v]) => ({ errorType: k, count: v }));
}

function _perToolStats() {
    const map = new Map();
    for (const c of _state.toolCalls.toArray()) {
        if (!map.has(c.tool)) map.set(c.tool, { tool: c.tool, calls: 0, failures: 0, totalDuration: 0 });
        const s = map.get(c.tool);
        s.calls += 1;
        s.totalDuration += c.duration;
        if (!c.success) s.failures += 1;
    }
    return [...map.values()].map(s => ({
        tool: s.tool,
        calls: s.calls,
        failures: s.failures,
        successRate: s.calls > 0 ? +((s.calls - s.failures) / s.calls).toFixed(3) : 1,
        avgDuration: s.calls > 0 ? Math.round(s.totalDuration / s.calls) : 0,
    })).sort((a, b) => b.calls - a.calls);
}

function _humanDuration(ms) {
    const s = Math.floor(ms / 1000);
    if (s < 60) return s + 's';
    const m = Math.floor(s / 60);
    if (m < 60) return m + 'm ' + (s % 60) + 's';
    const h = Math.floor(m / 60);
    return h + 'h ' + (m % 60) + 'm';
}

export function getStats() {
    const toolArr = _state.toolCalls.toArray();
    const llmArr = _state.llmCalls.toArray();
    const errArr = _state.errors.toArray();
    const now = Date.now();
    const window = (arr, ms) => arr.filter(x => now - x.ts < ms);

    return {
        uptime: now - _state.startedAt,
        uptimeHuman: _humanDuration(now - _state.startedAt),
        sessions: _state.sessions,
        totals: {
            toolCalls: toolArr.length,
            llmCalls: llmArr.length,
            errors: errArr.length,
        },
        last5min: {
            toolCalls: window(toolArr, 5 * 60_000).length,
            llmCalls: window(llmArr, 5 * 60_000).length,
            errors: window(errArr, 5 * 60_000).length,
        },
        toolSuccessRate: +_aggSuccessRate(toolArr).toFixed(3),
        llmSuccessRate: +_aggSuccessRate(llmArr).toFixed(3),
        avgToolDurationMs: _aggAvg(toolArr, x => x.duration),
        avgLLMDurationMs: _aggAvg(llmArr, x => x.duration),
        topToolErrors: _topErrors(toolArr, 5),
        topLLMErrors: _topErrors(llmArr, 5),
        perTool: _perToolStats(),
    };
}

export function reset() {
    _state.toolCalls.clear();
    _state.llmCalls.clear();
    _state.errors.clear();
    _state.startedAt = Date.now();
    _state.sessions = 0;
}

export function setupMetricsEndpoint(app) {
    app.get('/api/metrics', (req, res) => {
        res.json(getStats());
    });
    app.get('/api/health', (req, res) => {
        res.json({ status: 'ok', uptime: _humanDuration(Date.now() - _state.startedAt) });
    });
    log('[Metrics] 📊 Metrics endpoints mounted at /api/metrics and /api/health');
}

export const agentMetrics = {
    trackTool, trackLLM, trackError, incSession, getStats, reset, setupMetricsEndpoint,
};

export default agentMetrics;
