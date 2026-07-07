// server/prompts/git-snapshot.js
// ═══════════════════════════════════════════════════════════════════
// 🌿 GIT INTELLIGENCE — snapshot كامل لـ git state
// مستوحى من claw-code/rust/crates/runtime/src/prompt.rs
// read_git_status() + read_git_diff() + render_project_context()
// ═══════════════════════════════════════════════════════════════════

import { execSync } from 'child_process';

// Constant من claw-code بالظبط (prompt.rs line 45)
const MAX_GIT_DIFF_CHARS = 50_000;

function runGit(args, cwd) {
	try {
		const result = execSync(`git ${args.join(' ')}`, {
			cwd, stdio: ['pipe', 'pipe', 'pipe'], timeout: 5000,
		});
		return result.toString().trim() || null;
	} catch { return null; }
}

function truncateDiff(diff) {
	if (!diff || diff.length <= MAX_GIT_DIFF_CHARS) return diff;
	return diff.slice(0, MAX_GIT_DIFF_CHARS) + '\n\n... [diff truncated — too large for system prompt]';
}

/**
 * 🌿 readGitSnapshot(cwd)
 * يبني snapshot كامل: status + staged diff + unstaged diff + last 5 commits
 * مأخوذ من: read_git_status() + read_git_diff() في claw-code/prompt.rs
 */
export function readGitSnapshot(cwd) {
	if (!cwd) return { hasGit: false };
	const status = runGit(['--no-optional-locks', 'status', '--short', '--branch'], cwd);
	const staged = runGit(['diff', '--cached'], cwd);
	const unstaged = runGit(['diff'], cwd);
	const diffParts = [];
	if (staged && staged.trim()) diffParts.push(`Staged changes:\n${staged.trim()}`);
	if (unstaged && unstaged.trim()) diffParts.push(`Unstaged changes:\n${unstaged.trim()}`);
	const diff = diffParts.length > 0 ? truncateDiff(diffParts.join('\n\n')) : null;
	const commitsRaw = runGit(['log', '--oneline', '-5', '--format=%h %s'], cwd);
	const recentCommits = commitsRaw
		? commitsRaw.split('\n').filter(Boolean).map(line => {
			const [hash, ...rest] = line.split(' ');
			return { hash, subject: rest.join(' ') };
		}) : [];
	return { hasGit: !!status, status, diff, recentCommits };
}

/**
 * 📋 renderGitSnapshot(snapshot, date, cwd)
 * يحوّل الـ snapshot لـ "# Project context" section
 * مأخوذ من: render_project_context() في claw-code/prompt.rs
 */
export function renderGitSnapshot(snapshot, date, cwd) {
	if (!snapshot || !snapshot.hasGit) return '';
	const lines = ['# Project context'];
	if (date) lines.push(` - Today's date is ${date}.`);
	if (cwd) lines.push(` - Working directory: ${cwd}`);
	if (snapshot.status) {
		lines.push('');
		lines.push('Git status snapshot:');
		lines.push(snapshot.status);
	}
	if (snapshot.recentCommits && snapshot.recentCommits.length > 0) {
		lines.push('');
		lines.push('Recent commits (last 5):');
		for (const commit of snapshot.recentCommits) {
			lines.push(`  ${commit.hash} ${commit.subject}`);
		}
	}
	if (snapshot.diff) {
		lines.push('');
		lines.push('Git diff snapshot:');
		lines.push(snapshot.diff);
	}
	return lines.join('\n');
}
