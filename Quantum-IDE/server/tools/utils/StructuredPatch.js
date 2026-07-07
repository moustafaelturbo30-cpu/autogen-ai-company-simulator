// server/tools/utils/StructuredPatch.js
// ═══════════════════════════════════════════════════════════════════
// 📊 STRUCTURED PATCH GENERATOR
// Produces a unified diff and structured change summary after any
// file edit. Returned to the agent so it can VERIFY what changed
// instead of blindly trusting "edit succeeded".
//
// Inspired by Claude Code's structuredPatch output (claw-code
// returns structured patch hunks on every write/edit operation).
// ═══════════════════════════════════════════════════════════════════

// ─── Core Diff Engine ────────────────────────────────────────────────────────

/**
 * Compute a structured diff between two text strings.
 *
 * @param {string} oldText   - original file content
 * @param {string} newText   - new file content
 * @param {string} filePath  - path label for the diff header
 * @returns {{
 *   hunks: Array<{oldStart, oldLines, newStart, newLines, lines: string[]}>,
 *   stats: { added: number, removed: number, modified: number, unchanged: number },
 *   unifiedDiff: string,
 *   summary: string
 * }}
 */
export function buildStructuredPatch(oldText, newText, filePath = 'file') {
	const oldLines = splitLines(oldText);
	const newLines = splitLines(newText);

	const hunks = computeHunks(oldLines, newLines);
	const stats = computeStats(hunks);
	const unifiedDiff = renderUnifiedDiff(hunks, filePath, oldLines.length, newLines.length);
	const summary = buildSummary(stats, filePath);

	return { hunks, stats, unifiedDiff, summary };
}

/**
 * Quick stat-only diff (no unified diff string, lighter weight).
 *
 * @param {string} oldText
 * @param {string} newText
 * @returns {{ added: number, removed: number, modified: number, unchanged: number }}
 */
export function diffStats(oldText, newText) {
	const oldLines = splitLines(oldText);
	const newLines = splitLines(newText);
	const hunks = computeHunks(oldLines, newLines);
	return computeStats(hunks);
}

// ─── Diff Algorithm (Myers-style line diff) ──────────────────────────────────

/**
 * Compute unified diff hunks using a simplified LCS-based algorithm.
 * Returns an array of hunk objects compatible with Claude Code's StructuredPatchHunk.
 */
function computeHunks(oldLines, newLines, contextLines = 3) {
	const lcs = computeLCS(oldLines, newLines);
	const edits = buildEditScript(oldLines, newLines, lcs);
	return groupIntoHunks(edits, oldLines, newLines, contextLines);
}

/**
 * Compute Longest Common Subsequence positions using Hunt-Szymanski.
 * Returns a Set of [oldIdx, newIdx] pairs that are unchanged.
 */
function computeLCS(oldLines, newLines) {
	// For performance: use simple DP for moderate sizes, fallback to identity for large files
	const MAX_LINES = 2000;
	if (oldLines.length > MAX_LINES || newLines.length > MAX_LINES) {
		return fastLCS(oldLines, newLines);
	}

	const m = oldLines.length;
	const n = newLines.length;
	const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));

	for (let i = 1; i <= m; i++) {
		for (let j = 1; j <= n; j++) {
			if (oldLines[i - 1] === newLines[j - 1]) {
				dp[i][j] = dp[i - 1][j - 1] + 1;
			} else {
				dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
			}
		}
	}

	// Backtrack to get matching pairs
	const matches = new Map(); // oldIdx -> newIdx
	let i = m, j = n;
	while (i > 0 && j > 0) {
		if (oldLines[i - 1] === newLines[j - 1]) {
			matches.set(i - 1, j - 1);
			i--; j--;
		} else if (dp[i - 1][j] >= dp[i][j - 1]) {
			i--;
		} else {
			j--;
		}
	}
	return matches;
}

/**
 * Fast approximate LCS for large files — line hash matching.
 */
function fastLCS(oldLines, newLines) {
	const newIndex = new Map();
	newLines.forEach((line, j) => {
		if (!newIndex.has(line)) newIndex.set(line, []);
		newIndex.get(line).push(j);
	});

	const matches = new Map();
	let lastJ = -1;
	for (let i = 0; i < oldLines.length; i++) {
		const positions = newIndex.get(oldLines[i]);
		if (!positions) continue;
		const j = positions.find(p => p > lastJ);
		if (j !== undefined) {
			matches.set(i, j);
			lastJ = j;
		}
	}
	return matches;
}

/**
 * Build edit script from LCS matches.
 * Each edit: { type: 'equal'|'delete'|'insert', oldIdx?, newIdx? }
 */
function buildEditScript(oldLines, newLines, lcs) {
	const edits = [];
	let oi = 0, ni = 0;

	const sortedMatches = [...lcs.entries()].sort(([a], [b]) => a - b);

	for (const [oldIdx, newIdx] of sortedMatches) {
		// Lines before this match: deletions from old, insertions from new
		while (oi < oldIdx) { edits.push({ type: 'delete', oldIdx: oi++ }); }
		while (ni < newIdx) { edits.push({ type: 'insert', newIdx: ni++ }); }
		edits.push({ type: 'equal', oldIdx: oi++, newIdx: ni++ });
	}
	// Remaining lines
	while (oi < oldLines.length) { edits.push({ type: 'delete', oldIdx: oi++ }); }
	while (ni < newLines.length) { edits.push({ type: 'insert', newIdx: ni++ }); }

	return edits;
}

/**
 * Group edit script into hunks with context lines.
 */
function groupIntoHunks(edits, oldLines, newLines, contextLines) {
	// Find ranges of non-equal edits
	const changeRanges = [];
	for (let i = 0; i < edits.length; i++) {
		if (edits[i].type !== 'equal') {
			const start = Math.max(0, i - contextLines);
			let end = i;
			while (end < edits.length - 1 && edits[end + 1].type !== 'equal') end++;
			end = Math.min(edits.length - 1, end + contextLines);
			changeRanges.push({ start, end });
			i = end;
		}
	}

	// Merge overlapping ranges
	const merged = [];
	for (const range of changeRanges) {
		if (merged.length && range.start <= merged[merged.length - 1].end + 1) {
			merged[merged.length - 1].end = Math.max(merged[merged.length - 1].end, range.end);
		} else {
			merged.push({ ...range });
		}
	}

	// Build hunk objects
	return merged.map(({ start, end }) => {
		const sliced = edits.slice(start, end + 1);
		const lines = [];
		let oldStart = null, newStart = null, oldCount = 0, newCount = 0;

		for (const edit of sliced) {
			if (edit.type === 'delete') {
				if (oldStart === null) oldStart = edit.oldIdx + 1;
				lines.push('-' + oldLines[edit.oldIdx]);
				oldCount++;
			} else if (edit.type === 'insert') {
				if (newStart === null) newStart = edit.newIdx + 1;
				lines.push('+' + newLines[edit.newIdx]);
				newCount++;
			} else {
				if (oldStart === null) oldStart = edit.oldIdx + 1;
				if (newStart === null) newStart = edit.newIdx + 1;
				lines.push(' ' + oldLines[edit.oldIdx]);
				oldCount++;
				newCount++;
			}
		}

		return {
			oldStart: oldStart ?? 1,
			oldLines: oldCount,
			newStart: newStart ?? 1,
			newLines: newCount,
			lines,
		};
	});
}

// ─── Stats ───────────────────────────────────────────────────────────────────

function computeStats(hunks) {
	let added = 0, removed = 0;
	for (const hunk of hunks) {
		for (const line of hunk.lines) {
			if (line.startsWith('+')) added++;
			else if (line.startsWith('-')) removed++;
		}
	}
	return { added, removed };
}

// ─── Unified Diff Renderer ───────────────────────────────────────────────────

function renderUnifiedDiff(hunks, filePath, oldTotal, newTotal) {
	if (hunks.length === 0) return '(no changes)';

	const lines = [
		`--- a/${filePath}`,
		`+++ b/${filePath}`,
	];

	for (const hunk of hunks) {
		lines.push(`@@ -${hunk.oldStart},${hunk.oldLines} +${hunk.newStart},${hunk.newLines} @@`);
		lines.push(...hunk.lines);
	}

	return lines.join('\n');
}

// ─── Summary ─────────────────────────────────────────────────────────────────

function buildSummary(stats, filePath) {
	const { added, removed } = stats;
	if (added === 0 && removed === 0) return `No changes in ${filePath}.`;

	const parts = [];
	if (added > 0) parts.push(`+${added} line${added !== 1 ? 's' : ''}`);
	if (removed > 0) parts.push(`-${removed} line${removed !== 1 ? 's' : ''}`);
	return parts.join(', ') + ` in ${filePath}`;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function splitLines(text) {
	if (!text) return [];
	return text.split('\n');
}

// ─── Default Export ───────────────────────────────────────────────────────────

export default { buildStructuredPatch, diffStats };
