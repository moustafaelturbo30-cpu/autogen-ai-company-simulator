// server/routes/terminal.routes.js
// ═══════════════════════════════════════════════════════════════════
// 🖥️ Terminal Execution API - For Self-Healing Loop
// ═══════════════════════════════════════════════════════════════════

import express from 'express';
import { exec, spawn } from 'child_process';
import path from 'path';

const router = express.Router();

// 🔒 Allowed commands whitelist (security)
const ALLOWED_COMMANDS = [
    'npm', 'node', 'npx', 'yarn', 'pnpm',
    'git', 'ls', 'dir', 'cat', 'type',
    'echo', 'pwd', 'cd', 'mkdir', 'touch',
    'cp', 'mv', 'rm', 'find', 'grep', 'head', 'tail', 'wc',
    'chmod', 'chown', 'ln', 'tar', 'unzip', 'zip',
    'python', 'python3', 'pip', 'pip3',
    'tsc', 'tsx', 'vite', 'webpack', 'eslint', 'prettier',
    'curl', 'wget'
];

// 🚫 Blocked patterns (security)
const BLOCKED_PATTERNS = [
    /rm\s+-rf/i, /del\s+\/[sfq]/i,
    /format/i, /mkfs/i, /dd\s+if/i,
    /shutdown/i, /reboot/i,
    /curl.*\|.*sh/i, /wget.*\|.*sh/i
];

/**
 * POST /api/terminal/execute
 * Execute a command and return output
 */
router.post('/execute', async (req, res) => {
    const { command, cwd } = req.body;

    if (!command || typeof command !== 'string') {
        return res.json({ success: false, error: 'Command is required' });
    }

    // Security check: whitelist
    const firstWord = command.trim().split(/\s+/)[0].toLowerCase();
    if (!ALLOWED_COMMANDS.includes(firstWord)) {
        return res.json({
            success: false,
            error: `Command '${firstWord}' is not allowed. Allowed: ${ALLOWED_COMMANDS.join(', ')}`
        });
    }

    // Security check: blocked patterns
    for (const pattern of BLOCKED_PATTERNS) {
        if (pattern.test(command)) {
            return res.json({
                success: false,
                error: 'Command contains blocked pattern for security reasons'
            });
        }
    }

    const workingDir = cwd || process.cwd();
    const timeout = 0; // disabled

    try {
        const result = await new Promise((resolve, reject) => {
            exec(command, {
                cwd: workingDir,
                timeout,
                maxBuffer: 1024 * 1024 * 5, // 5MB
                shell: process.platform === 'win32' ? 'powershell.exe' : '/bin/bash'
            }, (error, stdout, stderr) => {
                if (error) {
                    resolve({
                        success: false,
                        output: stdout || '',
                        error: stderr || error.message,
                        exitCode: error.code
                    });
                } else {
                    resolve({
                        success: true,
                        output: stdout,
                        error: stderr || null,
                        exitCode: 0
                    });
                }
            });
        });

        res.json(result);

    } catch (err) {
        res.json({
            success: false,
            output: '',
            error: err.message || 'Execution failed'
        });
    }
});

/**
 * GET /api/terminal/health
 * Health check
 */
router.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        allowedCommands: ALLOWED_COMMANDS,
        platform: process.platform
    });
});

export default router;
