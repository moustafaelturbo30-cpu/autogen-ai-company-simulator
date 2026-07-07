// server/tools/implementations/MultiEditTool.js
// ═══════════════════════════════════════════════════════════════════
// ✏️✏️ MULTI REPLACE FILE CONTENT TOOL — Multiple edits in one call
// ─── Phase 38: Tool Discipline ─────────────────────────────────────
//   • Applies multiple non-overlapping edits to one file
//   • Bottom-to-top application preserves line numbers
//   • No-op and anti-rewrite guards
// ═══════════════════════════════════════════════════════════════════

import path from 'path';
import { readFile, writeFile } from 'fs/promises';
import { BaseTool } from '../BaseTool.js';

// ─── Constants ───────────────────────────────────────────────────────────────

const MAX_EDITS_PER_CALL = 20;         // prevent massive batch operations
const MAX_EDIT_SIZE = 500_000;    // 500 KB per individual edit
const REWRITE_THRESHOLD = 0.70;       // if edits cover >70% of file, likely a rewrite
const TARGETCONTENT_MIN = 3;          // minimum chars for valid TargetContent

const LANGUAGE_MAP = {
	js: 'JavaScript',
	ts: 'TypeScript',
	tsx: 'TSX',
	jsx: 'JSX',
	css: 'CSS',
	scss: 'SCSS',
	html: 'HTML',
	json: 'JSON',
	md: 'Markdown',
	py: 'Python',
	rb: 'Ruby',
	java: 'Java',
	go: 'Go',
	rs: 'Rust',
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Count lines in a string. Handles empty strings correctly.
 */
function countLines(str) {
	if (str.length === 0) return 0;
	return str.split('\n').length;
}

/**
 * Infer a readable language name from a file extension.
 */
function inferLanguage(filePath) {
	const ext = filePath.split('.').pop()?.toLowerCase() ?? '';
	return LANGUAGE_MAP[ext] ?? ext.toUpperCase();
}

// ─── Tool Definition ─────────────────────────────────────────────────────────

export class MultiEditTool extends BaseTool {
	constructor() {
		super({
			name: 'multi_replace_file_content',

			description: [
				'Apply multiple non-overlapping edits to the same file in a single operation.',
				'',
				'Each edit can use either:',
				'  • TargetContent (search & replace) — recommended',
				'  • startLine + endLine (line range)',
				'',
				'The tool resolves all edits to line numbers, validates that they',
				'do not overlap, sorts them bottom-to-top, and applies them in',
				'sequence to preserve line numbering.',
				'',
				'⚠️  Phase 38 — Tool Discipline Rules:',
				'',
				'  • You MUST call view_file FIRST to see the file and confirm',
				'    the exact sections to edit. Do NOT guess line numbers or',
				'    TargetContent strings.',
				'',
				'  • Edits MUST NOT overlap. Each edit must target a distinct',
				'    section of the file.',
				'',
				'  • Do NOT use this tool to rewrite most of the file — if your',
				'    edits collectively cover >70% of the file, use write_to_file.',
				'',
				`  • Maximum ${MAX_EDITS_PER_CALL} edits per call. For more, split`,
				'    into multiple calls or reconsider the approach.',
				'',
				'Best practices:',
				'  • Prefer TargetContent over line numbers (safer).',
				'  • Keep each edit focused (a few lines).',
				'  • For edits across multiple files, call this tool once per file.',
			].join('\n'),

			category: 'editor',

			whenToUse: [
				'Making several focused changes to different parts of one file.',
				'After view_file confirms the exact sections to replace.',
				'When changes are logically grouped (e.g. multiple imports, config tweaks).',
			].join('\n'),

			whenNotToUse: [
				'For a single edit → use replace_file_content.',
				'For overlapping or adjacent edits → merge them into one edit.',
				'To rewrite most of the file → use write_to_file.',
				'For edits across multiple files → call this tool once per file.',
			].join('\n'),

			mutatesWorkspace: true,
			requiresApproval: 'File edits are subject to user review via diff preview.',

			parameters: {
				type: 'object',
				required: ['path', 'edits'],
				properties: {
					path: {
						type: 'string',
						description: 'Relative path to the file to edit (e.g. "src/App.tsx").',
					},
					edits: {
						type: 'array',
						description:
							'Array of edit objects. Each must have "content" plus either:\n' +
							'  • TargetContent (exact string to find and replace), OR\n' +
							'  • startLine + endLine (1-indexed line range).\n' +
							`Maximum ${MAX_EDITS_PER_CALL} edits per call.`,
						items: {
							type: 'object',
							required: ['content'],
							properties: {
								content: {
									type: 'string',
									description:
										`Replacement text. Max ${(MAX_EDIT_SIZE / 1_000).toFixed(0)} KB per edit.`,
								},
								TargetContent: {
									type: 'string',
									description: 'Exact string to find (must be unique in the file).',
								},
								startLine: {
									type: 'number',
									description: '1-indexed start line (use with endLine).',
								},
								endLine: {
									type: 'number',
									description: '1-indexed end line (use with startLine).',
								},
							},
						},
					},
				},
			},

			examples: [
			'{"path": "src/App.tsx", "edits": [{"TargetContent": "import { useState } from \'react\';", "content": "import { useState, useEffect } from \'react\';"}, {"TargetContent": "const [count, setCount] = useState(0);", "content": "const [count, setCount] = useState(42);"}]}',
			'{"path": "src/config.ts", "edits": [{"TargetContent": "export const API_URL = \'http://localhost:3000\';", "content": "export const API_URL = \'https://api.production.com\';"}]}'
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

		if (!Array.isArray(params.edits) || params.edits.length === 0) {
			return this._error(
				"Parameter 'edits' must be a non-empty array of edit objects."
			);
		}

		if (params.edits.length > MAX_EDITS_PER_CALL) {
			return this._error(
				`Too many edits: got ${params.edits.length}, ` +
				`max allowed is ${MAX_EDITS_PER_CALL}. ` +
				`Split into multiple calls or reconsider the approach.`
			);
		}

		// ── Read the target file ────────────────────────────────────────────

		const absolutePath = path.resolve(context.workspacePath || process.cwd(), filePath);

		let currentContent;
		try {
			currentContent = await readFile(absolutePath, 'utf-8');
		} catch (err) {
			if (err.code === 'ENOENT') {
				return this._error(
					`File "${filePath}" does not exist. ` +
					`Use write_to_file to create new files, or verify the path.`
				);
			}
			return this._error(`Failed to read "${filePath}": ${err.message}`);
		}

		// ── Validate and resolve each edit ──────────────────────────────────

		const resolvedEdits = [];

		for (let i = 0; i < params.edits.length; i++) {
			const edit = params.edits[i];
			const editNum = i + 1;

			// Check content presence and size
			if (typeof edit.content !== 'string') {
				return this._error(`Edit #${editNum}: missing or invalid 'content'.`);
			}

			if (edit.content.length > MAX_EDIT_SIZE) {
				return this._error(
					`Edit #${editNum}: content exceeds ${(MAX_EDIT_SIZE / 1_000).toFixed(0)} KB ` +
					`(got ${(edit.content.length / 1_000).toFixed(0)} KB). ` +
					`Split large edits or use write_to_file.`
				);
			}

			// Resolve TargetContent → line numbers
			if (typeof edit.TargetContent === 'string' && edit.TargetContent.length >= TARGETCONTENT_MIN) {
				const result = this._resolveTargetContent(
					currentContent,
					edit.TargetContent,
					filePath,
					editNum
				);
				if (result.error) return this._error(result.error);

				// TargetContent may start or end mid-line. Expand the replacement
				// to full line boundaries so the line-based splice cannot corrupt
				// the partial-line prefix and suffix around the match.
				const matchIdx = currentContent.indexOf(edit.TargetContent);
				const lineStartIdx = matchIdx === 0 ? 0 : currentContent.lastIndexOf('\n', matchIdx - 1) + 1;
				const matchEnd = matchIdx + edit.TargetContent.length;
				let lineEndIdx = currentContent.indexOf('\n', matchEnd);
				if (lineEndIdx === -1) lineEndIdx = currentContent.length;
				const linePrefix = currentContent.substring(lineStartIdx, matchIdx);
				const lineSuffix = currentContent.substring(matchEnd, lineEndIdx);

				resolvedEdits.push({
					startLine: result.startLine,
					endLine: result.endLine,
					content: linePrefix + edit.content + lineSuffix,
				});
				continue;
			}

			// Use provided line numbers
			const startLine = this._toLineNumber(edit.startLine);
			const endLine = this._toLineNumber(edit.endLine);

			if (!Number.isFinite(startLine) || startLine < 1) {
				return this._error(
					`Edit #${editNum}: invalid or missing 'startLine'. ` +
					`Provide a valid line number or use TargetContent.`
				);
			}

			if (!Number.isFinite(endLine) || endLine < startLine) {
				return this._error(
					`Edit #${editNum}: invalid 'endLine' (must be ≥ startLine). ` +
					`Got startLine=${startLine}, endLine=${endLine}.`
				);
			}

			resolvedEdits.push({ startLine, endLine, content: edit.content });
		}

		// ── Anti-rewrite guard: check coverage ratio ────────────────────────

		const totalFileLines = currentContent.split('\n').length;
		const coveredLines = resolvedEdits.reduce(
			(sum, e) => sum + (e.endLine - e.startLine + 1),
			0
		);
		const coverageRatio = coveredLines / totalFileLines;

		if (coverageRatio > REWRITE_THRESHOLD) {
			return this._error(
				`🚫 ANTI-REWRITE GUARD (Phase 38):\n` +
				`   Your edits collectively replace ${(coverageRatio * 100).toFixed(0)}% of\n` +
				`   the file (${coveredLines} / ${totalFileLines} lines). This is a disguised\n` +
				`   full rewrite.\n\n` +
				`   Use write_to_file for complete file replacements instead.`
			);
		}

		// ── Sort edits bottom-to-top ────────────────────────────────────────

		const sortedEdits = [...resolvedEdits].sort((a, b) => b.startLine - a.startLine);

		// ── Overlap detection ───────────────────────────────────────────────

		for (let i = 0; i < sortedEdits.length - 1; i++) {
			const current = sortedEdits[i];
			const next = sortedEdits[i + 1];

			if (next.endLine >= current.startLine) {
				return this._error(
					`Overlapping edits detected:\n` +
					`  Edit A: lines ${next.startLine}–${next.endLine}\n` +
					`  Edit B: lines ${current.startLine}–${current.endLine}\n\n` +
					`Edits must target distinct, non-overlapping sections of the file.`
				);
			}
		}

		// ── Apply edits ─────────────────────────────────────────────────────

		if (context.nativeApply) {
			return this._applyViaSSE(filePath, sortedEdits, context);
		}

		return this._applyDirectWrite(filePath, absolutePath, currentContent, sortedEdits, context);
	}

	// ─── TargetContent → Line Numbers ────────────────────────────────────────

	_resolveTargetContent(fileContent, target, filePath, editNum) {
		const firstIdx = fileContent.indexOf(target);

		if (firstIdx === -1) {
			return {
				error:
					`Edit #${editNum}: TargetContent not found in "${filePath}".\n` +
					`Make sure it matches the file exactly (including whitespace).\n` +
					`Run view_file on "${filePath}" to refresh your context.`,
			};
		}

		const secondIdx = fileContent.indexOf(target, firstIdx + 1);
		if (secondIdx !== -1) {
			return {
				error:
					`Edit #${editNum}: TargetContent appears multiple times in "${filePath}".\n` +
					`Make it more unique by including surrounding lines, or use line numbers.`,
			};
		}

		const linesBefore = fileContent.substring(0, firstIdx).split('\n');
		const startLine = linesBefore.length;
		const targetLines = target.split('\n').length;
		const endLine = startLine + targetLines - 1;

		return { startLine, endLine };
	}

	// ─── Apply via SSE (native review) ───────────────────────────────────────

	_applyViaSSE(filePath, sortedEdits, context) {
		const language = inferLanguage(filePath);
		let totalAdded = 0;
		let totalRemoved = 0;
		const summaries = [];

		for (const edit of sortedEdits) {
			const added = countLines(edit.content);
			const removed = edit.endLine - edit.startLine + 1;
			totalAdded += added;
			totalRemoved += removed;

			summaries.push(`L${edit.startLine}–${edit.endLine}: +${added} −${removed}`);

			try {
				context.sendSSE?.({
					type: 'agent_edited',
					path: filePath,
					file: filePath,
					content: edit.content,
					startLine: edit.startLine,
					endLine: edit.endLine,
					linesAdded: added,
					linesRemoved: removed,
					language,
					agentId: context.agentId,
					agentName: context.agentName,
					label: `${language} ${filePath} L${edit.startLine}–${edit.endLine}`,
				});
			} catch (err) {
				context.logger?.warn?.(
					`[MultiEditTool] Failed to emit SSE for edit L${edit.startLine}–${edit.endLine}: ${err.message}`
				);
			}
		}

		const output = [
			`✅ ${sortedEdits.length} edits staged for review in "${filePath}":`,
			'',
			...summaries,
			'',
			`Total changes: +${totalAdded} −${totalRemoved} lines`,
		].join('\n');

		return { success: true, output };
	}

	// ─── Apply via direct write (legacy) ─────────────────────────────────────

	async _applyDirectWrite(filePath, absolutePath, originalContent, sortedEdits, context) {
		const lines = originalContent.split('\n');

		// Apply edits bottom-to-top
		for (const edit of sortedEdits) {
			const startIdx = Math.max(0, edit.startLine - 1);
			const endIdx = Math.min(lines.length, edit.endLine);
			const removeCount = endIdx - startIdx;

			// Split edit.content into lines for proper array insertion
			const newLines = edit.content.split('\n');

			lines.splice(startIdx, removeCount, ...newLines);
		}

		const newContent = lines.join('\n');

		// ── No-op guard ─────────────────────────────────────────────────────

		if (newContent === originalContent) {
			return this._error(
				`🚫 NO-OP DETECTED (Phase 38):\n` +
				`   Applying all ${sortedEdits.length} edits to "${filePath}" produces\n` +
				`   a file identical to the current one.\n\n` +
				`   The operation was refused to prevent phantom changes.\n` +
				`   Verify that your edits actually differ from the file content.`
			);
		}

		// ── Write the new content ───────────────────────────────────────────

		try {
			await writeFile(absolutePath, newContent, 'utf-8');
		} catch (err) {
			return this._error(`Failed to write "${filePath}": ${err.message}`);
		}

		// ── Emit UI events ──────────────────────────────────────────────────

		const language = inferLanguage(filePath);
		let totalAdded = 0;
		let totalRemoved = 0;
		const summaries = [];

		for (const edit of sortedEdits) {
			const added = countLines(edit.content);
			const removed = edit.endLine - edit.startLine + 1;
			totalAdded += added;
			totalRemoved += removed;
			summaries.push(`L${edit.startLine}–${edit.endLine}: +${added} −${removed}`);
		}

		try {
			context.sendSSE?.({
				type: 'agent_edited',
				path: filePath,
				file: filePath,
				linesAdded: totalAdded,
				linesRemoved: totalRemoved,
				language,
				agentId: context.agentId,
				agentName: context.agentName,
				label: `${language} ${filePath} +${totalAdded} −${totalRemoved}`,
			});

			context.streamChunk?.(
				`\n> ${language} \`${filePath}\` — ${sortedEdits.length} edits applied: ` +
				`+${totalAdded} −${totalRemoved}\n`,
				'response_chunk'
			);
		} catch {
			// SSE/streaming failures are non-fatal
		}

		const output = [
			`✅ ${sortedEdits.length} edits applied to "${filePath}":`,
			'',
			...summaries,
			'',
			`Total changes: +${totalAdded} −${totalRemoved} lines`,
		].join('\n');

		return { success: true, output };
	}

	// ─── Helpers ─────────────────────────────────────────────────────────────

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
