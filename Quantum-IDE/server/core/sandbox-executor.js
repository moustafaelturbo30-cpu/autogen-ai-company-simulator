// server/core/sandbox-executor.js
// ═══════════════════════════════════════════════════════════════════
// 🛡️ SANDBOX EXECUTOR — Safe command execution layer
// Wraps shell commands with resource limits, network isolation
// options, and path confinement. Claude Code-grade safety.
//
// Three protection modes:
//   STRICT  — No network, confined to workspacePath only
//   NORMAL  — Confined to workspacePath, network allowed
//   UNSAFE  — No restrictions (user explicitly approved)
// ═══════════════════════════════════════════════════════════════════

import { spawn } from 'child_process';
import path from 'path';
import { log } from '../utils/logging.js';

// ═══════════════════════════════════════════════════════════════════
// Configuration
// ═══════════════════════════════════════════════════════════════════

export const SANDBOX_MODE = {
	STRICT: 'strict',   // No network, workspace-only paths
	NORMAL: 'normal',   // Workspace-only paths, network allowed
	UNSAFE: 'unsafe',   // No restrictions (user explicitly granted)
};

// Time limits
const DEFAULT_TIMEOUT_MS = 60_000;   // 1 minute
const STRICT_TIMEOUT_MS  = 30_000;   // 30s for sandboxed commands
const MAX_TIMEOUT_MS     = 600_000;  // 10 minutes hard limit

// Output limits
const MAX_OUTPUT_BYTES = 2 * 1024 * 1024;  // 2 MB

// Commands that are always blocked regardless of mode
const ALWAYS_BLOCKED = [
	/rm\s+-rf\s+\//,
	/rm\s+-rf\s+~\//,
	/mkfs/i,
	/dd\s+if=/i,
	/>\s*\/dev\/(sda|hda|nvme)/i,
	/curl.*\|\s*(bash|sh)/i,
	/wget.*\|\s*(bash|sh)/i,
	/:(){ :|:& };:/,   // Fork bomb
	/python.*-c.*exec/i,
];

// Commands that indicate network usage (blocked in STRICT mode)
const NETWORK_PATTERNS = [
	/\b(curl|wget|nc|netcat|ncat|ssh|scp|sftp|rsync)\b/i,
	/\bnpm\s+(install|i|ci|update|upgrade)\b/i,
	/\bpip\s+(install|download)\b/i,
	/\byarn\s+(add|install|upgrade)\b/i,
	/\bfetch\s+http/i,
	/\bapt(-get)?\s+install\b/i,
	/\bapk\s+add\b/i,
];

// ═══════════════════════════════════════════════════════════════════
// Safety Checker
// ═══════════════════════════════════════════════════════════════════

/**
 * Check if a command is safe to run in the given mode.
 * @param {string} command
 * @param {string} mode
 * @param {string} workspacePath
 * @returns {{ safe: boolean, reason: string|null, severity: 'block'|'warn'|'ok' }}
 */
export function checkCommandSafety(command, mode = SANDBOX_MODE.NORMAL, workspacePath = null) {
	// 1. Always-blocked patterns
	for (const pat of ALWAYS_BLOCKED) {
		if (pat.test(command)) {
			return {
				safe:     false,
				reason:   `Command matches a permanently blocked dangerous pattern: \`${pat.toString()}\``,
				severity: 'block',
			};
		}
	}

	// 2. STRICT mode: no network
	if (mode === SANDBOX_MODE.STRICT) {
		for (const pat of NETWORK_PATTERNS) {
			if (pat.test(command)) {
				return {
					safe:     false,
					reason:   `Network commands are blocked in strict sandbox mode. Command: \`${command.slice(0, 60)}\``,
					severity: 'block',
				};
			}
		}
	}

	// 3. Path confinement check (STRICT + NORMAL)
	if (mode !== SANDBOX_MODE.UNSAFE && workspacePath) {
		const absolutePathTokens = command.match(/(?:^|\s)(\/(?!\/)[^\s;|&>]+)/g) || [];
		const escapedRoot = workspacePath.replace(/\//g, '\\/');

		for (const token of absolutePathTokens) {
			const p = token.trim();
			if (!p.startsWith(workspacePath) && !p.startsWith('/tmp') && !p.startsWith('/usr')) {
				return {
					safe:     false,
					reason:   `Command references a path outside the workspace: \`${p}\`. Run with UNSAFE mode if intentional.`,
					severity: 'warn',
				};
			}
		}
	}

	return { safe: true, reason: null, severity: 'ok' };
}

// ═══════════════════════════════════════════════════════════════════
// Core Executor
// ═══════════════════════════════════════════════════════════════════

/**
 * Execute a shell command with sandbox protections.
 *
 * @param {object} opts
 * @param {string}  opts.command         - Shell command string
 * @param {string}  opts.workspacePath   - Working directory (also path jail)
 * @param {string}  [opts.mode]          - SANDBOX_MODE (default: NORMAL)
 * @param {number}  [opts.timeoutMs]     - Custom timeout
 * @param {object}  [opts.env]           - Extra env vars
 * @param {boolean} [opts.skipSafetyCheck] - Skip safety check (emergency override)
 *
 * @returns {Promise<{
 *   success: boolean,
 *   stdout: string,
 *   stderr: string,
 *   exitCode: number|null,
 *   timedOut: boolean,
 *   blocked: boolean,
 *   blockReason: string|null,
 *   durationMs: number,
 * }>}
 */
export async function sandboxExec(opts) {
	const {
		command,
		workspacePath = process.cwd(),
		mode          = SANDBOX_MODE.NORMAL,
		timeoutMs     = mode === SANDBOX_MODE.STRICT ? STRICT_TIMEOUT_MS : DEFAULT_TIMEOUT_MS,
		env           = {},
		skipSafetyCheck = false,
	} = opts;

	const clampedTimeout = Math.min(timeoutMs, MAX_TIMEOUT_MS);
	const startTime = Date.now();

	// ── Safety check ─────────────────────────────────────────────────
	if (!skipSafetyCheck) {
		const check = checkCommandSafety(command, mode, workspacePath);
		if (!check.safe) {
			log(`[SandboxExec] 🚫 Blocked (${check.severity}): ${check.reason}`);
			return {
				success:     false,
				stdout:      '',
				stderr:      check.reason || 'Command blocked by sandbox',
				exitCode:    null,
				timedOut:    false,
				blocked:     true,
				blockReason: check.reason,
				durationMs:  0,
			};
		}
	}

	// ── Build environment ─────────────────────────────────────────────
	// 🔧 Inject safe, non-interactive defaults to prevent commands (git, npm, apt)
	// from waiting for user paging or prompt input and hanging.
	const execEnv = {
		...process.env,
		PAGER: 'cat',
		TERM: 'dumb',
		CI: 'true',
		DEBIAN_FRONTEND: 'noninteractive',
		...env
	};

	// In STRICT mode: remove network-related env vars
	if (mode === SANDBOX_MODE.STRICT) {
		delete execEnv.http_proxy;
		delete execEnv.https_proxy;
		delete execEnv.HTTP_PROXY;
		delete execEnv.HTTPS_PROXY;
		delete execEnv.ALL_PROXY;
	}

	// ── Spawn command ─────────────────────────────────────────────────
	return new Promise((resolve) => {
		const child = spawn('bash', ['-c', command], {
			cwd:   workspacePath,
			env:   execEnv,
			stdio: 'pipe',
		});

		let stdout = '';
		let stderr = '';
		let timedOut = false;

		const timer = setTimeout(() => {
			timedOut = true;
			try { child.kill('SIGKILL'); } catch { /* ok */ }
		}, clampedTimeout);

		child.stdout?.on('data', (d) => {
			stdout += d.toString();
			if (stdout.length > MAX_OUTPUT_BYTES) {
				stdout = stdout.slice(0, MAX_OUTPUT_BYTES) + '\n...(output truncated at 2MB)';
				child.stdout.pause();
			}
		});

		child.stderr?.on('data', (d) => {
			stderr += d.toString();
			if (stderr.length > MAX_OUTPUT_BYTES / 4) {
				stderr = stderr.slice(0, MAX_OUTPUT_BYTES / 4) + '\n...(stderr truncated)';
			}
		});

		child.on('close', (exitCode) => {
			clearTimeout(timer);
			const durationMs = Date.now() - startTime;

			log(`[SandboxExec] ${timedOut ? '⏱️ TIMEOUT' : exitCode === 0 ? '✅' : '❌'} exit=${exitCode} | ${durationMs}ms | mode=${mode}`);

			resolve({
				success:     !timedOut && exitCode === 0,
				stdout:      stdout.trim(),
				stderr:      stderr.trim(),
				exitCode,
				timedOut,
				blocked:     false,
				blockReason: null,
				durationMs,
			});
		});

		child.on('error', (err) => {
			clearTimeout(timer);
			resolve({
				success:     false,
				stdout:      '',
				stderr:      err.message,
				exitCode:    null,
				timedOut:    false,
				blocked:     false,
				blockReason: null,
				durationMs:  Date.now() - startTime,
			});
		});
	});
}

/**
 * Format sandbox result for the LLM (compact string output).
 * @param {object} result - Output of sandboxExec()
 * @returns {string}
 */
export function formatExecResult(result) {
	if (result.blocked) {
		return `🚫 Command blocked by sandbox:\n${result.blockReason}`;
	}
	if (result.timedOut) {
		return `⏱️ Command timed out after ${result.durationMs}ms.\nPartial stdout:\n${result.stdout.slice(0, 1000)}`;
	}

	const parts = [];
	if (result.stdout) parts.push(result.stdout);
	if (result.stderr) parts.push(`[stderr]: ${result.stderr}`);
	if (result.exitCode !== 0) parts.push(`[exit code: ${result.exitCode}]`);

	return parts.join('\n') || '(no output)';
}

export default { sandboxExec, checkCommandSafety, formatExecResult, SANDBOX_MODE };
