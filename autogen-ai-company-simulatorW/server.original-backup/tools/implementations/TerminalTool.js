// server/tools/implementations/TerminalTool.js
// ═══════════════════════════════════════════════════════════════════
// 💻 TERMINAL TOOL — Execute shell commands in the workspace
// Supports synchronous execution, background/async processes,
// and user-approval flow for unsafe or destructive commands.
// ═══════════════════════════════════════════════════════════════════

import { BaseTool } from '../BaseTool.js';
import { executeOrApproveCommand } from '../../routes/stream-tools.js';
import { processManager } from '../ProcessManager.js';

// ─── Constants ───────────────────────────────────────────────────────────────

const MAX_COMMAND_LENGTH = 8_000;
const ASYNC_BOOT_WAIT_MS = 1_000;   // time to detect immediate failures
const ASYNC_INITIAL_CHARS = 500;     // chars of early output to preview

// ─── Tool Definition ─────────────────────────────────────────────────────────

export class TerminalTool extends BaseTool {
    constructor() {
        super({
            name: 'run_command',

            description: [
                'Execute a bash shell command inside the project workspace.',
                '',
                'Two execution modes:',
                '  • Synchronous (default) — waits for the command to finish and',
                '    returns the full output and exit code.',
                '  • Background / Async (RunAsync: true) — starts the command',
                '    immediately and returns a commandId. Use command_status to',
                '    stream output or detect completion later.',
                '',
                'Unsafe, destructive, or administrative commands (e.g. rm -rf,',
                'sudo, chmod 777) are routed through a user-approval flow before',
                'execution.',
                '',
                'Prefer specialised tools over shell commands where possible:',
                '  • Reading files   → view_file',
                '  • Listing dirs    → list_dir',
                '  • Text search     → grep_search',
                '  • Git operations  → git',
            ].join('\n'),

            category: 'terminal',

            whenToUse: [
                'Running build / test / lint / install scripts (npm, yarn, pip …).',
                'Starting persistent background servers with RunAsync: true.',
                'Any shell task not covered by a specialised tool.',
            ].join('\n'),

            whenNotToUse: [
                'Reading file contents        → use view_file instead.',
                'Listing directory contents   → use list_dir instead.',
                'Searching text in files      → use grep_search instead.',
                'Git operations               → use the git tool instead.',
            ].join('\n'),

            mutatesWorkspace: true,
            requiresApproval: 'Unsafe, destructive, or administrative commands require user approval before execution.',

            parameters: {
                type: 'object',
                required: ['command'],
                properties: {
                    command: {
                        type: 'string',
                        description:
                            'The full shell command to execute (e.g. "npm run build", ' +
                            '"python3 -m pytest tests/", "ls -la src/"). ' +
                            `Maximum length: ${MAX_COMMAND_LENGTH} characters.`,
                    },
                    RunAsync: {
                        type: 'boolean',
                        description:
                            'When true, the command is launched in the background and a ' +
                            'commandId is returned immediately. Poll with command_status ' +
                            'to track progress or retrieve output. ' +
                            'Ideal for long-running processes such as dev servers or watchers.',
                    },
                },
            },

            examples: [
                '// Install a package (synchronous)\n' +
                '<tool_call name="run_command"> { "command": "npm install express" } </tool_call>',

                '// Start a dev server in the background\n' +
                '<tool_call name="run_command"> { "command": "npm run dev", "RunAsync": true } </tool_call>',

                '// Run a test suite\n' +
                '<tool_call name="run_command"> { "command": "npm test" } </tool_call>',

                '// Execute a Python script\n' +
                '<tool_call name="run_command"> { "command": "python3 scripts/seed.py" } </tool_call>',
            ],
        });
    }

    // ─── Execute ─────────────────────────────────────────────────────────────

    async execute(params, context) {

        // ── Input validation ────────────────────────────────────────────────

        const command = (params.command ?? '').trim();

        if (!command) {
            return this._error("Missing required parameter 'command'.");
        }

        if (command.length > MAX_COMMAND_LENGTH) {
            return this._error(
                `Command exceeds the ${MAX_COMMAND_LENGTH}-character limit ` +
                `(got ${command.length} chars). Split it into smaller steps.`
            );
        }

        // ── Route to correct execution mode ─────────────────────────────────

        return params.RunAsync
            ? this._runBackground(command, context)
            : this._runSync(command, context);
    }

    // ─── Background / Async execution ────────────────────────────────────────

    async _runBackground(command, context) {
        const cwd = context.workspacePath || process.cwd();

        // Start the background process
        let pid, id;
        try {
            ({ id, pid } = processManager.startProcess(command, cwd));
        } catch (err) {
            return this._error(`Failed to start background process: ${err.message}`);
        }

        // Brief pause to catch commands that fail immediately (bad binary, syntax error …)
        await new Promise(resolve => setTimeout(resolve, ASYNC_BOOT_WAIT_MS));

        const status = processManager.getStatus(id, ASYNC_INITIAL_CHARS * 10);

        // Notify the UI
        this._emitActivity(context, `Background: ${command.substring(0, 50)}`);

        // Build a clear, structured response
        const lines = [
            '🔄 Background process started',
            `   commandId : ${id}`,
            `   PID       : ${pid}`,
            `   Command   : ${command}`,
            `   Status    : ${status.status}`,
        ];

        // Handle the case where the process died before we even polled it
        if (status.status === 'done') {
            const succeeded = status.exitCode === 0;
            lines.push('');
            lines.push(
                succeeded
                    ? `✅ Process finished immediately (exit code 0).`
                    : `⚠️  Process exited immediately (exit code: ${status.exitCode}).`
            );
            if (status.output) lines.push('', '── stdout ──', status.output);
            if (status.errors) lines.push('', '── stderr ──', status.errors);

            processManager.cleanup();
            return {
                success: succeeded,
                commandId: id,
                output: lines.join('\n'),
            };
        }

        // Still running — show any early output as a preview
        lines.push('');
        lines.push(`Use command_status with commandId "${id}" to monitor progress.`);
        if (status.output?.trim()) {
            lines.push('', '── Early output preview ──');
            lines.push(status.output.slice(0, ASYNC_INITIAL_CHARS));
        }

        processManager.cleanup();
        return {
            success: true,
            commandId: id,
            output: lines.join('\n'),
        };
    }

    // ─── Synchronous execution ───────────────────────────────────────────────

    async _runSync(command, context) {
        let result;

        try {
            result = await executeOrApproveCommand(command, context);
        } catch (err) {
            return this._error(`Execution error: ${err.message}`);
        }

        // Approval pending — the user must confirm before anything runs
        if (result?.pendingApproval) {
            return {
                success: true,
                status: 'pending_approval',
                pendingApproval: true,
                message:
                    `Command requires user approval before it can run:\n  ${command}\n\n` +
                    `Execution is paused. Continue only after the user confirms.`,
            };
        }

        this._emitActivity(context, `Ran: ${command.substring(0, 50)}`);

        return {
            success: result.success,
            status: 'completed',
            command: result.command,
            output: result.output,
        };
    }

    // ─── Helpers ─────────────────────────────────────────────────────────────

    /**
     * Emit a lightweight activity event to the UI (best-effort — never throws).
     */
    _emitActivity(context, label) {
        try {
            context.sendSSE?.({
                type: 'agent_activity',
                agentId: context.agentId,
                agentName: context.agentName,
                label,
            });
        } catch {
            // SSE failures are non-fatal
        }
    }

    /**
     * Uniform error response shape.
     */
    _error(message) {
        return { success: false, output: message };
    }
}
