// server/tools/implementations/CodebaseSearchTool.js
// ═══════════════════════════════════════════════════════════════════
// 🔍 CODEBASE SEARCH TOOL — Semantic search across the codebase
// Wraps codebase-intelligence.js (TF-IDF + BM25 hybrid engine).
// ═══════════════════════════════════════════════════════════════════

import { BaseTool } from '../BaseTool.js';

// ─── Constants ───────────────────────────────────────────────────────────────

const MIN_QUERY_LENGTH = 2;
const MAX_QUERY_LENGTH = 500;
const DEFAULT_MAX_RESULTS = 5;
const ABSOLUTE_MAX_RESULTS = 10;
const PREVIEW_LINES = 30;      // lines to show per result before truncation

// ─── Tool Definition ─────────────────────────────────────────────────────────

export class CodebaseSearchTool extends BaseTool {
	constructor() {
		super({
			name: 'codebase_search',

			description: [
				'Semantically search the entire codebase using natural language queries',
				'or code patterns.',
				'',
				'This tool uses a hybrid TF-IDF + BM25 search engine to find code chunks',
				'that match the *concept* or *intent* of your query, not just exact text.',
				'',
				'Examples of semantic queries:',
				'  • "where is authentication handled"',
				'  • "database connection setup"',
				'  • "file upload logic"',
				'  • "error handling middleware"',
				'',
				'You can also search by symbol names:',
				'  • "handleSubmit"',
				'  • "UserService"',
				'  • "validateEmail"',
				'',
				'⚠️  Important distinctions:',
				'',
				'  • Use codebase_search for CONCEPTUAL or UNKNOWN locations',
				'    ("where is the auth logic?", "how is routing configured?")',
				'',
				'  • Use grep_search when you know the EXACT text or symbol',
				'    ("validateToken", "app.listen(3000)") — it is faster and more precise.',
				'',
				'The search engine requires an index to be built. If the index is not',
				'ready, you will receive a message to try again in a few seconds.',
			].join('\n'),

			category: 'search',

			whenToUse: [
				'You know the concept or behavior but not the exact file or symbol.',
				'You want to discover where a feature or responsibility is implemented.',
				'You are exploring an unfamiliar codebase and need to find relevant code.',
			].join('\n'),

			whenNotToUse: [
				'You know the exact text, variable, or function name → use grep_search.',
				'You know the exact file path → use view_file.',
				'You want to list files in a directory → use list_dir.',
			].join('\n'),

			parameters: {
				type: 'object',
				required: ['query'],
				properties: {
					query: {
						type: 'string',
						description:
							'Search query — can be natural language (e.g. "where is auth handled") ' +
							`or a code pattern (e.g. "handleSubmit"). ` +
							`Min length: ${MIN_QUERY_LENGTH}, max: ${MAX_QUERY_LENGTH} characters.`,
					},
					maxResults: {
						type: 'number',
						description:
							`Maximum number of results to return. ` +
							`Default: ${DEFAULT_MAX_RESULTS}, max: ${ABSOLUTE_MAX_RESULTS}.`,
					},
				},
			},

			examples: [
				'// Search for a function by name\n' +
				'<tool_call name="codebase_search"> { "query": "handleSendMessage" } </tool_call>',

				'// Semantic search for a concept\n' +
				'<tool_call name="codebase_search"> { "query": "where is authentication implemented" } </tool_call>',

				'// Limit results to top 3\n' +
				'<tool_call name="codebase_search"> { "query": "database connection", "maxResults": 3 } </tool_call>',
			],
		});
	}

	// ─── Execute ─────────────────────────────────────────────────────────────

	async execute(params, context) {

		// ── Input validation ────────────────────────────────────────────────

		const query = (params.query ?? '').trim();

		if (!query) {
			return this._error("Missing required parameter 'query'.");
		}

		if (query.length < MIN_QUERY_LENGTH) {
			return this._error(
				`Query too short (min ${MIN_QUERY_LENGTH} chars). ` +
				`Provide a more specific query.`
			);
		}

		if (query.length > MAX_QUERY_LENGTH) {
			return this._error(
				`Query too long (max ${MAX_QUERY_LENGTH} chars, got ${query.length}). ` +
				`Shorten your query or use grep_search for exact text matching.`
			);
		}

		const maxResults = this._toNumber(params.maxResults) || DEFAULT_MAX_RESULTS;
		const clampedMax = Math.min(Math.max(1, maxResults), ABSOLUTE_MAX_RESULTS);

		// ── Load codebase intelligence ──────────────────────────────────────

		let codebaseIntelligence;
		try {
			const module = await import('../../codebase-indexer/codebase-intelligence.js');
			codebaseIntelligence = module.default;
		} catch (err) {
			return this._error(
				`Codebase intelligence module failed to load: ${err.message}\n\n` +
				`This usually means the indexer is not initialized. Contact support.`
			);
		}

		// ── Check index readiness ───────────────────────────────────────────

		const status = codebaseIntelligence.getStatus();

		if (!status?.isReady) {
			const progress = status?.progress ?? 'unknown';
			return this._error(
				`🔄 Codebase index is not ready yet.\n\n` +
				`   Status   : ${status?.state ?? 'initializing'}\n` +
				`   Progress : ${progress}\n\n` +
				`The indexer may still be building the search index. ` +
				`Try again in a few seconds.`
			);
		}

		// ── Execute the search ──────────────────────────────────────────────

		let results;
		try {
			results = await codebaseIntelligence.search(query, clampedMax);
		} catch (err) {
			context.logger?.error?.(
				`[CodebaseSearchTool] Search failed for query "${query}": ${err.message}`
			);
			return this._error(`Search engine error: ${err.message}`);
		}

		// ── Handle empty results ────────────────────────────────────────────

		if (!results || results.length === 0) {
			return {
				success: true,
				output:
					`🔍 No results found for: "${query}"\n\n` +
					`Try:\n` +
					`  • Rephrasing your query with different keywords\n` +
					`  • Using grep_search if you know the exact text\n` +
					`  • Checking if the code you are looking for exists`,
			};
		}

		// ── Format results ──────────────────────────────────────────────────

		const lines = [
			`🔍 Found ${results.length} result${results.length === 1 ? '' : 's'} for "${query}":`,
			'',
		];

		for (const r of results) {
			const contentLines = (r.content ?? '').split('\n');
			const totalLines = contentLines.length;

			// Show up to PREVIEW_LINES with line numbers
			const preview = contentLines.slice(0, PREVIEW_LINES).map((line, i) =>
				`${r.startLine + i}: ${line}`
			);

			const label = r.name || r.type || 'code';
			const truncNote = totalLines > PREVIEW_LINES
				? `\n... (${totalLines - PREVIEW_LINES} more lines — use view_file to see full context)`
				: '';

			lines.push(
				`─── 📄 ${r.file} [L${r.startLine}–L${r.endLine}] (${label}) ───`,
				...preview,
				truncNote,
				''
			);
		}

		// ── Emit activity ───────────────────────────────────────────────────

		this._emitActivity(context, query, results.length);

		return {
			success: true,
			output: lines.join('\n'),
		};
	}

	// ─── Helpers ─────────────────────────────────────────────────────────────

	/**
	 * Convert a parameter to a positive integer.
	 */
	_toNumber(value) {
		if (value == null) return null;
		const n = typeof value === 'number' ? value : parseInt(value, 10);
		return Number.isFinite(n) && n > 0 ? n : null;
	}

	/**
	 * Emit a lightweight UI activity event (best-effort — never throws).
	 */
	_emitActivity(context, query, resultsCount) {
		try {
			context.sendSSE?.({
				type: 'agent_searched',
				agentId: context.agentId,
				agentName: context.agentName,
				query: query.substring(0, 100),  // truncate for UI
				resultsCount,
				label: 'Searched codebase',
			});
		} catch {
			// SSE failures are non-fatal
		}
	}

	/**
	 * Uniform error response shape.
	 */
	_error(message) {
		return { success: false, output: message };
	}
}
