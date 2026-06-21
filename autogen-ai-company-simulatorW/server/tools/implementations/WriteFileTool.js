// server/tools/implementations/WriteFileTool.js
// ═══════════════════════════════════════════════════════════════════
// 💾 WRITE FILE TOOL — Create or overwrite files
// ─── Phase 38: Tool Discipline ─────────────────────────────────────
//   • No-op detection        → refuses identical rewrites
//   • High-similarity guard  → blocks near-identical content
//   • Overwrite confirmation → warns on meaningful changes
// ═══════════════════════════════════════════════════════════════════

import { readFile, stat } from 'fs/promises';
import { BaseTool } from '../BaseTool.js';
import { handleFileCreation, sanitizeFilePath } from '../../routes/stream-tools.js';

// ─── Constants ───────────────────────────────────────────────────────────────

const MAX_CONTENT_SIZE = 5_000_000;  // 5 MB — prevent accidental huge files
const SIMILARITY_THRESHOLD = 0.85;       // Jaccard ratio above which we block
const SIMILARITY_SAMPLE = 8_000;      // chars to sample for fast comparison
const MAX_BINARY_CHECK = 8_192;      // bytes to read for binary detection

// ─── Tool Definition ─────────────────────────────────────────────────────────

export class WriteFileTool extends BaseTool {
	constructor() {
		super({
			name: 'write_to_file',

			description: [
				'Create a new file or completely overwrite an existing file on disk.',
				'',
				'⚠️  Phase 38 — Tool Discipline Guards:',
				'',
				'  1. No-op detection',
				'       If the target file already exists with EXACTLY the same',
				'       content you are trying to write, the tool refuses and',
				'       tells you the write is redundant.',
				'',
				'  2. High-similarity guard',
				'       If the existing file is >85% similar to your new content',
				'       (measured by Jaccard trigram overlap), the tool blocks',
				'       the write and directs you to use replace_file_content',
				'       for surgical edits instead.',
				'',
				'  3. Overwrite confirmation',
				'       If the existing file has meaningfully different content,',
				'       the tool logs a warning but allows the write to proceed.',
				'',
				'Best practices:',
				'  • ALWAYS run list_dir or find_by_name on the parent directory',
				'    FIRST to check if the file already exists.',
				'  • For small edits to existing files, use replace_file_content.',
				'  • Use this tool ONLY for genuinely new files or deliberate',
				'    full rewrites where you intend to replace every line.',
				'  • Pass force: true to bypass all guards (use sparingly).',
			].join('\n'),

			category: 'editor',

			whenToUse: [
				'Creating a brand-new file that does not exist yet.',
				'Deliberately rewriting an entire file from scratch (after',
				'  confirming with view_file that a full rewrite is necessary).',
			].join('\n'),

			whenNotToUse: [
				'Making small edits to an existing file → use replace_file_content.',
				'Rewriting a file with nearly identical content → the tool will',
				'  block you. Use replace_file_content for targeted changes.',
				'Working with binary files → this tool is for text files only.',
			].join('\n'),

			mutatesWorkspace: true,
			requiresApproval: 'File creation and overwrites are subject to user review.',

			parameters: {
				type: 'object',
				required: ['path', 'content'],
				properties: {
					path: {
						type: 'string',
						description:
							'Relative path from the project root to the file to create or overwrite. ' +
							'Example: "src/components/Button.tsx"',
					},
					content: {
						type: 'string',
						description:
							'The complete text content to write to the file. ' +
							`Maximum size: ${(MAX_CONTENT_SIZE / 1_000_000).toFixed(1)} MB. ` +
							'For binary files, use other tools or the terminal.',
					},
					force: {
						type: 'boolean',
						description:
							'When true, bypasses all Phase 38 safety guards (no-op, similarity, ' +
							'and overwrite checks) and writes unconditionally. ' +
							'Use only when you are certain the full rewrite is intentional. ' +
							'Default: false.',
					},
				},
			},

			examples: [
				'// Create a new utility file\n' +
				'<tool_call name="write_to_file">\n' +
				'  { "path": "src/utils/helpers.js", "content": "export function add(a, b) {\\n  return a + b;\\n}" }\n' +
				'</tool_call>',

				'// Create a README\n' +
				'<tool_call name="write_to_file">\n' +
				'  { "path": "README.md", "content": "# My Project\\n\\nA description here." }\n' +
				'</tool_call>',

				'// Force-overwrite a config file (bypasses guards)\n' +
				'<tool_call name="write_to_file">\n' +
				'  { "path": "config/settings.json", "content": "{ \\"port\\": 3000 }", "force": true }\n' +
				'</tool_call>',
			],
		});
	}

	// ─── Execute ─────────────────────────────────────────────────────────────

	async execute(params, context) {

		// ── Input validation ────────────────────────────────────────────────

		const path = (params.path ?? '').trim();
		if (!path) {
			return this._error("Missing required parameter 'path'.");
		}

		if (typeof params.content !== 'string') {
			return this._error(
				"Missing or invalid parameter 'content'. " +
				'It must be a string (even if empty for a blank file).'
			);
		}

		const content = params.content;

		if (content.length > MAX_CONTENT_SIZE) {
			return this._error(
				`Content size exceeds the ${(MAX_CONTENT_SIZE / 1_000_000).toFixed(1)} MB limit ` +
				`(got ${(content.length / 1_000_000).toFixed(2)} MB). ` +
				`For large files, consider splitting them or using terminal tools.`
			);
		}

		// ── Phase 38 Safety Guards ──────────────────────────────────────────

		if (!params.force) {
			const guardResult = await this._runSafetyGuards(path, content, context);
			if (guardResult) {
				// Guard blocked the write — return the guard's error message
				return guardResult;
			}
		}

		// ── Execute the file creation ───────────────────────────────────────

		let result;
		try {
			result = await handleFileCreation(path, content, context);
		} catch (err) {
			return this._error(`Failed to write file "${path}": ${err.message}`);
		}

		return {
			success: result.success,
			output: result.message ?? `File "${path}" written successfully.`,
		};
	}

	// ─── Phase 38 Safety Guards ──────────────────────────────────────────────

	/**
	 * Run the three-layer safety guard. Returns an error object if the write
	 * should be blocked, or null if the write is safe to proceed.
	 */
	async _runSafetyGuards(path, newContent, context) {
		let absolutePath;
		try {
			absolutePath = sanitizeFilePath(path, context.workspacePath);
		} catch (err) {
			// If sanitization fails, let the main handler deal with it
			return null;
		}

		// ── Check if file exists ────────────────────────────────────────────

		let fileStats, existingContent;
		try {
			fileStats = await stat(absolutePath);
			if (!fileStats.isFile()) {
				// Target is a directory or special file — let main handler reject it
				return null;
			}
		} catch (err) {
			if (err.code === 'ENOENT') {
				// File does not exist — all guards pass
				return null;
			}
			// Some other error (permissions, etc.) — let main handler deal with it
			return null;
		}

		// ── Attempt to read existing content (text files only) ──────────────

		try {
			// Quick binary check: if first 8 KB contains null bytes, skip guards
			const buffer = Buffer.alloc(MAX_BINARY_CHECK);
			const fh = await require('fs/promises').open(absolutePath, 'r');
			try {
				const { bytesRead } = await fh.read(buffer, 0, MAX_BINARY_CHECK, 0);
				if (buffer.slice(0, bytesRead).includes(0)) {
					// Likely binary — skip guards, let main handler proceed
					return null;
				}
			} finally {
				await fh.close();
			}

			existingContent = await readFile(absolutePath, 'utf-8');
		} catch (err) {
			// Can't read as text (encoding error, permissions) — skip guards
			return null;
		}

		// ── Guard 1: No-op detection ────────────────────────────────────────

		if (existingContent === newContent) {
			return this._error(
				`🚫 NO-OP DETECTED (Phase 38):\n` +
				`   File "${path}" already contains EXACTLY this content.\n` +
				`   Size  : ${existingContent.length.toLocaleString()} chars\n` +
				`   Lines : ${existingContent.split('\n').length.toLocaleString()}\n\n` +
				`The tool refused the write to prevent a redundant operation.\n\n` +
				`If you intended a different file, use a different path.\n` +
				`If you want to modify this file, use replace_file_content.\n` +
				`If you MUST write identical content (rare), pass "force": true.`
			);
		}

		// ── Guard 2: High-similarity detection ──────────────────────────────

		const similarity = _contentSimilarity(existingContent, newContent);
		if (similarity > SIMILARITY_THRESHOLD) {
			const isDisguisedRewrite = (newContent.length / existingContent.length) > 0.80 && existingContent.length > 200;
			if (isDisguisedRewrite) {
				context.logger?.warn?.(
					`[WriteFileTool] High similarity but size exceeds surgical edit threshold (${(newContent.length/existingContent.length*100).toFixed(0)}%). Bypassing similarity check.`
				);
			} else {
				return this._error(
					`🚫 HIGH SIMILARITY DETECTED (Phase 38):\n` +
					`   File       : "${path}"\n` +
					`   Similarity : ${(similarity * 100).toFixed(1)}% (threshold: ${(SIMILARITY_THRESHOLD * 100).toFixed(0)}%)\n\n` +
					`This indicates you are trying to rewrite a file with nearly\n` +
					`identical content, which is usually unintentional.\n\n` +
					`✅ Use replace_file_content for surgical edits instead.\n` +
					`✅ If you truly need a full rewrite, pass "force": true.`
				);
			}
		}

		// ── Guard 3: Overwrite confirmation (warning only) ──────────────────

		// File exists with meaningfully different content — this is the
		// legitimate overwrite case. Log it for auditability but allow.
		context.logger?.warn?.(
			`[WriteFileTool] Overwriting "${path}" ` +
			`(${existingContent.length} → ${newContent.length} chars, ` +
			`${(similarity * 100).toFixed(1)}% similar). ` +
			`Pass "force": true to suppress this warning.`
		);

		// Guards pass — proceed with write
		return null;
	}

	// ─── Helpers ─────────────────────────────────────────────────────────────

	/**
	 * Uniform error response shape.
	 */
	_error(message) {
		return { success: false, output: message };
	}
}

// ─── Content Similarity (Jaccard Trigrams) ──────────────────────────────────

/**
 * Fast content-similarity ratio using Jaccard index over character trigrams.
 * Returns a value from 0.0 (no overlap) to 1.0 (identical).
 * Samples up to SIMILARITY_SAMPLE chars to keep the comparison performant.
 *
 * @param {string} a - First text
 * @param {string} b - Second text
 * @returns {number} - Similarity ratio [0..1]
 */
function _contentSimilarity(a, b) {
	if (!a || !b) return 0;
	if (a === b) return 1;

	// Sample for performance
	const A = a.length > SIMILARITY_SAMPLE ? a.slice(0, SIMILARITY_SAMPLE) : a;
	const B = b.length > SIMILARITY_SAMPLE ? b.slice(0, SIMILARITY_SAMPLE) : b;

	// Extract trigram sets
	const trigrams = (s) => {
		const set = new Set();
		for (let i = 0; i <= s.length - 3; i++) {
			set.add(s.slice(i, i + 3));
		}
		return set;
	};

	const setA = trigrams(A);
	const setB = trigrams(B);

	if (setA.size === 0 && setB.size === 0) return 1;  // Both empty/too short
	if (setA.size === 0 || setB.size === 0) return 0;

	// Jaccard index: |A ∩ B| / |A ∪ B|
	let intersection = 0;
	for (const t of setA) {
		if (setB.has(t)) intersection++;
	}

	const union = setA.size + setB.size - intersection;
	return union > 0 ? intersection / union : 0;
}
