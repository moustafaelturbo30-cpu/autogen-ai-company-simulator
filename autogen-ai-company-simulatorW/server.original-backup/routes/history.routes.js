import { log } from '../utils/logging.js';

export function setupHistoryRoutes(app, { 
    loadDB, 
    saveDB, 
    chatHistory, 
    memories, 
    path, 
    fs, 
    fse, 
    outputsRoot 
}) {
// ═══════════════════════════════════════════════════════════════════
// 📋 Sessions Endpoints
// ═══════════════════════════════════════════════════════════════════
app.get("/api/sessions", (_req, res) => {
	const db = loadDB();
	const sessions = Object.values(db.sessions || {})
		.map(s => ({
			id: s.id,
			title: s.title,
			createdAt: s.createdAt,
			updatedAt: s.updatedAt,
			versions: s.project?.versions?.length || 0,
			lastQuality: s.quality?.last || 0
		}))
		.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

	res.json({ success: true, sessions });
});

app.get("/api/session/:id", (req, res) => {
	const db = loadDB();
	let session = db.sessions[req.params.id];

	// 🔄 محاولة جلب الجلسة من السجل الدائم إذا لم تكن في الذاكرة أو لدمج المسار
	const historySession = chatHistory.getSession(req.params.id);

	if (historySession) {
		if (!session) {
			session = historySession;
		} else {
			// دمج مسار المشروع إذا كان موجوداً في السجل
			if (historySession.projectPath) {
				session.projectPath = historySession.projectPath;
			}
		}
	}

	if (!session) {
		return res.status(404).json({ success: false, message: "Session not found" });
	}

	res.json({ success: true, session });
});

app.delete("/api/session/:id", (req, res) => {
	const db = loadDB();
	const sessionId = req.params.id;

	if (!db.sessions[sessionId]) {
		return res.status(404).json({ success: false, message: "Session not found" });
	}

	const projectPath = path.join(outputsRoot, sessionId);
	if (fs.existsSync(projectPath)) {
		fse.removeSync(projectPath);
	}

	memories.delete(sessionId);
	delete db.sessions[sessionId];
	saveDB(db);

	res.json({ success: true, message: "Session deleted" });
});

// ═══════════════════════════════════════════════════════════════════
// 📂 SESSION & CHAT HISTORY ENDPOINTS
// ═══════════════════════════════════════════════════════════════════

/**
 * 📋 Get All Channels (Sessions)
 */
app.get('/api/channels', (req, res) => {
	try {
		const db = loadDB();
		const channels = Object.values(db.sessions || {})
			.map(s => ({
				id: s.id,
				name: s.title || `Session ${s.id.substring(0, 6)}`,
				createdAt: s.createdAt || Date.now(),
				updatedAt: s.updatedAt || Date.now(),
				preview: s.chat?.messages?.slice(-1)[0]?.content?.substring(0, 50) || ''
			}))
			.sort((a, b) => b.updatedAt - a.updatedAt);

		res.json({ success: true, channels });
	} catch (error) {
		console.error('[API] Get channels error:', error);
		res.status(500).json({ success: false, error: error.message });
	}
});

/**
 * 💬 Get Messages for Session
 */
app.get('/api/messages/:sessionId', (req, res) => {
	try {
		const { sessionId } = req.params;
		const db = loadDB();
		const session = db.sessions[sessionId];

		if (!session) {
			// Create new session if asking for a new one
			if (sessionId === 'new' || !sessionId) {
				return res.json({ success: true, messages: [] });
			}
			return res.status(404).json({ success: false, error: 'Session not found' });
		}

		res.json({
			success: true,
			messages: session.chat?.messages || [],
			session: {
				id: session.id,
				title: session.title,
				createdAt: session.createdAt
			}
		});
	} catch (error) {
		console.error('[API] Get messages error:', error);
		res.status(500).json({ success: false, error: error.message });
	}
});
}
