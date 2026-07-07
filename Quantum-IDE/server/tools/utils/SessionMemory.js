// server/tools/utils/SessionMemory.js
// ═══════════════════════════════════════════════════════════════════
// 🧠 SESSION MEMORY — Cross-turn context persistence
//
// Enables the agent to store and retrieve facts, observations,
// and decisions across multiple turns in a session — without
// re-reading files or re-discovering the same information.
//
// Inspired by Claude Code's internal context management:
//   → Store arbitrary key-value facts with TTL
//   → Tag entries with categories for fast retrieval
//   → Auto-evict stale entries to keep context lean
//
// Usage:
//   import { remember, recall, forget, snapshot } from './SessionMemory.js'
//
//   // Store a fact
//   remember(sessionId, 'auth_bug_root_cause', 'JWT secret missing in .env', { category: 'debug' })
//
//   // Retrieve all debug facts
//   recall(sessionId, { category: 'debug' })
//
//   // Get full snapshot for prompt injection
//   snapshot(sessionId)
// ═══════════════════════════════════════════════════════════════════

// ─── Storage ─────────────────────────────────────────────────────────────────

/** @type {Map<string, Map<string, MemoryEntry>>} sessionId → key → entry */
const STORE = new Map();

const DEFAULT_TTL_MS = 60 * 60 * 1000;  // 1 hour
const MAX_ENTRIES_PER_SESSION = 200;

// ─── Types ───────────────────────────────────────────────────────────────────

/**
 * @typedef {Object} MemoryEntry
 * @property {string} key
 * @property {*} value
 * @property {string} category
 * @property {number} createdAt
 * @property {number} expiresAt
 * @property {number} accessCount
 * @property {number} lastAccess
 */

// ─── Core API ────────────────────────────────────────────────────────────────

/**
 * Store a fact in session memory.
 *
 * @param {string} sessionId
 * @param {string} key          - unique key (overwrites if exists)
 * @param {*}      value        - anything JSON-serializable
 * @param {Object} [opts]
 * @param {string} [opts.category='general'] - category tag for grouped retrieval
 * @param {number} [opts.ttlMs]              - custom TTL in ms (default: 1h)
 */
export function remember(sessionId, key, value, opts = {}) {
	const session = getOrCreateSession(sessionId);

	// Auto-evict if at capacity
	if (session.size >= MAX_ENTRIES_PER_SESSION && !session.has(key)) {
		evictOldest(session);
	}

	session.set(key, {
		key,
		value,
		category: opts.category || 'general',
		createdAt: Date.now(),
		expiresAt: Date.now() + (opts.ttlMs ?? DEFAULT_TTL_MS),
		accessCount: 0,
		lastAccess: Date.now(),
	});
}

/**
 * Retrieve entries from session memory.
 *
 * @param {string} sessionId
 * @param {Object} [opts]
 * @param {string} [opts.key]      - exact key lookup
 * @param {string} [opts.category] - filter by category
 * @returns {MemoryEntry[]}        - matching (non-expired) entries
 */
export function recall(sessionId, opts = {}) {
	const session = STORE.get(sessionId);
	if (!session) return [];

	const now = Date.now();
	const results = [];

	for (const entry of session.values()) {
		// Skip expired
		if (entry.expiresAt < now) {
			session.delete(entry.key);
			continue;
		}
		// Filter
		if (opts.key && entry.key !== opts.key) continue;
		if (opts.category && entry.category !== opts.category) continue;

		entry.accessCount++;
		entry.lastAccess = now;
		results.push({ ...entry });
	}

	return results;
}

/**
 * Retrieve a single value by key. Returns undefined if not found or expired.
 *
 * @param {string} sessionId
 * @param {string} key
 * @returns {*}
 */
export function recallOne(sessionId, key) {
	const entries = recall(sessionId, { key });
	return entries.length > 0 ? entries[0].value : undefined;
}

/**
 * Remove an entry from session memory.
 *
 * @param {string} sessionId
 * @param {string} key
 * @returns {boolean} true if removed
 */
export function forget(sessionId, key) {
	const session = STORE.get(sessionId);
	if (!session) return false;
	return session.delete(key);
}

/**
 * Clear all memory for a session.
 *
 * @param {string} sessionId
 */
export function clearSession(sessionId) {
	STORE.delete(sessionId);
}

/**
 * Get a formatted snapshot of all current session memory for prompt injection.
 *
 * @param {string} sessionId
 * @param {Object} [opts]
 * @param {string} [opts.category] - filter by category
 * @returns {string}               - formatted text block
 */
export function snapshot(sessionId, opts = {}) {
	const entries = recall(sessionId, opts);
	if (entries.length === 0) return '';

	// Group by category
	const byCategory = new Map();
	for (const e of entries) {
		if (!byCategory.has(e.category)) byCategory.set(e.category, []);
		byCategory.get(e.category).push(e);
	}

	const lines = ['[Session Memory]'];
	for (const [category, catEntries] of byCategory) {
		lines.push(`  [${category}]`);
		for (const e of catEntries) {
			const val = typeof e.value === 'object' ? JSON.stringify(e.value) : String(e.value);
			lines.push(`    ${e.key}: ${val}`);
		}
	}
	lines.push('[/Session Memory]');

	return lines.join('\n');
}

/**
 * Get stats for a session's memory.
 *
 * @param {string} sessionId
 * @returns {{ total: number, categories: string[], oldestMs: number }}
 */
export function memoryStats(sessionId) {
	const session = STORE.get(sessionId);
	if (!session) return { total: 0, categories: [], oldestMs: 0 };

	const now = Date.now();
	const categories = new Set();
	let oldest = now;

	for (const e of session.values()) {
		if (e.expiresAt < now) continue;
		categories.add(e.category);
		if (e.createdAt < oldest) oldest = e.createdAt;
	}

	return {
		total: session.size,
		categories: [...categories],
		oldestMs: now - oldest,
	};
}

// ─── Internals ───────────────────────────────────────────────────────────────

function getOrCreateSession(sessionId) {
	if (!STORE.has(sessionId)) STORE.set(sessionId, new Map());
	return STORE.get(sessionId);
}

function evictOldest(session) {
	let oldest = null;
	let oldestTime = Infinity;
	for (const entry of session.values()) {
		if (entry.lastAccess < oldestTime) {
			oldestTime = entry.lastAccess;
			oldest = entry.key;
		}
	}
	if (oldest) session.delete(oldest);
}

// ─── Scheduled cleanup (every 10 min) ────────────────────────────────────────

setInterval(() => {
	const now = Date.now();
	for (const [sessionId, session] of STORE) {
		for (const [key, entry] of session) {
			if (entry.expiresAt < now) session.delete(key);
		}
		if (session.size === 0) STORE.delete(sessionId);
	}
}, 10 * 60 * 1000);
