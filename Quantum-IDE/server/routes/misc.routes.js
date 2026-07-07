import { log } from '../utils/logging.js';
import { githubService } from '../services/githubService.js';
import { copilotService } from '../services/copilotService.js';
import * as gitOps from '../core/gitOps.js';

export function setupMiscRoutes(app, {
    loadDB, saveDB, memories, knowledgeGraph,
    pluginService,
    MODE, VERSION, MODELS, ULTIMATE_CONFIG, AGENTS
}) {
// ═══════════════════════════════════════════════════════════════════
// 🌐 API ENDPOINTS (Missing Parts Fix)
// ═══════════════════════════════════════════════════════════════════

// 1. Config Endpoint (كان ناقص)
app.get("/api/config", (_req, res) => {
	res.json({
		ok: true,
		mode: MODE,
		version: VERSION,
		models: MODELS,
		features: Object.keys(ULTIMATE_CONFIG).filter(k => ULTIMATE_CONFIG[k]),
		agents: Object.entries(AGENTS).map(([key, val]) => ({ key, ...val }))
	});
});

// 🆕 Model Switcher API
app.get("/api/models", (_req, res) => {
	try {
		const cfg = globalThis._modelsConfig || {};
		const googleModels = cfg.OPENAI_MODELS_FALLBACK || [];
		// Read custom models dynamically from CUSTOM_PROVIDERS config
		const customProviders = cfg.CUSTOM_PROVIDERS || {};
		const customModelObjs = Object.values(customProviders)
			.flatMap(p => (p.models || []).map(m => ({ id: m.id, name: m.name || m.id })));
		const customModels = customModelObjs.map(m => m.id);
		const allModels = [...new Set([...googleModels, ...customModels])];
		// Build id→name map: Gemini models keep their id as name, custom use their name field
		const modelNames = {};
		googleModels.forEach(id => { modelNames[id] = id; });
		customModelObjs.forEach(({ id, name }) => { modelNames[id] = name; });
		// Active model — prefer state, fall back to MODELS proxy
		const activeModel = (cfg.state && cfg.state.OPENAI_MODEL_ID)
			|| cfg.OPENAI_MODEL_ID
			|| (cfg.MODELS && cfg.MODELS.BRAIN)
			|| 'gemini-2.5-flash';

		res.json({
			ok: true,
			active: activeModel,
			available: allModels,
			modelNames,
			models: cfg.MODELS || {}
		});
	} catch (e) {
		res.json({ ok: false, error: e.message });
	}
});

app.post("/api/models/switch", (req, res) => {
	try {
		const { model } = req.body;
		if (!model) return res.status(400).json({ ok: false, error: 'model required' });

		const cfg = globalThis._modelsConfig;
		if (!cfg) return res.status(500).json({ ok: false, error: 'models config not registered' });

		const googleModels = cfg.OPENAI_MODELS_FALLBACK || [];
		// Read custom models dynamically from CUSTOM_PROVIDERS config
		const customProviders = cfg.CUSTOM_PROVIDERS || {};
		const customModels = Object.values(customProviders)
			.flatMap(p => (p.models || []).map(m => m.id));
		const available = [...new Set([...googleModels, ...customModels])];

		if (available.length > 0 && !available.includes(model)) {
			return res.status(400).json({ ok: false, error: `Model '${model}' not in available list` });
		}

		// Switch via state function (live binding)
		if (cfg.setOpenAIModelID) {
			cfg.setOpenAIModelID(model);
		}
		log(`[ModelSwitcher] ✅ Switched to: ${model}`);
		res.json({ ok: true, success: true, active: model, activeModel: model });
	} catch (e) {
		res.status(500).json({ ok: false, error: e.message });
	}
});


// 2. Usage Endpoint (كان ناقص)
app.get("/api/usage", (_req, res) => {
	const db = loadDB();
	res.json({
		ok: true,
		sessions: Object.keys(db.sessions || {}).length,
		uptime: process.uptime(),
		memoryUsage: process.memoryUsage(),
		knowledgeGraph: {
			nodes: Object.keys(knowledgeGraph.graph.nodes || {}).length,
			successes: knowledgeGraph.graph.successes?.length || 0,
			failures: knowledgeGraph.graph.failures?.length || 0
		}
	});
});



// 3. Sessions List Endpoint (New)
app.get("/api/sessions", (_req, res) => {
	try {
		const db = loadDB();
		const sessions = Object.values(db.sessions || {}).map(s => ({
			id: s.id,
			name: s.title || 'مشروع جديد',
			status: s.project?.status || 'active',
			progress: s.project?.progress || 0,
			tasks: s.project?.tasks?.length || 0,
			completed: s.project?.completedTasks?.length || 0,
			lastUpdated: s.updatedAt ? new Date(s.updatedAt).toLocaleDateString('ar-EG') : 'الان',
			color: s.project?.color || '#6366f1' // Default color if not set
		}));
		res.json({ success: true, sessions });
	} catch (error) {
		res.status(500).json({ success: false, message: error.message });
	}
});




// 7. GitHub Integration Endpoints (Revolutionary)
app.post("/api/github/connect", async (req, res) => {
	try {
		const { token } = req.body;
		const user = await githubService.checkConnection(token);

		// Store token in session (simplified for now)
		const db = loadDB();
		// Assuming we attach it to the default session or similar
		if (db.sessions['default-session']) {
			db.sessions['default-session'].githubToken = token;
			db.sessions['default-session'].githubUser = user.login;
			saveDB(db);
		}

		res.json({ success: true, user });
	} catch (error) {
		res.status(401).json({ success: false, message: error.message });
	}
});

app.get("/api/github/repos", async (req, res) => {
	try {
		const db = loadDB();
		const token = db.sessions['default-session']?.githubToken;

		// Allow passing token via header or query if not in session
		const activeToken = token || req.headers['x-github-token'];

		if (!activeToken) {
			return res.status(401).json({ success: false, message: "No GitHub token found" });
		}

		githubService.setToken(activeToken);
		const repos = await githubService.getUserRepos();
		res.json({ success: true, repos });
	} catch (error) {
		res.status(500).json({ success: false, message: error.message });
	}
});

// ═══ 🔗 Git Local CLI Endpoints ═══
app.post("/api/git/:action", async (req, res) => {
	try {
		const { action } = req.params;
		const { cwd, message, files, branch, staged, file, n, hard, createNew } = req.body;
		if (!cwd) return res.status(400).json({ success: false, error: 'cwd مطلوب' });

		let result;
		switch (action) {
			case 'status': result = await gitOps.gitStatus(cwd); break;
			case 'diff': result = await gitOps.gitDiff(cwd, { staged, file }); break;
			case 'log': result = await gitOps.gitLog(cwd, n); break;
			case 'add': result = await gitOps.gitAdd(cwd, files); break;
			case 'commit': result = await gitOps.gitCommit(cwd, message); break;
			case 'branch': result = await gitOps.gitBranch(cwd); break;
			case 'checkout': result = await gitOps.gitCheckout(cwd, branch, createNew); break;
			case 'stash': result = await gitOps.gitStash(cwd, req.body.pop); break;
			case 'reset': result = await gitOps.gitReset(cwd, { hard, file }); break;
			case 'overview': result = await gitOps.gitOverview(cwd); break;
			case 'init': result = await gitOps.gitInit(cwd); break;
			case 'quick-commit': result = await gitOps.gitQuickCommit(cwd, message, files); break;
			default: return res.status(400).json({ success: false, error: `Unknown action: ${action}` });
		}
		res.json(result);
	} catch (error) {
		res.status(500).json({ success: false, error: error.message });
	}
});

// 8. Plugin System Endpoints (Revolutionary)
app.get("/api/plugins", (req, res) => {
	try {
		const plugins = pluginService.getAllPlugins();
		res.json({ success: true, plugins });
	} catch (error) {
		res.status(500).json({ success: false, message: error.message });
	}
});

app.post("/api/plugins/reload", async (req, res) => {
	try {
		await pluginService.loadPlugins();
		const plugins = pluginService.getAllPlugins();
		res.json({ success: true, plugins, message: "Plugins reloaded successfully" });
	} catch (error) {
		res.status(500).json({ success: false, message: error.message });
	}
});

// 9. AI Copilot Endpoints (Final Step)
app.post("/api/copilot/chat", async (req, res) => {
	try {
		const { message, context, language } = req.body;
		const response = await copilotService.processRequest(message, context || '', language || 'plaintext');
		res.json({ success: true, response });
	} catch (error) {
		res.status(500).json({ success: false, message: error.message });
	}
});

app.get("/api/github/contents", async (req, res) => {
	try {
		const { owner, repo, path } = req.query;
		const db = loadDB();
		const token = db.sessions['default-session']?.githubToken || req.headers['x-github-token'];

		if (!token) return res.status(401).json({ message: "Unauthorized" });

		githubService.setToken(token);
		const content = await githubService.getRepoContents(owner, repo, path || '');
		res.json({ success: true, content });
	} catch (error) {
		res.status(500).json({ success: false, message: error.message });
	}
});

// 🆕 Create Session Endpoint
app.post("/api/session/create", (req, res) => {
	try {
		const { id, title, chat, project, createdAt, updatedAt } = req.body;
		const db = loadDB();
		const sessionId = id || Date.now().toString();

		// If exists, return it
		if (db.sessions[sessionId]) {
			return res.json({ success: true, session: db.sessions[sessionId] });
		}

		// Create new
		const newSession = {
			id: sessionId,
			title: title || 'New Session',
			chat: chat || { messages: [] },
			project: project || { versions: [], status: 'idle' },
			createdAt: createdAt || Date.now(),
			updatedAt: updatedAt || Date.now(),
			logs: []
		};

		db.sessions[sessionId] = newSession;
		saveDB(db);

		res.json({ success: true, session: newSession });
	} catch (error) {
		res.status(500).json({ success: false, message: error.message });
	}
});

// 🚀 NEW: Standard Chat Endpoint (JSON) - Fixes Missing /api/message
// 🚀 NEW: Sessions Management
app.get("/api/sessions", (req, res) => {
	try {
		const db = loadDB();
		const sessionsList = Object.values(db.sessions).map(s => ({
			id: s.id,
			title: s.title || (s.id === 'default-session' ? 'الجلسة الرئيسية' : 'محادثة جديدة'),
			lastMessage: s.chat.messages[s.chat.messages.length - 1]?.content || '',
			updatedAt: s.updatedAt || Date.now()
		})).sort((a, b) => b.updatedAt - a.updatedAt);

		res.json({ success: true, sessions: sessionsList });
	} catch (error) {
		res.status(500).json({ success: false, message: error.message });
	}
});

app.delete("/api/sessions/:id", (req, res) => {
	try {
		const { id } = req.params;
		const db = loadDB();

		if (id === 'default-session') {
			// ♻️ Reset default session instead of erroring
			if (db.sessions[id]) {
				db.sessions[id].chat.messages = [];
				db.sessions[id].title = "محادثة جديدة";
				saveDB(db);
				return res.json({ success: true, message: "Default session reset" });
			}
		}

		if (db.sessions[id]) {
			delete db.sessions[id];
			// Cleanup memory too
			if (memories.has(id)) memories.delete(id);
			saveDB(db);
			res.json({ success: true, message: "Session deleted" });
		} else {
			res.status(404).json({ success: false, message: "Session not found" });
		}
	} catch (error) {
		res.status(500).json({ success: false, message: error.message });
	}
});


}
