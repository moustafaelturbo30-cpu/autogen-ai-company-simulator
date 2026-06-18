// server/tools/implementations/ListDirTool.js
// ═══════════════════════════════════════════════════════════════════
// 📁 LIST DIR TOOL — List directory contents with tree structure
// Native replacement for `ls -la` and `tree` commands.
// ═══════════════════════════════════════════════════════════════════

import path from 'path';
import { readdir, stat } from 'fs/promises';
import { BaseTool } from '../BaseTool.js';

// ─── Constants ───────────────────────────────────────────────────────────────

const DEFAULT_MAX_DEPTH = 1;
const ABSOLUTE_MAX_DEPTH = 4;          // hard cap to prevent excessive recursion
const MAX_ENTRIES_TOTAL = 1_000;      // abort if listing exceeds this count
const OPERATION_TIMEOUT = 5_000;      // ms — abort slow scans

const IGNORE_DIRS = new Set([
	'node_modules',
	'.git',
	'dist',
	'build',
	'.next',
	'.nuxt',
	'__pycache__',
	'.cache',
	'coverage',
	'.vscode',
	'.idea',
	'.DS_Store',
	'.venv',
	'venv',
	'vendor',
	'.terraform',
	'tmp',
	'temp',
]);

// ─── Tool Definition ─────────────────────────────────────────────────────────

export class ListDirTool extends BaseTool {
	constructor() {
		super({
			name: 'list_dir',

			description: [
				'List the contents of a directory in a tree structure.',
				'',
				'Shows:',
				'  • Directories (📁) and files (📄)',
				'  • File sizes in KB',
				'  • Hierarchical indentation for nested structures',
				'',
				'Automatically ignores common build/dependency directories like',
				'node_modules, .git, dist, build, .next, __pycache__, etc.',
				'',
				'This tool is a native replacement for bash `ls -la` and `tree`',
				'commands — always use it instead of running shell commands for',
				'directory listing.',
				'',
				'Best practices:',
				'  • Use BEFORE creating new files to understand the project structure',
				'    and ensure you do not create redundant components.',
				'  • Start with maxDepth: 1 for a quick overview, then increase if',
				'    you need to explore deeper.',
				'  • For deep exploration (3+ levels), consider using find_by_name',
				'    or grep_search to locate specific files instead.',
			].join('\n'),

			category: 'search',

			whenToUse: [
				'Before creating new files — to see where they should go.',
				'To understand the project structure and naming conventions.',
				'To verify a directory exists and see its immediate contents.',
				'To explore a specific module or feature directory.',
			].join('\n'),

			whenNotToUse: [
				'To search for specific files by name → use find_by_name.',
				'To search file contents → use grep_search or codebase_search.',
				'To read file contents → use view_file.',
			].join('\n'),

			parameters: {
				type: 'object',
				required: ['path'],
				properties: {
					path: {
						type: 'string',
						description:
							'Relative path to the directory from the workspace root. ' +
							'Use "." for the project root. ' +
							'Example: "src/components"',
					},
					maxDepth: {
						type: 'number',
						description:
							`Recursion depth (how many levels deep to list). ` +
							`Default: ${DEFAULT_MAX_DEPTH}. ` +
							`Max allowed: ${ABSOLUTE_MAX_DEPTH}. ` +
							`Use 2–3 for subtree overviews.`,
					},
				},
			},

			examples: [
				'// List the project root (1 level deep)\n' +
				'<tool_call name="list_dir"> { "path": "." } </tool_call>',

				'// Explore src/components with 2 levels of depth\n' +
				'<tool_call name="list_dir"> { "path": "src/components", "maxDepth": 2 } </tool_call>',

				'// Deep dive into a specific module (3 levels)\n' +
				'<tool_call name="list_dir"> { "path": "server/routes", "maxDepth": 3 } </tool_call>',
			],
		});
	}

	// ─── Execute ─────────────────────────────────────────────────────────────

	async execute(params, context) {

		// ── Input validation ────────────────────────────────────────────────

		const dirPath = (params.path ?? '').trim();
		if (!dirPath) {
			return this._error("Missing required parameter 'path'.");
		}

		const maxDepth = Math.min(
			Math.max(1, this._toNumber(params.maxDepth) || DEFAULT_MAX_DEPTH),
			ABSOLUTE_MAX_DEPTH
		);

		// ── Resolve absolute path ───────────────────────────────────────────

		const workspaceDir = context.workspacePath || process.cwd();
		const absolutePath = path.resolve(workspaceDir, dirPath);

		// ── Execute the scan with timeout ───────────────────────────────────

		const scanPromise = this._scan(absolutePath, maxDepth, context);
		const timeoutPromise = new Promise((_, reject) =>
			setTimeout(
				() => reject(new Error(`Operation timed out after ${OPERATION_TIMEOUT}ms`)),
				OPERATION_TIMEOUT
			)
		);

		let result;
		try {
			result = await Promise.race([scanPromise, timeoutPromise]);
		} catch (err) {
			if (err.code === 'ENOENT') {
				return this._error(
					`Directory not found: "${dirPath}".\n` +
					`Verify the path is correct or use find_by_name to locate it.`
				);
			}
			if (err.message.includes('timed out')) {
				return this._error(
					`Listing "${dirPath}" took too long (>${OPERATION_TIMEOUT}ms).\n` +
					`The directory may be too large. Try:\n` +
					`  • Reducing maxDepth\n` +
					`  • Listing a more specific subdirectory\n` +
					`  • Using find_by_name to locate specific files`
				);
			}
			return this._error(`Failed to list "${dirPath}": ${err.message}`);
		}

		// ── Emit activity ───────────────────────────────────────────────────

		this._emitActivity(context, dirPath, result.dirCount, result.fileCount);

		// ── Build response ──────────────────────────────────────────────────

		const header =
			`📁 ${dirPath} (${result.dirCount} directories, ${result.fileCount} files):`;

		const output = result.lines.length > 0
			? result.lines.join('\n')
			: '  (empty directory)';

		return {
			success: true,
			output: `${header}\n${output}`,
		};
	}

	// ─── Scan implementation ─────────────────────────────────────────────────

	async _scan(rootPath, maxDepth, context) {
		const lines = [];
		let fileCount = 0;
		let dirCount = 0;
		let totalEntries = 0;

		/**
		 * Recursive scanner with depth and entry limits.
		 */
		async function scanDir(dir, depth, prefix) {
			if (depth > maxDepth) return;

			let entries;
			try {
				entries = await readdir(dir, { withFileTypes: true });
			} catch (err) {
				const reason = err.code === 'EACCES'
					? 'permission denied'
					: err.code === 'ENOTDIR'
						? 'not a directory'
						: err.message;

				lines.push(`${prefix}⚠️  (cannot read: ${reason})`);
				context.logger?.warn?.(
					`[ListDirTool] Cannot read "${dir}": ${reason}`
				);
				return;
			}

			// Check global entry limit
			totalEntries += entries.length;
			if (totalEntries > MAX_ENTRIES_TOTAL) {
				lines.push(
					`${prefix}⚠️  Listing truncated (exceeded ${MAX_ENTRIES_TOTAL} entries total)`
				);
				throw new Error(
					`Exceeded maximum entry count (${MAX_ENTRIES_TOTAL}). ` +
					`The directory is too large.`
				);
			}

			// Sort: directories first, then alphabetically
			entries.sort((a, b) => {
				if (a.isDirectory() !== b.isDirectory()) {
					return a.isDirectory() ? -1 : 1;
				}
				return a.name.localeCompare(b.name, 'en', { numeric: true });
			});

			// Filter ignored entries
			const filtered = entries.filter(e => !IGNORE_DIRS.has(e.name));

			for (const entry of filtered) {
				const fullPath = path.join(dir, entry.name);

				if (entry.isDirectory()) {
					dirCount++;
					lines.push(`${prefix}📁 ${entry.name}/`);

					// Recurse with increased indentation
					const nextPrefix = depth < maxDepth ? prefix + '│  ' : prefix + '   ';
					await scanDir(fullPath, depth + 1, nextPrefix);
				} else if (entry.isFile()) {
					fileCount++;

					// Try to get file size
					let sizeStr = '';
					try {
						const stats = await stat(fullPath);
						const sizeKB = (stats.size / 1024).toFixed(1);
						sizeStr = ` (${sizeKB} KB)`;
					} catch (err) {
						context.logger?.warn?.(
							`[ListDirTool] Cannot stat "${fullPath}": ${err.message}`
						);
					}

					lines.push(`${prefix}📄 ${entry.name}${sizeStr}`);
				}
			}
		}

		await scanDir(rootPath, 1, '');

		return { lines, dirCount, fileCount };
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
	_emitActivity(context, dirPath, dirCount, fileCount) {
		try {
			context.sendSSE?.({
				type: 'agent_activity',
				agentId: context.agentId,
				agentName: context.agentName,
				label: `Listed ${dirPath} (${dirCount} dirs, ${fileCount} files)`,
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
