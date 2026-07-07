// server/core/agent-tracer.js
// ═══════════════════════════════════════════════════════════════════
// 🔭 AGENT TRACER — Execution observability + Cost Tracking
// Logs every tool call, result, timing, and token cost in structured
// JSON traces. Claude Code-grade transparency for every session.
// ═══════════════════════════════════════════════════════════════════

import fs from 'fs';
import path from 'path';
import { log } from '../utils/logging.js';

// ── Storage ────────────────────────────────────────────────────────
const TRACES_DIR = path.join(process.cwd(), 'server', 'data', 'traces');

// ── Token Pricing Table ($/1M tokens, as of mid-2025) ─────────────
const PRICING = {
	// OpenAI
	'gpt-4o':              { input: 2.50,  output: 10.00 },
	'gpt-4o-mini':         { input: 0.15,  output: 0.60  },
	'gpt-4.1':             { input: 2.00,  output: 8.00  },
	'gpt-4.1-mini':        { input: 0.40,  output: 1.60  },
	'gpt-4.1-nano':        { input: 0.10,  output: 0.40  },
	'o3':                  { input: 10.00, output: 40.00 },
	'o4-mini':             { input: 1.10,  output: 4.40  },
	// Anthropic Claude
	'claude-opus-4':       { input: 15.00, output: 75.00 },
	'claude-sonnet-4':     { input: 3.00,  output: 15.00 },
	'claude-haiku-3-5':    { input: 0.80,  output: 4.00  },
	// Google Gemini
	'gemini-2.5-pro':      { input: 1.25,  output: 10.00 },
	'gemini-2.5-flash':    { input: 0.30,  output: 2.50  },
	'gemini-2.0-flash':    { input: 0.10,  output: 0.40  },
	// Defaults
	'default':             { input: 1.00,  output: 3.00  },
};

// ═══════════════════════════════════════════════════════════════════
// Cost Calculator
// ═══════════════════════════════════════════════════════════════════

function lookupPrice(modelId) {
	if (!modelId) return PRICING['default'];
	const normalized = modelId.toLowerCase();
	// Exact match
	if (PRICING[normalized]) return PRICING[normalized];
	// Partial match
	for (const [key, price] of Object.entries(PRICING)) {
		if (normalized.includes(key)) return price;
	}
	return PRICING['default'];
}

/**
 * Calculate cost in USD given token usage and model ID.
 * @param {object} usage - { prompt_tokens, completion_tokens }
 * @param {string} modelId
 * @returns {{ inputCost, outputCost, totalCost, formatted }}
 */
export function calculateCost(usage, modelId) {
	const price = lookupPrice(modelId);
	const inputTokens  = usage?.prompt_tokens     || usage?.input_tokens  || 0;
	const outputTokens = usage?.completion_tokens || usage?.output_tokens || 0;

	const inputCost  = (inputTokens  / 1_000_000) * price.input;
	const outputCost = (outputTokens / 1_000_000) * price.output;
	const totalCost  = inputCost + outputCost;

	const fmt = (n) => n < 0.001 ? `$${(n * 1000).toFixed(3)}m` : `$${n.toFixed(4)}`;

	return {
		inputTokens,
		outputTokens,
		totalTokens: inputTokens + outputTokens,
		inputCost,
		outputCost,
		totalCost,
		formatted: `${fmt(totalCost)} (${(inputTokens + outputTokens).toLocaleString()} tokens)`,
	};
}

// ═══════════════════════════════════════════════════════════════════
// Session Tracer
// ═══════════════════════════════════════════════════════════════════

class SessionTrace {
	constructor(sessionId, modelId) {
		this.sessionId  = sessionId;
		this.modelId    = modelId || 'unknown';
		this.startedAt  = Date.now();
		this.events     = [];          // All tool calls + results
		this.costAccum  = {            // Accumulated cost across all iterations
			inputTokens: 0,
			outputTokens: 0,
			totalCost: 0,
		};
		this.iterationCount = 0;
		this.filePath = null;          // Set lazily on first flush
	}

	// ── Record a tool call being initiated ─────────────────────────
	toolStart(toolName, args) {
		const event = {
			type:      'tool_call',
			tool:      toolName,
			args:      this._sanitizeArgs(toolName, args),
			startedAt: Date.now(),
			durationMs: null,
			success:   null,
			error:     null,
			resultSnippet: null,
		};
		this.events.push(event);
		return this.events.length - 1; // index for toolEnd()
	}

	// ── Record a tool call completing ──────────────────────────────
	toolEnd(eventIndex, result) {
		const event = this.events[eventIndex];
		if (!event) return;
		event.durationMs = Date.now() - event.startedAt;
		event.success    = result?.success !== false;

		if (!event.success) {
			event.error = (result?.output || result?.error || 'Unknown error').toString().slice(0, 200);
		} else {
			// Store a brief preview of result (not the full content)
			const out = (result?.output || '').toString();
			event.resultSnippet = out.length > 150 ? out.slice(0, 150) + '…' : out;
		}
	}

	// ── Record an LLM API response with token usage ────────────────
	llmResponse(usage, iterationIndex) {
		this.iterationCount++;
		if (!usage) return;

		const cost = calculateCost(usage, this.modelId);
		this.costAccum.inputTokens  += cost.inputTokens;
		this.costAccum.outputTokens += cost.outputTokens;
		this.costAccum.totalCost    += cost.totalCost;

		this.events.push({
			type:      'llm_response',
			iteration: iterationIndex || this.iterationCount,
			usage:     {
				input:  cost.inputTokens,
				output: cost.outputTokens,
				total:  cost.totalTokens,
			},
			cost:      cost.formatted,
			timestamp: Date.now(),
		});
	}

	// ── Build a summary snapshot ───────────────────────────────────
	summary() {
		const toolCalls  = this.events.filter(e => e.type === 'tool_call');
		const succeeded  = toolCalls.filter(e => e.success).length;
		const failed     = toolCalls.filter(e => !e.success).length;
		const avgMs      = toolCalls.length
			? Math.round(toolCalls.reduce((s, e) => s + (e.durationMs || 0), 0) / toolCalls.length)
			: 0;

		// Most used tools
		const counts = {};
		for (const e of toolCalls) counts[e.tool] = (counts[e.tool] || 0) + 1;
		const topTools = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5);

		// Files touched
		const filesTouched = [...new Set(
			toolCalls
				.filter(e => ['write_to_file', 'replace_file_content', 'edit_file',
					'multi_replace_file_content', 'delete_file'].includes(e.tool))
				.map(e => e.args?.TargetFile || e.args?.path || e.args?.AbsolutePath)
				.filter(Boolean)
		)];

		return {
			sessionId:    this.sessionId,
			model:        this.modelId,
			durationMs:   Date.now() - this.startedAt,
			iterations:   this.iterationCount,
			toolCalls:    toolCalls.length,
			succeeded,
			failed,
			avgToolMs:    avgMs,
			topTools,
			filesTouched,
			totalTokens:  this.costAccum.inputTokens + this.costAccum.outputTokens,
			totalCost:    `$${this.costAccum.totalCost.toFixed(4)}`,
		};
	}

	// ── Flush trace to disk (best-effort, non-blocking) ───────────
	flush() {
		try {
			if (!fs.existsSync(TRACES_DIR)) {
				fs.mkdirSync(TRACES_DIR, { recursive: true });
			}

			if (!this.filePath) {
				const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
				this.filePath = path.join(TRACES_DIR, `trace-${this.sessionId}-${ts}.json`);
			}

			const payload = {
				...this.summary(),
				events: this.events.slice(-100), // last 100 events max
			};

			fs.writeFileSync(this.filePath, JSON.stringify(payload, null, 2), 'utf-8');
		} catch (e) {
			// Tracer must never crash the main loop
			log(`[AgentTracer] ⚠️ Flush failed: ${e.message}`);
		}
	}

	// ── Sanitize args for storage (no large content blobs) ────────
	_sanitizeArgs(toolName, args) {
		if (!args || typeof args !== 'object') return args;
		const safe = { ...args };
		// Redact large content fields to prevent huge trace files
		const LARGE_FIELDS = ['content', 'ReplacementContent', 'TargetContent', 'CodeContent', 'text'];
		for (const field of LARGE_FIELDS) {
			if (safe[field] && typeof safe[field] === 'string' && safe[field].length > 100) {
				safe[field] = `[${safe[field].length} chars]`;
			}
		}
		return safe;
	}
}

// ═══════════════════════════════════════════════════════════════════
// Session Registry — one trace per active session
// ═══════════════════════════════════════════════════════════════════

const _activeSessions = new Map();

/**
 * Start a new trace session.
 * @param {string} sessionId
 * @param {string} modelId
 * @returns {SessionTrace}
 */
export function startTrace(sessionId, modelId) {
	const trace = new SessionTrace(sessionId, modelId);
	_activeSessions.set(sessionId, trace);
	log(`[AgentTracer] 🔭 Session started: ${sessionId} | model=${modelId}`);
	return trace;
}

/**
 * Get active trace for a session (creates one if missing).
 * @param {string} sessionId
 * @param {string} modelId
 * @returns {SessionTrace}
 */
export function getTrace(sessionId, modelId) {
	if (!_activeSessions.has(sessionId)) {
		return startTrace(sessionId, modelId);
	}
	return _activeSessions.get(sessionId);
}

/**
 * End and flush a session trace.
 * @param {string} sessionId
 * @returns {object} summary
 */
export function endTrace(sessionId) {
	const trace = _activeSessions.get(sessionId);
	if (!trace) return null;

	trace.flush();
	const summary = trace.summary();
	_activeSessions.delete(sessionId);

	log(`[AgentTracer] ✅ Session ended: ${sessionId} | ${summary.toolCalls} tools | ${summary.totalCost} | ${summary.durationMs}ms`);
	return summary;
}

/**
 * Get all recent trace files (for UI display).
 * @param {number} limit
 * @returns {Array<object>}
 */
export function listTraces(limit = 20) {
	try {
		if (!fs.existsSync(TRACES_DIR)) return [];
		return fs.readdirSync(TRACES_DIR)
			.filter(f => f.endsWith('.json'))
			.sort().reverse()
			.slice(0, limit)
			.map(f => {
				try {
					const raw = fs.readFileSync(path.join(TRACES_DIR, f), 'utf-8');
					return JSON.parse(raw);
				} catch { return null; }
			})
			.filter(Boolean);
	} catch { return []; }
}

export default { startTrace, getTrace, endTrace, listTraces, calculateCost };
