// server/tools/utils/CommandIntent.js
// ═══════════════════════════════════════════════════════════════════
// 🧠 COMMAND INTENT CLASSIFIER
// Classifies any shell command into a risk category before execution.
// Inspired by Claude Code's bash_validation pipeline (8 submodules
// ported and unified into a single intelligent JS classifier).
//
// Intent categories:
//   ReadOnly        — safe, no side effects
//   Write           — modifies files/dirs
//   Destructive     — permanent data loss risk
//   Network         — external connections
//   ProcessManagement — kills/signals processes
//   PackageManagement — installs/modifies dependencies
//   SystemAdmin     — elevated privileges, system state
//   Unknown         — unclassifiable, treat with caution
// ═══════════════════════════════════════════════════════════════════

// ─── Command Dictionaries ─────────────────────────────────────────────────────

const READ_ONLY_COMMANDS = new Set([
	// Navigation + listing
	'ls', 'll', 'la', 'dir', 'find', 'locate', 'which', 'whereis', 'type',
	'pwd', 'cd',
	// Reading files
	'cat', 'head', 'tail', 'less', 'more', 'bat', 'view',
	// Searching
	'grep', 'rg', 'ag', 'fgrep', 'egrep', 'ack',
	// File info
	'file', 'stat', 'wc', 'du', 'df', 'lsof',
	// Git read-only
	'git log', 'git status', 'git diff', 'git show', 'git blame',
	'git branch', 'git remote', 'git fetch', 'git stash list',
	// Process info
	'ps', 'top', 'htop', 'pgrep', 'jobs',
	// Network info (read-only)
	'netstat', 'ss', 'lsof -i', 'ifconfig', 'ip addr',
	// Node/npm read-only
	'npm list', 'npm outdated', 'npm audit', 'node --version', 'npm --version',
	// Misc
	'echo', 'printf', 'date', 'whoami', 'hostname', 'uname',
	'env', 'printenv', 'set', 'history',
]);

const WRITE_COMMANDS = new Set([
	'cp', 'mv', 'mkdir', 'touch', 'tee', 'install',
	'ln', 'mkfifo', 'mknod', 'truncate',
	'git add', 'git commit', 'git stash', 'git merge', 'git rebase', 'git cherry-pick',
	'git checkout', 'git switch', 'git restore',
	'chmod', 'chown', 'chgrp',
]);

const DESTRUCTIVE_COMMANDS = new Set([
	'rm', 'rmdir', 'shred', 'dd', 'wipefs',
	'git reset', 'git clean', 'git revert',
	'git push', 'git push --force', 'git push -f',
	'DROP', 'TRUNCATE', 'DELETE', // SQL
	'format', 'mkfs',
]);

const NETWORK_COMMANDS = new Set([
	'curl', 'wget', 'ssh', 'scp', 'rsync', 'nc', 'ncat', 'netcat',
	'ping', 'traceroute', 'nslookup', 'dig', 'host',
	'ftp', 'sftp', 'telnet',
	'git push', 'git pull', 'git clone', 'git fetch',
	'npm publish', 'npx', // may download
]);

const PROCESS_COMMANDS = new Set([
	'kill', 'pkill', 'killall', 'xkill', 'timeout',
	'nohup', 'disown',
]);

const PACKAGE_COMMANDS = new Set([
	'npm', 'yarn', 'pnpm', 'bun',
	'pip', 'pip3', 'pipenv', 'poetry',
	'apt', 'apt-get', 'yum', 'dnf', 'pacman', 'brew', 'apk',
	'cargo', 'gem', 'go get', 'go install',
	'docker', 'docker-compose', 'podman',
	'conda', 'mamba',
]);

const SYSTEM_ADMIN_COMMANDS = new Set([
	'sudo', 'su', 'doas',
	'systemctl', 'service', 'launchctl',
	'mount', 'umount',
	'fdisk', 'parted', 'lvm',
	'iptables', 'ufw', 'firewall-cmd',
	'crontab', 'at',
	'useradd', 'userdel', 'usermod', 'groupadd', 'passwd',
	'visudo',
]);

// ─── Destructive Flags ─────────────────────────────────────────────────────────

const DESTRUCTIVE_FLAGS = new Set([
	'-rf', '-r', '-f', '--force', '--hard', '--delete',
	'--no-preserve-root', '-fr', '-rF',
]);

const DANGEROUS_PATTERNS = [
	/rm\s+-[a-z]*r[a-z]*f[a-z]*/i,   // rm -rf
	/>\s*\/dev\/null/,                 // redirect to /dev/null
	/git\s+push\s+.*--force/i,        // force push
	/git\s+push\s+.*-f(\s|$)/i,
	/git\s+reset\s+--hard/i,          // hard reset
	/git\s+clean\s+-[a-z]*f/i,        // force clean
	/:\s*>\s*\S+/,                     // : > file (truncate)
	/dd\s+if=/i,                       // dd input
	/chmod\s+-R\s+777/i,               // dangerous permissions
	/npm\s+run\s+.*prod/i,             // production scripts
	/\|\s*sudo/,                       // pipe to sudo
];

// ─── Risk Levels ──────────────────────────────────────────────────────────────

const RISK_LEVELS = {
	ReadOnly: { level: 'low', requiresApproval: false, timeout: 30_000 },
	Write: { level: 'medium', requiresApproval: false, timeout: 60_000 },
	Destructive: { level: 'high', requiresApproval: true, timeout: 30_000 },
	Network: { level: 'medium', requiresApproval: false, timeout: 120_000 },
	ProcessManagement: { level: 'medium', requiresApproval: false, timeout: 30_000 },
	PackageManagement: { level: 'medium', requiresApproval: false, timeout: 300_000 },
	SystemAdmin: { level: 'critical', requiresApproval: true, timeout: 60_000 },
	Unknown: { level: 'medium', requiresApproval: false, timeout: 60_000 },
};

// ─── Classifier ──────────────────────────────────────────────────────────────

/**
 * Classify a shell command by its intent and risk level.
 *
 * @param {string} command - the full shell command string
 * @returns {{
 *   intent: string,
 *   risk: 'low'|'medium'|'high'|'critical',
 *   requiresApproval: boolean,
 *   timeout: number,
 *   warnings: string[],
 *   dangerousPatterns: string[]
 * }}
 */
export function classifyCommand(command) {
	if (!command || typeof command !== 'string') {
		return buildResult('Unknown', []);
	}

	const cmd = command.trim();
	const warnings = [];
	const matched = [];

	// ── Check dangerous patterns first (highest priority) ──
	for (const pattern of DANGEROUS_PATTERNS) {
		if (pattern.test(cmd)) {
			matched.push(pattern.toString());
		}
	}
	if (matched.length > 0) {
		const result = buildResult('Destructive', warnings);
		result.dangerousPatterns = matched;
		result.warnings.push(`Dangerous pattern detected: ${matched[0]}`);
		return result;
	}

	// ── Extract base command (first word, strip flags) ──
	const tokens = cmd.split(/\s+/);
	const baseCmd = tokens[0].toLowerCase();
	const twoWordCmd = tokens.slice(0, 2).join(' ').toLowerCase();

	// ── Check 2-word commands first (more specific) ──
	if (matchesSet(twoWordCmd, DESTRUCTIVE_COMMANDS)) return buildResult('Destructive', warnings);
	if (matchesSet(twoWordCmd, READ_ONLY_COMMANDS)) return buildResult('ReadOnly', warnings);
	if (matchesSet(twoWordCmd, WRITE_COMMANDS)) return buildResult('Write', warnings);
	if (matchesSet(twoWordCmd, NETWORK_COMMANDS)) return buildResult('Network', warnings);

	// ── Check single-word base command ──
	if (matchesSet(baseCmd, SYSTEM_ADMIN_COMMANDS)) return buildResult('SystemAdmin', warnings);
	if (matchesSet(baseCmd, DESTRUCTIVE_COMMANDS)) {
		// Check if destructive flags present
		const hasDestructiveFlag = tokens.some(t => DESTRUCTIVE_FLAGS.has(t));
		if (hasDestructiveFlag) {
			warnings.push(`Destructive flag detected: ${tokens.filter(t => DESTRUCTIVE_FLAGS.has(t)).join(', ')}`);
		}
		return buildResult('Destructive', warnings);
	}
	if (matchesSet(baseCmd, PACKAGE_COMMANDS)) return buildResult('PackageManagement', warnings);
	if (matchesSet(baseCmd, PROCESS_COMMANDS)) return buildResult('ProcessManagement', warnings);
	if (matchesSet(baseCmd, NETWORK_COMMANDS)) return buildResult('Network', warnings);
	if (matchesSet(baseCmd, WRITE_COMMANDS)) return buildResult('Write', warnings);
	if (matchesSet(baseCmd, READ_ONLY_COMMANDS)) return buildResult('ReadOnly', warnings);

	// ── Check for sudo anywhere in command ──
	if (/\bsudo\b/.test(cmd)) {
		warnings.push('Command uses sudo — elevated privileges required.');
		return buildResult('SystemAdmin', warnings);
	}

	// ── Check for pipe chains involving dangerous commands ──
	if (cmd.includes('|')) {
		const pipeParts = cmd.split('|').map(p => p.trim().split(/\s+/)[0].toLowerCase());
		for (const part of pipeParts) {
			if (matchesSet(part, DESTRUCTIVE_COMMANDS) || matchesSet(part, SYSTEM_ADMIN_COMMANDS)) {
				warnings.push(`Pipe chain contains potentially dangerous command: ${part}`);
				return buildResult('Destructive', warnings);
			}
		}
	}

	return buildResult('Unknown', warnings);
}

/**
 * Quick check: is this command safe to run without approval?
 *
 * @param {string} command
 * @returns {boolean}
 */
export function isSafeCommand(command) {
	const { requiresApproval } = classifyCommand(command);
	return !requiresApproval;
}

/**
 * Get a human-readable description of the intent.
 *
 * @param {string} intent
 * @returns {string}
 */
export function describeIntent(intent) {
	const descriptions = {
		ReadOnly: 'Read-only operation — safe, no file modifications.',
		Write: 'File system write — creates or modifies files/directories.',
		Destructive: '⚠️ Destructive operation — data loss risk.',
		Network: 'Network operation — connects to external services.',
		ProcessManagement: 'Process management — kills or manages running processes.',
		PackageManagement: 'Package management — installs or modifies dependencies.',
		SystemAdmin: '⛔ System administration — elevated privileges required.',
		Unknown: 'Unknown command — intent cannot be determined.',
	};
	return descriptions[intent] || 'Unknown intent.';
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function matchesSet(cmd, set) {
	if (set.has(cmd)) return true;
	// Check if any set entry is a prefix of the command (for compound commands)
	for (const entry of set) {
		if (cmd.startsWith(entry + ' ') || cmd === entry) return true;
	}
	return false;
}

function buildResult(intent, warnings) {
	return {
		intent,
		...RISK_LEVELS[intent],
		warnings: [...warnings],
		dangerousPatterns: [],
	};
}

// ─── Default Export ───────────────────────────────────────────────────────────

export default { classifyCommand, isSafeCommand, describeIntent };
