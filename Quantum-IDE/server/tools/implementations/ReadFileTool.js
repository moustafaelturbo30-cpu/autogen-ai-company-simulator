// server/tools/implementations/ReadFileTool.js
// ═══════════════════════════════════════════════════════════════════
// 📖 READ FILE TOOL — Read file contents with line numbers
// ═══════════════════════════════════════════════════════════════════

import path from 'path';
import { readFile, readdir, open } from 'fs/promises';
import { BaseTool } from '../BaseTool.js';

// ─── Constants ───────────────────────────────────────────────────────────────

const AUTO_READ_LINE_LIMIT = 200;         // warn if reading >200 lines without range
const MAX_FILE_SIZE = 10_000_000;  // 10 MB — refuse to read larger files
const MAX_BINARY_CHECK = 8_192;       // bytes to read for binary detection
const BASENAME_SEARCH_TIMEOUT = 3_000;      // ms — abort slow workspace scans
const MAX_WALK_DEPTH = 10;          // prevent infinite recursion

const SKIP_DIRS = new Set([
	'node_modules',
	'.git',
	'dist',
	'build',
	'.next',
	'.nuxt',
	'__pycache__',
	'.cache',
	'coverage',
	'.venv',
	'venv',
	'vendor',
]);

// ─── Tool Definition ─────────────────────────────────────────────────────────

export class ReadFileTool extends BaseTool {
	constructor() {
		super({
			name: 'view_file',

			description: [
				'Read the contents of a file with 1-indexed line numbers.',
				'',
				'Two reading modes:',
				'  • Full file (default) — reads the entire file.',
				'  • Line range (startLine + endLine) — reads a specific slice.',
				'',
				'Best practices:',
				'  • For files >200 lines, ALWAYS specify startLine and endLine',
				'    to avoid flooding the context window.',
				'  • Use grep_search or view_file_outline FIRST to locate the',
				'    section you need, then read that range with view_file.',
				'  • This tool replaces bash `cat` — always use it for file reading.',
				'',
				'Smart fallback:',
				'  If the exact path is not found, the tool searches the workspace',
				'  by filename and auto-resolves to the first match. However, for',
				'  large workspaces, this can be slow — always prefer exact paths',
				'  from find_by_name or list_dir.',
			].join('\n'),

			category: 'search',

			whenToUse: [
				'Reading a small file (< 200 lines) in full.',
				'Reading a specific section after grep_search or view_file_outline',
				'  identified the relevant line numbers.',
				'Verifying file contents before editing with replace_file_content.',
			].join('\n'),

			whenNotToUse: [
				'For binary files → this tool is text-only.',
				'To get a high-level overview of a file → use view_file_outline.',
				'To search for specific text → use grep_search.',
				'To list directory contents → use list_dir.',
			].join('\n'),

			parameters: {
				type: 'object',
				required: ['path'],
				properties: {
					path: {
						type: 'string',
						description:
							'Relative path to the file from the workspace root. ' +
							'Example: "src/components/App.tsx"',
					},
					startLine: {
						type: 'number',
						description:
							'First line to read (1-indexed, inclusive). ' +
							'Required for files >200 lines. Must be ≥ 1.',
					},
					endLine: {
						type: 'number',
						description:
							'Last line to read (1-indexed, inclusive). ' +
							'Required for files >200 lines. Must be ≥ startLine.',
					},
				},
			},

			examples: [
				'// Read a small file in full\n' +
				'{ "path": "src/App.tsx" }',

				'// Read a specific range (lines 100–150)\n' +
				'{ "path": "server/server.js", "startLine": 100, "endLine": 150 }',

				'// Read the first 50 lines\n' +
				'{ "path": "README.md", "startLine": 1, "endLine": 50 }',
			],
		});
	}

	// ─── Execute ─────────────────────────────────────────────────────────────

	async execute(params, context) {

		// ── Input validation ────────────────────────────────────────────────

		const filePath = (params.path ?? '').trim();
		if (!filePath) {
			return this._error("Missing required parameter 'path'.");
		}

		const workspaceDir = context.workspacePath || process.cwd();
		let absolutePath = path.resolve(workspaceDir, filePath);
		let actualPath = filePath;  // track the real path for output (may change via fallback)

		// ── Attempt to read the file ────────────────────────────────────────

		let rawContent;
		try {
			rawContent = await this._readTextFile(absolutePath);
		} catch (err) {
			if (err.code !== 'ENOENT') {
				return this._error(`Failed to read "${filePath}": ${err.message}`);
			}

			// ── ENOENT fallback: search by basename ────────────────────────

			const basename = path.basename(filePath);
			const foundPath = await this._findByBasename(basename, workspaceDir, context);

			if (!foundPath) {
				return this._error(
					`File not found: "${filePath}".\n\n` +
					`Use find_by_name to locate the correct path, or verify the path is correct.`
				);
			}

			context.logger?.warn?.(
				`[ReadFileTool] "${filePath}" not found — auto-resolved to "${foundPath}".`
			);

			try {
				rawContent = await this._readTextFile(foundPath);
				absolutePath = foundPath;
				actualPath = path.relative(workspaceDir, foundPath);
			} catch (readErr) {
				return this._error(
					`Found "${path.relative(workspaceDir, foundPath)}" but could not read it: ${readErr.message}`
				);
			}
		}

		// ── Parse and validate line range ───────────────────────────────────

		const allLines = rawContent.split('\n');
		const totalLines = allLines.length;

		const startLine = this._toLineNumber(params.startLine) || 1;
		const endLine = this._toLineNumber(params.endLine) || totalLines;

		if (startLine < 1) {
			return this._error(`startLine must be ≥ 1 (got ${params.startLine}).`);
		}

		if (endLine < startLine) {
			return this._error(
				`endLine (${endLine}) must be ≥ startLine (${startLine}).`
			);
		}

		if (startLine > totalLines) {
			return this._error(
				`startLine (${startLine}) exceeds file length (${totalLines} lines).`
			);
		}

		// Clamp endLine to file length (allow reading past EOF without error)
		const actualEnd = Math.min(endLine, totalLines);

		// ── Warn on large reads without explicit range ─────────────────────

		if (!params.startLine && !params.endLine && totalLines > AUTO_READ_LINE_LIMIT) {
			context.logger?.warn?.(
				`[ReadFileTool] "${actualPath}" has ${totalLines} lines — ` +
				`reading the entire file. Consider specifying startLine/endLine.`
			);
		}

		// ── Build the numbered output ───────────────────────────────────────

		const MAX_OUTPUT_LINES = 300; // prevent flooding the LLM context
		let selectedLines = allLines.slice(startLine - 1, actualEnd);
		let truncated = false;
		if (selectedLines.length > MAX_OUTPUT_LINES) {
			selectedLines = selectedLines.slice(0, MAX_OUTPUT_LINES);
			truncated = true;
		}
		const numbered = this._numberedLines(selectedLines, startLine);

		// ── Emit activity event ─────────────────────────────────────────────

		this._emitActivity(context, actualPath, startLine, actualEnd);

		// ── Build response ──────────────────────────────────────────────────

		const header =
			`📄 ${actualPath} (${totalLines} lines total, showing L${startLine}–${startLine + selectedLines.length - 1})`;
		let body = `${header}\n${numbered}`;
		if (truncated) {
			body += `\n\n⚠️ [System Note]: Output truncated after ${MAX_OUTPUT_LINES} lines. Use startLine/endLine to read specific sections.`;
		}

		return {
			success: true,
			output: body,
		};
	}

	// ─── Read text file with safety checks ───────────────────────────────────

	/**
	 * Read a text file with size and binary checks.
	 * Throws if the file is too large or appears to be binary.
	 */
	async _readTextFile(absolutePath) {
		// ── Size check ──────────────────────────────────────────────────────

		const fh = await open(absolutePath, 'r');
		let fileSize;

		try {
			const stats = await fh.stat();
			fileSize = stats.size;

			if (fileSize > MAX_FILE_SIZE) {
				throw new Error(
					`File size exceeds the ${(MAX_FILE_SIZE / 1_000_000).toFixed(0)} MB limit ` +
					`(got ${(fileSize / 1_000_000).toFixed(1)} MB). ` +
					`Use grep_search to extract specific sections, or read in chunks with line ranges.`
				);
			}

			// ── Binary detection ────────────────────────────────────────────

			const buffer = Buffer.alloc(Math.min(MAX_BINARY_CHECK, fileSize));
			const { bytesRead } = await fh.read(buffer, 0, buffer.length, 0);

			if (buffer.slice(0, bytesRead).includes(0)) {
				throw new Error(
					`File appears to be binary (contains null bytes). ` +
					`This tool is for text files only.`
				);
			}
		} finally {
			await fh.close();
		}

		// ── Read as UTF-8 ───────────────────────────────────────────────────

		return readFile(absolutePath, 'utf-8');
	}

	// ─── Basename fallback search ────────────────────────────────────────────

	/**
	 * Search the workspace for a file matching the given basename.
	 * Returns the first match's absolute path, or null.
	 * Has a timeout to avoid blocking on huge workspaces.
	 */
	async _findByBasename(basename, workspaceDir, context) {
		if (!basename || basename.length < 3) return null;

		const searchPromise = this._walkDir(workspaceDir, 0);
		const timeoutPromise = new Promise((resolve) =>
			setTimeout(() => resolve(null), BASENAME_SEARCH_TIMEOUT)
		);

		let allFiles;
		try {
			allFiles = await Promise.race([searchPromise, timeoutPromise]);
		} catch (err) {
			context.logger?.warn?.(
				`[ReadFileTool] Basename search failed: ${err.message}`
			);
			return null;
		}

		if (!allFiles) {
			context.logger?.warn?.(
				`[ReadFileTool] Basename search timed out after ${BASENAME_SEARCH_TIMEOUT}ms.`
			);
			return null;
		}

		const lower = basename.toLowerCase();
		const match = allFiles.find(f => path.basename(f).toLowerCase() === lower);
		return match ?? null;
	}

	/**
	 * Recursively walk a directory and return all file paths.
	 * Skips common build/dependency directories.
	 */
	async _walkDir(dir, depth = 0) {
		if (depth > MAX_WALK_DEPTH) return [];

		const results = [];

		let entries;
		try {
			entries = await readdir(dir, { withFileTypes: true });
		} catch {
			// Permission errors, broken symlinks — skip silently
			return [];
		}

		await Promise.all(entries.map(async (entry) => {
			if (SKIP_DIRS.has(entry.name)) return;

			const fullPath = path.join(dir, entry.name);

			if (entry.isDirectory()) {
				const sub = await this._walkDir(fullPath, depth + 1);
				results.push(...sub);
			} else if (entry.isFile()) {
				results.push(fullPath);
			}
		}));

		return results;
	}

	// ─── Helpers ─────────────────────────────────────────────────────────────

	/**
	 * Attach line numbers to an array of lines starting at `startLine`.
	 */
	_numberedLines(lines, startLine) {
		return lines.map((line, i) => `${startLine + i}: ${line}`).join('\n');
	}

	/**
	 * Convert a parameter to a line number (handles string inputs from LLM).
	 * Returns null if the value is missing/invalid.
	 */
	_toLineNumber(value) {
		if (value == null) return null;
		const n = typeof value === 'number' ? value : parseInt(value, 10);
		return Number.isFinite(n) && n > 0 ? n : null;
	}

	/**
	 * Emit a lightweight UI activity event (best-effort — never throws).
	 */
	_emitActivity(context, filePath, startLine, endLine) {
		try {
			const ext = filePath.split('.').pop() || 'txt';
			context.sendSSE?.({
				type: 'agent_analyzed',
				agentId: context.agentId,
				agentName: context.agentName,
				file: filePath,
				language: ext.toUpperCase(),
				startLine,
				endLine,
				label: `Read ${filePath}`,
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
