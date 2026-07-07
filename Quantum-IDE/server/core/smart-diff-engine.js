// server/core/smart-diff-engine.js
// ═══════════════════════════════════════════════════════════════════
// 🔬 SMART DIFF ENGINE — Surgical patch awareness + Auto-Commit
// Generates Unified Diffs between file versions, previews changes
// in the UI, and suggests structured Git commit messages.
// Claude Code-grade file change observability.
// ═══════════════════════════════════════════════════════════════════

import { execFile } from 'child_process';
import { promisify } from 'util';
import { log } from '../utils/logging.js';

const execFileAsync = promisify(execFile);

// ═══════════════════════════════════════════════════════════════════
// 1. Unified Diff Generator (pure JS — no external deps)
// ═══════════════════════════════════════════════════════════════════

/**
 * Compute a Unified Diff between two strings.
 * Returns an array of hunk objects, each with context lines.
 *
 * @param {string} original  - The original file content
 * @param {string} modified  - The modified file content
 * @param {string} fileName  - File name for the header line
 * @param {number} context   - Context lines around each change (default: 3)
 * @returns {string}         - Unified diff text
 */
export function computeUnifiedDiff(original, modified, fileName = 'file', context = 3) {
	const origLines = original.split('\n');
	const modLines  = modified.split('\n');

	// Build a simple LCS-based diff
	const hunks = _buildHunks(origLines, modLines, context);
	if (hunks.length === 0) return '';

	const header = [
		`--- a/${fileName}`,
		`+++ b/${fileName}`,
	].join('\n');

	const body = hunks.map(h => _formatHunk(h)).join('\n');
	return header + '\n' + body;
}

/**
 * Compute a concise stat line (like `git diff --stat`).
 * @param {string} original
 * @param {string} modified
 * @returns {{ additions: number, deletions: number, summary: string }}
 */
export function computeDiffStat(original, modified) {
	const origLines = original.split('\n');
	const modLines  = modified.split('\n');
	const edits = _lcsEdits(origLines, modLines);

	let additions = 0;
	let deletions = 0;
	for (const e of edits) {
		if (e.type === '+') additions++;
		if (e.type === '-') deletions++;
	}

	const summary = `+${additions} -${deletions}`;
	return { additions, deletions, summary };
}

// ─── Internal LCS Diff ───────────────────────────────────────────

function _lcsEdits(a, b) {
	const m = a.length, n = b.length;
	// For very large files, fall back to simple line-by-line comparison
	if (m * n > 500_000) return _simpleDiff(a, b);

	// Standard LCS DP table
	const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
	for (let i = m - 1; i >= 0; i--)
		for (let j = n - 1; j >= 0; j--)
			dp[i][j] = a[i] === b[j] ? dp[i+1][j+1] + 1 : Math.max(dp[i+1][j], dp[i][j+1]);

	const edits = [];
	let i = 0, j = 0;
	while (i < m || j < n) {
		if (i < m && j < n && a[i] === b[j]) {
			edits.push({ type: '=', line: a[i], origLine: i + 1, modLine: j + 1 });
			i++; j++;
		} else if (j < n && (i >= m || dp[i][j+1] >= dp[i+1][j])) {
			edits.push({ type: '+', line: b[j], modLine: j + 1 });
			j++;
		} else {
			edits.push({ type: '-', line: a[i], origLine: i + 1 });
			i++;
		}
	}
	return edits;
}

function _simpleDiff(a, b) {
	// Fast O(n) diff for large files: find changed blocks
	const edits = [];
	const maxLen = Math.max(a.length, b.length);
	for (let i = 0; i < maxLen; i++) {
		if (i >= a.length) edits.push({ type: '+', line: b[i], modLine: i + 1 });
		else if (i >= b.length) edits.push({ type: '-', line: a[i], origLine: i + 1 });
		else if (a[i] !== b[i]) {
			edits.push({ type: '-', line: a[i], origLine: i + 1 });
			edits.push({ type: '+', line: b[i], modLine: i + 1 });
		} else {
			edits.push({ type: '=', line: a[i], origLine: i + 1, modLine: i + 1 });
		}
	}
	return edits;
}

function _buildHunks(origLines, modLines, context) {
	const edits = _lcsEdits(origLines, modLines);
	const hunks = [];
	let i = 0;

	while (i < edits.length) {
		// Find next changed edit
		if (edits[i].type === '=') { i++; continue; }

		// Start of a change cluster
		const hunkStart = Math.max(0, i - context);
		const hunkEdits = [];

		// Backfill context lines
		for (let c = hunkStart; c < i; c++) hunkEdits.push(edits[c]);

		// Consume changed + adjacent context
		while (i < edits.length) {
			hunkEdits.push(edits[i]);
			if (edits[i].type === '=') {
				// Check if we've passed the context window
				let nextChange = i + 1;
				while (nextChange < edits.length && edits[nextChange].type === '=') nextChange++;
				if (nextChange - i > context * 2) break; // gap is too large — new hunk
			}
			i++;
		}

		// Append trailing context
		const trailingEnd = Math.min(edits.length, i + context);
		while (i < trailingEnd && edits[i]?.type === '=') {
			hunkEdits.push(edits[i++]);
		}

		if (hunkEdits.some(e => e.type !== '=')) {
			hunks.push(hunkEdits);
		}
	}

	return hunks;
}

function _formatHunk(hunkEdits) {
	const origStart = hunkEdits.find(e => e.origLine)?.origLine || 1;
	const modStart  = hunkEdits.find(e => e.modLine)?.modLine  || 1;
	const origCount = hunkEdits.filter(e => e.type !== '+').length;
	const modCount  = hunkEdits.filter(e => e.type !== '-').length;

	const header = `@@ -${origStart},${origCount} +${modStart},${modCount} @@`;
	const lines = hunkEdits.map(e => {
		if (e.type === '+') return `+${e.line}`;
		if (e.type === '-') return `-${e.line}`;
		return ` ${e.line}`;
	});

	return [header, ...lines].join('\n');
}

// ═══════════════════════════════════════════════════════════════════
// 2. Diff SSE Emitter — send diff preview to the UI
// ═══════════════════════════════════════════════════════════════════

/**
 * Emit a diff preview event to the frontend via SSE.
 * The frontend can display this as a colored diff panel.
 *
 * @param {object}   sse      - SSE sender (has .send() method)
 * @param {string}   filePath - The file being changed
 * @param {string}   original - Original file content
 * @param {string}   modified - Modified file content
 * @param {string}   agentId
 */
export function emitDiffPreview(sse, filePath, original, modified, agentId) {
	try {
		const stat = computeDiffStat(original, modified);
		const diff = computeUnifiedDiff(original, modified, filePath);

		if (!diff) return; // no changes

		sse?.send?.({
			type:      'file_diff_preview',
			agentId,
			filePath,
			stat:      stat.summary,
			additions: stat.additions,
			deletions: stat.deletions,
			diff:      diff.slice(0, 8000), // cap at 8K chars for SSE safety
		});
	} catch (e) {
		log(`[SmartDiff] ⚠️ Diff preview emit failed: ${e.message}`);
	}
}

// ═══════════════════════════════════════════════════════════════════
// 3. Auto-Commit Suggestion Generator
// ═══════════════════════════════════════════════════════════════════

const GIT_TIMEOUT = 4000;

async function runGit(args, cwd) {
	try {
		const { stdout } = await execFileAsync('git', args, {
			cwd,
			timeout: GIT_TIMEOUT,
			maxBuffer: 64 * 1024,
			env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }
		});
		return stdout.trim();
	} catch { return null; }
}

/**
 * Generate a structured Git commit message based on what changed.
 * Uses `git diff --staged` when files are staged, otherwise uses
 * the tracked changed files list.
 *
 * @param {string}   workspacePath  - Project root
 * @param {string[]} changedFiles   - Files the agent modified (relative paths)
 * @param {string}   originalGoal  - The user's original task description
 * @returns {Promise<{
 *   suggestion: string|null,
 *   files: string[],
 *   isRepo: boolean
 * }>}
 */
export async function generateCommitSuggestion(workspacePath, changedFiles, originalGoal) {
	if (!workspacePath || !changedFiles?.length) {
		return { suggestion: null, files: [], isRepo: false };
	}

	// Is this a git repo?
	const isRepo = await runGit(['rev-parse', '--is-inside-work-tree'], workspacePath) === 'true';
	if (!isRepo) return { suggestion: null, files: [], isRepo: false };

	// Get unstaged diff stat for the changed files
	const diffStat = await runGit(
		['diff', '--stat', '--no-color', '--', ...changedFiles.slice(0, 10)],
		workspacePath
	);

	// Classify the changes
	const fileNames = changedFiles.map(f => {
		const parts = f.replace(/\\/g, '/').split('/');
		return parts[parts.length - 1];
	});

	const goal = (originalGoal || '').slice(0, 80).replace(/\n/g, ' ');

	// Build a semantic commit message
	let type   = 'chore';
	let scope  = _inferScope(changedFiles);
	let subject = '';

	const goalLower = goal.toLowerCase();
	if (goalLower.match(/fix|bug|error|crash|issue|problem/))       type = 'fix';
	else if (goalLower.match(/add|new|creat|implement|build|feat/)) type = 'feat';
	else if (goalLower.match(/refactor|clean|restructure|reorganiz/))type = 'refactor';
	else if (goalLower.match(/test|spec|unit|coverage/))            type = 'test';
	else if (goalLower.match(/doc|readme|comment|jsdoc/))           type = 'docs';
	else if (goalLower.match(/style|format|lint|prettier/))         type = 'style';
	else if (goalLower.match(/perf|optim|speed|fast/))              type = 'perf';

	// Subject line
	if (goal) {
		// Capitalize first letter, limit to 50 chars
		subject = goal.charAt(0).toUpperCase() + goal.slice(1);
		if (subject.length > 50) subject = subject.slice(0, 47) + '...';
	} else if (fileNames.length === 1) {
		subject = `Update ${fileNames[0]}`;
	} else {
		subject = `Update ${fileNames.slice(0, 2).join(', ')}${fileNames.length > 2 ? ` and ${fileNames.length - 2} more` : ''}`;
	}

	const commitLine = scope ? `${type}(${scope}): ${subject}` : `${type}: ${subject}`;

	// Body with file list
	const bodyLines = [
		'',
		'Changed files:',
		...changedFiles.slice(0, 8).map(f => `  - ${f}`),
		...(changedFiles.length > 8 ? [`  ... and ${changedFiles.length - 8} more`] : []),
	];

	if (diffStat) {
		bodyLines.push('', diffStat.split('\n').pop() || ''); // last line = summary
	}

	const suggestion = [commitLine, ...bodyLines].join('\n').trim();

	return { suggestion, files: changedFiles, isRepo };
}

/**
 * Emit an auto-commit suggestion card to the frontend via SSE.
 * The UI can render this as a commit proposal with Accept/Dismiss buttons.
 *
 * @param {object}   sse
 * @param {string}   workspacePath
 * @param {string[]} changedFiles
 * @param {string}   originalGoal
 * @param {string}   agentId
 */
export async function emitCommitSuggestion(sse, workspacePath, changedFiles, originalGoal, agentId) {
	try {
		const { suggestion, files, isRepo } = await generateCommitSuggestion(
			workspacePath, changedFiles, originalGoal
		);

		if (!isRepo || !suggestion) return;

		sse?.send?.({
			type:       'commit_suggestion',
			agentId,
			suggestion,
			files,
			message:    suggestion,
		});

		log(`[SmartDiff] 💡 Commit suggestion emitted for ${files.length} file(s)`);
	} catch (e) {
		log(`[SmartDiff] ⚠️ Commit suggestion failed: ${e.message}`);
	}
}

// ═══════════════════════════════════════════════════════════════════
// 4. Helpers
// ═══════════════════════════════════════════════════════════════════

function _inferScope(files) {
	if (!files?.length) return '';
	// Find common directory prefix
	const dirs = files
		.map(f => f.replace(/\\/g, '/').split('/').slice(0, -1))
		.filter(d => d.length > 0);

	if (!dirs.length) return '';

	// Find common parts
	const first = dirs[0];
	let common = [];
	for (const part of first) {
		if (dirs.every(d => d.includes(part))) common.push(part);
		else break;
	}

	// Use the most meaningful directory name (skip 'src', 'server', 'lib')
	const meaningful = common.filter(d => !['src', 'lib', 'app', 'dist', 'build', 'server'].includes(d));
	return meaningful[0] || common[common.length - 1] || '';
}

export default {
	computeUnifiedDiff,
	computeDiffStat,
	emitDiffPreview,
	generateCommitSuggestion,
	emitCommitSuggestion,
};
