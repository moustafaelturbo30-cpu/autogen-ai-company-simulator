// server/core/dynamic-prompt-builder.js
// ═══════════════════════════════════════════════════════════════════
// 🧠 DYNAMIC PROMPT BUILDER — Claude Code-grade context injection
// Assembles real-time project intelligence into the system prompt.
// Inspired by Claude Code's prompt.rs dynamic assembly pipeline.
// ═══════════════════════════════════════════════════════════════════

import { log } from '../utils/logging.js';
import { execFile } from 'child_process';
import { promisify } from 'util';
import path from 'path';
import fs from 'fs';
import os from 'os';

const execFileAsync = promisify(execFile);

// ── Configuration ────────────────────────────────────────────────
const GIT_TIMEOUT_MS = 3000;
const TREE_MAX_DEPTH = 2;
const RULES_FILES = ['QUANTUM.md', 'AGENTS.md', 'CLAUDE.md', '.quantum/rules.md', '.agents/rules.md'];
const TREE_IGNORE = new Set([
	'node_modules', 'dist', 'build', '.git', '.next', '.cache',
	'coverage', '.local-tools', 'release', '__pycache__',
	'.quantum', '.vscode', '.idea', 'out', 'out-build'
]);
const MAX_RULES_SIZE = 3000;
const MAX_DIFF_LINES = 40;
const MAX_TREE_LINES = 60;

// ═══════════════════════════════════════════════════════════════════
// 1. Git Intelligence Collector
// ═══════════════════════════════════════════════════════════════════

async function runGitCommand(args, cwd) {
	try {
		const { stdout } = await execFileAsync('git', args, {
			cwd,
			timeout: GIT_TIMEOUT_MS,
			maxBuffer: 1024 * 64,
			env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }
		});
		return stdout.trim();
	} catch {
		return null;
	}
}

async function collectGitIntelligence(workspacePath) {
	if (!workspacePath) return null;

	// Verify this is a git repo
	const gitCheck = await runGitCommand(['rev-parse', '--is-inside-work-tree'], workspacePath);
	if (gitCheck !== 'true') return null;

	// Run all git commands in parallel for speed
	const [branch, statusRaw, diffStat, recentLog, stagedDiff, conflictFiles] = await Promise.all([
		runGitCommand(['branch', '--show-current'], workspacePath),
		runGitCommand(['status', '--porcelain', '-u'], workspacePath),
		runGitCommand(['diff', '--stat', '--no-color'], workspacePath),
		runGitCommand(['log', '--oneline', '-5', '--no-decorate'], workspacePath),
		runGitCommand(['diff', '--cached', '--stat', '--no-color'], workspacePath),
		runGitCommand(['diff', '--name-only', '--diff-filter=U'], workspacePath),
	]);

	if (!branch && !statusRaw) return null;

	// Parse status into categories
	const lines = (statusRaw || '').split('\n').filter(Boolean);
	const modified = [];
	const added = [];
	const deleted = [];
	const untracked = [];

	for (const line of lines) {
		const code = line.substring(0, 2);
		const file = line.substring(3).trim();
		if (code.includes('M')) modified.push(file);
		else if (code.includes('A')) added.push(file);
		else if (code.includes('D')) deleted.push(file);
		else if (code === '??') untracked.push(file);
	}

	// Get a concise diff preview (first N lines only)
	let diffPreview = null;
	if (diffStat) {
		const diffLines = diffStat.split('\n');
		if (diffLines.length > MAX_DIFF_LINES) {
			diffPreview = diffLines.slice(0, MAX_DIFF_LINES).join('\n') + `\n  ... (+${diffLines.length - MAX_DIFF_LINES} more)`;
		} else {
			diffPreview = diffStat;
		}
	}

	const hasConflicts = !!(conflictFiles && conflictFiles.trim().length > 0);
	const isDirty = modified.length > 0 || added.length > 0 || deleted.length > 0;
	const hasStaged = !!(stagedDiff && stagedDiff.trim().length > 0);

	return {
		branch: branch || 'detached',
		isDirty,
		hasConflicts,
		hasStaged,
		modified,
		added,
		deleted,
		untracked: untracked.slice(0, 10), // Cap to avoid bloat
		diffPreview,
		stagedDiff: hasStaged ? stagedDiff : null,
		recentCommits: recentLog ? recentLog.split('\n').filter(Boolean) : [],
		conflictFiles: hasConflicts ? conflictFiles.split('\n').filter(Boolean) : []
	};
}

// ═══════════════════════════════════════════════════════════════════
// 2. Project Structure Extractor
// ═══════════════════════════════════════════════════════════════════

function buildProjectTree(dirPath, depth = 0, maxDepth = TREE_MAX_DEPTH) {
	if (depth >= maxDepth) return [];

	let entries;
	try {
		entries = fs.readdirSync(dirPath, { withFileTypes: true });
	} catch {
		return [];
	}

	const results = [];
	const indent = '  '.repeat(depth);

	// Sort: directories first, then files
	const dirs = entries.filter(e => e.isDirectory() && !TREE_IGNORE.has(e.name) && !e.name.startsWith('.'));
	const files = entries.filter(e => e.isFile() && !e.name.startsWith('.'));

	for (const dir of dirs.sort((a, b) => a.name.localeCompare(b.name))) {
		results.push(`${indent}📁 ${dir.name}/`);
		const children = buildProjectTree(path.join(dirPath, dir.name), depth + 1, maxDepth);
		results.push(...children);
	}

	// At depth 0, show all files. At deeper depths, show only key files
	const keyExtensions = new Set(['.js', '.ts', '.tsx', '.jsx', '.json', '.md', '.py', '.rs', '.go', '.sh']);
	const filteredFiles = depth === 0
		? files
		: files.filter(f => keyExtensions.has(path.extname(f.name)));

	for (const file of filteredFiles.sort((a, b) => a.name.localeCompare(b.name)).slice(0, 20)) {
		results.push(`${indent}  ${file.name}`);
	}

	if (filteredFiles.length > 20) {
		results.push(`${indent}  ... (+${filteredFiles.length - 20} more files)`);
	}

	return results;
}

function extractProjectStructure(workspacePath) {
	if (!workspacePath || !fs.existsSync(workspacePath)) return null;

	const treeLines = buildProjectTree(workspacePath);
	if (treeLines.length === 0) return null;

	// Cap tree size
	if (treeLines.length > MAX_TREE_LINES) {
		return treeLines.slice(0, MAX_TREE_LINES).join('\n') + `\n  ... (+${treeLines.length - MAX_TREE_LINES} more entries)`;
	}

	return treeLines.join('\n');
}

// ═══════════════════════════════════════════════════════════════════
// 3. Project Rules Discovery (Walk-Up Pattern)
// ═══════════════════════════════════════════════════════════════════

function discoverRulesFiles(workspacePath) {
	if (!workspacePath) return [];

	const discovered = [];
	let currentDir = path.resolve(workspacePath);
	const root = path.parse(currentDir).root;
	let depth = 0;
	const maxWalkUp = 5;

	while (currentDir !== root && depth < maxWalkUp) {
		for (const rulesFile of RULES_FILES) {
			const fullPath = path.join(currentDir, rulesFile);
			try {
				if (fs.existsSync(fullPath)) {
					const stat = fs.statSync(fullPath);
					if (stat.isFile() && stat.size > 0 && stat.size < 50_000) {
						let content = fs.readFileSync(fullPath, 'utf-8');
						// Truncate if too large
						if (content.length > MAX_RULES_SIZE) {
							content = content.substring(0, MAX_RULES_SIZE) + '\n... (truncated)';
						}
						discovered.push({
							file: rulesFile,
							path: fullPath,
							relativeTo: currentDir === workspacePath ? 'project root' : `parent (${path.basename(currentDir)})`,
							content
						});
					}
				}
			} catch { /* skip unreadable */ }
		}
		currentDir = path.dirname(currentDir);
		depth++;
	}

	return discovered;
}

// ═══════════════════════════════════════════════════════════════════
// 4. System Environment Info
// ═══════════════════════════════════════════════════════════════════

function collectSystemInfo(workspacePath) {
	return {
		os: `${os.type()} ${os.release()} (${os.arch()})`,
		nodeVersion: process.version,
		cwd: workspacePath || process.cwd(),
		shell: process.env.SHELL || process.env.COMSPEC || 'unknown',
		username: os.userInfo().username,
		hostname: os.hostname()
	};
}

// ═══════════════════════════════════════════════════════════════════
// 5. Main Assembly — Dynamic Prompt Construction
// ═══════════════════════════════════════════════════════════════════

/**
 * Builds a dynamic context block to inject into the system prompt.
 * This is the Quantum IDE equivalent of Claude Code's prompt.rs assembly.
 *
 * @param {string} workspacePath - Absolute path to the project root
 * @returns {Promise<string>} - Formatted context block ready for injection
 */
export async function buildDynamicPrompt(workspacePath) {
	const startTime = Date.now();
	const sections = [];

	// ── 1. System Environment ──────────────────────────────────────
	const sysInfo = collectSystemInfo(workspacePath);
	sections.push(
		'[Environment]',
		`OS: ${sysInfo.os}`,
		`Shell: ${sysInfo.shell}`,
		`Node: ${sysInfo.nodeVersion}`,
		`User: ${sysInfo.username}@${sysInfo.hostname}`,
		`Working Directory: ${sysInfo.cwd}`
	);

	// ── 2. Git Intelligence ────────────────────────────────────────
	const git = await collectGitIntelligence(workspacePath);
	if (git) {
		sections.push('', '[Git Status]');
		sections.push(`Branch: ${git.branch}`);

		if (git.hasConflicts) {
			sections.push(`⚠️ MERGE CONFLICTS detected in: ${git.conflictFiles.join(', ')}`);
		}

		if (git.isDirty) {
			if (git.modified.length > 0) sections.push(`Modified (${git.modified.length}): ${git.modified.slice(0, 8).join(', ')}${git.modified.length > 8 ? ' ...' : ''}`);
			if (git.added.length > 0) sections.push(`Added (${git.added.length}): ${git.added.slice(0, 5).join(', ')}`);
			if (git.deleted.length > 0) sections.push(`Deleted (${git.deleted.length}): ${git.deleted.slice(0, 5).join(', ')}`);
		} else {
			sections.push('Working tree is clean.');
		}

		if (git.hasStaged) {
			sections.push(`Staged for commit:\n${git.stagedDiff}`);
		}

		if (git.untracked.length > 0) {
			sections.push(`Untracked (${git.untracked.length}): ${git.untracked.slice(0, 5).join(', ')}${git.untracked.length > 5 ? ' ...' : ''}`);
		}

		if (git.recentCommits.length > 0) {
			sections.push('', 'Recent commits:');
			for (const commit of git.recentCommits) {
				sections.push(`  ${commit}`);
			}
		}

		if (git.diffPreview) {
			sections.push('', 'Current changes summary:', git.diffPreview);
		}
	}

	// ── 3. Project Structure ───────────────────────────────────────
	const tree = extractProjectStructure(workspacePath);
	if (tree) {
		sections.push('', '[Project Structure]', tree);
	}

	// ── 4. Project Rules (Walk-Up Discovery) ───────────────────────
	const rules = discoverRulesFiles(workspacePath);
	if (rules.length > 0) {
		sections.push('', '[Project Rules]');
		for (const rule of rules) {
			sections.push(`── ${rule.file} (from ${rule.relativeTo}) ──`);
			sections.push(rule.content);
		}
	}

	const elapsed = Date.now() - startTime;
	log(`[DynamicPrompt] ✅ Built in ${elapsed}ms | git=${!!git} | tree=${!!tree} | rules=${rules.length}`);

	if (sections.length <= 6) {
		// Only system info was collected — not useful enough to inject
		return '';
	}

	return '\n\n' + sections.join('\n') + '\n';
}

export default { buildDynamicPrompt };
