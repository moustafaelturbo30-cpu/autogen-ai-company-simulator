import crypto from 'crypto';
import { validateTerminalCommand } from '../constants/safety.js';

export function setupSystemRoutes(app, {
    pendingTerminalCommands, sseClients, VERSION, MODE, AGENTS,
    ULTIMATE_CONFIG, loadDB, log, ORIGIN
}) {
	// ═══════════════════════════════════════════════════════════════════
	// 🖥️ Terminal Approval Endpoint — ينفذ الأمر فقط بعد موافقة المستخدم
	// ═══════════════════════════════════════════════════════════════════
	app.post('/api/terminal/approve', async (req, res) => {
	const { cmdId, approved } = req.body;
	if (!cmdId) return res.json({ success: false, error: 'cmdId is required' });

	const pending = pendingTerminalCommands.get(cmdId);
	if (!pending) return res.json({ success: false, error: 'Command not found or expired' });

	pendingTerminalCommands.delete(cmdId);

	if (!approved) {
		console.log(`[Terminal] ❌ User rejected: ${pending.command}`);
		// 🧠 Resolve the waiting Promise with a rejection result — agent will adapt
		if (pending.resolve) {
			pending.resolve({
				command: pending.command,
				output: `[User rejected this command. Try a different approach or ask for guidance.]`,
				success: false,
				rejected: true
			});
		}
		return res.json({ success: true, rejected: true, command: pending.command });
	}

	// Intercept bare run commands early before executing them
	const earlyValidation = validateTerminalCommand(pending.command);
	if (!earlyValidation.valid) {
		if (pending.resolve) {
			pending.resolve({
				command: pending.command,
				output: earlyValidation.output,
				success: earlyValidation.success
			});
		}
		console.log(`[Terminal] ❌ Validation failed early for: ${pending.command}`);
		return res.json({
			success: earlyValidation.success,
			command: pending.command,
			output: earlyValidation.output,
			error: earlyValidation.output,
			exitCode: 1
		});
	}

	try {
		const { exec } = await import('child_process');
		
		// 🧠 Smart Timeout: use precalculated timeout from pending object
		const smartTimeout = (pending.timeoutMs !== undefined) ? pending.timeoutMs : 30000;
		console.log(`[Terminal] ⏱️ Executing with smart timeout: ${smartTimeout/1000}s for: ${pending.command}`);

		const result = await new Promise((resolve) => {
			const child = exec(pending.command, {
				cwd: pending.cwd || process.cwd(),
				timeout: smartTimeout,
				maxBuffer: 5 * 1024 * 1024,
				shell: '/bin/bash'
			}, (error, stdout, stderr) => {
				if (error && error.killed) {
					// Command was killed by timeout
					resolve({
						success: false,
						output: (stdout || '') + `\n⏱️ Command timed out after ${smartTimeout/1000}s`,
						error: `Timeout: command exceeded ${smartTimeout/1000}s limit`,
						exitCode: 'TIMEOUT'
					});
				} else {
					resolve({
						success: !error,
						output: stdout || '',
						error: stderr || (error ? error.message : null),
						exitCode: error ? error.code : 0
					});
				}
			});
		});

		const stdout = result.output || '';
		const stderr = result.error && result.error !== result.output ? result.error : '';

		// Validate output (e.g. check for empty output on run/test scripts)
		const validation = validateTerminalCommand(pending.command, stdout, stderr);
		let outputTrimmed;
		let finalSuccess = result.success;

		if (!validation.valid) {
			outputTrimmed = validation.output;
			finalSuccess = validation.success;
		} else {
			// Combine stdout and stderr properly
			outputTrimmed = stdout;
			if (stderr.trim()) {
				outputTrimmed += (outputTrimmed ? '\n' : '') + stderr;
			}
			outputTrimmed = outputTrimmed.slice(0, 8000);
		}

		// 🧠 Resolve the waiting Promise — pipeline continues with this result
		if (pending.resolve) {
			pending.resolve({
				command: pending.command,
				output: outputTrimmed,
				success: finalSuccess
			});
		}

		console.log(`[Terminal] 📤 Done: exitCode=${result.exitCode}`);
		return res.json({
			success: finalSuccess,
			command: pending.command,
			output: outputTrimmed,
			error: finalSuccess ? null : (result.error || 'Command failed'),
			exitCode: result.exitCode
		});
	} catch (err) {
		console.error(`[Terminal] ❌ Execution error:`, err);
		if (pending.resolve) {
			pending.resolve({ command: pending.command, output: `Error: ${err.message}`, success: false });
		}
		return res.json({ success: false, command: pending.command, error: err.message, exitCode: 1 });
	}
});

	// ═══════════════════════════════════════════════════════════════════
	// 📡 SSE Connection Endpoint
	// ═══════════════════════════════════════════════════════════════════
	app.get("/api/stream", (req, res) => {
	const sidFilter = req.query.sid ? String(req.query.sid) : null;
	const clientId = crypto.randomBytes(16).toString('hex');

	log('[SSE] 🔗 New client:', clientId.substring(0, 8), '| Filter:', sidFilter || 'ALL');

	res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
	res.setHeader("Cache-Control", "no-cache");
	res.setHeader("Connection", "keep-alive");
	res.setHeader("Access-Control-Allow-Origin", ORIGIN);
	res.setHeader("X-Accel-Buffering", "no");

	if (typeof res.flushHeaders === "function") res.flushHeaders();

	const heartbeat = setInterval(() => {
		try {
			res.write(':heartbeat ' + Date.now() + '\n\n');
		} catch {
			clearInterval(heartbeat);
			sseClients.delete(clientId);
		}
	}, 25000);

	res.write('data: ' + JSON.stringify({
		sid: null,
		text: "🔥 ULTIMATE v5.0 CONNECTED",
		version: VERSION,
		timestamp: Date.now()
	}) + '\n\n');

	sseClients.set(clientId, {
		id: clientId,
		res,
		sidFilter,
		startTime: Date.now()
	});

	req.on("close", () => {
		clearInterval(heartbeat);
		sseClients.delete(clientId);
		log('[SSE] 👋 Client ' + clientId.substring(0, 8) + ' disconnected');
	});
});

	// ═══════════════════════════════════════════════════════════════════
	// 🏥 Health Check
	// ═══════════════════════════════════════════════════════════════════
	app.get("/health", (_req, res) => {
	res.json({
		ok: true,
		version: VERSION,
		mode: MODE,
		uptime: Math.floor(process.uptime()),
		agents: Object.keys(AGENTS).length,
		features: Object.values(ULTIMATE_CONFIG).filter(v => v === true).length,
		memory: {
			used: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
			total: Math.round(process.memoryUsage().heapTotal / 1024 / 1024)
		},
		sessions: Object.keys(loadDB().sessions || {}).length,
		sseClients: sseClients.size,
		timestamp: Date.now()
	});
});
}
