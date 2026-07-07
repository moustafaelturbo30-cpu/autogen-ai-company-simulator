// server/tools/utils/WorkspaceBoundary.js
// ═══════════════════════════════════════════════════════════════════
// 🔒 WORKSPACE BOUNDARY VALIDATOR
// Prevents path traversal attacks, symlink escapes, and out-of-scope
// file operations. Used by ALL file tools before any read/write/delete.
//
// Inspired by Claude Code's WorkspacePathScope — ported to JS and
// enhanced with Windows path support and glob expansion safety.
// ═══════════════════════════════════════════════════════════════════

import path from 'path';
import fs from 'fs';

// ─── Constants ───────────────────────────────────────────────────────────────

// Directories that are NEVER accessible, even inside workspace
const ALWAYS_BLOCKED_DIRS = new Set([
	'node_modules',
	'.git',
]);

// Files that require explicit confirmation before write/delete
const SENSITIVE_FILES = new Set([
	'package.json',
	'package-lock.json',
	'.env',
	'.env.local',
	'.env.production',
	'.gitignore',
	'Dockerfile',
	'docker-compose.yml',
	'tsconfig.json',
	'webpack.config.js',
	'vite.config.js',
	'next.config.js',
]);

// ─── Result Shape ─────────────────────────────────────────────────────────────

/**
 * @typedef {Object} BoundaryDecision
 * @property {boolean} allowed
 * @property {string}  reason
 * @property {string}  resolvedPath  - canonical absolute path (if allowed)
 * @property {string}  [warning]     - non-blocking advisory (sensitive file)
 */

// ─── Core Validation ──────────────────────────────────────────────────────────

/**
 * Validate that `filePath` resolves inside `workspaceRoot`.
 * Blocks: traversal (../), symlink escapes, absolute paths outside workspace.
 *
 * @param {string} filePath       - relative or absolute path to validate
 * @param {string} workspaceRoot  - canonical workspace root directory
 * @returns {BoundaryDecision}
 */
export function validatePath(filePath, workspaceRoot) {
	if (!filePath || typeof filePath !== 'string') {
		return deny('File path must be a non-empty string.');
	}
	if (!workspaceRoot || typeof workspaceRoot !== 'string') {
		return deny('Workspace root is not configured.');
	}

	// Normalize workspace root to absolute
	const root = path.resolve(workspaceRoot);

	// Resolve the candidate path
	// If absolute: use directly. If relative: resolve from workspace root.
	let candidate;
	try {
		candidate = path.isAbsolute(filePath)
			? path.resolve(filePath)
			: path.resolve(root, filePath);
	} catch {
		return deny(`Cannot resolve path: ${filePath}`);
	}

	// Check workspace boundary
	const relative = path.relative(root, candidate);
	if (relative.startsWith('..') || path.isAbsolute(relative)) {
		return deny(
			`Path escapes the workspace boundary.\n` +
			`  Requested: ${filePath}\n` +
			`  Resolved:  ${candidate}\n` +
			`  Workspace: ${root}\n` +
			`  Tip: Use a path relative to the project root.`
		);
	}

	// Check for symlink escape (if path exists)
	try {
		const real = fs.realpathSync(candidate);
		const realRoot = fs.realpathSync(root);
		if (!real.startsWith(realRoot + path.sep) && real !== realRoot) {
			return deny(
				`Symlink resolves outside workspace boundary.\n` +
				`  Symlink target: ${real}\n` +
				`  Workspace:      ${realRoot}`
			);
		}
	} catch {
		// Path doesn't exist yet — that's ok for write operations.
		// The directory it's in must still be in scope.
		const parentDir = path.dirname(candidate);
		try {
			const realParent = fs.realpathSync(parentDir);
			const realRoot = fs.realpathSync(root);
			if (!realParent.startsWith(realRoot + path.sep) && realParent !== realRoot) {
				return deny(
					`Parent directory resolves outside workspace boundary.\n` +
					`  Parent: ${realParent}\n` +
					`  Workspace: ${realRoot}`
				);
			}
		} catch {
			// Parent doesn't exist either — fine, will fail at write time
		}
	}

	// Check always-blocked directories
	const parts = relative.split(path.sep);
	for (const blockedDir of ALWAYS_BLOCKED_DIRS) {
		if (parts.includes(blockedDir)) {
			return deny(
				`Access to '${blockedDir}/' is not allowed.\n` +
				`  Path: ${candidate}`
			);
		}
	}

	// Build result — allowed
	const result = allow(candidate);

	// Check for sensitive files (warning, not block)
	const basename = path.basename(candidate);
	if (SENSITIVE_FILES.has(basename)) {
		result.warning = `'${basename}' is a sensitive project file. Proceed with caution.`;
	}

	return result;
}

/**
 * Validate multiple paths at once. Returns the first denial, or allowed if all pass.
 *
 * @param {string[]} filePaths
 * @param {string}   workspaceRoot
 * @returns {BoundaryDecision}
 */
export function validatePaths(filePaths, workspaceRoot) {
	for (const fp of filePaths) {
		const decision = validatePath(fp, workspaceRoot);
		if (!decision.allowed) return decision;
	}
	return allow(filePaths[filePaths.length - 1]);
}

/**
 * Quick boolean check — use when you don't need the full decision object.
 *
 * @param {string} filePath
 * @param {string} workspaceRoot
 * @returns {boolean}
 */
export function isInWorkspace(filePath, workspaceRoot) {
	return validatePath(filePath, workspaceRoot).allowed;
}

/**
 * Check if a file is sensitive (should warn before write/delete).
 *
 * @param {string} filePath
 * @returns {boolean}
 */
export function isSensitiveFile(filePath) {
	return SENSITIVE_FILES.has(path.basename(filePath));
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function allow(resolvedPath) {
	return { allowed: true, reason: 'Path is inside workspace boundary.', resolvedPath };
}

function deny(reason) {
	return { allowed: false, reason, resolvedPath: '' };
}

// ─── Default Export ───────────────────────────────────────────────────────────

export default { validatePath, validatePaths, isInWorkspace, isSensitiveFile };
