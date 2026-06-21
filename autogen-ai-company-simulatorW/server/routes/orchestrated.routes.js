import { log } from '../utils/logging.js';

export function setupOrchestratedRoutes(app, {
    chatAgent, memories, Memory, agentRegistry, chatHistory,
    copilotService, activeSessions, tryJson,
    normalizeToFiles, calculateProgress, log, path, fs, loadDB
}) {
// ═══════════════════════════════════════════════════════════════════
// Connect frontend to backend - Fix chat not responding issue
// ═══════════════════════════════════════════════════════════════════

log('🔧 Loading Chat & Project Building APIs...');

// activeSessions مُمرَّر عبر function params

/**
 * 💬 API Endpoint: Send Chat Message
 * POST /api/chat/send
 */
// app هنا مضمون وجوده عبر function params
	app.post('/api/chat/send', async (req, res) => {
		try {
			const { message, sessionId, agentName } = req.body;

			if (!message) {
				return res.status(400).json({
					success: false,
					error: 'Message is required'
				});
			}

			const session = sessionId || crypto.randomUUID();

			// Create or get session memory
			if (!memories.has(session)) {
				memories.set(session, new Memory(session));
			}

			// Determine which agent to use
			const agent = agentName || 'genius'; // Default to genius

			log(`[Chat] 💬 User message to ${agent}: ${message.substring(0, 50)}...`);

			// Call the agent
			const response = await chatAgent(agent, [
				{ role: 'user', content: message }
			], {
				sessionId: session,
				temperature: 0.7
			});

			res.json({
				success: true,
				response,
				agent,
				sessionId: session,
				timestamp: new Date().toISOString()
			});

		} catch (error) {
			console.error('[Chat] ❌ Error:', error);
			res.status(500).json({
				success: false,
				error: error.message,
				details: 'Failed to process chat message'
			});
		}
	});

	/**
	 * 🏗️ API Endpoint: Build Project
	 * POST /api/project/build
	 */
	app.post('/api/project/build', async (req, res) => {
		try {
			const { prompt, sessionId } = req.body;

			if (!prompt) {
				return res.status(400).json({
					success: false,
					error: 'Project prompt is required'
				});
			}

			const session = sessionId || crypto.randomUUID();
			const projectId = `project_${Date.now()}`;

			log(`[Project] 🏗️ Starting build: ${prompt.substring(0, 50)}...`);

			// Store session info
			activeSessions.set(session, {
				projectId,
				prompt,
				stage: 'planning',
				startTime: Date.now(),
				messages: [],
				files: []
			});

			// Start building asynchronously
			buildProjectAsync(session, prompt, projectId).catch(error => {
				console.error(`[Project] ❌ Build failed for ${projectId}:`, error);
				const sessionData = activeSessions.get(session);
				if (sessionData) {
					sessionData.stage = 'error';
					sessionData.error = error.message;
				}
			});

			res.json({
				success: true,
				sessionId: session,
				projectId,
				message: 'Project build started',
				statusUrl: `/api/project/status/${session}`
			});

		} catch (error) {
			console.error('[Project] ❌ Error starting build:', error);
			res.status(500).json({
				success: false,
				error: error.message
			});
		}
	});

	// ═══════════════════════════════════════════════════════════════════
	// 🧠 AGENTS API ENDPOINTS - غرفة التحكم
	// ═══════════════════════════════════════════════════════════════════

	/**
	 * 📡 API Endpoint: Subscribe to Agent Updates (SSE)
	 * GET /api/agents/stream
	 */
	app.get('/api/agents/stream', (req, res) => {
		res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
		res.setHeader('Cache-Control', 'no-cache');
		res.setHeader('Connection', 'keep-alive');

		// Initial state
		try {
			const agents = agentRegistry.getAllAgents();
			res.write(`data: ${JSON.stringify({ type: 'connected', agents })}\n\n`);
		} catch (e) {
			res.write(`data: ${JSON.stringify({ type: 'error', message: e.message })}\n\n`);
		}

		// Keep connection alive
		const keepAlive = setInterval(() => {
			res.write(': keep-alive\n\n');
		}, 15000);

		req.on('close', () => {
			clearInterval(keepAlive);
		});
	});


	/**
	 * 📊 API Endpoint: Get Project Status
	 * GET /api/project/status/:sessionId
	 */
	app.get('/api/project/status/:sessionId', (req, res) => {
		try {
			const { sessionId } = req.params;
			const sessionData = activeSessions.get(sessionId);

			if (!sessionData) {
				return res.status(404).json({
					success: false,
					error: 'Session not found'
				});
			}

			res.json({
				success: true,
				projectId: sessionData.projectId,
				stage: sessionData.stage,
				progress: calculateProgress(sessionData.stage),
				messages: sessionData.messages.slice(-10), // Last 10 messages
				files: sessionData.files.length,
				error: sessionData.error || null,
				elapsedTime: Date.now() - sessionData.startTime
			});

		} catch (error) {
			console.error('[Project] ❌ Error getting status:', error);
			res.status(500).json({
				success: false,
				error: error.message
			});
		}
	});


	/**
	 * ♻️ API Endpoint: Check Resume Capability
	 * GET /api/project/check-resume/:buildId
	 */
	app.get('/api/project/check-resume/:buildId', async (req, res) => {
		try {
			const { buildId } = req.params;
			const checkpointDir = path.join(process.cwd(), 'server', 'data', 'checkpoints');
			const filePath = path.join(checkpointDir, `${buildId}.json`);

			if (fs.existsSync(filePath)) {
				const data = await fs.promises.readFile(filePath, 'utf8');
				const json = JSON.parse(data);
				res.json({ canResume: true, stage: json.stage, timestamp: json.timestamp });
			} else {
				res.json({ canResume: false });
			}
		} catch (error) {
			console.error('[API] Check resume error:', error);
			res.json({ canResume: false, error: error.message });
		}
	});


	/**
	 * 👥 API Endpoint: Get All Agents
	 * GET /api/agents
	 */
	app.get('/api/agents', (req, res) => {
		try {
			const agents = agentRegistry.getAllAgents();
			res.json({
				success: true,
				agents
			});
		} catch (error) {
			console.error('[API] ❌ Error getting agents:', error);
			res.status(500).json({
				success: false,
				error: error.message
			});
		}
	});

	// ═══════════════════════════════════════════════════════════════════
	// 🗂️ CHAT HISTORY API ENDPOINTS (Professional v2.0)
	// ═══════════════════════════════════════════════════════════════════

	/**
	 * 📋 جلب كل الجلسات
	 * GET /api/history/sessions
	 */
	app.get('/api/history/sessions', (req, res) => {
		try {
			const sessions = chatHistory.getSessions();
			res.json({ success: true, sessions });
		} catch (e) {
			res.status(500).json({ success: false, error: e.message });
		}
	});

	/**
	 * ➕ إنشاء جلسة جديدة
	 * POST /api/history/session
	 */
	app.post('/api/history/session', (req, res) => {
		try {
			const { title } = req.body;
			const sessionId = chatHistory.createSession(title);
			const session = chatHistory.getSession(sessionId);
			res.json({ success: true, session });
		} catch (e) {
			res.status(500).json({ success: false, error: e.message });
		}
	});

	/**
	 * 🗑️ حذف جلسة
	 * DELETE /api/history/session/:id
	 */
	app.delete('/api/history/session/:id', (req, res) => {
		try {
			const { id } = req.params;
			const deleted = chatHistory.deleteSession(id);
			res.json({ success: deleted });
		} catch (e) {
			res.status(500).json({ success: false, error: e.message });
		}
	});

	/**
	 * ⏪ استرجاع محادثة لما قبل رسالة معينة
	 * DELETE /api/history/session/:sessionId/revert/:messageId
	 */
	app.delete('/api/history/session/:sessionId/revert/:messageId', (req, res) => {
		try {
			const { sessionId, messageId } = req.params;
			const success = chatHistory.revertToMessage(sessionId, messageId);
			if (success) {
				res.json({ success: true, messages: chatHistory.getMessages(sessionId) });
			} else {
				res.status(404).json({ success: false, error: 'Session or message not found' });
			}
		} catch (e) {
			res.status(500).json({ success: false, error: e.message });
		}
	});

	/**
	 * ✏️ إعادة تسمية جلسة
	 * PUT /api/history/session/:id
	 */
	app.put('/api/history/session/:id', (req, res) => {
		try {
			const { id } = req.params;
			const { title } = req.body;
			const updated = chatHistory.renameSession(id, title);
			res.json({ success: updated });
		} catch (e) {
			res.status(500).json({ success: false, error: e.message });
		}
	});

	/**
	 * 💬 جلب رسائل جلسة
	 * GET /api/history/messages/:sessionId
	 */
	app.get('/api/history/messages/:sessionId', (req, res) => {
		try {
			const { sessionId } = req.params;

			// 1️⃣ أولاً: اجلب من chatHistory (نظام السجلات الجديد)
			const histMessages = chatHistory.getMessages(sessionId);

			// 2️⃣ ثانياً: أجلب من db.sessions (النظام القديم) لو كان عنده أكثر
			let dbMessages = [];
			try {
				if (loadDB) {
					const db = loadDB();
					dbMessages = db.sessions?.[sessionId]?.chat?.messages || [];
				}
			} catch (_) { /* ignore db read errors */ }

			// 3️⃣ اختر الأكثر اكتمالاً ودمج بدون تكرار
			let messages;
			if (histMessages.length >= dbMessages.length) {
				// chatHistory أكتمل — استخدمه
				messages = histMessages;
			} else {
				// db عنده أكتر — استخدمه وسوّف تتزامن المرة الجاية تلقائياً
				messages = dbMessages.map(m => ({
					id: m.id,
					role: m.role,
					content: m.content || '',
					timestamp: m.timestamp || m.ts || Date.now(),
					thinking: m.thinking || m.metadata?.thinking || '',
					metadata: m.metadata || {}
				}));
			}

			res.json({ success: true, messages });
		} catch (e) {
			res.status(500).json({ success: false, error: e.message });
		}
	});

	/**
	 * ➕ إضافة رسالة لجلسة
	 * POST /api/history/message
	 */
	app.post('/api/history/message', (req, res) => {
		try {
			const { sessionId, role, content, metadata } = req.body;
			const message = chatHistory.addMessage(sessionId, role, content, metadata);
			if (message) {
				res.json({ success: true, message });
			} else {
				res.status(404).json({ success: false, error: 'الجلسة غير موجودة' });
			}
		} catch (e) {
			res.status(500).json({ success: false, error: e.message });
		}
	});

	/**
	 * 📊 إحصائيات النظام
	 * GET /api/history/stats
	 */
	app.get('/api/history/stats', (req, res) => {
		try {
			const stats = chatHistory.getStats();
			res.json({ success: true, stats });
		} catch (e) {
			res.status(500).json({ success: false, error: e.message });
		}
	});


	// ═══════════════════════════════════════════════════════════════════
	// 🤖 COPILOT API ENDPOINTS
	// ═══════════════════════════════════════════════════════════════════

	/**
	 * 🤖 API Endpoint: Copilot Chat
	 * POST /api/copilot/chat
	 */
	app.post('/api/copilot/chat', async (req, res) => {
		try {
			const { message, context, language, sessionId } = req.body;

			const result = await copilotService.processRequest(
				message,
				context,
				language,
				sessionId || 'default'
			);

			res.json(result);

		} catch (error) {
			console.error('[Copilot] ❌ Error:', error);
			res.status(500).json({
				success: false,
				error: error.message
			});
		}
	});

	/**
	 * 📊 API Endpoint: Get Copilot Status
	 * GET /api/copilot/status
	 */
	app.get('/api/copilot/status', (req, res) => {
		try {
			res.json({
				success: true,
				status: copilotService.getStatus()
			});
		} catch (error) {
			res.status(500).json({ success: false, error: error.message });
		}
	});

	/**
	 * 📉 API Endpoint: Get Project Status

	/**
	 * 📥 API Endpoint: Download Project
	 * GET /api/project/download/:sessionId
	 */
	app.get('/api/project/download/:sessionId', async (req, res) => {
		try {
			const { sessionId } = req.params;
			const sessionData = activeSessions.get(sessionId);

			if (!sessionData) {
				return res.status(404).json({
					success: false,
					error: 'Session not found'
				});
			}

			if (sessionData.stage !== 'complete') {
				return res.status(400).json({
					success: false,
					error: 'Project not ready for download',
					currentStage: sessionData.stage
				});
			}

			if (!sessionData.zipPath) {
				return res.status(404).json({
					success: false,
					error: 'Project files not found'
				});
			}

			res.download(sessionData.zipPath, `${sessionData.projectId}.zip`);

		} catch (error) {
			console.error('[Project] ❌ Error downloading:', error);
			res.status(500).json({
				success: false,
				error: error.message
			});
		}
	});


	log('✅ Chat & Project Building API endpoints registered');
}
