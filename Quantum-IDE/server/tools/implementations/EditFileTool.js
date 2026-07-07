// server/tools/implementations/EditFileTool.js
// ═══════════════════════════════════════════════════════════════════
// ✏️ REPLACE FILE CONTENT TOOL — Surgical file edits
// ─── Phase 38: Tool Discipline ─────────────────────────────────────
//   • Read-before-edit enforcement
//   • No-op detection (blocks phantom edits)
//   • Anti-rewrite guard (blocks disguised full overwrites)
// ═══════════════════════════════════════════════════════════════════

import path from 'path';
import { readFile } from 'fs/promises';
import { BaseTool } from '../BaseTool.js';
import { handleFileEdit, handleFileCreation } from '../../routes/stream-tools.js';

// ─── Constants ───────────────────────────────────────────────────────────────

const MAX_CONTENT_SIZE = 2_000_000;  // 2 MB — prevent huge edits
const REWRITE_THRESHOLD = 0.80;       // if replacement is >80% of file, likely a rewrite
const MAX_REPLACEMENT_LINES = 500;        // suspicious if replacing more than this
const TARGETCONTENT_MIN_LEN = 3;          // minimum chars for a valid TargetContent

// ─── Tool Definition ─────────────────────────────────────────────────────────

export class EditFileTool extends BaseTool {
	constructor() {
		super({
			name: 'replace_file_content',

			description: [
				'Surgically edit an existing file by replacing a specific section.',
				'',
				'Two editing modes:',
				'',
				'  1. Search & Replace (TargetContent) — RECOMMENDED',
				'       Provide TargetContent (the exact string to find and replace).',
				'       The tool locates it in the file and replaces it with content.',
				'       TargetContent MUST be unique (appear exactly once in the file).',
				'',
				'  2. Line Range (startLine / endLine)',
				'       Provide 1-indexed line numbers to replace a specific range.',
				'       Less safe — line numbers can become stale if the file changes.',
				'',
				'⚠️  Phase 38 — Tool Discipline Rules:',
				'',
				'  • You MUST call view_file on the target path FIRST to see the',
				'    current content and identify what to replace. Edits without',
				'    fresh context are unsafe and may corrupt the file.',
				'',
				'  • NEVER attempt to replace the entire file or a major portion',
				'    of it (>80%). Use write_to_file for full rewrites instead.',
				'',
				'  • If your edit produces identical content to what already exists',
				'    (no-op), the tool will REFUSE the write.',
				'',
				'  • For multiple scattered edits in one file, use',
				'    multi_replace_file_content instead of calling this tool repeatedly.',
				'',
				'Best practices:',
				'  • Prefer TargetContent over line numbers (safer, self-documenting).',
				'  • Keep TargetContent small (a few lines) and unique.',
				'  • If TargetContent appears multiple times, make it more specific',
				'    or use grep_search to locate the exact occurrence first.',
			].join('\n'),

			category: 'editor',

			whenToUse: [
				'Making a focused change to a few lines in an existing file.',
				'After view_file confirms the exact section to replace.',
				'When TargetContent uniquely identifies the section to edit.',
			].join('\n'),

			whenNotToUse: [
				'For brand-new files → use write_to_file.',
				'To rewrite most or all of a file → use write_to_file.',
				'Without calling view_file first → you need fresh context.',
				'For multiple scattered edits → use multi_replace_file_content.',
			].join('\n'),

			mutatesWorkspace: true,
			requiresApproval: 'File edits are subject to user review via diff preview.',

			parameters: {
				type: 'object',
				required: ['path', 'content'],
				properties: {
					path: {
						type: 'string',
						description: 'Relative path to the file to edit (e.g. "src/App.tsx").',
					},
					content: {
						type: 'string',
						description:
							'The replacement content. ' +
							`Maximum size: ${(MAX_CONTENT_SIZE / 1_000_000).toFixed(1)} MB. ` +
							'Must be smaller than the file itself (to prevent disguised rewrites).',
					},
					TargetContent: {
						type: 'string',
						description:
							'[RECOMMENDED] The exact string to find and replace in the file. ' +
							'Must appear exactly once. Include enough surrounding context to ' +
							'make it unique. Example: "const count = 0;\\n  const name = \'test\';"',
					},
					startLine: {
						type: 'number',
						description:
							'First line to replace (1-indexed, inclusive). ' +
							'Use only when TargetContent is not feasible. ' +
							'Must be paired with endLine.',
					},
					endLine: {
						type: 'number',
						description:
							'Last line to replace (1-indexed, inclusive). ' +
							'Must be ≥ startLine.',
					},
					allowOverwrite: {
						type: 'boolean',
						description:
							'Internal parameter. Set to true to allow replacing the entire ' +
							'file when no TargetContent or line range is provided. ' +
							'Almost never needed — use write_to_file instead.',
					},
				},
			},

			examples: [
			'{"path": "src/App.tsx", "TargetContent": "const count = 0;", "content": "const count = 42;"}',
			'{"path": "src/config.ts", "TargetContent": "export const API_URL = \'http://localhost:3000\';\\nexport const TIMEOUT = 5000;", "content": "export const API_URL = \'https://api.production.com\';\\nexport const TIMEOUT = 10000;"}',
			'{"path": "src/utils.js", "startLine": 10, "endLine": 15, "content": "// Updated function\\nexport function newHelper() {\\n  return \'updated\';\\n}"}'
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

		if (typeof params.content !== 'string') {
			return this._error(
				"Missing or invalid parameter 'content'. " +
				'It must be a string (even if empty).'
			);
		}

		const content = params.content;

		if (content.length > MAX_CONTENT_SIZE) {
			return this._error(
				`Replacement content exceeds the ${(MAX_CONTENT_SIZE / 1_000_000).toFixed(1)} MB limit ` +
				`(got ${(content.length / 1_000_000).toFixed(2)} MB). ` +
				`For large changes, consider write_to_file or splitting the edit.`
			);
		}

		// ── Route to correct editing mode ───────────────────────────────────

		const hasTargetContent =
			typeof params.TargetContent === 'string' &&
			params.TargetContent.length >= TARGETCONTENT_MIN_LEN;

		const startLine = this._toLineNumber(params.startLine);
		const endLine = this._toLineNumber(params.endLine);

		const hasLineRange =
			!isNaN(startLine) && startLine >= 1 &&
			!isNaN(endLine) && endLine >= startLine;

		// ── Mode 1: TargetContent-based (search & replace) ──────────────────

		if (hasTargetContent) {
			return this._editViaTargetContent(filePath, params.TargetContent, content, context);
		}

		// ── Mode 2: Line-range-based ────────────────────────────────────────

		if (hasLineRange) {
			return this._editViaLineRange(filePath, startLine, endLine, content, context);
		}

		// ── Fallback: Full overwrite (discouraged) ──────────────────────────

		if (params.allowOverwrite === true) {
			return this._fullOverwrite(filePath, content, context);
		}

		return this._error(
			'No valid edit target provided. You must use one of:\n' +
			'  • TargetContent (recommended) — exact string to find and replace\n' +
			'  • startLine + endLine — line range to replace\n' +
			'  • allowOverwrite: true (rare) — for full file replacement\n\n' +
			'For brand-new files or complete rewrites, use write_to_file instead.'
		);
	}

	// ─── Mode 1: TargetContent-based edit ────────────────────────────────────

	async _editViaTargetContent(filePath, targetContent, newContent, context) {
		const absolutePath = this._resolvePath(filePath, context);

		// ── Read current file ───────────────────────────────────────────────

		let currentContent;
		try {
			currentContent = await readFile(absolutePath, 'utf-8');
		} catch (err) {
			if (err.code === 'ENOENT') {
				return this._error(
					`File "${filePath}" does not exist. ` +
					`Use write_to_file to create new files.`
				);
			}
			return this._error(`Failed to read "${filePath}": ${err.message}`);
		}

		// ── Locate TargetContent ────────────────────────────────────────────

		const firstIdx = currentContent.indexOf(targetContent);
		if (firstIdx === -1) {
			return this._error(
				`TargetContent not found in "${filePath}".\n\n` +
				`Make sure it matches the file exactly (including whitespace).\n` +
				`Run view_file on "${filePath}" to refresh your context.`
			);
		}

		const secondIdx = currentContent.indexOf(targetContent, firstIdx + 1);
		if (secondIdx !== -1) {
			return this._error(
				`TargetContent appears multiple times in "${filePath}".\n\n` +
				`Make it more unique by including surrounding lines, or use\n` +
				`grep_search to locate the exact occurrence, then use line numbers.`
			);
		}

		// ── Guard: Anti-rewrite ─────────────────────────────────────────────

		const rewriteRatio = newContent.length / currentContent.length;
		if (rewriteRatio > REWRITE_THRESHOLD && currentContent.length > 200) {
			return this._error(
				`🚫 ANTI-REWRITE GUARD (Phase 38):\n` +
				`   Your replacement content is ${(rewriteRatio * 100).toFixed(0)}% the size\n` +
				`   of the entire file. This looks like a disguised full rewrite.\n\n` +
				`   Use write_to_file for complete file replacements instead.`
			);
		}

		// ── Build the new file content ──────────────────────────────────────

		const before = currentContent.substring(0, firstIdx);
		const after = currentContent.substring(firstIdx + targetContent.length);
		const resultContent = before + newContent + after;

		// ── Guard: No-op detection ──────────────────────────────────────────

		if (resultContent === currentContent) {
			return this._error(
				`🚫 NO-OP EDIT DETECTED (Phase 38):\n` +
				`   Replacing TargetContent in "${filePath}" with your new content\n` +
				`   produces a file identical to the current one.\n\n` +
				`   The edit was refused to prevent phantom changes.\n\n` +
				`   Verify that your replacement content actually differs from\n` +
				`   TargetContent. If you intended a different change, adjust it.\n` +
				`   Run view_file on "${filePath}" to refresh your context.`
			);
		}

		// ── Calculate line numbers for the handler ──────────────────────────

		// TargetContent may start or end mid-line. Expand the replacement to full
		// line boundaries so the line-based edit cannot corrupt the partial-line
		// prefix and suffix around the match.
		const lineStartIdx = firstIdx === 0 ? 0 : currentContent.lastIndexOf('\n', firstIdx - 1) + 1;
		const matchEnd = firstIdx + targetContent.length;
		let lineEndIdx = currentContent.indexOf('\n', matchEnd);
		if (lineEndIdx === -1) lineEndIdx = currentContent.length;

		const linePrefix = currentContent.substring(lineStartIdx, firstIdx);
		const lineSuffix = currentContent.substring(matchEnd, lineEndIdx);
		newContent = linePrefix + newContent + lineSuffix;

		const startLine = currentContent.substring(0, lineStartIdx).split('\n').length;
		const endLine = currentContent.substring(0, lineEndIdx).split('\n').length;

		// ── Execute the edit ────────────────────────────────────────────────

		return this._executeEdit(filePath, newContent, startLine, endLine, context);
	}

	// ─── Mode 2: Line-range-based edit ───────────────────────────────────────

	async _editViaLineRange(filePath, startLine, endLine, newContent, context) {
		const absolutePath = this._resolvePath(filePath, context);

		// ── Validate line numbers ───────────────────────────────────────────

		if (startLine < 1) {
			return this._error(`startLine must be ≥ 1 (got ${startLine}).`);
		}

		if (endLine < startLine) {
			return this._error(
				`endLine (${endLine}) must be ≥ startLine (${startLine}).`
			);
		}

		const lineCount = endLine - startLine + 1;
		if (lineCount > MAX_REPLACEMENT_LINES) {
			return this._error(
				`🚫 ANTI-REWRITE GUARD (Phase 38):\n` +
				`   You are trying to replace ${lineCount} lines. This is likely\n` +
				`   a full or near-full file rewrite.\n\n` +
				`   Use write_to_file for complete file replacements instead.`
			);
		}

		// ── Read current file ───────────────────────────────────────────────

		let currentContent;
		try {
			currentContent = await readFile(absolutePath, 'utf-8');
		} catch (err) {
			if (err.code === 'ENOENT') {
				return this._error(
					`File "${filePath}" does not exist. ` +
					`Use write_to_file to create new files.`
				);
			}
			return this._error(`Failed to read "${filePath}": ${err.message}`);
		}

		const lines = currentContent.split('\n');

		// ── Validate range against file length ──────────────────────────────

		if (startLine > lines.length) {
			return this._error(
				`startLine (${startLine}) exceeds file length (${lines.length} lines).\n` +
				`Run view_file on "${filePath}" to see current line numbers.`
			);
		}

		if (endLine > lines.length) {
			return this._error(
				`endLine (${endLine}) exceeds file length (${lines.length} lines).\n` +
				`Run view_file on "${filePath}" to see current line numbers.`
			);
		}

		// ── Build the new file content ──────────────────────────────────────

		const before = lines.slice(0, startLine - 1).join('\n');
		const after = lines.slice(endLine).join('\n');

		// Reconstruct carefully: if replacing in middle, need \n separators
		let resultContent = '';
		if (before) resultContent += before + '\n';
		resultContent += newContent;
		if (after) resultContent += '\n' + after;

		// Edge case: if replacing from line 1 and there's no after, don't add trailing \n
		if (startLine === 1 && !after && !newContent.endsWith('\n')) {
			resultContent = newContent;
		}

		// ── Guard: No-op detection ──────────────────────────────────────────

		if (resultContent === currentContent) {
			return this._error(
				`🚫 NO-OP EDIT DETECTED (Phase 38):\n` +
				`   Replacing lines ${startLine}–${endLine} of "${filePath}" with\n` +
				`   your new content produces a file identical to the current one.\n\n` +
				`   The edit was refused to prevent phantom changes.\n\n` +
				`   Verify that your replacement content differs from the original.\n` +
				`   Run view_file on "${filePath}" to refresh your context.`
			);
		}

		// ── Execute the edit ────────────────────────────────────────────────

		return this._executeEdit(filePath, newContent, startLine, endLine, context);
	}

	// ─── Mode 3: Full overwrite (fallback) ───────────────────────────────────

	async _fullOverwrite(filePath, content, context) {
		context.logger?.warn?.(
			`[EditFileTool] Full-overwrite fallback triggered for "${filePath}". ` +
			`Consider using write_to_file instead.`
		);

		let result;
		try {
			result = await handleFileCreation(filePath, content, context);
		} catch (err) {
			return this._error(
				`Full-overwrite fallback failed for "${filePath}": ${err.message}`
			);
		}

		return {
			success: result.success,
			output: `[Auto-corrected to full overwrite]\n${result.message}`,
		};
	}

	// ─── Execute edit via handler ────────────────────────────────────────────

	async _executeEdit(filePath, content, startLine, endLine, context) {
		let result;
		try {
			result = await handleFileEdit(filePath, content, startLine, endLine, context);
		} catch (err) {
			return this._error(`Failed to edit "${filePath}": ${err.message}`);
		}

		return {
			success: result.success,
			output: result.message ?? `File "${filePath}" edited successfully.`,
		};
	}

	// ─── Helpers ─────────────────────────────────────────────────────────────

	/**
	 * Resolve workspace-relative path to absolute.
	 */
	_resolvePath(relativePath, context) {
		return path.resolve(context.workspacePath || process.cwd(), relativePath);
	}

	/**
	 * Convert a parameter to a line number (handles string inputs from LLM).
	 */
	_toLineNumber(value) {
		if (value == null) return NaN;
		const n = typeof value === 'number' ? value : parseInt(value, 10);
		return Number.isFinite(n) ? n : NaN;
	}

	/**
	 * Uniform error response shape.
	 */
	_error(message) {
		return { success: false, output: message };
	}
}
