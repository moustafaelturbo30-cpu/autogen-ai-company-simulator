// server/tools/implementations/FindByNameTool.js
// ═══════════════════════════════════════════════════════════════════
// 📂 FIND BY NAME TOOL — Find files/directories by name or glob
// Pure Node.js implementation — no shell, no platform dependency
// ═══════════════════════════════════════════════════════════════════

import path from 'path';
import { readdir, stat } from 'fs/promises';
import { BaseTool } from '../BaseTool.js';

// ─────────────────────────────────────────────────────────────────────────────

/** Directories that are never worth searching inside. */
const SKIP_DIRS = new Set([
	'node_modules', '.git', 'dist', 'build',
	'.next', '.nuxt', 'coverage', '.cache',
]);

/** Maximum number of results returned to keep output manageable. */
const MAX_RESULTS = 30;

/** Allowed values for the `type` parameter. */
const VALID_TYPES = new Set(['f', 'd', '']);

// ─────────────────────────────────────────────────────────────────────────────

export class FindByNameTool extends BaseTool {

	constructor() {
		super({
			name: 'find_by_name',
			description: [
				'Find files and directories by name or glob pattern within the workspace.',
				'',
				'Returns relative paths to matches, but does NOT return file content.',
				'',
				'Glob syntax supported:',
				'  • "*" matches any characters in the name (e.g. "*.config.js", "auth*")',
				'  • "?" matches a single character (e.g. "App.?s")',
				'',
				'Cap: Returns up to 30 match paths. If capped, narrow search via "path" or "type".',
				'',
				'Tool choice guide:',
				'  • Know the filename/pattern but not the path? → find_by_name (this tool)',
				'  • Know the text inside the file? → grep_search (returns content matches)',
				'  • Want to explore directory tree? → list_dir (returns folder layout)',
			].join('\n'),
			category: 'search',
			capability: 'Fast file/directory discovery by name or glob.',
			whenToUse: [
				'Looking for a specific component, configuration file, or script when you know its name but not its path.',
				'Locating all files of a specific extension (e.g. query: "*.css") to understand styling distribution.',
				'Verifying if a directory exists before creating files in it.',
			].join('\n'),
			whenNotToUse: [
				'Searching for content/text inside files — use grep_search instead.',
				'Understanding the folder layout or listing immediate children — use list_dir instead.',
				'Do NOT shell out to bash `find` or `locate` via run_command — this tool is optimized for IDE workspace lookup and avoids command approval overhead.',
			].join('\n'),
			parameters: {
				type: 'object',
				required: ['name'],
				properties: {
					name: {
						type: 'string',
						description: 'File name or glob pattern to search for (e.g., "App.tsx", "*.config.js").',
					},
					path: {
						type: 'string',
						description: 'Directory to search in (default: project root ".").',
					},
					type: {
						type: 'string',
						description: '"f" for files only, "d" for directories only. Omit for both.',
					},
				},
			},
			examples: [
				'{ "name": "App.tsx" }',
				'{ "name": "*.config.js" }',
				'{ "name": "components", "type": "d" }',
			],
		});
	}

	// ─────────────────────────────────────────────────────────────────────────
	// 🔧 Private Helpers
	// ─────────────────────────────────────────────────────────────────────────

	/**
	 * Convert a glob pattern into a RegExp.
	 * Supports `*` (any chars except `/`) and `?` (single char except `/`).
	 *
	 * @param {string} pattern
	 * @returns {RegExp}
	 */
	_globToRegex(pattern) {
		const escaped = pattern
			.replace(/[.+^${}()|[\]\\]/g, '\\$&') // escape regex specials
			.replace(/\*/g, '[^/\\\\]*')            // * → any non-separator chars
			.replace(/\?/g, '[^/\\\\]');             // ? → single non-separator char
		return new RegExp(`^${escaped}$`, 'i');
	}

	/**
	 * Recursively walk `dir` and collect entries that match `nameRegex`.
	 * Stops collecting once `MAX_RESULTS` is reached.
	 *
	 * @param {string}  dir
	 * @param {RegExp}  nameRegex  - Compiled pattern from `_globToRegex`
	 * @param {'f'|'d'|''} typeFilter
	 * @param {string[]} results   - Accumulator (mutated in place)
	 * @returns {Promise<void>}
	 */
	async _walk(dir, nameRegex, typeFilter, results) {
		if (results.length >= MAX_RESULTS) return;

		let entries;
		try {
			entries = await readdir(dir, { withFileTypes: true });
		} catch {
			// Permission denied or unreadable directory — skip silently
			return;
		}

		for (const entry of entries) {
			if (results.length >= MAX_RESULTS) break;

			// Skip noisy/irrelevant directories
			if (entry.isDirectory() && SKIP_DIRS.has(entry.name)) continue;

			const fullPath = path.join(dir, entry.name);
			const isDir = entry.isDirectory();
			const isFile = entry.isFile();

			// Apply type filter
			const matchesType =
				typeFilter === 'f' ? isFile :
					typeFilter === 'd' ? isDir :
                /* both */          (isFile || isDir);

			if (matchesType && nameRegex.test(entry.name)) {
				results.push(fullPath);
			}

			// Recurse into subdirectories regardless of whether the dir itself matched
			if (isDir) {
				await this._walk(fullPath, nameRegex, typeFilter, results);
			}
		}
	}

	// ─────────────────────────────────────────────────────────────────────────
	// ⚙️ Core Execute
	// ─────────────────────────────────────────────────────────────────────────

	async execute(params, context) {
		// ── Resolve search name (normalize common LLM param variants) ──
		const searchName = (
			params.name ||
			params.query ||
			params.file ||
			params.fileName ||
			params.search ||
			''
		).trim();

		if (!searchName) {
			return {
				success: false,
				output: 'Missing "name" parameter. Provide a file name or glob pattern to search for.',
			};
		}

		// ── Validate type filter ──
		const typeFilter = (params.type || '').trim().toLowerCase();
		if (!VALID_TYPES.has(typeFilter)) {
			return {
				success: false,
				output: `Invalid "type" value "${params.type}". Use "f" (files), "d" (directories), or omit.`,
			};
		}

		// ── Resolve search root ──
		// 🔒 PHASE FIX — منع الخطأ "Search path resolves outside the workspace"
		// السبب الجذري: لما workspacePath يكون فاضي (ملفش من الـ extension)،
		// الـ fallback لـ process.cwd() بيبقى مجلد السيرفر نفسه، وده غير صالح للبحث.
		// الحل: نتأكد إن workspacePath موجود فعلاً قبل البحث.
		const workspaceDir = context.workspacePath || '';
		if (!workspaceDir || workspaceDir.trim() === '') {
			return {
				success: false,
				output: 'No workspace folder is open. Please open a project folder in the editor first, then retry.',
			};
		}

		// تنظيف الـ path اللي بيبعته الوكيل: لو فاضي أو "." فقط → استخدم جذر المشروع
		let rawPath = (params.path || '').trim();
		if (rawPath === '' || rawPath === '.') rawPath = '.';

		const searchRoot = path.resolve(workspaceDir, rawPath);

		// Guard against searching outside the workspace (مع separator صحيح لمنع الـ prefix bypass)
		const wsWithSep = workspaceDir.endsWith(path.sep) ? workspaceDir : workspaceDir + path.sep;
		if (searchRoot !== workspaceDir && !searchRoot.startsWith(wsWithSep)) {
			return {
				success: false,
				output: `Search path "${params.path}" resolves outside the workspace. Use a relative path within the project.`,
			};
		}

		// ── Verify the search root exists ──
		try {
			const rootStat = await stat(searchRoot);
			if (!rootStat.isDirectory()) {
				return {
					success: false,
					output: `"${params.path}" is not a directory.`,
				};
			}
		} catch {
			return {
				success: false,
				output: `Search directory not found: "${params.path}".`,
			};
		}

		// ── Walk and collect matches ──
		const nameRegex = this._globToRegex(searchName);
		const results = [];
		await this._walk(searchRoot, nameRegex, typeFilter, results);

		// Make paths relative to workspace for cleaner output
		const relativePaths = results.map(p => path.relative(workspaceDir, p));

		// ── Emit UI activity event ──
		if (context.sendSSE) {
			context.sendSSE({
				type: 'agent_searched',
				agentId: context.agentId,
				agentName: context.agentName,
				query: searchName,
				resultsCount: relativePaths.length,
				label: `Found ${searchName}`,
			});
		}

		if (relativePaths.length === 0) {
			return {
				success: true,
				output: `No files found matching "${searchName}".`,
			};
		}

		const typeLabel = typeFilter === 'f' ? 'file' : typeFilter === 'd' ? 'director' : 'entr';
		const pluralSuffix = relativePaths.length === 1 ? 'y' : 'ies';
		const header = `📂 Found ${relativePaths.length} ${typeLabel}${pluralSuffix === 'ies' && typeLabel.endsWith('entr') ? 'entries' : pluralSuffix} matching "${searchName}"` +
			(relativePaths.length === MAX_RESULTS ? ` (capped at ${MAX_RESULTS})` : '') +
			':\n';

		const body = relativePaths.map(r => `  📄 ${r}`).join('\n');

		return { success: true, output: header + '\n' + body };
	}
}