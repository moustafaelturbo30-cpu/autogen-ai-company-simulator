// server/tools/implementations/CommandStatusTool.js
// ═══════════════════════════════════════════════════════════════════
// 📊 COMMAND STATUS TOOL — Inspect a background process
// Works with ProcessManager for async command tracking.
// ─── Modes ──────────────────────────────────────────────────────────
//   • With commandId    → detailed status + output for one process
//   • Without commandId → list of all tracked background processes
// ═══════════════════════════════════════════════════════════════════

import { BaseTool } from '../BaseTool.js';
import { processManager } from '../ProcessManager.js';

// ─── Constants ───────────────────────────────────────────────────────────────

const DEFAULT_OUTPUT_CHARS = 5_000;
const MAX_OUTPUT_CHARS = 50_000;
const MIN_OUTPUT_CHARS = 100;
const COMMAND_PREVIEW_LEN = 50;     // chars shown in the process list

// ─── Status helpers ──────────────────────────────────────────────────────────

const STATUS_ICON = {
	running: '🟢',
	done: '✅',
	error: '❌',
	killed: '🔴',
};

/** Returns an icon + label string for a given status value. */
function formatStatus(status) {
	const icon = STATUS_ICON[status] ?? '❓';
	return `${icon} ${status}`;
}

/** Convert milliseconds to a human-readable elapsed string. */
function formatElapsed(ms) {
	if (ms < 1_000) return `${ms}ms`;
	if (ms < 60_000) return `${(ms / 1_000).toFixed(1)}s`;
	const m = Math.floor(ms / 60_000);
	const s = Math.floor((ms % 60_000) / 1_000);
	return `${m}m ${s}s`;
}

// ─── Tool Definition ─────────────────────────────────────────────────────────

export class CommandStatusTool extends BaseTool {
	constructor() {
		super({
			name: 'command_status',

			description: [
				'Check the status and output of a background process that was',
				'started with run_command (RunAsync: true).',
				'',
				'Two modes:',
				'  • With commandId    — returns detailed status, elapsed time,',
				'    exit code, and stdout/stderr for that specific process.',
				'  • Without commandId — lists every tracked background process',
				'    with its current state (running / done / error).',
				'',
				'Call this tool repeatedly to poll a long-running process until',
				'it reaches "done" or "error" status.',
			].join('\n'),

			category: 'terminal',

			whenToUse: [
				'After run_command with RunAsync: true, to check if the process',
				'has finished, is still running, or has failed.',
				'To retrieve stdout / stderr from a background process.',
				'To get an overview of all currently tracked processes.',
			].join('\n'),

			whenNotToUse: [
				'For commands run synchronously (without RunAsync: true) —',
				'those return output immediately in run_command itself.',
			].join('\n'),

			parameters: {
				type: 'object',
				required: [],         // commandId is optional — absence triggers list mode
				properties: {
					commandId: {
						type: 'string',
						description:
							'The commandId returned by run_command (RunAsync: true). ' +
							'Omit to list all currently tracked background processes.',
					},
					outputChars: {
						type: 'number',
						description:
							`Maximum characters of stdout/stderr to return. ` +
							`Defaults to ${DEFAULT_OUTPUT_CHARS}. ` +
							`Accepted range: ${MIN_OUTPUT_CHARS}–${MAX_OUTPUT_CHARS}. ` +
							`Use a smaller value for a quick sanity check.`,
					},
				},
			},

			examples: [
				'// Check a specific background process\n' +
				'<tool_call name="command_status"> { "commandId": "proc_1234567890_1" } </tool_call>',

				'// Retrieve only the last 1 000 chars of output\n' +
				'<tool_call name="command_status"> { "commandId": "proc_1234567890_1", "outputChars": 1000 } </tool_call>',

				'// List all tracked background processes\n' +
				'<tool_call name="command_status"> {} </tool_call>',
			],
		});
	}

	// ─── Execute ─────────────────────────────────────────────────────────────

	async execute(params, context) {

		// ── Validate outputChars ────────────────────────────────────────────

		const outputChars = this._resolveOutputChars(params.outputChars);

		// ── Route: no commandId → list all processes ─────────────────────────

		const commandId = (params.commandId ?? '').trim();

		if (!commandId) {
			return this._listAllProcesses();
		}

		// ── Route: commandId provided → show details ─────────────────────────

		return this._showProcessDetail(commandId, outputChars, context);
	}

	// ─── List all processes ───────────────────────────────────────────────────

	_listAllProcesses() {
		let allProcs;
		try {
			allProcs = processManager.listProcesses();
		} catch (err) {
			return this._error(`Failed to retrieve process list: ${err.message}`);
		}

		if (!allProcs?.length) {
			return {
				success: true,
				output: 'No background processes are currently tracked.',
			};
		}

		const lines = [`📋 Tracked background processes (${allProcs.length}):\n`];

		for (const p of allProcs) {
			const preview = p.command?.substring(0, COMMAND_PREVIEW_LEN) ?? '(unknown)';
			const trailing = (p.command?.length ?? 0) > COMMAND_PREVIEW_LEN ? '…' : '';
			const elapsed = formatElapsed(p.elapsedMs ?? 0);
			const status = formatStatus(p.status);

			lines.push(`  ${status}  ${p.id}`);
			lines.push(`     Command : \`${preview}${trailing}\``);
			lines.push(`     Elapsed : ${elapsed}`);
			if (p.exitCode != null) lines.push(`     Exit    : ${p.exitCode}`);
			lines.push('');
		}

		return { success: true, output: lines.join('\n') };
	}

	// ─── Show single process detail ──────────────────────────────────────────

	_showProcessDetail(commandId, outputChars, context) {
		let status;
		try {
			status = processManager.getStatus(commandId, outputChars);
		} catch (err) {
			return this._error(`Failed to query process "${commandId}": ${err.message}`);
		}

		if (!status?.found) {
			return this._error(
				status?.error ??
				`No process found with commandId "${commandId}". ` +
				`Call command_status without a commandId to see all tracked processes.`
			);
		}

		// Emit UI activity card only for a valid, found process
		this._emitActivity(
			context,
			`Status: ${status.command?.substring(0, 40) ?? commandId}`
		);

		// ── Build structured output ─────────────────────────────────────────

		const elapsed = formatElapsed(status.elapsedMs ?? 0);

		const lines = [
			'📊 Process Status',
			`   commandId : ${status.id}`,
			`   Command   : ${status.command ?? '(unknown)'}`,
			`   Status    : ${formatStatus(status.status)}`,
			`   Elapsed   : ${elapsed}`,
		];

		if (status.exitCode != null) {
			lines.push(`   Exit Code : ${status.exitCode}`);
		}

		if (status.outputTruncated) {
			lines.push(
				`\n   ⚠️  Output truncated — showing last ${outputChars.toLocaleString()} chars.` +
				` Pass a larger outputChars value to see more.`
			);
		}

		if (status.output?.trim()) {
			lines.push('', '── stdout ──────────────────────────', status.output.trim());
		}

		if (status.errors?.trim()) {
			lines.push('', '── stderr ──────────────────────────', status.errors.trim());
		}

		if (!status.output?.trim() && !status.errors?.trim()) {
			lines.push('', '(no output yet)');
		}

		return { success: true, output: lines.join('\n') };
	}

	// ─── Helpers ─────────────────────────────────────────────────────────────

	/**
	 * Resolve and clamp outputChars to a safe, valid integer.
	 * Falls back to the default if the value is missing, non-numeric, or out of range.
	 */
	_resolveOutputChars(raw) {
		const n = Number(raw);
		if (!Number.isFinite(n) || n <= 0) return DEFAULT_OUTPUT_CHARS;
		return Math.min(Math.max(Math.round(n), MIN_OUTPUT_CHARS), MAX_OUTPUT_CHARS);
	}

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
