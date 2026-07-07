// server/tools/implementations/GrepSearchTool.js
// ═══════════════════════════════════════════════════════════════════
// 🔎 GREP SEARCH TOOL — Exact text/regex search across files
// Pure Node.js — no shell, no platform dependency, no injection risk
// ═══════════════════════════════════════════════════════════════════

import path from 'path';
import { readdir, readFile, stat } from 'fs/promises';
import { BaseTool } from '../BaseTool.js';

// ─────────────────────────────────────────────────────────────────────────────

/** Directories that are never worth searching inside. */
const SKIP_DIRS = new Set([
	'node_modules', '.git', 'dist', 'build',
	'.next', '.nuxt', 'coverage', '.cache',
]);

/** Maximum individual match blocks returned (each block = match + context lines). */
const MAX_MATCH_BLOCKS = 50;

/** Default number of surrounding context lines shown per match. */
const DEFAULT_CONTEXT_LINES = 2;

// ─────────────────────────────────────────────────────────────────────────────

export class GrepSearchTool extends BaseTool {

	constructor() {
		super({
			name: 'grep_search',
			description: [
				'Search for exact text or regex patterns across all files in the workspace.',
				'',
				'Output format — each match block looks like:',
				'  src/app.js:42: const handleSubmit = async () => {',
				'  src/app.js:43-   const data = await fetch(...)',
				'  Lines marked ":" are matches; lines marked "-" are context.',
				'',
				'Two modes:',
				'  • Literal (default, isRegex: false) — fastest; matches exact text.',
				'    Use for function names, import paths, error strings, variable names.',
				'  • Regex (isRegex: true) — supports full JS regex syntax.',
				'    Use for patterns like export.*function or className="[^"]*btn[^"]*".',
				'',
				'Cap: Returns up to 50 match blocks. If capped, narrow the path or pattern.',
				'',
				'Tool choice guide:',
				'  • Know the exact symbol/string? → grep_search (this tool)',
				'  • Know only a filename? → find_by_name (returns paths, not content)',
				'  • Have a vague concept? → codebase_search (semantic match)',
				'  • Want folder layout? → list_dir',
			].join('\n'),
			category: 'search',
			capability: 'Exact text and regex search with file paths and line numbers.',
			whenToUse: [
				'Looking for a known function, class, variable, or import path.',
				'Tracing where a symbol is used, called, or exported across the project.',
				'Finding exact error text or a known string literal.',
				'Verifying a pattern exists (or does not exist) before editing.',
			].join('\n'),
			whenNotToUse: [
				'Vague conceptual search ("find the auth logic") — use codebase_search instead.',
				'You only know a file name, not the content — use find_by_name instead.',
				'You want to understand folder structure — use list_dir instead.',
				'Do NOT use run_command with grep/ripgrep — this tool has the same result with no approval overhead.',
			].join('\n'),
			parameters: {
				type: 'object',
				required: ['query'],
				properties: {
					query: {
						type: 'string',
						description: 'The search term or regex pattern to find.',
					},
					path: {
						type: 'string',
						description: 'Directory or file to search in (default: project root ".").',
					},
					includes: {
						type: 'string',
						description: 'File glob pattern filter (e.g., "*.tsx", "*.js"). Omit to search all files.',
					},
					isRegex: {
						type: 'boolean',
						description: 'If true, treat query as a regex pattern. Default: false (literal match).',
					},
					caseInsensitive: {
						type: 'boolean',
						description: 'If true, ignore case. Default: false.',
					},
					contextLines: {
						type: 'number',
						description: `Number of surrounding lines shown per match (default: ${DEFAULT_CONTEXT_LINES}).`,
					},
				},
			},
			examples: [
				'{ "query": "handleSubmit", "path": "src/" }',
				'{ "query": "export.*function", "path": "server/", "isRegex": true }',
				'{ "query": "TODO", "includes": "*.ts" }',
			],
		});
	}

	// ─────────────────────────────────────────────────────────────────────────
	// 🔧 Private Helpers
	// ─────────────────────────────────────────────────────────────────────────

	/**
	 * Convert a simple glob pattern (supports `*` and `?`) into a RegExp
	 * that matches a file's basename.
	 *
	 * @param {string} glob  - e.g. "*.tsx" or "App.?s"
	 * @returns {RegExp}
	 */
	_globToRegex(glob) {
		const escaped = glob
			.replace(/[.+^${}()|[\]\\]/g, '\\$&')
			.replace(/\*/g, '.*')
			.replace(/\?/g, '.');
		return new RegExp(`^${escaped}$`, 'i');
	}

	/**
	 * Recursively collect every file path under `dir`, skipping SKIP_DIRS.
	 * If `includesRegex` is provided only files whose basename matches are kept.
	 *
	 * @param {string}      dir
	 * @param {RegExp|null} includesRegex
	 * @param {string[]}    acc  - Accumulator (mutated)
	 * @returns {Promise<void>}
	 */
	async _collectFiles(dir, includesRegex, acc) {
		let entries;
		try {
			entries = await readdir(dir, { withFileTypes: true });
		} catch {
			return; // Unreadable directory — skip
		}

		for (const entry of entries) {
			if (entry.isDirectory()) {
				if (!SKIP_DIRS.has(entry.name)) {
					await this._collectFiles(
						path.join(dir, entry.name),
						includesRegex,
						acc
					);
				}
				continue;
			}

			if (!entry.isFile()) continue;
			if (includesRegex && !includesRegex.test(entry.name)) continue;

			acc.push(path.join(dir, entry.name));
		}
	}

	/**
	 * Search a single file for lines matching `pattern`.
	 * Returns an array of match-block strings ready for display.
	 *
	 * Each block looks like:
	 *   path/to/file:10:   matching line
	 *   path/to/file:11-   context line
	 *
	 * @param {string}  filePath
	 * @param {RegExp}  pattern
	 * @param {number}  contextLines
	 * @param {string}  workspaceDir  - Used to make paths relative
	 * @returns {Promise<{ blocks: string[], matchCount: number }>}
	 */
	async _searchFile(filePath, pattern, contextLines, workspaceDir) {
		let content;
		try {
			content = await readFile(filePath, 'utf-8');
		} catch {
			return { blocks: [], matchCount: 0 };
		}

		// Skip binary-looking files (null bytes in first 512 chars)
		if (content.slice(0, 512).includes('\x00')) {
			return { blocks: [], matchCount: 0 };
		}

		const lines = content.split('\n');
		const relPath = path.relative(workspaceDir, filePath);
		const blocks = [];
		let matchCount = 0;

		for (let i = 0; i < lines.length; i++) {
			if (!pattern.test(lines[i])) continue;

			matchCount++;

			// Collect context window
			const ctxStart = Math.max(0, i - contextLines);
			const ctxEnd = Math.min(lines.length - 1, i + contextLines);
			const blockLines = [];

			for (let j = ctxStart; j <= ctxEnd; j++) {
				const lineNo = j + 1; // 1-indexed
				const marker = j === i ? ':' : '-'; // ':' = match, '-' = context
				blockLines.push(`${relPath}:${lineNo}${marker} ${lines[j]}`);
			}

			blocks.push(blockLines.join('\n'));

			// Reset to avoid re-matching the same region in dense matches
			i = ctxEnd;
		}

		return { blocks, matchCount };
	}

	// ─────────────────────────────────────────────────────────────────────────
	// ⚙️ Core Execute
	// ─────────────────────────────────────────────────────────────────────────

	async execute(params, context) {
		// ── Validate query ──
		if (!params.query || typeof params.query !== 'string') {
			return { success: false, output: 'Missing or invalid "query" parameter.' };
		}

		// ── Resolve search root ──
		const workspaceDir = context.workspacePath || process.cwd();
		const searchRoot = path.resolve(workspaceDir, params.path || '.');

		// Guard: must stay inside workspace
		if (!searchRoot.startsWith(workspaceDir)) {
			return {
				success: false,
				output: `Search path "${params.path}" resolves outside the workspace.`,
			};
		}

		// ── Validate contextLines ──
		const contextLines = Math.max(
			0,
			Number.isFinite(params.contextLines) ? params.contextLines : DEFAULT_CONTEXT_LINES
		);

		// ── Build search pattern ──
		let pattern;
		try {
			const flags = params.caseInsensitive ? 'gi' : 'g';
			pattern = params.isRegex
				? new RegExp(params.query, flags)
				: new RegExp(params.query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags);
		} catch (err) {
			return { success: false, output: `Invalid regex pattern: ${err.message}` };
		}

		// ── Determine whether we're searching a single file or a directory ──
		let targetStat;
		try {
			targetStat = await stat(searchRoot);
		} catch {
			return {
				success: false,
				output: `Search path not found: "${params.path || '.'}"`,
			};
		}

		// ── Collect candidate files ──
		const includesRegex = params.includes ? this._globToRegex(params.includes) : null;
		const files = [];

		if (targetStat.isFile()) {
			// Single-file search — respect includes filter if given
			if (!includesRegex || includesRegex.test(path.basename(searchRoot))) {
				files.push(searchRoot);
			}
		} else if (targetStat.isDirectory()) {
			await this._collectFiles(searchRoot, includesRegex, files);
		} else {
			return { success: false, output: `"${params.path}" is not a file or directory.` };
		}

		// ── Search each file ──
		const allBlocks = [];
		let totalMatch = 0;
		let capped = false;

		for (const file of files) {
			if (capped) break;

			const { blocks, matchCount } = await this._searchFile(
				file, pattern, contextLines, workspaceDir
			);

			totalMatch += matchCount;

			for (const block of blocks) {
				if (allBlocks.length >= MAX_MATCH_BLOCKS) { capped = true; break; }
				allBlocks.push(block);
			}
		}

		// ── Emit UI activity event ──
		if (context.sendSSE) {
			context.sendSSE({
				type: 'agent_searched',
				agentId: context.agentId,
				agentName: context.agentName,
				query: params.query,
				resultsCount: totalMatch,
				label: 'Searched',
			});
		}

		// ── Format output ──
		if (allBlocks.length === 0) {
			return { success: true, output: `No matches found for "${params.query}".` };
		}

		const cappedNote = capped
			? `\n\n⚠️ Showing first ${MAX_MATCH_BLOCKS} match blocks — ${totalMatch - allBlocks.length} more exist. Narrow the search path or pattern.`
			: '';

		const output =
			`🔎 Found ${totalMatch} match(es) for "${params.query}" across ${files.length} file(s):\n\n` +
			allBlocks.join('\n──\n') +
			cappedNote;

		return { success: true, output };
	}
}