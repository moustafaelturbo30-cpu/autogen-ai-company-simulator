import crypto from 'crypto';

export function setupSystemRoutes(app, {
    pendingTerminalCommands, sseClients, VERSION, MODE, AGENTS,
    ULTIMATE_CONFIG, loadDB, log, ORIGIN
}) {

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
