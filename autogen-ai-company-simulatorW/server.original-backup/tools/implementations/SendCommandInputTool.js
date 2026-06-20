// server/tools/implementations/SendCommandInputTool.js
// ═══════════════════════════════════════════════════════════════════
// ⌨️ SEND COMMAND INPUT TOOL — Send stdin to a running process
// ─── Modes ──────────────────────────────────────────────────────────
//   • input mode     → writes text to stdin of a background process
//   • terminate mode → forcefully kills a background process
// ═══════════════════════════════════════════════════════════════════

import { BaseTool } from '../BaseTool.js';
import { processManager } from '../ProcessManager.js';

// ─── Constants ───────────────────────────────────────────────────────────────

const MAX_INPUT_LENGTH = 10_000;  // chars — prevent accidental stdin flooding
const POST_SEND_WAIT_MS = 500;     // brief pause to let the process react
const POST_SEND_PEEK_CHARS = 1_000;   // chars of output to show after sending

// ─── Tool Definition ─────────────────────────────────────────────────────────

export class SendCommandInputTool extends BaseTool {
	constructor() {
		super({
			name: 'send_command_input',

			description: [
				'Send text to stdin of a running background process, or terminate it.',
				'',
				'Two modes:',
				'  • Input mode (default) — writes text to the process stdin.',
				'    Always append \\n to simulate pressing Enter.',
				'    Works with interactive prompts (y/n), REPLs (node, python3),',
				'    or any program that reads from stdin.',
				'',
				'  • Terminate mode (terminate: true) — forcefully kills the process.',
				'    Use when you need to stop a running server, watcher, or hanging command.',
				'',
				'The process must already be running (started via run_command with',
				'RunAsync: true). Use command_status first to confirm it is alive',
				'and waiting for input before calling this tool.',
			].join('\n'),

			category: 'terminal',

			whenToUse: [
				'A background process is waiting for a y/n confirmation → send "y\\n".',
				'You are working in a REPL (node, python3, irb) → send expressions.',
				'You need to stop a dev server or watcher → use terminate: true.',
			].join('\n'),

			whenNotToUse: [
				'To start new commands — use run_command instead.',
				'The process has already finished (status: done or error) —',
				'  sending input to a dead process will always fail.',
				'As a general-purpose shell — start a fresh process with run_command.',
			].join('\n'),

			mutatesWorkspace: true,
			requiresApproval: 'Terminating a process or sending destructive stdin may require user approval.',

			parameters: {
				type: 'object',
				required: ['commandId'],
				properties: {
					commandId: {
						type: 'string',
						description:
							'The commandId of the target background process, ' +
							'as returned by run_command (RunAsync: true).',
					},
					input: {
						type: 'string',
						description:
							'Text to send to stdin. ' +
							'Use \\n (the two characters backslash + n) to simulate Enter. ' +
							'Examples: "y\\n", "console.log(42)\\n", "exit()\\n". ' +
							`Maximum length: ${MAX_INPUT_LENGTH} characters.`,
					},
					terminate: {
						type: 'boolean',
						description:
							'When true, forcefully kills the process instead of sending input. ' +
							'Cannot be combined with "input".',
					},
				},
			},

			examples: [
				'// Confirm an interactive prompt\n' +
				'<tool_call name="send_command_input"> { "commandId": "proc_123_1", "input": "y\\n" } </tool_call>',

				'// Evaluate an expression in a Node.js REPL\n' +
				'<tool_call name="send_command_input"> { "commandId": "proc_123_1", "input": "console.log(2 + 2)\\n" } </tool_call>',

				'// Exit a Python REPL cleanly\n' +
				'<tool_call name="send_command_input"> { "commandId": "proc_123_1", "input": "exit()\\n" } </tool_call>',

				'// Kill a running dev server\n' +
				'<tool_call name="send_command_input"> { "commandId": "proc_123_1", "terminate": true } </tool_call>',
			],
		});
	}

	// ─── Execute ─────────────────────────────────────────────────────────────

	async execute(params, context) {

		// ── Validate commandId ──────────────────────────────────────────────

		const commandId = (params.commandId ?? '').trim();
		if (!commandId) {
			return this._error(
				"Missing required parameter 'commandId'. " +
				'Provide the commandId returned by run_command (RunAsync: true).'
			);
		}

		// ── Route to correct mode ───────────────────────────────────────────

		if (params.terminate) {
			return this._terminate(commandId, context);
		}

		return this._sendInput(commandId, params.input, context);
	}

	// ─── Terminate mode ───────────────────────────────────────────────────────

	_terminate(commandId, context) {
		let result;
		try {
			result = processManager.terminate(commandId);
		} catch (err) {
			return this._error(`Failed to terminate process "${commandId}": ${err.message}`);
		}

		if (!result?.success) {
			return this._error(
				result?.error ??
				`Could not terminate process "${commandId}". ` +
				`It may have already finished. Use command_status to verify.`
			);
		}

		this._emitActivity(context, `Terminated: ${commandId}`);

		return {
			success: true,
			output: [
				`🔴 Process terminated.`,
				`   commandId : ${commandId}`,
				result.message ? `   Note      : ${result.message}` : '',
			].filter(Boolean).join('\n'),
		};
	}

	// ─── Input mode ───────────────────────────────────────────────────────────

	async _sendInput(commandId, rawInput, context) {

		// ── Validate input text ─────────────────────────────────────────────

		if (typeof rawInput !== 'string' || rawInput.length === 0) {
			return this._error(
				"Missing parameter 'input'. " +
				"Provide the text to send to stdin (e.g. \"y\\n\"), " +
				"or set terminate: true to kill the process."
			);
		}

		if (rawInput.length > MAX_INPUT_LENGTH) {
			return this._error(
				`Input exceeds the ${MAX_INPUT_LENGTH}-character limit ` +
				`(got ${rawInput.length} chars). Send it in smaller chunks.`
			);
		}

		// ── Guard: reject input to a dead process ───────────────────────────

		let currentStatus;
		try {
			currentStatus = processManager.getStatus(commandId, 0);
		} catch {
			// Non-fatal — continue even if we can't pre-check
		}

		if (currentStatus?.found && currentStatus.status !== 'running') {
			return this._error(
				`Process "${commandId}" has already finished ` +
				`(status: ${currentStatus.status}, exit code: ${currentStatus.exitCode ?? 'N/A'}). ` +
				`Cannot send input to a dead process.`
			);
		}

		// ── Normalise escape sequences ──────────────────────────────────────
		// The AI sends literal \n (two chars). Convert to real newline
		// so the process stdin receives an actual Enter keystroke.
		const input = rawInput.replace(/\\n/g, '\n');

		// ── Send ────────────────────────────────────────────────────────────

		let result;
		try {
			result = processManager.sendInput(commandId, input);
		} catch (err) {
			return this._error(`Failed to send input to "${commandId}": ${err.message}`);
		}

		if (!result?.success) {
			return this._error(
				result?.error ??
				`Could not write to stdin of process "${commandId}". ` +
				`The process may have exited. Verify with command_status.`
			);
		}

		// ── Emit UI activity only on success ────────────────────────────────

		this._emitActivity(context, `Input → ${commandId}`);

		// ── Wait briefly, then peek at new output ───────────────────────────

		await new Promise(resolve => setTimeout(resolve, POST_SEND_WAIT_MS));

		let peekOutput = '';
		try {
			const peek = processManager.getStatus(commandId, POST_SEND_PEEK_CHARS);
			if (peek?.found && peek.output?.trim()) {
				peekOutput = peek.output.slice(-POST_SEND_PEEK_CHARS);
			}
		} catch {
			// Peek is best-effort — don't fail the overall response
		}

		// ── Build response ──────────────────────────────────────────────────

		const displayInput = rawInput.length > 60
			? rawInput.substring(0, 60) + '…'
			: rawInput;

		const lines = [
			`⌨️  Input sent successfully.`,
			`   commandId : ${commandId}`,
			`   Sent      : ${JSON.stringify(displayInput)}`,
		];

		if (peekOutput) {
			lines.push('', '── Latest output ───────────────────────', peekOutput);
		} else {
			lines.push('', '(no new output yet — use command_status to poll further)');
		}

		return { success: true, output: lines.join('\n') };
	}

	// ─── Helpers ─────────────────────────────────────────────────────────────

	/**
	 * Emit a lightweight UI activity event (best-effort — never throws).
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
