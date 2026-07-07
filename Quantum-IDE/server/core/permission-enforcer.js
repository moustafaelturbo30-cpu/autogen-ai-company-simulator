// server/core/permission-enforcer.js
// ═══════════════════════════════════════════════════════════════════
// 🔒 PERMISSION ENFORCER — Claude Code-grade tiered security
// Classifies every tool call by danger level and gates execution.
// Session-scoped grants remember user decisions for the whole session.
// ═══════════════════════════════════════════════════════════════════

import path from 'path';
import { log } from '../utils/logging.js';

// ═══════════════════════════════════════════════════════════════════
// Danger Classification
// ═══════════════════════════════════════════════════════════════════

/**
 * SAFE   — Read-only, no side effects. Always allowed.
 * MEDIUM — Writes or executes, but scoped to the project. Ask once per session.
 * HIGH   — Destructive or network-wide. Ask every time.
 */
export const DANGER = {
	SAFE:   'safe',
	MEDIUM: 'medium',
	HIGH:   'high',
};

// Tool-level danger classification
const TOOL_DANGER = {
	// ── SAFE: Read only ──────────────────────────────────────────
	read_file:             DANGER.SAFE,
	view_file:             DANGER.SAFE,
	list_dir:              DANGER.SAFE,
	grep_search:           DANGER.SAFE,
	codebase_search:       DANGER.SAFE,
	find_by_name:          DANGER.SAFE,
	file_diff:             DANGER.SAFE,
	view_file_outline:     DANGER.SAFE,
	web_search:            DANGER.SAFE,
	read_url:              DANGER.SAFE,
	todo_tool:             DANGER.SAFE,
	plan_document:         DANGER.SAFE,
	git_status:            DANGER.SAFE,
	git_log:               DANGER.SAFE,
	git_diff:              DANGER.SAFE,

	// ── MEDIUM: Writes to project files ──────────────────────────
	write_to_file:             DANGER.MEDIUM,
	write_file:                DANGER.MEDIUM,
	replace_file_content:      DANGER.MEDIUM,
	edit_file:                 DANGER.MEDIUM,
	multi_edit:                DANGER.MEDIUM,
	multi_replace_file_content:DANGER.MEDIUM,
	create_directory:          DANGER.MEDIUM,
	git_add:                   DANGER.MEDIUM,
	git_commit:                DANGER.MEDIUM,

	// ── HIGH: Destructive or wide-impact ─────────────────────────
	bash:                  DANGER.HIGH,
	run_command:           DANGER.HIGH,
	delete_file:           DANGER.HIGH,
	move_file:             DANGER.HIGH,
	git_push:              DANGER.HIGH,
	git_reset:             DANGER.HIGH,
	git_rebase:            DANGER.HIGH,
	npm_install:           DANGER.HIGH,
};

// Sensitive paths that always require explicit confirmation (HIGH regardless of tool)
const SENSITIVE_PATH_PATTERNS = [
	/\.env$/i,
	/\.env\./i,
	/package\.json$/i,
	/package-lock\.json$/i,
	/yarn\.lock$/i,
	/\.git\//i,
	/product\.json$/i,
	/tsconfig\.json$/i,
	/vite\.config\./i,
	/webpack\.config\./i,
	/dockerfile$/i,
	/docker-compose/i,
	/secrets?\./i,
	/credentials?\./i,
	/private.*key/i,
];

// Dangerous shell patterns that should always be blocked/warned
const DANGEROUS_SHELL_PATTERNS = [
	/rm\s+-rf\s+\//i,            // rm -rf /
	/rm\s+-rf\s+~\//i,           // rm -rf ~/
	/dd\s+if=/i,                  // dd if= (disk write)
	/mkfs/i,                      // format disk
	/>\s*\/dev\//i,               // redirect to device
	/curl.*\|\s*(?:bash|sh)/i,   // curl | bash (script injection)
	/wget.*\|\s*(?:bash|sh)/i,   // wget | bash
	/eval\s*\(/i,                 // eval() injection
	/chmod\s+[0-7]*7[0-7]*\s+\//, // chmod 777 /
];

// ═══════════════════════════════════════════════════════════════════
// Session Grant Store
// ═══════════════════════════════════════════════════════════════════

// Map<sessionId, Set<grantKey>>
// grantKey = `${toolName}` or `${toolName}:${category}`
const _sessionGrants = new Map();

function _getGrants(sessionId) {
	if (!_sessionGrants.has(sessionId)) {
		_sessionGrants.set(sessionId, new Set());
	}
	return _sessionGrants.get(sessionId);
}

/**
 * Record that the user has granted permission for this tool in this session.
 * @param {string} sessionId
 * @param {string} toolName
 */
export function grantPermission(sessionId, toolName) {
	_getGrants(sessionId).add(toolName);
	log(`[PermissionEnforcer] ✅ Granted: ${toolName} for session ${sessionId}`);
}

/**
 * Clear all grants for a session (call at session end).
 * @param {string} sessionId
 */
export function clearSession(sessionId) {
	_sessionGrants.delete(sessionId);
}

// ═══════════════════════════════════════════════════════════════════
// Path Sensitivity Check
// ═══════════════════════════════════════════════════════════════════

function isSensitivePath(filePath) {
	if (!filePath) return false;
	const normalized = filePath.replace(/\\/g, '/');
	return SENSITIVE_PATH_PATTERNS.some(pat => pat.test(normalized));
}

function extractFilePath(toolName, args) {
	if (!args || typeof args !== 'object') return null;
	return (
		args.TargetFile     ||
		args.AbsolutePath   ||
		args.path           ||
		args.filePath       ||
		args.file           ||
		null
	);
}

function extractCommand(toolName, args) {
	if (!args || typeof args !== 'object') return null;
	return args.command || args.CommandLine || args.cmd || null;
}

// ═══════════════════════════════════════════════════════════════════
// Main Check Function
// ═══════════════════════════════════════════════════════════════════

/**
 * Check if a tool call is allowed to proceed.
 *
 * @param {object} params
 * @param {string} params.sessionId
 * @param {string} params.toolName
 * @param {object} params.args         Tool arguments
 * @param {boolean} params.allowAll    If true, skip checks (e.g. system-initiated)
 * @returns {{
 *   allowed:    boolean,
 *   level:      'safe'|'medium'|'high'|'blocked',
 *   reason:     string|null,
 *   requiresAck: boolean,    // true = must show UI confirmation before executing
 *   message:    string|null  // human-readable message for the UI
 * }}
 */
export function checkPermission({ sessionId, toolName, args, allowAll = false }) {
	// ── Fast path: bypass for trusted caller ──────────────────────
	if (allowAll) return { allowed: true, level: DANGER.SAFE, reason: null, requiresAck: false, message: null };

	const danger = TOOL_DANGER[toolName] || DANGER.MEDIUM;
	const filePath = extractFilePath(toolName, args);
	const command = extractCommand(toolName, args);

	// ── 1. Detect dangerous shell commands — always warn ─────────
	if (command && DANGEROUS_SHELL_PATTERNS.some(p => p.test(command))) {
		log(`[PermissionEnforcer] 🚨 BLOCKED dangerous command: ${command.slice(0, 80)}`);
		return {
			allowed:     false,
			level:       'blocked',
			reason:      'dangerous_command',
			requiresAck: false,
			message:     `🚨 Blocked: this command matches a dangerous pattern and cannot be executed automatically.\n\nCommand: \`${command.slice(0, 120)}\`\n\nRun it manually if you're sure it's safe.`,
		};
	}

	// ── 2. Sensitive path — always require explicit grant ─────────
	if (filePath && isSensitivePath(filePath)) {
		const grants = _getGrants(sessionId);
		const key = `sensitive:${filePath}`;
		if (!grants.has(key)) {
			log(`[PermissionEnforcer] ⚠️ Sensitive path requires confirmation: ${filePath}`);
			return {
				allowed:     false,
				level:       DANGER.HIGH,
				reason:      'sensitive_path',
				requiresAck: true,
				message:     `⚠️ The agent wants to modify a sensitive file:\n\n📄 \`${path.basename(filePath)}\`\n\nThis file is critical to your project. Allow this change?`,
				grantKey:    key,
			};
		}
	}

	// ── 3. SAFE tools — always allowed ───────────────────────────
	if (danger === DANGER.SAFE) {
		return { allowed: true, level: DANGER.SAFE, reason: null, requiresAck: false, message: null };
	}

	// ── 4. MEDIUM tools — allowed once session grant is given ─────
	if (danger === DANGER.MEDIUM) {
		const grants = _getGrants(sessionId);
		if (grants.has(toolName) || grants.has('medium:all')) {
			return { allowed: true, level: DANGER.MEDIUM, reason: null, requiresAck: false, message: null };
		}
		// First time for this session — require acknowledgement
		return {
			allowed:     false,
			level:       DANGER.MEDIUM,
			reason:      'first_write',
			requiresAck: true,
			message:     `The agent wants to write/modify files.\n\nTool: \`${toolName}\`${filePath ? `\nTarget: \`${path.basename(filePath)}\`` : ''}\n\nAllow file writes for this session?`,
			grantKey:    'medium:all',
		};
	}

	// ── 5. HIGH tools — always require explicit per-call grant ────
	const grants = _getGrants(sessionId);
	const highKey = `high:${toolName}:${(command || filePath || '').slice(0, 60)}`;
	if (grants.has(highKey)) {
		return { allowed: true, level: DANGER.HIGH, reason: null, requiresAck: false, message: null };
	}

	let message = `⚠️ High-risk operation requested:\n\nTool: \`${toolName}\``;
	if (command) message += `\nCommand: \`${command.slice(0, 120)}\``;
	if (filePath) message += `\nFile: \`${path.basename(filePath)}\``;
	message += '\n\nAllow this specific operation?';

	return {
		allowed:     false,
		level:       DANGER.HIGH,
		reason:      'high_risk',
		requiresAck: true,
		message,
		grantKey:    highKey,
	};
}

/**
 * Quick utility: classify a tool name's danger level.
 * @param {string} toolName
 * @returns {'safe'|'medium'|'high'}
 */
export function getDangerLevel(toolName) {
	return TOOL_DANGER[toolName] || DANGER.MEDIUM;
}

export default { checkPermission, grantPermission, clearSession, getDangerLevel, DANGER };
