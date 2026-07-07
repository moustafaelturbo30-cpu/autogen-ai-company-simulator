// constants/bash-validation.js
// ═══════════════════════════════════════════════════════════════════
// ⚡ BASH VALIDATION PIPELINE — تحليل احترافي للأوامر الخطرة
// ═══════════════════════════════════════════════════════════════════
// منقول من claw-code (Rust: bash_validation.rs + permission_enforcer.rs).
// pipeline من 6 مراحل بتحلل أي أمر قبل تنفيذه:
//
//   1. validateReadOnly   — يمنع الكتابة في وضع القراءة فقط (مع تكرار sudo)
//   2. checkDestructive   — يحذّر من rm -rf /, mkfs, dd, fork bomb
//   3. validateMode       — اتساق مع الـ mode + كشف الخارج عن مساحة العمل (outside-workspace)
//   4. classifyIntent     — تصنيف النية (قراءة/كتابة/تدمير/شبكة/إلخ)
//   5. isReadOnlyCommand  — إرشادي (heuristic) قوي (يرفض التسلسل (chaining)، والمترجمات (interpreters)، و-i)
//   6. commandTargetsOutsideWorkspace — كشف المسارات الخارجية (/etc/, /usr/, إلخ)
//
// هذه هي الطبقة الموحّدة؛ safety.js بتشتغل كـ facade backward-compat عليها.
// ═══════════════════════════════════════════════════════════════════

import { PermissionMode } from '../config/permission.config.js';

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 📦 Result types
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/** تصنيف نية الأمر (ترجمة CommandIntent من Rust) */
export const CommandIntent = Object.freeze({
	ReadOnly:          'ReadOnly',
	Write:             'Write',
	Destructive:       'Destructive',
	Network:           'Network',
	ProcessManagement: 'ProcessManagement',
	PackageManagement: 'PackageManagement',
	SystemAdmin:       'SystemAdmin',
	Unknown:           'Unknown',
});

/**
 * نتيجة الفحص.
 * @typedef {Object} ValidationResult
 * @property {'Allow'|'Block'|'Warn'} outcome
 * @property {string} [reason]     — سبب الـ Block
 * @property {string} [message]    — رسالة الـ Warn
 * @property {string} [intent]     — CommandIntent (للـ callers اللي عاوزة تصنيف)
 */
const _allow = () => ({ outcome: 'Allow' });
const _block = (reason) => ({ outcome: 'Block', reason });
const _warn = (message) => ({ outcome: 'Warn', message });

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 📋 Constant tables (من bash_validation.rs)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/** أوامر بتعمل writes على الـ filesystem — تترفض في read-only */
const WRITE_COMMANDS = Object.freeze([
	'cp', 'mv', 'rm', 'mkdir', 'rmdir', 'touch', 'chmod', 'chown', 'chgrp',
	'ln', 'install', 'tee', 'truncate', 'shred', 'mkfifo', 'mknod', 'dd',
]);

/** أوامر بتغيّر حالة الـ system — تترفض في read-only */
const STATE_MODIFYING_COMMANDS = Object.freeze([
	'apt', 'apt-get', 'yum', 'dnf', 'pacman', 'brew',
	'pip', 'pip3', 'npm', 'yarn', 'pnpm', 'bun', 'cargo', 'gem', 'go', 'rustup',
	'docker', 'systemctl', 'service', 'mount', 'umount',
	'kill', 'pkill', 'killall', 'reboot', 'shutdown', 'halt', 'poweroff',
	'useradd', 'userdel', 'usermod', 'groupadd', 'groupdel', 'crontab', 'at',
]);

/** عمليات redirect اللي بتدل على writes */
const WRITE_REDIRECTIONS = Object.freeze(['>', '>>', '>&']);

/** git subcommands الآمنة للقراءة فقط */
const GIT_READ_ONLY_SUBCOMMANDS = Object.freeze([
	'status', 'log', 'diff', 'show', 'branch', 'tag', 'stash', 'remote',
	'fetch', 'ls-files', 'ls-tree', 'cat-file', 'rev-parse', 'describe',
	'shortlog', 'blame', 'bisect', 'reflog', 'config',
]);

/** أنماط تدل على أوامر مدمرة (pattern → warning) */
const DESTRUCTIVE_PATTERNS = Object.freeze([
	['rm -rf /',  'Recursive forced deletion at root — this will destroy the system'],
	['rm -rf ~',  'Recursive forced deletion of home directory'],
	['rm -rf *',  'Recursive forced deletion of all files in current directory'],
	['rm -rf .',  'Recursive forced deletion of current directory'],
	['mkfs',      'Filesystem creation will destroy existing data on the device'],
	['dd if=',    'Direct disk write — can overwrite partitions or devices'],
	['> /dev/sd', 'Writing to raw disk device'],
	['chmod -R 777', 'Recursively setting world-writable permissions'],
	['chmod -R 000', 'Recursively removing all permissions'],
	[':(){ :|:& };:', 'Fork bomb — will crash the system'],
]);

/** أوامر مدمرة دايماً مهما كانت الـ args */
const ALWAYS_DESTRUCTIVE_COMMANDS = Object.freeze(['shred', 'wipefs']);

/** مسارات الـ system الحساسة — خارجه الـ workspace */
const SYSTEM_PATHS = Object.freeze([
	'/etc/', '/usr/', '/var/', '/boot/', '/sys/', '/proc/', '/dev/',
	'/sbin/', '/lib/', '/opt/',
]);

/** شبكة الأوامر للتصنيف */
const NETWORK_COMMANDS = Object.freeze(['curl', 'wget', 'ssh', 'scp', 'rsync', 'ftp', 'nc', 'netcat']);
/** إدارة العمليات */
const PROCESS_COMMANDS = Object.freeze(['kill', 'pkill', 'killall', 'nohup', 'disown']);
/** إدارة الحزم */
const PACKAGE_COMMANDS = Object.freeze(['apt', 'apt-get', 'yum', 'dnf', 'pacman', 'brew', 'pip', 'npm', 'yarn', 'pnpm', 'cargo', 'gem']);
/** إدارة النظام */
const SYSADMIN_COMMANDS = Object.freeze(['sudo', 'chmod', 'chown', 'chgrp', 'mount', 'umount', 'systemctl', 'service', 'useradd', 'userdel']);

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🔧 Helpers
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/** يستخرج أول command token (يرفض flags، ياخد basename من المسار الكامل) */
function extractFirstCommand(command) {
	const trimmed = (command || '').trim();
	const tokens = trimmed.split(/\s+/);
	let first = tokens[0] || '';
	// خد الـ basename لو فيه /
	const slashIdx = first.lastIndexOf('/');
	if (slashIdx !== -1) first = first.slice(slashIdx + 1);
	return first;
}

/** يستخرج الأمر جوّه sudo (recursion) */
function extractSudoInner(command) {
	const tokens = (command || '').trim().split(/\s+/);
	if (tokens[0] !== 'sudo') return '';
	// skip "sudo" و أي flags بتبدأ بـ -
	let i = 1;
	while (i < tokens.length && tokens[i].startsWith('-')) i++;
	return tokens.slice(i).join(' ');
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🚦 Stage 1: validateReadOnly
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

function validateGitReadOnly(command) {
	const parts = (command || '').split(/\s+/);
	// skip "git" و أي flags (مثلاً "git -C /path")
	let i = 1;
	while (i < parts.length && parts[i].startsWith('-')) i++;
	const subcommand = parts[i] || '';
	if (GIT_READ_ONLY_SUBCOMMANDS.includes(subcommand)) return _allow();
	if (subcommand === '') return _allow(); // bare "git"
	return _block(`Git subcommand '${subcommand}' modifies repository state and is not allowed in read-only mode`);
}

/**
 * يتحقق إن الأمر مسموح تحت read-only mode.
 * @param {string} command
 * @param {number} mode - PermissionMode.*
 * @returns {ValidationResult}
 */
export function validateReadOnly(command, mode) {
	if (mode !== PermissionMode.ReadOnly) return _allow();

	const first = extractFirstCommand(command);

	// أوامر write على الـ filesystem
	if (WRITE_COMMANDS.includes(first)) {
		return _block(`Command '${first}' modifies the filesystem and is not allowed in read-only mode`);
	}
	// أوامر بتعمل state-modification
	if (STATE_MODIFYING_COMMANDS.includes(first)) {
		return _block(`Command '${first}' modifies system state and is not allowed in read-only mode`);
	}
	// sudo wrapping write commands — recursion
	if (first === 'sudo') {
		const inner = extractSudoInner(command);
		if (inner) {
			const innerResult = validateReadOnly(inner, mode);
			if (innerResult.outcome !== 'Allow') return innerResult;
		}
	}
	// write redirections
	for (const redir of WRITE_REDIRECTIONS) {
		if (command.includes(redir)) {
			return _block(`Command contains write redirection '${redir}' which is not allowed in read-only mode`);
		}
	}
	// git mutating
	if (first === 'git') return validateGitReadOnly(command);

	return _allow();
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 💀 Stage 2: checkDestructive
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/**
 * يحذّر لو الأمر شكله مدمّر. (مش block — يعني ممكن ينفّذ بعد تحذير).
 * @param {string} command
 * @returns {ValidationResult}
 */
export function checkDestructive(command) {
	// known destructive patterns
	for (const [pattern, warning] of DESTRUCTIVE_PATTERNS) {
		if (command.includes(pattern)) {
			return _warn(`Destructive command detected: ${warning}`);
		}
	}
	// always-destructive commands
	const first = extractFirstCommand(command);
	if (ALWAYS_DESTRUCTIVE_COMMANDS.includes(first)) {
		return _warn(`Command '${first}' is inherently destructive and may cause data loss`);
	}
	// "rm -rf" broad targets
	// كشف recursive+forced بـ flags متجمعة (-rf, -fr) أو منفصلة (-r -f, -r --force).
	// الفخ القديم: includes('-r') && includes('-f') كان بيفشل لـ "-rf" لأن '-f'
	// مش substring. الحل: نلف على كل token يبدأ بـ -، ونتحقق إن فيه 'r' و 'f' معاً
	// في نفس الـ token أو في tokens منفصلة.
	const rmToken = /(^|\s)rm(\s|$)/.test(command);
	if (rmToken) {
		// اجمع كل الـ flag tokens (-x, -rf, --force)
		const flagTokens = command.match(/(?<=\s|^)-{1,2}[a-z][a-z-]*/g) || [];
		// ادمجهم في string واحد عشان نكتشف r و f سواء مجمعين أو منفصلين
		const allFlags = flagTokens.join(' ');
		const hasRecursive = /[r]/.test(allFlags) || allFlags.includes('--recursive');
		const hasForce = allFlags.includes('f') || allFlags.includes('--force');
		// لازم الـ r و f يكونوا فعلاً flags (مش حرف عشوائي في target).
		// flagTokens بياخد tokens بتبدأ بـ - بس، فآمن.
		if (hasRecursive && hasForce) {
			return _warn('Recursive forced deletion detected — verify the target path is correct');
		}
	}
	return _allow();
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🎯 Stage 3: validateMode
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/**
 * يتحقق إن الأمر متسق مع الـ mode المعطى.
 * @param {string} command
 * @param {number} mode
 * @returns {ValidationResult}
 */
export function validateMode(command, mode) {
	switch (mode) {
		case PermissionMode.ReadOnly:
			return validateReadOnly(command, mode);
		case PermissionMode.WorkspaceWrite:
			// في workspace-write، نحذّر لو الأمر بيستهدف خارج الـ workspace
			if (commandTargetsOutsideWorkspace(command)) {
				return _warn('Command appears to target files outside the workspace — requires elevated permission');
			}
			return _allow();
		case PermissionMode.DangerFullAccess:
		case PermissionMode.Allow:
		case PermissionMode.Prompt:
			return _allow();
		default:
			return _allow();
	}
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🧠 Stage 4: classifyIntent
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/**
 * يصنّف نية الأمر.
 * @param {string} command
 * @returns {string} CommandIntent.*
 */
export function classifyIntent(command) {
	const first = extractFirstCommand(command);
	if (!first) return CommandIntent.Unknown;

	// destructive لازم يتفحص FIRST — rm -rf / هو Write و Destructive معاً،
	// والأهم هنا هو Destructive عشان الـ caller ياخد الـ action المناسب.
	if (ALWAYS_DESTRUCTIVE_COMMANDS.includes(first)) return CommandIntent.Destructive;
	for (const [pattern] of DESTRUCTIVE_PATTERNS) {
		if (command.includes(pattern)) return CommandIntent.Destructive;
	}

	if (WRITE_COMMANDS.includes(first)) return CommandIntent.Write;
	if (NETWORK_COMMANDS.includes(first)) return CommandIntent.Network;
	if (PROCESS_COMMANDS.includes(first)) return CommandIntent.ProcessManagement;
	if (PACKAGE_COMMANDS.includes(first)) return CommandIntent.PackageManagement;
	if (SYSADMIN_COMMANDS.includes(first)) return CommandIntent.SystemAdmin;

	// read-only commands (من isReadOnlyCommand's allowlist logic أدناه)
	if (isReadOnlyCommand(command)) return CommandIntent.ReadOnly;

	return CommandIntent.Unknown;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🛡️ Stage 5: isReadOnlyCommand — heuristic قوي
// (ترجمة is_read_only_command من permission_enforcer.rs)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/** أوامر read-only المسموح بيها (نفس allowlist بتاعة Rust) */
const READ_ONLY_TOKENS = Object.freeze([
	'cat', 'head', 'tail', 'less', 'more', 'wc', 'ls', 'find', 'grep', 'rg',
	'awk', 'sed', 'echo', 'printf', 'which', 'where', 'whoami', 'pwd', 'env',
	'printenv', 'date', 'cal', 'df', 'du', 'free', 'uptime', 'uname', 'file',
	'stat', 'diff', 'sort', 'uniq', 'tr', 'cut', 'paste', 'test', 'true', 'false',
	'type', 'readlink', 'realpath', 'basename', 'dirname', 'sha256sum', 'md5sum',
	'b3sum', 'xxd', 'hexdump', 'od', 'strings', 'tree', 'jq', 'yq',
]);

/**
 * heuristic قوي: هل الأمر read-only بأمان؟
 *
 * Hardening (نفس قواعد Rust):
 * - يرفض أي shell metacharacter للـ chaining/substitution (؛ | & $ ` > < ( ) { } \n)
 * - يرفض interpreters (python/node/ruby) و build drivers (cargo/rustc)
 * - git مسموح فقط لـ subcommands read-only معروفة
 * - find يترفض لو فيه -exec/-delete/-ok
 * - يرفض -i / --in-place
 *
 * @param {string} command
 * @returns {boolean}
 */
export function isReadOnlyCommand(command) {
	if (typeof command !== 'string') return false;
	const cmd = command.trim();
	if (cmd === '') return false;

	// shell metacharacters — أي واحد فيهم يخلي الأمر غير read-only
	const SHELL_METACHARS = [';', '|', '&', '$', '`', '>', '<', '(', ')', '{', '}', '\n'];
	for (const mc of SHELL_METACHARS) {
		if (command.includes(mc)) return false;
	}

	const tokens = command.split(/\s+/);
	const firstToken = (tokens[0] || '').split('/').pop();

	// git: فقط subcommands read-only
	if (firstToken === 'git') {
		const subcommand = tokens[1] || '';
		return [
			'status', 'log', 'diff', 'show', 'branch', 'rev-parse',
			'ls-files', 'blame', 'describe', 'tag', 'remote',
		].includes(subcommand);
	}

	// find مع actions خطرة → rejected
	if (firstToken === 'find' && (
		command.includes('-exec') || command.includes('-execdir') ||
		command.includes('-delete') || command.includes('-ok') ||
		command.includes('-fprintf')
	)) {
		return false;
	}

	// allowlist + رفض -i / --in-place
	if (!READ_ONLY_TOKENS.includes(firstToken)) return false;
	if (command.includes('-i ') || command.includes('--in-place')) return false;

	return true;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🌐 Stage 6: commandTargetsOutsideWorkspace
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/**
 * heuristic: هل الأمر بيستهدف مسارات مطلقة برّه الـ workspace العادي؟
 * @param {string} command
 * @returns {boolean}
 */
export function commandTargetsOutsideWorkspace(command) {
	const first = extractFirstCommand(command);
	const isWriteOrState =
		WRITE_COMMANDS.includes(first) || STATE_MODIFYING_COMMANDS.includes(first);
	if (!isWriteOrState) return false;
	for (const sysPath of SYSTEM_PATHS) {
		if (command.includes(sysPath)) return true;
	}
	return false;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🚀 Pipeline entry point — يشتغل كل المراحل مع بعض
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/**
 * يفحص الأمر كامل عبر الـ pipeline. يرجع نتيجة موحّدة:
 *   - { outcome: 'Block', reason }        → ممنوع
 *   - { outcome: 'Warn', message, intent } → تحذير (ممكن ينفّذ بعد اعتماد)
 *   - { outcome: 'Allow', intent }         → مسموح
 *
 * @param {string} command
 * @param {number} [mode] - PermissionMode.* (default: getActivePermissionMode)
 * @returns {ValidationResult & { intent?: string }}
 */
export function validateCommand(command, mode) {
	// stage 4 دايماً نحسبها (مفيدة للـ caller)
	const intent = classifyIntent(command);

	// stage 1+3: mode validation (include read-only check)
	let result = validateMode(command, mode);
	if (result.outcome === 'Block') return { ...result, intent };

	// stage 2: destructive warning
	const destr = checkDestructive(command);
	if (destr.outcome === 'Warn') return { ...destr, intent };

	return { ...result, intent };
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 📤 Exports
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
export {
	WRITE_COMMANDS,
	STATE_MODIFYING_COMMANDS,
	READ_ONLY_TOKENS,
	GIT_READ_ONLY_SUBCOMMANDS,
	SYSTEM_PATHS,
};
