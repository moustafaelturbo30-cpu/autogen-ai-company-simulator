// server/tools/implementations/FileDiffTool.js
// ═══════════════════════════════════════════════════════════════════
// ⚖️ FILE DIFF TOOL — Compare two files and show differences
// ═══════════════════════════════════════════════════════════════════

import { BaseTool } from '../BaseTool.js';
import { sanitizeFilePath } from '../../routes/stream-tools.js';

export class FileDiffTool extends BaseTool {
	constructor() {
		super({
			name: 'diff_files',
			description: [
				'Compare two text files and display their differences in a unified diff format.',
				'',
				'Useful for checking edits, comparing backups, or tracking configuration changes.',
				'',
				'Parameters:',
				'  • fileA — relative path to the original/old file',
				'  • fileB — relative path to the modified/new file',
				'  • contextLines — number of unchanged lines shown around each change block (default: 3)',
			].join('\n'),
			category: 'search',
			capability: 'Show line-by-line differences between two files.',
			whenToUse: [
				'Comparing two versions of the same file (e.g. backup vs live, template vs implementation).',
				'Reviewing local modifications between files before staging them.',
			].join('\n'),
			whenNotToUse: [
				'Comparing binary files (e.g. images, compiled binaries) — will fail or return binary content warning.',
				'Comparing directories — use run_command with "diff -r" instead.',
				'Do NOT run command-line `diff` via run_command — this tool provides clean JSON formatting and bypasses command execution approvals.',
			].join('\n'),
			requiresFreshContext: false,
			mutatesWorkspace: false,
			parameters: {
				type: 'object',
				required: ['fileA', 'fileB'],
				properties: {
					fileA: {
						type: 'string',
						description: 'Relative path to the first file (original/old) from workspace root.'
					},
					fileB: {
						type: 'string',
						description: 'Relative path to the second file (modified/new) from workspace root.'
					},
					contextLines: {
						type: 'number',
						description: 'Number of context lines around each change (default: 3).'
					}
				}
			},
			examples: [
				'{ "fileA": "src/app.js.bak", "fileB": "src/app.js" }',
				'{ "fileA": "config/old.json", "fileB": "config/new.json", "contextLines": 5 }'
			]
		});
	}

	async execute(params, context) {
		const { sendSSE, workspacePath, agentId, agentName } = context;

		if (!params.fileA || typeof params.fileA !== 'string') {
			return { success: false, output: 'Missing or invalid "fileA" parameter.' };
		}
		if (!params.fileB || typeof params.fileB !== 'string') {
			return { success: false, output: 'Missing or invalid "fileB" parameter.' };
		}

		let absA, absB;
		try {
			absA = sanitizeFilePath(params.fileA, workspacePath);
			absB = sanitizeFilePath(params.fileB, workspacePath);
		} catch (e) {
			return { success: false, output: `🛡️ ${e.message}` };
		}

		try {
			const fsP = await import('fs/promises');

			// Read both files
			let contentA, contentB;
			try {
				contentA = await fsP.readFile(absA, 'utf-8');
			} catch (e) {
				if (e.code === 'ENOENT') return { success: false, output: `File not found: "${params.fileA}"` };
				throw e;
			}
			try {
				contentB = await fsP.readFile(absB, 'utf-8');
			} catch (e) {
				if (e.code === 'ENOENT') return { success: false, output: `File not found: "${params.fileB}"` };
				throw e;
			}

			// Check if files are identical
			if (contentA === contentB) {
				return {
					success: true,
					output: `✅ Files are identical: "${params.fileA}" and "${params.fileB}"`
				};
			}

			const linesA = contentA.split('\n');
			const linesB = contentB.split('\n');
			const ctx = params.contextLines ?? 3;

			// Simple unified diff implementation
			const diff = this._computeUnifiedDiff(linesA, linesB, params.fileA, params.fileB, ctx);

			// Stats
			let additions = 0, deletions = 0;
			for (const line of diff.split('\n')) {
				if (line.startsWith('+') && !line.startsWith('+++')) additions++;
				if (line.startsWith('-') && !line.startsWith('---')) deletions++;
			}

			// Emit activity
			if (typeof sendSSE === 'function') {
				sendSSE({
					type: 'agent_activity',
					agentId,
					agentName,
					label: `Compared: ${params.fileA} ↔ ${params.fileB}`,
					text: `+${additions} -${deletions} changes`,
					success: true
				});
			}

			let output = `📊 Diff: "${params.fileA}" ↔ "${params.fileB}"\n`;
			output += `   Lines: ${linesA.length} → ${linesB.length} | +${additions} -${deletions}\n\n`;
			output += diff;

			// Truncate if too long
			if (output.length > 15000) {
				output = output.slice(0, 15000) + '\n\n...(diff truncated, showing first 15000 chars)';
			}

			return { success: true, output };

		} catch (err) {
			console.error(`[FileDiffTool] ❌ Error:`, err);
			return { success: false, output: `Failed to diff files: ${err.message}` };
		}
	}

	/**
	 * Compute a simple unified diff between two arrays of lines.
	 * Uses a basic LCS (Longest Common Subsequence) approach.
	 */
	_computeUnifiedDiff(linesA, linesB, nameA, nameB, contextLines = 3) {
		const result = [];
		result.push(`--- ${nameA}`);
		result.push(`+++ ${nameB}`);

		// Simple line-by-line diff using LCS
		const edits = this._lcsEdits(linesA, linesB);

		// Group edits into hunks with context
		const hunks = this._groupIntoHunks(edits, linesA.length, linesB.length, contextLines);

		for (const hunk of hunks) {
			const headerA = `${hunk.startA + 1},${hunk.countA}`;
			const headerB = `${hunk.startB + 1},${hunk.countB}`;
			result.push(`@@ -${headerA} +${headerB} @@`);
			for (const line of hunk.lines) {
				result.push(line);
			}
		}

		return result.join('\n');
	}

	/**
	 * Compute edit operations using a simple O(n*m) LCS algorithm.
	 * Returns an array of { type: 'keep'|'add'|'remove', line: string }
	 */
	_lcsEdits(a, b) {
		const n = a.length;
		const m = b.length;

		// For very large files, use a simpler line-by-line comparison
		if (n * m > 5_000_000) {
			return this._simpleDiff(a, b);
		}

		// Build LCS table
		const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
		for (let i = 1; i <= n; i++) {
			for (let j = 1; j <= m; j++) {
				dp[i][j] = a[i - 1] === b[j - 1]
					? dp[i - 1][j - 1] + 1
					: Math.max(dp[i - 1][j], dp[i][j - 1]);
			}
		}

		// Backtrack to find edits
		const edits = [];
		let i = n, j = m;
		while (i > 0 || j > 0) {
			if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
				edits.unshift({ type: 'keep', line: a[i - 1] });
				i--; j--;
			} else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
				edits.unshift({ type: 'add', line: b[j - 1] });
				j--;
			} else {
				edits.unshift({ type: 'remove', line: a[i - 1] });
				i--;
			}
		}

		return edits;
	}

	/**
	 * Simple line-by-line diff for very large files (fallback).
	 */
	_simpleDiff(a, b) {
		const edits = [];
		const maxLen = Math.max(a.length, b.length);
		for (let i = 0; i < maxLen; i++) {
			if (i < a.length && i < b.length) {
				if (a[i] === b[i]) {
					edits.push({ type: 'keep', line: a[i] });
				} else {
					edits.push({ type: 'remove', line: a[i] });
					edits.push({ type: 'add', line: b[i] });
				}
			} else if (i < a.length) {
				edits.push({ type: 'remove', line: a[i] });
			} else {
				edits.push({ type: 'add', line: b[i] });
			}
		}
		return edits;
	}

	/**
	 * Group edit operations into unified diff hunks with context lines.
	 */
	_groupIntoHunks(edits, totalA, totalB, contextLines) {
		const hunks = [];
		let currentHunk = null;
		let lineA = 0, lineB = 0;
		let lastChangeIdx = -999;

		for (let idx = 0; idx < edits.length; idx++) {
			const edit = edits[idx];
			const isChange = edit.type !== 'keep';

			if (isChange) {
				// Start a new hunk or extend the current one
				if (!currentHunk || idx - lastChangeIdx > contextLines * 2 + 1) {
					// Finalize previous hunk
					if (currentHunk) hunks.push(currentHunk);

					// Start new hunk with preceding context
					const contextStart = Math.max(0, idx - contextLines);
					currentHunk = { startA: lineA, startB: lineB, countA: 0, countB: 0, lines: [] };

					// Adjust for context lines before
					let tmpA = lineA, tmpB = lineB;
					for (let c = contextStart; c < idx; c++) {
						const ce = edits[c];
						if (ce.type === 'keep') {
							currentHunk.lines.push(` ${ce.line}`);
							currentHunk.countA++;
							currentHunk.countB++;
							currentHunk.startA = tmpA - (idx - contextStart - (idx - c - 1));
							currentHunk.startB = tmpB - (idx - contextStart - (idx - c - 1));
						}
					}
					// Recalculate start positions
					currentHunk.startA = lineA - currentHunk.countA;
					currentHunk.startB = lineB - currentHunk.countB;
				}

				if (edit.type === 'remove') {
					currentHunk.lines.push(`-${edit.line}`);
					currentHunk.countA++;
					lineA++;
				} else if (edit.type === 'add') {
					currentHunk.lines.push(`+${edit.line}`);
					currentHunk.countB++;
					lineB++;
				}
				lastChangeIdx = idx;
			} else {
				// Context line
				if (currentHunk && idx - lastChangeIdx <= contextLines) {
					currentHunk.lines.push(` ${edit.line}`);
					currentHunk.countA++;
					currentHunk.countB++;
				}
				lineA++;
				lineB++;
			}
		}

		if (currentHunk) hunks.push(currentHunk);
		return hunks;
	}
}
