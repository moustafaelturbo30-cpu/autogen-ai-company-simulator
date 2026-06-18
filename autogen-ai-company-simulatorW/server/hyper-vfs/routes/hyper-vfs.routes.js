// server/hyper-vfs/routes/hyper-vfs.routes.js
// ═══════════════════════════════════════════════════════════════════
// 🛣️ HYPER VFS API ROUTES
// ═══════════════════════════════════════════════════════════════════
// RESTful API for file operations

import express from 'express';
import hyperVFS from '../HyperVFS.js';

const router = express.Router();

// ═══════════════════════════════════════════════════════════════════
// 📂 FILE OPERATIONS
// ═══════════════════════════════════════════════════════════════════

/**
 * GET /api/hyper-vfs/:sessionId/tree
 * Get file tree for a session
 */
router.get('/:sessionId/tree', async (req, res) => {
    try {
        const { sessionId } = req.params;
        const result = await hyperVFS.getFileTree(sessionId);
        res.json(result);
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * GET /api/hyper-vfs/:sessionId/read
 * Read a file
 */
router.get('/:sessionId/read', async (req, res) => {
    try {
        const { sessionId } = req.params;
        const { filepath, agentId = 'user' } = req.query;

        if (!filepath) {
            return res.status(400).json({
                success: false,
                error: 'filepath is required'
            });
        }

        const result = await hyperVFS.readFile(sessionId, filepath, agentId);
        res.json(result);
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * POST /api/hyper-vfs/:sessionId/write
 * Write a file
 */
router.post('/:sessionId/write', async (req, res) => {
    try {
        const { sessionId } = req.params;
        const { filepath, content, agentId = 'user' } = req.body;

        if (!filepath || content === undefined) {
            return res.status(400).json({
                success: false,
                error: 'filepath and content are required'
            });
        }

        const result = await hyperVFS.writeFile(sessionId, filepath, content, agentId);
        res.json(result);
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * DELETE /api/hyper-vfs/:sessionId/delete
 * Delete a file
 */
router.delete('/:sessionId/delete', async (req, res) => {
    try {
        const { sessionId } = req.params;
        const { filepath, agentId = 'user' } = req.query;

        if (!filepath) {
            return res.status(400).json({
                success: false,
                error: 'filepath is required'
            });
        }

        const result = await hyperVFS.deleteFile(sessionId, filepath, agentId);
        res.json(result);
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * POST /api/hyper-vfs/:sessionId/move
 * Move/rename a file
 */
router.post('/:sessionId/move', async (req, res) => {
    try {
        const { sessionId } = req.params;
        const { sourcePath, destPath, agentId = 'user' } = req.body;

        if (!sourcePath || !destPath) {
            return res.status(400).json({
                success: false,
                error: 'sourcePath and destPath are required'
            });
        }

        const result = await hyperVFS.moveFile(sessionId, sourcePath, destPath, agentId);
        res.json(result);
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * POST /api/hyper-vfs/:sessionId/mkdir
 * Create directory
 */
router.post('/:sessionId/mkdir', async (req, res) => {
    try {
        const { sessionId } = req.params;
        const { dirpath, agentId = 'user' } = req.body;

        if (!dirpath) {
            return res.status(400).json({
                success: false,
                error: 'dirpath is required'
            });
        }

        const result = await hyperVFS.createDirectory(sessionId, dirpath, agentId);
        res.json(result);
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * GET /api/hyper-vfs/:sessionId/search
 * Search files
 */
router.get('/:sessionId/search', async (req, res) => {
    try {
        const { sessionId } = req.params;
        const { query, type = 'name', limit = 100 } = req.query;

        if (!query) {
            return res.status(400).json({
                success: false,
                error: 'query is required'
            });
        }

        const result = await hyperVFS.searchFiles(sessionId, query, {
            type,
            limit: parseInt(limit)
        });
        res.json(result);
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// ═══════════════════════════════════════════════════════════════════
// 📊 MONITORING & DEBUGGING
// ═══════════════════════════════════════════════════════════════════

/**
 * GET /api/hyper-vfs/locks
 * Get active locks
 */
router.get('/locks', (req, res) => {
    const locks = hyperVFS.getActiveLocks();
    res.json({
        success: true,
        locks,
        count: locks.length
    });
});

/**
 * GET /api/hyper-vfs/history/file
 * Get file history
 */
router.get('/history/file', (req, res) => {
    const { filepath, limit = 20 } = req.query;

    if (!filepath) {
        return res.status(400).json({
            success: false,
            error: 'filepath is required'
        });
    }

    const history = hyperVFS.getFileHistory(filepath, parseInt(limit));
    res.json({
        success: true,
        history
    });
});

/**
 * GET /api/hyper-vfs/history/agent
 * Get agent activity
 */
router.get('/history/agent', (req, res) => {
    const { agentId, limit = 20 } = req.query;

    if (!agentId) {
        return res.status(400).json({
            success: false,
            error: 'agentId is required'
        });
    }

    const activity = hyperVFS.getAgentActivity(agentId, parseInt(limit));
    res.json({
        success: true,
        activity
    });
});

/**
 * GET /api/hyper-vfs/:sessionId/zip
 * Download workspace as ZIP
 */
router.get('/:sessionId/zip', async (req, res) => {
    try {
        const { sessionId } = req.params;
        // In a real app, sessionId would map to a specific dir. 
        // Here we default to the root workspace or a subfolder.
        // For safety, let's zip the 'projects' folder if it exists, or the current directory excluding node_modules

        const sourceDir = process.cwd(); // Or specific session dir
        const zipName = `workspace_${sessionId}_${Date.now()}.zip`;

        res.attachment(zipName);

        const archive = archiver('zip', {
            zlib: { level: 9 } // Sets the compression level.
        });

        archive.on('warning', function (err) {
            if (err.code === 'ENOENT') {
                console.warn(err);
            } else {
                throw err;
            }
        });

        archive.on('error', function (err) {
            throw err;
        });

        archive.pipe(res);

        // Append files from sourceDir, ignoring heavy folders
        archive.glob('**/*', {
            cwd: sourceDir,
            ignore: ['node_modules/**', '.git/**', '.gemini/**']
        });

        await archive.finalize();

    } catch (error) {
        if (!res.headersSent) {
            res.status(500).json({
                success: false,
                error: error.message
            });
        } else {
            console.error('ZIP Error:', error);
        }
    }
});

/**
 * POST /api/hyper-vfs/:sessionId/audit
 * Smart Static Analysis for AI Review
 */
router.post('/:sessionId/audit', async (req, res) => {
    try {
        const { sessionId } = req.params;
        const { filepath, content } = req.body;

        if (!content) {
            return res.status(400).json({ error: 'Content required' });
        }

        const issues = [];
        const lines = content.split('\n');

        // 1. Check for console.logs
        const consoleLogs = lines.filter(l => l.includes('console.log'));
        if (consoleLogs.length > 0) {
            issues.push({
                type: 'warning',
                line: lines.findIndex(l => l.includes('console.log')) + 1,
                message: `Found ${consoleLogs.length} console.log statements. Remove in production.`
            });
        }

        // 2. Check for TODOs/FIXMEs
        lines.forEach((line, idx) => {
            if (line.includes('TODO:') || line.includes('FIXME:')) {
                issues.push({
                    type: 'info',
                    line: idx + 1,
                    message: `Pending Task: ${line.trim()}`
                });
            }
        });

        // 3. Security Checks (Basic)
        if (content.includes('eval(')) {
            issues.push({ type: 'error', line: 0, message: 'DANGEROUS: Avoid using eval()!' });
        }

        // 4. Complexity Check (Long lines)
        const longLines = lines.filter(l => l.length > 120);
        if (longLines.length > 3) {
            issues.push({ type: 'style', line: 0, message: 'Several lines are too long (>120 chars). Consider refactoring.' });
        }

        // Simulate AI "Thinking" delay for UX
        const processingTime = Math.min(content.length / 5, 2000);
        setTimeout(() => {
            res.json({
                success: true,
                issues,
                score: Math.max(10, 100 - (issues.length * 10)),
                summary: issues.length === 0 ? "Excellent code! No obvious issues found." : `Found ${issues.length} potential improvements.`
            });
        }, processingTime);

    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

export default router;
