// codebase-indexer/git-intelligence.js
// ═══════════════════════════════════════════════════════════════════
// 🔀 Phase G: Git History Intelligence
// Extracts insights from git log, blame, and diff for smarter context
// ═══════════════════════════════════════════════════════════════════

import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

class GitIntelligence {
	constructor() {
		this.workspacePath = null;
		this._cache = {
			recentCommits: null,
			hotFiles: null,
			cacheTime: 0
		};
		this._cacheTTL = 60000; // 1 minute cache
	}

	/**
	 * 🚀 Initialize with workspace
	 */
	initialize(workspacePath) {
		this.workspacePath = workspacePath;
		this._cache.cacheTime = 0; // invalidate
		console.log(`[GitIntel] 🔀 Initialized for: ${workspacePath}`);
	}

	/**
	 * 📝 Get recent commits (last N)
	 */
	async getRecentCommits(count = 20) {
		if (!this.workspacePath) { return []; }

		try {
			const { stdout } = await execAsync(
				`git log --oneline --no-decorate -n ${count} --format="%H|%s|%an|%ar"`,
				{ cwd: this.workspacePath, timeout: 10000 }
			);

			return stdout.trim().split('\n').filter(Boolean).map(line => {
				const [hash, message, author, relativeDate] = line.split('|');
				return { hash, message, author, relativeDate };
			});
		} catch (e) {
			return [];
		}
	}

	/**
	 * 🔥 Get hot files (most frequently changed recently)
	 */
	async getHotFiles(days = 14, topK = 15) {
		if (!this.workspacePath) { return []; }

		// Use cache
		const now = Date.now();
		if (this._cache.hotFiles && (now - this._cache.cacheTime) < this._cacheTTL) {
			return this._cache.hotFiles;
		}

		try {
			const { stdout } = await execAsync(
				`git log --since="${days} days ago" --name-only --format="" | sort | uniq -c | sort -rn | head -${topK}`,
				{ cwd: this.workspacePath, timeout: 15000 }
			);

			const hotFiles = stdout.trim().split('\n').filter(Boolean).map(line => {
				const match = line.trim().match(/^\s*(\d+)\s+(.+)$/);
				if (match) {
					return { count: parseInt(match[1]), file: match[2] };
				}
				return null;
			}).filter(Boolean);

			this._cache.hotFiles = hotFiles;
			this._cache.cacheTime = now;
			return hotFiles;
		} catch (e) {
			return [];
		}
	}

	/**
	 * 🔍 Get git blame for a file (who wrote which lines)
	 */
	async getBlame(filePath, startLine = 1, endLine = null) {
		if (!this.workspacePath) { return null; }

		try {
			const lineRange = endLine ? `-L ${startLine},${endLine}` : '';
			const { stdout } = await execAsync(
				`git blame --porcelain ${lineRange} -- "${filePath}" 2>/dev/null | head -200`,
				{ cwd: this.workspacePath, timeout: 10000 }
			);

			// Parse blame output
			const authors = new Map();
			const lines = stdout.split('\n');
			for (const line of lines) {
				if (line.startsWith('author ')) {
					const author = line.replace('author ', '');
					authors.set(author, (authors.get(author) || 0) + 1);
				}
			}

			return {
				file: filePath,
				authors: [...authors.entries()].map(([name, lineCount]) => ({ name, lineCount }))
					.sort((a, b) => b.lineCount - a.lineCount)
			};
		} catch (e) {
			return null;
		}
	}

	/**
	 * 📊 Get file change history
	 */
	async getFileHistory(filePath, count = 10) {
		if (!this.workspacePath) { return []; }

		try {
			const { stdout } = await execAsync(
				`git log --oneline -n ${count} --format="%H|%s|%an|%ar" -- "${filePath}"`,
				{ cwd: this.workspacePath, timeout: 10000 }
			);

			return stdout.trim().split('\n').filter(Boolean).map(line => {
				const [hash, message, author, relativeDate] = line.split('|');
				return { hash, message, author, relativeDate };
			});
		} catch (e) {
			return [];
		}
	}

	/**
	 * 🔀 Get current diff (staged + unstaged)
	 */
	async getCurrentDiff() {
		if (!this.workspacePath) { return { staged: '', unstaged: '' }; }

		try {
			const [stagedResult, unstagedResult] = await Promise.all([
				execAsync('git diff --cached --stat', { cwd: this.workspacePath, timeout: 10000 }).catch(() => ({ stdout: '' })),
				execAsync('git diff --stat', { cwd: this.workspacePath, timeout: 10000 }).catch(() => ({ stdout: '' }))
			]);

			return {
				staged: stagedResult.stdout.trim(),
				unstaged: unstagedResult.stdout.trim()
			};
		} catch (e) {
			return { staged: '', unstaged: '' };
		}
	}

	/**
	 * 📋 Get current branch info
	 */
	async getBranchInfo() {
		if (!this.workspacePath) { return null; }

		try {
			const [branchResult, statusResult] = await Promise.all([
				execAsync('git branch --show-current', { cwd: this.workspacePath, timeout: 5000 }),
				execAsync('git status --porcelain', { cwd: this.workspacePath, timeout: 5000 })
			]);

			const changes = statusResult.stdout.trim().split('\n').filter(Boolean);
			return {
				branch: branchResult.stdout.trim(),
				changedFiles: changes.length,
				changes: changes.slice(0, 20).map(line => ({
					status: line.substring(0, 2).trim(),
					file: line.substring(3)
				}))
			};
		} catch (e) {
			return null;
		}
	}

	/**
	 * 🧠 Build git context string for agent prompts
	 */
	async buildGitContext() {
		if (!this.workspacePath) { return ''; }

		try {
			const [branchInfo, hotFiles, recentCommits] = await Promise.all([
				this.getBranchInfo(),
				this.getHotFiles(7, 8),
				this.getRecentCommits(5)
			]);

			if (!branchInfo) { return ''; }

			let context = '<git_context>\n';
			context += `🔀 Branch: ${branchInfo.branch} (${branchInfo.changedFiles} uncommitted changes)\n`;

			if (recentCommits.length > 0) {
				context += '\n📝 Recent commits:\n';
				for (const c of recentCommits) {
					context += `  • ${c.message} (${c.author}, ${c.relativeDate})\n`;
				}
			}

			if (hotFiles.length > 0) {
				context += '\n🔥 Hot files (most changed this week):\n';
				for (const f of hotFiles.slice(0, 5)) {
					context += `  • ${f.file} (${f.count} changes)\n`;
				}
			}

			if (branchInfo.changes.length > 0) {
				context += '\n📊 Current changes:\n';
				for (const c of branchInfo.changes.slice(0, 10)) {
					const statusMap = { 'M': '✏️ Modified', 'A': '➕ Added', 'D': '🗑️ Deleted', '?': '❓ Untracked' };
					context += `  ${statusMap[c.status] || c.status} ${c.file}\n`;
				}
			}

			context += '</git_context>';
			return context;
		} catch (e) {
			return '';
		}
	}
}

// Singleton
export const gitIntelligence = new GitIntelligence();
export default gitIntelligence;
