// server/core/gitOps.js
// ═══════════════════════════════════════════════════════════════════
// 🔗 Git Operations — Local CLI Integration
// ═══════════════════════════════════════════════════════════════════
// يستخدم git CLI المحلي عبر child_process.execFile (آمن)
// كل العمليات تحتاج cwd = مسار المشروع

import { execFile } from 'child_process';
import { promisify } from 'util';
import { access, constants } from 'fs/promises';
import path from 'path';

const execFileAsync = promisify(execFile);

// الحد الأقصى لـ output (100KB)
const MAX_BUFFER = 100 * 1024;

// ═══════════════════════════════════════════════════════════════════
// 🛡️ SAFETY: تحقق من المسار + sanitize
// ═══════════════════════════════════════════════════════════════════

async function isGitRepo(cwd) {
	try {
		await access(path.join(cwd, '.git'), constants.F_OK);
		return true;
	} catch {
		return false;
	}
}

function sanitizeMessage(msg) {
	// منع injection — شيل أي حاجة خطيرة
	return (msg || '').replace(/[`$\\;|&><]/g, '').substring(0, 200);
}

function sanitizeBranch(name) {
	return (name || '').replace(/[^a-zA-Z0-9\-_/]/g, '').substring(0, 100);
}

function sanitizeFiles(files) {
	if (!Array.isArray(files)) return ['.'];
	return files.map(f =>
		f.replace(/[`$\\;|&><]/g, '').substring(0, 200)
	);
}

// ═══════════════════════════════════════════════════════════════════
// 🔧 CORE: تنفيذ أمر Git
// ═══════════════════════════════════════════════════════════════════

async function runGit(args, cwd) {
	if (!cwd) throw new Error('Git: مسار المشروع مطلوب');

	const isRepo = await isGitRepo(cwd);
	if (!isRepo) throw new Error(`Git: المسار "${cwd}" مش git repo — نفّذ git init الأول`);

	try {
		const { stdout, stderr } = await execFileAsync('git', args, {
			cwd,
			maxBuffer: MAX_BUFFER,
			timeout: 15000, // 15 ثانية max
			env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } // منع prompts
		});
		return { success: true, output: stdout.trim(), stderr: stderr.trim() };
	} catch (error) {
		return {
			success: false,
			output: error.stdout?.trim() || '',
			error: error.stderr?.trim() || error.message
		};
	}
}

// ═══════════════════════════════════════════════════════════════════
// 📋 OPERATIONS: كل عملية Git
// ═══════════════════════════════════════════════════════════════════

/** git init */
export async function gitInit(cwd) {
	try {
		const { stdout } = await execFileAsync('git', ['init'], {
			cwd, maxBuffer: MAX_BUFFER, timeout: 10000
		});
		return { success: true, output: stdout.trim() };
	} catch (error) {
		return { success: false, error: error.message };
	}
}

/** git status --short */
export async function gitStatus(cwd) {
	const result = await runGit(['status', '--short', '--branch'], cwd);
	if (!result.success) return result;

	const lines = result.output.split('\n');
	const branch = lines[0]?.replace('## ', '') || 'unknown';
	const files = lines.slice(1).filter(Boolean).map(line => {
		const status = line.substring(0, 2).trim();
		const file = line.substring(3).trim();
		const statusMap = {
			'M': 'modified', 'A': 'added', 'D': 'deleted',
			'??': 'untracked', 'R': 'renamed', 'C': 'copied',
			'U': 'conflict', 'MM': 'modified (staged+unstaged)'
		};
		return { status: statusMap[status] || status, file };
	});

	return {
		success: true,
		branch,
		files,
		clean: files.length === 0,
		summary: files.length === 0
			? `✅ Clean — branch: ${branch}`
			: `📝 ${files.length} changes — branch: ${branch}`
	};
}

/** git diff [--staged] [file] */
export async function gitDiff(cwd, { staged = false, file = null } = {}) {
	const args = ['diff', '--stat'];
	if (staged) args.push('--staged');
	if (file) args.push('--', file);

	const statResult = await runGit(args, cwd);

	// Full diff (limited to 50 lines)
	const fullArgs = ['diff'];
	if (staged) fullArgs.push('--staged');
	if (file) fullArgs.push('--', file);
	fullArgs.push('-U3'); // 3 lines context

	const fullResult = await runGit(fullArgs, cwd);

	return {
		success: statResult.success,
		stat: statResult.output,
		diff: fullResult.success
			? fullResult.output.split('\n').slice(0, 100).join('\n')
			: '',
		truncated: (fullResult.output?.split('\n').length || 0) > 100
	};
}

/** git log --oneline -n */
export async function gitLog(cwd, n = 10) {
	const result = await runGit([
		'log', `--oneline`, `-${Math.min(n, 50)}`,
		'--format=%h %s (%cr)'
	], cwd);

	if (!result.success) return result;

	const commits = result.output.split('\n').filter(Boolean).map(line => {
		const [hash, ...rest] = line.split(' ');
		return { hash, message: rest.join(' ') };
	});

	return { success: true, commits, count: commits.length };
}

/** git add files */
export async function gitAdd(cwd, files = ['.']) {
	const safeFiles = sanitizeFiles(files);
	return await runGit(['add', ...safeFiles], cwd);
}

/** git commit -m "message" */
export async function gitCommit(cwd, message) {
	if (!message) return { success: false, error: 'رسالة الـ commit مطلوبة' };
	const safeMsg = sanitizeMessage(message);
	return await runGit(['commit', '-m', safeMsg], cwd);
}

/** git branch --list */
export async function gitBranch(cwd) {
	const result = await runGit(['branch', '--list', '-a'], cwd);
	if (!result.success) return result;

	const branches = result.output.split('\n').filter(Boolean).map(b => ({
		name: b.replace(/^\*?\s+/, '').trim(),
		current: b.startsWith('*')
	}));

	return { success: true, branches, current: branches.find(b => b.current)?.name || 'unknown' };
}

/** git checkout [-b] branch */
export async function gitCheckout(cwd, branch, createNew = false) {
	const safeBranch = sanitizeBranch(branch);
	if (!safeBranch) return { success: false, error: 'اسم الـ branch مطلوب' };

	const args = createNew
		? ['checkout', '-b', safeBranch]
		: ['checkout', safeBranch];

	return await runGit(args, cwd);
}

/** git stash [pop] */
export async function gitStash(cwd, pop = false) {
	return await runGit(pop ? ['stash', 'pop'] : ['stash'], cwd);
}

/** git reset [--hard] [file] */
export async function gitReset(cwd, { hard = false, file = null } = {}) {
	const args = ['reset'];
	if (hard) args.push('--hard');
	if (file) args.push('--', file);
	return await runGit(args, cwd);
}

// ═══════════════════════════════════════════════════════════════════
// 🎯 HIGH-LEVEL: عمليات مركبة
// ═══════════════════════════════════════════════════════════════════

/** git add + commit في خطوة واحدة */
export async function gitQuickCommit(cwd, message, files = ['.']) {
	const addResult = await gitAdd(cwd, files);
	if (!addResult.success) return addResult;

	return await gitCommit(cwd, message);
}

/** ملخص شامل — status + log + branch */
export async function gitOverview(cwd) {
	const [status, log, branch] = await Promise.all([
		gitStatus(cwd),
		gitLog(cwd, 5),
		gitBranch(cwd)
	]);

	return {
		success: true,
		status,
		recentCommits: log.commits || [],
		branches: branch.branches || [],
		currentBranch: branch.current || status.branch || 'unknown'
	};
}

// ═══════════════════════════════════════════════════════════════════
// 📤 EXPORTS
// ═══════════════════════════════════════════════════════════════════

export { isGitRepo, runGit };
