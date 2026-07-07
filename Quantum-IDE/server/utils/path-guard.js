// server/utils/path-guard.js
// ═══════════════════════════════════════════════════════════════════
// 🛡️ SEC-2: Path Traversal Guard
// Prevents ../../../etc/passwd style attacks across all file routes.
// ═══════════════════════════════════════════════════════════════════

import path from 'path';

/**
 * Resolves `userPath` relative to `workspaceRoot` and throws if the
 * result escapes the workspace boundary.
 *
 * @param {string} userPath     - Path from user input (request body / query)
 * @param {string} workspaceRoot - The trusted workspace root directory
 * @returns {string}             - Absolute, canonicalised, safe path
 * @throws {Error}               - If path escapes workspace (do NOT expose to client as-is)
 */
export function assertWithinWorkspace(userPath, workspaceRoot) {
    if (typeof userPath !== 'string' || !userPath.trim()) {
        throw new Error('Path is required');
    }

    const resolvedRoot = path.resolve(workspaceRoot);
    const resolvedPath = path.resolve(workspaceRoot, userPath);

    // Must start with root + separator so '/workspace-root2' can't fool the check
    if (!resolvedPath.startsWith(resolvedRoot + path.sep) && resolvedPath !== resolvedRoot) {
        throw new Error(`[PathGuard] ⛔ Traversal blocked: "${userPath}"`);
    }

    return resolvedPath;
}

/**
 * Express middleware factory — returns 400 if path escapes workspace.
 * Usage: router.use(pathGuardMiddleware(workspaceRoot))
 *
 * @param {string} workspaceRoot
 * @param {string} [pathField='path'] - req.body field to check
 */
export function pathGuardMiddleware(workspaceRoot, pathField = 'path') {
    return (req, res, next) => {
        const rawPath = req.body?.[pathField] ?? req.query?.[pathField];
        if (!rawPath) return next(); // No path field — skip (let the route handle it)
        try {
            req._safePath = assertWithinWorkspace(rawPath, workspaceRoot);
            next();
        } catch {
            res.status(400).json({ error: 'Invalid path' });
        }
    };
}
