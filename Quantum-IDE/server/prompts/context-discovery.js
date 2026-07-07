// server/prompts/context-discovery.js
// ═══════════════════════════════════════════════════════════════════
// 🗂️ CONTEXT DISCOVERY ENGINE — اكتشاف ملفات التعليمات
// مستوحى من claw-code/rust/crates/runtime/src/prompt.rs
// discover_instruction_files() + render_instruction_files()
// ═══════════════════════════════════════════════════════════════════

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execSync } from 'child_process';

// Constants من claw-code بالظبط (prompt.rs line 43-44)
const MAX_INSTRUCTION_FILE_CHARS = 4_000;
const MAX_TOTAL_INSTRUCTION_CHARS = 12_000;

function getGitRoot(cwd) {
	try {
		const root = execSync('git rev-parse --show-toplevel', {
			cwd, stdio: ['pipe', 'pipe', 'pipe'], timeout: 3000,
		}).toString().trim();
		return root || cwd;
	} catch { return cwd; }
}

function getDiscoveryDirs(cwd) {
	const gitRoot = getGitRoot(cwd);
	const dirs = [];
	let current = path.resolve(cwd);
	const root = path.resolve(gitRoot);
	while (true) {
		dirs.push(current);
		if (current === root) break;
		const parent = path.dirname(current);
		if (parent === current) break;
		current = parent;
	}
	dirs.reverse(); // parent → child
	return dirs;
}

function tryReadFile(filePath) {
	try {
		const content = fs.readFileSync(filePath, 'utf8');
		return content.trim() ? content : null;
	} catch { return null; }
}

function readRulesDir(dirPath) {
	const results = [];
	try {
		if (!fs.statSync(dirPath).isDirectory()) return results;
		const entries = fs.readdirSync(dirPath)
			.filter(name => /\.(md|txt|mdc)$/i.test(name))
			.sort();
		for (const name of entries) {
			const filePath = path.join(dirPath, name);
			const content = tryReadFile(filePath);
			if (content) results.push({ path: filePath, content });
		}
	} catch {}
	return results;
}

function contentHash(text) {
	return crypto.createHash('md5').update(text.trim()).digest('hex');
}

/**
 * 🗂️ discoverInstructionFiles(cwd)
 * يدوّر على instruction files في workspace (parent → child)
 * يدعم: CLAUDE.md, CLAW.md, AGENTS.md, .cursorrules, .github/copilot-instructions.md, etc.
 * يطبّق deduplication بالـ content hash
 */
export function discoverInstructionFiles(cwd, opts = {}) {
	const { cursor = true, copilot = true, windsurf = true, plandex = true, crush = true } = opts;
	const dirs = getDiscoveryDirs(cwd);
	const files = [];
	const seenHashes = new Set();

	function pushFile(filePath, content) {
		const hash = contentHash(content);
		if (seenHashes.has(hash)) return;
		seenHashes.add(hash);
		files.push({ path: filePath, content });
	}
	function tryPush(filePath) {
		const content = tryReadFile(filePath);
		if (content) pushFile(filePath, content);
	}

	for (const dir of dirs) {
		tryPush(path.join(dir, 'CLAUDE.md'));
		tryPush(path.join(dir, 'CLAW.md'));
		tryPush(path.join(dir, 'AGENTS.md'));
		tryPush(path.join(dir, 'CLAUDE.local.md'));
		tryPush(path.join(dir, '.claw', 'CLAUDE.md'));
		tryPush(path.join(dir, '.claw', 'instructions.md'));
		for (const f of readRulesDir(path.join(dir, '.claw', 'rules'))) pushFile(f.path, f.content);
		if (cursor) {
			tryPush(path.join(dir, '.cursorrules'));
			for (const f of readRulesDir(path.join(dir, '.cursor', 'rules'))) pushFile(f.path, f.content);
		}
		if (copilot) tryPush(path.join(dir, '.github', 'copilot-instructions.md'));
		if (windsurf) tryPush(path.join(dir, '.windsurfrules'));
		if (plandex) tryPush(path.join(dir, '.plandex', 'instructions.md'));
		if (crush) {
			tryPush(path.join(dir, '.crush', 'CLAUDE.md'));
			for (const f of readRulesDir(path.join(dir, '.crush', 'rules'))) pushFile(f.path, f.content);
		}
	}
	return files;
}

function truncateContent(content, limit) {
	const trimmed = content.trim();
	if (trimmed.length <= limit) return trimmed;
	return trimmed.slice(0, limit) + '\n\n[truncated]';
}

function shortName(filePath, cwd) {
	try { return path.relative(cwd, filePath) || path.basename(filePath); }
	catch { return path.basename(filePath); }
}

/**
 * 📝 renderInstructionFiles(files, cwd)
 * يحوّل قائمة الملفات لـ "# Project instructions" section
 * MAX_TOTAL = 12K chars، MAX_PER_FILE = 4K chars (من claw-code)
 */
export function renderInstructionFiles(files, cwd = process.cwd()) {
	if (!files || files.length === 0) return '';
	const sections = ['# Project instructions'];
	let remaining = MAX_TOTAL_INSTRUCTION_CHARS;
	for (const file of files) {
		if (remaining <= 0) {
			sections.push('_Additional instruction content omitted after reaching the prompt budget._');
			break;
		}
		const truncated = truncateContent(file.content, Math.min(MAX_INSTRUCTION_FILE_CHARS, remaining));
		remaining -= truncated.length;
		sections.push(`## ${shortName(file.path, cwd)}\n${truncated}`);
	}
	return sections.join('\n\n');
}
