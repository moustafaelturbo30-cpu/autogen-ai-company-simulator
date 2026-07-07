// server/tools/ProcessManager.js
// ═══════════════════════════════════════════════════════════════════
// 🔄 PROCESS MANAGER — Track background/long-running commands
// Enables command_status, send_command_input, and read_terminal tools
// ═══════════════════════════════════════════════════════════════════

import { spawn } from 'child_process';
import { validateTerminalCommand } from '../constants/safety.js';

class ProcessManager {
	constructor() {
		/** @type {Map<string, { process: ChildProcess, output: string[], status: string, command: string, startTime: number }>} */
		this.processes = new Map();
		this._counter = 0;
	}

	/**
	 * Start a command in the background
	 * @param {string} command The shell command to run
	 * @param {string} cwd Working directory
	 * @returns {{ id: string, pid: number }}
	 */
	startProcess(command, cwd) {
		const id = `proc_${Date.now()}_${++this._counter}`;

		// Early validation (e.g. bare 'npm run')
		const validation = validateTerminalCommand(command);
		if (!validation.valid) {
			const entry = {
				process: { kill: () => {}, stdin: { writable: false } },
				output: [validation.output],
				errorOutput: [],
				status: 'done',
				command,
				startTime: Date.now(),
				exitCode: 1
			};
			this.processes.set(id, entry);
			return { id, pid: 0 };
		}

		const child = spawn('bash', ['-c', command], {
			cwd: cwd || process.cwd(),
			env: { ...process.env },
			stdio: ['pipe', 'pipe', 'pipe']
		});

		const entry = {
			process: child,
			output: [],
			errorOutput: [],
			status: 'running',
			command,
			startTime: Date.now(),
			exitCode: null
		};

		// Capture stdout
		child.stdout.on('data', (data) => {
			const text = data.toString();
			entry.output.push(text);
			// Keep only last 200 lines to prevent memory bloat
			if (entry.output.length > 200) {
				entry.output = entry.output.slice(-100);
			}
		});

		// Capture stderr
		child.stderr.on('data', (data) => {
			const text = data.toString();
			entry.errorOutput.push(text);
			if (entry.errorOutput.length > 100) {
				entry.errorOutput = entry.errorOutput.slice(-50);
			}
		});

		// Track exit
		child.on('close', (code) => {
			entry.status = 'done';
			entry.exitCode = code;
		});

		child.on('error', (err) => {
			entry.status = 'error';
			entry.errorOutput.push(`Process error: ${err.message}`);
		});

		this.processes.set(id, entry);

		return { id, pid: child.pid };
	}

	/**
	 * Get the status and output of a background command
	 * @param {string} id Process ID
	 * @param {number} [lastNChars=5000] How many characters of output to return
	 */
	getStatus(id, lastNChars = 5000) {
		const entry = this.processes.get(id);
		if (!entry) {
			return { found: false, error: `Process "${id}" not found.` };
		}

		const elapsed = Date.now() - entry.startTime;
		let fullOutput = entry.output.join('');
		let fullErrors = entry.errorOutput.join('');
		let exitCode = entry.exitCode;

		// Post-execution validation if finished
		if (entry.status === 'done' || entry.status === 'error') {
			const validation = validateTerminalCommand(entry.command, fullOutput, fullErrors);
			if (!validation.valid) {
				fullOutput = validation.output;
				exitCode = 1;
			}
		}

		// Return last N chars
		const output = fullOutput.length > lastNChars
			? fullOutput.slice(-lastNChars)
			: fullOutput;

		const errors = fullErrors.length > 2000
			? fullErrors.slice(-2000)
			: fullErrors;

		return {
			found: true,
			id,
			command: entry.command,
			status: entry.status,
			exitCode: exitCode,
			elapsedMs: elapsed,
			output,
			errors,
			outputTruncated: fullOutput.length > lastNChars
		};
	}

	/**
	 * Send input (stdin) to a running process
	 * @param {string} id Process ID
	 * @param {string} input The text to send to stdin
	 */
	sendInput(id, input) {
		const entry = this.processes.get(id);
		if (!entry) {
			return { success: false, error: `Process "${id}" not found.` };
		}
		if (entry.status !== 'running') {
			return { success: false, error: `Process "${id}" is not running (status: ${entry.status}).` };
		}
		if (!entry.process.stdin.writable) {
			return { success: false, error: `Process "${id}" stdin is not writable.` };
		}

		entry.process.stdin.write(input);
		return { success: true, message: `Sent ${input.length} characters to process "${id}".` };
	}

	/**
	 * Terminate a running process
	 * @param {string} id Process ID
	 */
	terminate(id) {
		const entry = this.processes.get(id);
		if (!entry) {
			return { success: false, error: `Process "${id}" not found.` };
		}
		if (entry.status !== 'running') {
			return { success: true, message: `Process already ${entry.status}.` };
		}

		entry.process.kill('SIGTERM');
		entry.status = 'terminated';
		return { success: true, message: `Process "${id}" terminated.` };
	}

	/**
	 * List all tracked processes
	 */
	listProcesses() {
		const list = [];
		for (const [id, entry] of this.processes) {
			list.push({
				id,
				command: entry.command,
				status: entry.status,
				elapsedMs: Date.now() - entry.startTime,
				exitCode: entry.exitCode
			});
		}
		return list;
	}

	/**
	 * Clean up old completed processes (keep last 20)
	 */
	cleanup() {
		const entries = [...this.processes.entries()];
		const completed = entries.filter(([, e]) => e.status !== 'running');
		if (completed.length > 20) {
			const toRemove = completed.slice(0, completed.length - 20);
			for (const [id] of toRemove) {
				this.processes.delete(id);
			}
		}
	}
}

// Singleton
export const processManager = new ProcessManager();
