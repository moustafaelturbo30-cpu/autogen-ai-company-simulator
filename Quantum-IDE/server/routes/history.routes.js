import { log } from '../utils/logging.js';

/**
 * 💬 History & Sessions API
 *
 * يقدّم endpoints بالـ prefix:
 *   /api/sessions          → GET (قائمة الجلسات من dbCache)
 *   /api/session/:id       → GET / DELETE
 *   /api/channels          → GET (alias لـ /api/sessions)
 *   /api/messages/:id      → GET (رسائل جلسة)
 *
 *   /api/history/sessions         → GET / POST (alias للـ frontend)
 *   /api/history/session          → POST (إنشاء جلسة جديدة)
 *   /api/history/session/:id      → DELETE (حذف جلسة)
 *   /api/history/messages/:id     → GET (alias لـ /api/messages/:id)
 *   /api/history/message          → POST (إضافة رسالة للجلسة)
 *   /api/history/session/:sid/revert/:mid → DELETE (الرجوع لرسالة محددة)
 */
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
// 📋 Sessions Endpoints (القديمة — dbCache based)
// ═══════════════════════════════════════════════════════════════════
app.get("/api/sessions", (_req, res) => {
	try {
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
	} catch (e) {
		log('[History] /api/sessions error:', e.message);
		res.status(500).json({ success: false, error: e.message });
	}
});

app.get("/api/session/:id", (req, res) => {
	try {
		const db = loadDB();
		let session = db.sessions[req.params.id];

		// 🔄 محاولة جلب الجلسة من السجل الدائم إذا لم تكن في الذاكرة أو لدمج المسار
		const historySession = chatHistory?.getSession?.(req.params.id);

		if (historySession) {
			if (!session) {
				session = historySession;
			} else {
				if (historySession.projectPath) {
					session.projectPath = historySession.projectPath;
				}
			}
		}

		if (!session) {
			return res.status(404).json({ success: false, message: "Session not found" });
		}

		res.json({ success: true, session });
	} catch (e) {
		log('[History] /api/session/:id error:', e.message);
		res.status(500).json({ success: false, error: e.message });
	}
});

app.delete("/api/session/:id", (req, res) => {
	try {
		const db = loadDB();
		const sessionId = req.params.id;

		if (!db.sessions[sessionId]) {
			return res.status(404).json({ success: false, message: "Session not found" });
		}

		const projectPath = path.join(outputsRoot, sessionId);
		if (fs.existsSync(projectPath)) {
			try { fse.removeSync(projectPath); } catch (e) {}
		}

		if (memories?.delete) memories.delete(sessionId);
		delete db.sessions[sessionId];
		saveDB(db);

		res.json({ success: true, message: "Session deleted" });
	} catch (e) {
		log('[History] /api/session/:id DELETE error:', e.message);
		res.status(500).json({ success: false, error: e.message });
	}
});

// ═══════════════════════════════════════════════════════════════════
// 📂 CHANNELS (alias للـ sessions) — للـ frontend الحديث
// ═══════════════════════════════════════════════════════════════════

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
			.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

		res.json({ success: true, channels });
	} catch (error) {
		log('[API] /api/channels error:', error.message);
		res.status(500).json({ success: false, error: error.message });
	}
});

app.get('/api/messages/:sessionId', (req, res) => {
	try {
		const { sessionId } = req.params;
		const db = loadDB();
		const session = db.sessions[sessionId];

		if (!session) {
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
		log('[API] /api/messages/:sessionId error:', error.message);
		res.status(500).json({ success: false, error: error.message });
	}
});

// ═══════════════════════════════════════════════════════════════════
// 🆕 HISTORY ALIASES — للـ frontend اللي بيستخدم /api/history/...
//   (الـ paths الأصلية بتاعت الـ ChatService في webview-ui)
// ═══════════════════════════════════════════════════════════════════

/**
 * GET /api/history/sessions
 * يجيب كل الجلسات من dbCache (مع merge من chatHistory كـ fallback)
 */
app.get('/api/history/sessions', (req, res) => {
	try {
		const db = loadDB();
		const fromDb = Object.values(db.sessions || {})
			.filter(s => (s.chat?.messages?.length || 0) > 0) // 🗑️ skip empty sessions
			.map(s => ({
				id: s.id,
				title: s.title || 'محادثة جديدة',
				createdAt: s.createdAt || Date.now(),
				updatedAt: s.updatedAt || Date.now(),
				messagesCount: s.chat?.messages?.length || 0,
				preview: s.chat?.messages?.slice(-1)[0]?.content?.substring(0, 50) || ''
			}));

		// 🔄 ادمج الجلسات من chatHistory (الـ history file) كـ fallback
		let fromHistory = [];
		try {
			if (chatHistory?.getSessions) {
				fromHistory = chatHistory.getSessions()
					.filter(s => (s.messagesCount || 0) > 0) // 🗑️ skip empty chatHistory sessions
					.map(s => ({
						id: s.id,
						title: s.title || 'محادثة جديدة',
						createdAt: s.createdAt || Date.now(),
						updatedAt: s.updatedAt || Date.now(),
						messagesCount: s.messagesCount || 0,
						preview: s.preview || ''
					}));
			}
		} catch (e) { /* chatHistory اختياري */ }

		// ادمج وأزل التكرار (dbCache له الأولوية)
		const seen = new Set(fromDb.map(s => s.id));
		const merged = [...fromDb, ...fromHistory.filter(s => !seen.has(s.id))];
		merged.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

		res.json({ success: true, sessions: merged });
	} catch (error) {
		log('[API] /api/history/sessions error:', error.message);
		res.status(500).json({ success: false, error: error.message });
	}
});

/**
 * POST /api/history/sessions
 * alias لـ POST /api/history/session — بيقبل الـ body { title }
 */
app.post('/api/history/sessions', (req, res) => {
	return handleCreateSession(req, res, loadDB, saveDB, chatHistory);
});

/**
 * POST /api/history/session
 * ينشئ جلسة جديدة (بيستخدم chatHistory لو متاح، وإلا dbCache)
 */
app.post('/api/history/session', (req, res) => {
	return handleCreateSession(req, res, loadDB, saveDB, chatHistory);
});

/**
 * DELETE /api/history/session/:id
 * يحذف جلسة من dbCache + chatHistory
 */
app.delete('/api/history/session/:id', (req, res) => {
	try {
		const { id } = req.params;
		let removed = false;

		// احذف من chatHistory
		try {
			if (chatHistory?.deleteSession) {
				removed = chatHistory.deleteSession(id) || removed;
			}
		} catch (e) {}

		// احذف من dbCache
		try {
			const db = loadDB();
			if (db.sessions && db.sessions[id]) {
				delete db.sessions[id];
				saveDB(db);
				removed = true;

				// احذف ملفات المشروع لو موجودة
				const projectPath = path.join(outputsRoot, id);
				if (fs.existsSync(projectPath)) {
					try { fse.removeSync(projectPath); } catch (e) {}
				}
			}
		} catch (e) {}

		if (memories?.delete) {
			try { memories.delete(id); } catch (e) {}
		}

		res.json({ success: true, message: 'Session deleted' });
	} catch (error) {
		log('[API] /api/history/session/:id DELETE error:', error.message);
		res.status(500).json({ success: false, error: error.message });
	}
});

/**
 * GET /api/history/messages/:channelId
 * يجيب رسائل الجلسة
 *
 * PHASE 56: Reversed priority — dbCache (sharded sessions/<id>.json) is now
 * the single source of truth because that's where the streaming route
 * persists the live conversation. chatHistory (chat_history.json) is only
 * a legacy fallback used when the user has sessions that pre-date the
 * sharded storage. Without this fix, freshly-streamed turns disappeared
 * from the UI even though they were saved correctly to disk.
 */
app.get('/api/history/messages/:channelId', (req, res) => {
	try {
		const { channelId } = req.params;

		let messages = [];

		// 1) dbCache أولاً — ده اللي الـ streaming route بيحفظ فيه.
		try {
			const db = loadDB();
			const session = db.sessions?.[channelId];
			if (session?.chat?.messages?.length) {
				messages = session.chat.messages;
			}
		} catch (e) {}

		// 2) Fallback: chatHistory (للجلسات القديمة اللي قبل sharded storage)
		if (messages.length === 0) {
			try {
				if (chatHistory?.getMessages) {
					messages = chatHistory.getMessages(channelId, 200) || [];
				}
			} catch (e) {}
		}

		// 3) Dedup by id — يحمي من التكرار اللي المستخدم كان يشوفه لو الجلسة
		//    ظهرت في المصدرين.
		const seen = new Set();
		const deduped = [];
		for (const m of messages) {
			const key = m.id || `${m.role}_${m.timestamp}_${(m.content || '').slice(0, 40)}`;
			if (seen.has(key)) continue;
			seen.add(key);
			deduped.push(m);
		}

		res.json({
			success: true,
			messages: deduped.map(m => ({
				id: m.id,
				role: m.role,
				content: m.content,
				timestamp: m.timestamp,
				thinking: m.thinking || m.metadata?.thinking || '',
				metadata: m.metadata || {}
			}))
		});
	} catch (error) {
		log('[API] /api/history/messages/:channelId error:', error.message);
		res.status(500).json({ success: false, error: error.message });
	}
});

/**
 * POST /api/history/message
 * يضيف رسالة لجلسة (body: { sessionId, role, content, metadata? })
 */
app.post('/api/history/message', (req, res) => {
	try {
		const { sessionId, role, content, metadata } = req.body || {};

		if (!sessionId || !role) {
			return res.status(400).json({ success: false, error: 'sessionId and role are required' });
		}

		// جرّب chatHistory أولاً
		let saved = null;
		try {
			if (chatHistory?.addMessage) {
				saved = chatHistory.addMessage(sessionId, role, content || '', metadata || {});
			}
		} catch (e) {}

		// لو مفيش session في chatHistory، أنشئها في dbCache
		if (!saved) {
			const db = loadDB();
			if (!db.sessions[sessionId]) {
				db.sessions[sessionId] = {
					id: sessionId,
					title: content?.substring(0, 30) || 'محادثة جديدة',
					createdAt: Date.now(),
					updatedAt: Date.now(),
					chat: { messages: [] }
				};
			}

			const message = {
				id: `msg_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
				role,
				content: content || '',
				timestamp: Date.now(),
				...((metadata && typeof metadata === 'object') ? metadata : {})
			};

			db.sessions[sessionId].chat.messages.push(message);
			db.sessions[sessionId].updatedAt = Date.now();
			saveDB(db);
			saved = message;
		}

		res.json({ success: true, message: saved });
	} catch (error) {
		log('[API] /api/history/message error:', error.message);
		res.status(500).json({ success: false, error: error.message });
	}
});

/**
 * DELETE /api/history/session/:sessionId/revert/:messageId
 * يرجع الجلسة لرسالة محددة (يحذف كل الرسائل بعدها)
 */
app.delete('/api/history/session/:sessionId/revert/:messageId', (req, res) => {
	try {
		const { sessionId, messageId } = req.params;
		let revertedMessages = [];

		// chatHistory revert
		try {
			if (chatHistory?.revertToMessage) {
				revertedMessages = chatHistory.revertToMessage(sessionId, messageId) || [];
			}
		} catch (e) {}

		// dbCache revert
		try {
			const db = loadDB();
			const session = db.sessions?.[sessionId];
			if (session?.chat?.messages) {
				const idx = session.chat.messages.findIndex(m => m.id === messageId);
				if (idx >= 0) {
					session.chat.messages = session.chat.messages.slice(0, idx + 1);
					session.updatedAt = Date.now();
					saveDB(db);
					revertedMessages = session.chat.messages;
				}
			}
		} catch (e) {}

		res.json({ success: true, messages: revertedMessages });
	} catch (error) {
		log('[API] /api/history/session/:sessionId/revert/:messageId error:', error.message);
		res.status(500).json({ success: false, error: error.message });
	}
});
}

// ═══════════════════════════════════════════════════════════════════
// 🛠️ HELPER: إنشاء جلسة جديدة (مشترك بين POST و alias)
// ═══════════════════════════════════════════════════════════════════
function handleCreateSession(req, res, loadDB, saveDB, chatHistory) {
	try {
		const title = (req.body && req.body.title) ? String(req.body.title).substring(0, 50) : 'محادثة جديدة';
		const sessionId = `session_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;

		// PHASE 56: أنشئ في dbCache أولاً (الـ source of truth) — والـ frontend
		// بيستخدم الـ sessionId ده.
		const db = loadDB();
		if (!db.sessions) db.sessions = {};

		db.sessions[sessionId] = {
			id: sessionId,
			title,
			createdAt: Date.now(),
			updatedAt: Date.now(),
			chat: { messages: [] },
			project: { versions: [] },
			quality: { last: 0 }
		};

		// PHASE 56: حفظ فوري عشان الجلسة الجديدة تتكتب على القرص قبل ما
		// الـ streaming route يبدأ يستخدمها. ده بيمنع الـ phantom sessions
		// اللي كانت بتظهر لو الـ debounce ما اتنفذش.
		saveDB(db, { flush: true });

		// أنشئ في chatHistory (legacy) مع **نفس الـ sessionId** عشان ما يبقاش
		// عندنا جلستين بنفس العنوان و IDs مختلفة (وده كان سبب المحادثات
		// الوهمية الفاضية اللي المستخدم كان بيشوفها).
		try {
			if (chatHistory?.createSessionWithId) {
				chatHistory.createSessionWithId(sessionId, title);
			} else if (chatHistory?.createSession && chatHistory?.renameSession) {
				// Fallback: create يولّد ID خاص بيه، فنعيد تسمية الـ ID الجديد
				// ليطابق الـ sessionId بتاع dbCache.
				const legacyId = chatHistory.createSession(title);
				if (legacyId && legacyId !== sessionId) {
					// انقل البيانات من الـ legacy للـ sessionId بتاعنا
					const legacy = chatHistory.getSession?.(legacyId);
					if (legacy) {
						chatHistory.deleteSession(legacyId);
						chatHistory.createSessionWithId?.(sessionId, title);
					}
				}
			}
		} catch (e) {
			log(`[API] ⚠️ chatHistory sync failed (non-fatal): ${e.message}`);
		}

		log(`[API] ✅ Session created: ${sessionId} (${title})`);
		res.json({ success: true, session: { id: sessionId, title, createdAt: db.sessions[sessionId].createdAt } });
	} catch (error) {
		log('[API] /api/history/session POST error:', error.message);
		res.status(500).json({ success: false, error: error.message });
	}
}
