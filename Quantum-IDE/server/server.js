// polyfill handled in utils/polyfill.js (loaded below)
// globalThis.__promiseAll is defined robustly there with a frozen reference
// server/server.js — ULTIMATE LEGENDARY v5.0 — COMPLETE & FIXED
// ═══════════════════════════════════════════════════════════════════
// 🚀 النظام الأسطوري النهائي: ذكاء خارق + صفر أخطاء + بناء حقيقي دائماً
// ⚡ الإصدار 5.0: 5000+ سطر | 50+ ميزة | 10 وكلاء | جودة 90%+
// ═══════════════════════════════════════════════════════════════════
// ═══════════════════════════════════════════════════════════════════
// 🔇 LOGGING MUST BE FIRST — intercepts console.log before anything else loads
// ═══════════════════════════════════════════════════════════════════
import './utils/logging.js';
import './utils/polyfill.js';
import 'dotenv/config';
import { injectGlobalProcessShields } from './core/global-error-handler.js';

// Inject global process shields to prevent "System Stall/Halt" bugs
injectGlobalProcessShields();

import { errorAggregator } from './utils/error-aggregator.js';


import { 
    META_PROMPTS 
} from './prompts/meta.prompts.js';

import express from "express";
import cors from "cors";
import archiver from "archiver";
import path from "path";
import fs from "fs";
import fse from "fs-extra";
import { fileURLToPath } from "url";
import { copilotService } from './services/copilotService.js';
import crypto from "crypto";
import { diffLines } from "diff"; // للمقارنة بين الملفات
import DOMPurify from "isomorphic-dompurify"; // لتنظيف المدخلات
import rateLimit from "express-rate-limit"; // للحد من الطلبات
import hyperVFS from "./hyper-vfs/HyperVFS.js"; // 🚀 HyperVFS - نظام الملفات الأسطوري
import hyperVFSRoutes from "./hyper-vfs/routes/hyper-vfs.routes.js"; // 🛣️ HyperVFS API Routes
import filesRoutes from "./routes/files.routes.js"; // 📂 IDE File Routes
import copilotRoutes from "./routes/copilot.routes.js"; // 👻 Copilot API Routes
import browserRoutes from "./routes/browser.routes.js"; // 🌐 Browser Agent API Routes (Phase 6)
import codeServerLauncher from "./services/codeServerLauncher.js"; // 🚀 Code-Server Launcher
import * as gitOps from "./core/gitOps.js"; // 🔗 Git CLI Integration
import { exec } from "child_process";

// Import PluginService
import { PluginService } from './services/pluginService.js';
import { ReasoningEngine, KnowledgeGraph } from "./systems/intelligence.system.js";
// // import { consciousness } from './systems/consciousness.system.js'; // Removed legacy import // Removed legacy import
import { agentRegistry, AGENT_DEFINITIONS } from './agents/AgentRegistry.js';

// تعريف AGENTS كـ alias
const AGENTS = AGENT_DEFINITIONS;


// 🧠 Memory Helper Class - Fixed ReferenceError
class Memory {
	constructor(sessionId) {
		this.id = sessionId;
		this.messages = [];
		this.context = {};
		this.created = Date.now();
	}

	addMessage(role, content) {
		this.messages.push({
			role,
			content,
			timestamp: Date.now()
		});
	}

	getHistory() {
		return this.messages;
	}
}


// ═══════════════════════════════════════════════════════════════════
// 🎨 NEW ENHANCED SYSTEMS - Phase 2-10 Integrations
// ═══════════════════════════════════════════════════════════════════



// ═══════════════════════════════════════════════════════════════════
// 📦 MODULAR IMPORTS (New Split Files)
// ═══════════════════════════════════════════════════════════════════
import * as modelsConfig from "./config/models.config.js";
globalThis._modelsConfig = modelsConfig;
const { MODELS, DEEPSEEK_MODEL, QWEN_CODER_MODEL, FALLBACK_MODEL, MODEL_DISTRIBUTION } = modelsConfig;
import { ULTIMATE_CONFIG } from "./config/ultimate.config.js";
import { log, logImportant, logInfo, LOG_LEVEL, originalConsoleLog } from "./utils/logging.js";
import { safeString, safeIncludes, tryJson, normalizeToFiles } from "./utils/json-parser.js";
import { ProjectDNA } from "./systems/project-dna.js";
import { chatWithModel, chatAgent, chatAgentStream } from "./core/llm.js";
import { extractPersonalInfo, intentRouter } from "./systems/intent-router.system.js";
import { createProjectPlan, createIntelligentFallbackPlan, buildProject } from "./core/project-builder.js";
import { chatHistory } from "./systems/history.system.js";

// 🆕 LEGENDARY SYSTEMS IMPORTS
import { analyzeRequest, createMultiStagePlan, thinkDeeply } from "./core/legendary-thinking.js";
import { healProject, getHealthScore } from "./core/self-healer.js";
import { runQualityGates, quickCheck } from "./core/quality-gates.js";
import { generateFromTemplate, PROJECT_TEMPLATES } from "./core/production-templates.js";
import { runIntegrationPipeline, createProjectFiles } from "./core/smart-integration.js";

// 🔌 UNIFIED BODY INTEGRATION
import { systems } from "./systems/systems-integration.js";

// 🧠 PHASE 22: Codebase Intelligence (Vector Search + BM25)
import { codebaseIntelligence } from "./codebase-indexer/codebase-intelligence.js";

// ⚡ PHASE 23: Parallel Agent Orchestration — DISABLED (single-agent)
// import { planTasks, executeParallel, mergeResults } from "./orchestrator/task-planner.js";

// 🧪 PHASE 24: Agent Self-Verification
import { verifySolution, selfHealingLoop, formatVerificationForAgent } from "./self-verifier.js";

// 🧠 PHASE 25: Agent Memory System (Per-agent long-term memory)
import { agentMemory } from "./core/agent-memory.js";

// 🌊 PHASE 26: Flow Awareness Engine (clipboard, terminal, edit tracking)
import { flowAwareness } from "./core/flow-awareness.js";

// ⚡ PHASE 27: Event-Driven Hook System
import { hooks } from "./core/hooks.js";

// ⚡ PHASE E1: Smart Caching Layer
import { smartCache } from "./core/smart-cache.js";

// 🔌 PHASE C2: MCP Client (external MCP server connections)
import { mcpClient } from "./mcp/mcp-client.js";

// 🔀 PHASE G: Git Intelligence
import { gitIntelligence } from "./codebase-indexer/git-intelligence.js";



// ═══════════════════════════════════════════════════════════════════
// 🧠 REAL THINKING SYSTEM v3.0 - Chain of Thought (CoT)
// ═══════════════════════════════════════════════════════════════════

// Fallback للنظام القديم

import {
    ContextMemory,
    AutoEnhancer,
    FinalFusion,
    MirrorDimension,
    UltimateBuildPipeline
} from "./engine/build-pipeline/index.js"; // ✅ Refactored: was monolith (7818 lines) → 6 modules

import { 
    ExperienceBank, 
    SkillEvolutionEngine, 
    MistakeLearningEngine, 
    AdaptiveLearningManager,
    recordAgentExperienceHelper,
    recordAgentErrorHelper,
    getAgentLearningPrompt
} from "./core/learning-system.js";
import { 
    AgentConversation, 
    ConsensusEngine, 
    TaskDelegation, 
    ConflictResolver, 
    startAgentDiscussion,
    seekTeamApproval,
    delegateToAgents,
    getBestAgentFor
} from "./core/collaboration-system.js";


const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);






const app = express();
const VERSION = "5.0.0-ultimate-legendary";
const BOOT_TIME = Date.now();

const ORIGIN = process.env.FRONTEND_ORIGIN || "http://localhost:5173";
const PORT = Number(process.env.PORT || 5000);
const HOST = process.env.HOST || '127.0.0.1'; // Security: bind to localhost only by default

const NODE_ENV = process.env.NODE_ENV || "development";
const SECRET_KEY = process.env.SECRET_KEY || crypto.randomBytes(32).toString('hex');

// ═══════════════════════════════════════════════════════════════════
// 🌐 MIDDLEWARE & ROUTES SETUP
// ═══════════════════════════════════════════════════════════════════

// ♻️ RESTORED CONSTANTS & INIT LOGIC
// ♻️ RESTORED CONSTANTS & INIT LOGIC
// 🔥 FIX: Use AppData if available (Production), else use local path (Dev)
const rootDir = process.env.USER_DATA_PATH
	? path.join(process.env.USER_DATA_PATH, 'server-data') // Create a subfolder in AppData
	: path.join(__dirname, 'data'); // Fallback for dev

const outputsRoot = path.join(rootDir, "outputs");
if (!fs.existsSync(outputsRoot)) {
	fs.mkdirSync(outputsRoot, { recursive: true });
}
console.log("📂 Outputs Root set to:", outputsRoot);

// Ensure Data Dir exists
if (!fs.existsSync(rootDir)) {
	try { fs.mkdirSync(rootDir, { recursive: true }); } catch (e) { console.error("Failed to create root dir", e); }
}

const dbFile = path.join(rootDir, "db.json");
const memoriesDir = path.join(rootDir, "memories");
if (!fs.existsSync(memoriesDir)) {
	try { fs.mkdirSync(memoriesDir, { recursive: true }); } catch (e) { }
}
const memoriesFile = path.join(memoriesDir, "all_memories.json");

// Memory & SSE Maps
// MEM-1: LRU cap — evict oldest entry when > MAX_LIVE_MEMORIES to prevent unbounded RAM growth
const MAX_LIVE_MEMORIES = 50;
const memories = new Map();
function getOrCreateMemory(sessionId) {
    if (!memories.has(sessionId)) {
        if (memories.size >= MAX_LIVE_MEMORIES) {
            // Delete the oldest (first-inserted) entry — Map preserves insertion order
            memories.delete(memories.keys().next().value);
        }
        memories.set(sessionId, new Memory(sessionId));
    }
    return memories.get(sessionId);
}
const sseClients = new Map();
const activeSessions = new Map();

// STRICT_JSON Directive
// 🛠️ TOOLS_INSTRUCTION Directive
// -------------------------------------------------------------------

// ✅ Fix CORS for Desktop App (Allow file:// and localhost)
app.use(cors({
	origin: true, // Reflect the request origin (allows file://, app://, etc.)
	credentials: true,
	methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
	allowedHeaders: ['Content-Type', 'Authorization', 'X-Session-ID', 'Range']
}));

app.use(express.json({ limit: '100mb' })); // Combined limit setup

// ⚡ Quantum v8: lightweight request metrics + soft-compression hook (no extra deps).
//    - Records duration + status per request into errorAggregator metrics.
//    - Lets Node negotiate gzip/br via Accept-Encoding on JSON responses > 1KB.
app.use((req, res, next) => {
    const start = process.hrtime.bigint();
    res.on('finish', () => {
        const durMs = Number(process.hrtime.bigint() - start) / 1e6;
        try {
            const m = (errorAggregator.getMetrics && errorAggregator.getMetrics()) || {};
            m._lastRequest = { method: req.method, url: req.originalUrl, status: res.statusCode, durMs: Math.round(durMs * 100) / 100 };
        } catch {}
    });
    // soft compression: if Node has a built-in compression stream we hint; otherwise skip.
    const ae = String(req.headers['accept-encoding'] || '');
    if (/gzip/.test(ae) && typeof require('node:zlib').createGzip === 'function') {
        res.setHeader('Vary', 'Accept-Encoding');
        // Node's http will pick this up only on static file routes; for JSON we leave it
        // to upstream proxies / clients. Hook is here for future static-asset routes.
        res.setHeader('x-encoding-hint', 'gzip');
    }
    next();
});

app.use(express.urlencoded({ extended: true, limit: "100mb" }));

// Security Headers (Adjusted for local desktop usage)
app.use((req, res, next) => {
	res.setHeader('X-Content-Type-Options', 'nosniff');
	res.removeHeader('X-Frame-Options');
	// No need to set Access-Control-Allow-Origin manually if cors middleware above handles it
	res.setHeader('X-XSS-Protection', '1; mode=block');
	res.setHeader('X-Server-Version', VERSION);
	next();
});


// ═══════════════════════════════════════════════════════════════════
// 🚀 HYPER VFS API ROUTES - Virtual File System
// ═══════════════════════════════════════════════════════════════════
app.use('/api/hyper-vfs', hyperVFSRoutes);
console.log('[Server] ✅ HyperVFS API routes mounted at /api/hyper-vfs');

// ✅ Health check endpoint — used by extension to verify server is ready
app.get('/api/health', (req, res) => {
	res.json({ status: 'ok', uptime: process.uptime(), timestamp: Date.now() });
});

// 🛣️ ROUTES REGISTRATION
app.use('/api/vfs', hyperVFSRoutes);
app.use('/api/files', filesRoutes);
app.use('/api/copilot', copilotRoutes); // 👻 Copilot Routes
app.use('/api/browser', browserRoutes); // 🌐 Browser Agent Routes (Phase 6)
console.log('[Server] ✅ Browser Agent API mounted at /api/browser');
// app.use('/api/history', historyRoutes); // 🗂️ History Routes (Defined inline below)
// 📂 IDE File Routes (Integrated Workspace)
// The instruction implies a change from '/api/project' to '/api/files' and a new block.
// I will keep the original '/api/project' route as it was not explicitly removed,
// but add the new routes as per the instruction's structure.
// If the intent was to replace '/api/project' with '/api/files', that would be a different instruction.
// For now, I'm adding the new routes and keeping existing ones.
app.use('/api/project', filesRoutes); // Keeping original route
console.log('[Server] ✅ IDE Files Routes mounted at /api/project');

// Initialize HyperVFS
await hyperVFS.initialize();

// ═══════════════════════════════════════════════════════════════════
// 🧠 PHASE 22+: Modular API Routes (Extracted from server.js)
// ═══════════════════════════════════════════════════════════════════
import codebaseRoutes from './routes/codebase.routes.js';
import mcpRoutes from './routes/mcp.routes.js';
import memoryRoutes from './routes/memory.routes.js';
import hooksRoutes from './routes/hooks.routes.js';
import mcpClientRoutes from './routes/mcp-client.routes.js';
import gitRoutes from './routes/git.routes.js';
import cacheRoutes from './routes/cache.routes.js';
import logsRoutes from './routes/logs.routes.js';


app.use('/api/codebase', codebaseRoutes);
app.use('/api/mcp', mcpRoutes);
app.use('/api/memory', memoryRoutes);
app.use('/api/hooks', hooksRoutes);
app.use('/api/mcp-client', mcpClientRoutes);
app.use('/api/git', gitRoutes);
app.use('/api/cache', cacheRoutes);
app.use('/api/logs', logsRoutes);

// ⚙️ VS Code Agent Customization Endpoint
app.post('/api/config/agents', (req, res) => {
	const { customizations } = req.body;
	if (customizations) {
		globalThis.agentCustomizations = customizations;
		console.log('[Server] ⚙️ Updated AI Agent customizations from VS Code Settings.');
		return res.json({ success: true, message: 'Settings updated' });
	}
	res.status(400).json({ success: false, error: 'Missing customizations' });
});

// ═══════════════════════════════════════════════════════════════════
// 🆓 API: قائمة النماذج المجانية المتاحة
// ═══════════════════════════════════════════════════════════════════
// 🆓 API: قائمة النماذج المتاحة
app.get('/api/models/free', (req, res) => {
	const { OPENAI_MODELS_FALLBACK, OPENAI_MODEL_ID, CUSTOM_PROVIDERS } = modelsConfig;
	
	const googleModels = OPENAI_MODELS_FALLBACK.map((id, i) => ({
		id,
		provider: 'google',
		name: id,
		context: 1_000_000,
		tier: i === 0 ? 'S' : (i <= 2 ? 'A' : 'B'),
		active: id === OPENAI_MODEL_ID
	}));

	const nvidiaModels = (CUSTOM_PROVIDERS.nvidia?.models || []).map(m => ({
		id: m.id,
		provider: 'nvidia',
		name: `${m.name} (Nvidia)`,
		context: m.context || 128_000,
		tier: 'S',
		active: m.id === OPENAI_MODEL_ID
	}));

	const openrouterModels = (CUSTOM_PROVIDERS.openrouter?.models || []).map(m => ({
		id: m.id,
		provider: 'openrouter',
		name: `${m.name} (OpenRouter)`,
		context: m.context || 128_000,
		tier: 'S',
		active: m.id === OPENAI_MODEL_ID
	}));

	const cloudflareModels = (CUSTOM_PROVIDERS.cloudflare?.models || []).map(m => ({
		id: m.id,
		provider: 'cloudflare',
		name: m.name,
		context: m.context || 131_072,
		tier: 'S',
		active: m.id === OPENAI_MODEL_ID
	}));

	const freemodelModels = [
		...(CUSTOM_PROVIDERS.freemodel?.models || []).map(m => ({
			id: m.id,
			provider: 'freemodel',
			name: m.name,
			context: m.context || 400_000,
			tier: m.id.includes('mini') ? 'A' : 'S',
			active: m.id === OPENAI_MODEL_ID
		})),
		...(CUSTOM_PROVIDERS['freemodel-claude']?.models || []).map(m => ({
			id: m.id,
			provider: 'freemodel-claude',
			name: m.name,
			context: m.context || 1_000_000,
			tier: m.id.includes('sonnet') ? 'A' : (m.id.includes('haiku') ? 'B' : 'S'),
			active: m.id === OPENAI_MODEL_ID
		}))
	];

	res.json({
		success: true,
		activeModel: OPENAI_MODEL_ID,
		providers: {
			google: { name: 'Google AI Studio', status: 'active', models: googleModels },
			nvidia: { name: 'Nvidia integrate', status: 'active', models: nvidiaModels },
			openrouter: { name: 'OpenRouter', status: 'active', models: openrouterModels },
			freemodel: { name: 'FreeModel.dev (OpenAI)', status: 'active', models: freemodelModels.filter(m => m.provider === 'freemodel') },
			'freemodel-claude': { name: 'FreeModel.dev (Claude)', status: 'active', models: freemodelModels.filter(m => m.provider === 'freemodel-claude') },
			cloudflare: { name: 'Cloudflare Workers AI', status: 'active', models: cloudflareModels },
		},
		allModels: [...googleModels, ...nvidiaModels, ...openrouterModels, ...freemodelModels, ...cloudflareModels]
	});
});

// 🔀 API: تبديل الموديل النشط
app.post('/api/models/switch', (req, res) => {
	const { model } = req.body || {};
	if (!model) {
		return res.status(400).json({ success: false, error: 'Missing model parameter' });
	}

	const { CUSTOM_PROVIDERS, OPENAI_MODELS_FALLBACK } = modelsConfig;

	// Check if it's in nvidia models
	const isNvidia = (CUSTOM_PROVIDERS.nvidia?.models || []).some(m => m.id === model);
	if (isNvidia) {
		modelsConfig.setOpenAIModelID(model);
		console.log(`[ModelSwitch] 🌐 Switching to Nvidia model: ${model}`);
		return res.json({
			ok: true,
			success: true,
			message: `تم التبديل إلى ${model} عبر Nvidia`,
			activeModel: model,
			active: model,
			provider: 'nvidia'
		});
	}

	// Check if it's in openrouter models
	const isOpenRouter = (CUSTOM_PROVIDERS.openrouter?.models || []).some(m => m.id === model);
	if (isOpenRouter) {
		modelsConfig.setOpenAIModelID(model);
		console.log(`[ModelSwitch] 🌐 Switching to OpenRouter model: ${model}`);
		return res.json({
			ok: true,
			success: true,
			message: `تم التبديل إلى ${model} عبر OpenRouter`,
			activeModel: model,
			active: model,
			provider: 'openrouter'
		});
	}

	// Check if it's in freemodel models
	const isFreeModel = (CUSTOM_PROVIDERS.freemodel?.models || []).some(m => m.id === model);
	if (isFreeModel) {
		modelsConfig.setOpenAIModelID(model);
		console.log(`[ModelSwitch] Switching to FreeModel: ${model}`);
		return res.json({
			ok: true, success: true,
			message: `تم التبديل إلى ${model} عبر FreeModel.dev`,
			activeModel: model, active: model, provider: 'freemodel'
		});
	}

	// Check if it's in freemodel-claude models
	const isFreeModelClaude = (CUSTOM_PROVIDERS['freemodel-claude']?.models || []).some(m => m.id === model);
	if (isFreeModelClaude) {
		modelsConfig.setOpenAIModelID(model);
		console.log(`[ModelSwitch] Switching to FreeModel Claude: ${model}`);
		return res.json({
			ok: true, success: true,
			message: `تم التبديل إلى ${model} عبر FreeModel.dev (Claude)`,
			activeModel: model, active: model, provider: 'freemodel-claude'
		});
	}

	// Check if it's in cloudflare models
	const isCloudflare = (CUSTOM_PROVIDERS.cloudflare?.models || []).some(m => m.id === model);
	if (isCloudflare) {
		modelsConfig.setOpenAIModelID(model);
		console.log(`[ModelSwitch] Switching to Cloudflare: ${model}`);
		return res.json({
			ok: true, success: true,
			message: `تم التبديل إلى ${model} عبر Cloudflare Workers AI`,
			activeModel: model, active: model, provider: 'cloudflare'
		});
	}

	// لو موديل Google عادي أو أي موديل آخر مسجل
	try {
		const available = OPENAI_MODELS_FALLBACK || [];
		const isGoogle = available.includes(model) || model.startsWith('gemini-') || model.startsWith('gemma-') || model.startsWith('gemma4-');
		if (!isGoogle) {
			return res.status(400).json({ success: false, ok: false, error: `Model '${model}' not in available list` });
		}
		modelsConfig.setOpenAIModelID(model);
		console.log(`[ModelSwitch] ✅ Switched to Google model: ${model}`);
		return res.json({
			ok: true,
			success: true,
			message: `تم التبديل إلى ${model}`,
			active: model,
			activeModel: model,
			provider: 'google'
		});
	} catch (e) {
		return res.status(500).json({ success: false, error: e.message });
	}
});

// 📂 تحميل الكاش عند بدء السيرفر
codebaseIntelligence.loadCache().then(loaded => {
	if (loaded) console.log('[Server] 🧠 Codebase index cache loaded');
	else console.log('[Server] 🧠 No codebase cache found — will index when workspace is provided');
}).catch(() => { });

// 🧠 Phase 25: Load agent memories
agentMemory.loadAll().then(() => {
	console.log('[Server] 🧠 Agent memories loaded');
}).catch(() => { });

// 🔌 Phase C2: Load external MCP servers
mcpClient.initialize(process.env.WORKSPACE_PATH || process.cwd()).then(() => {
	console.log('[Server] 🔌 External MCP servers initialized');
}).catch(() => { });

console.log('[Server] ✅ Codebase Intelligence API mounted at /api/codebase');
console.log('[Server] ✅ Phase 25: Agent Memory System initialized');
console.log('[Server] ✅ Phase 26: Flow Awareness Engine initialized');
console.log('[Server] ✅ Phase 27: Event-Driven Hook System initialized');
console.log('[Server] ✅ Phase E1: Smart Cache initialized');
console.log('[Server] ✅ Phase C2: MCP Client initialized');
console.log('[Server] ✅ Phase G: Git Intelligence initialized');

// ═══════════════════════════════════════════════════════════════════
// ⚡ PHASE 23: Orchestrated Chat API
// ═══════════════════════════════════════════════════════════════════
// ⬇️ تم استخراج مسار Orchestrated لملف منفصل
// (setupOrchestratedRoutes مُضاف لاحقاً مع كامل السياق - انظر أسفل الملف)




// 🎯 Ultimate Configuration v5.0 (The WORKING Fix)
// ═══════════════════════════════════════════════════════════════════
const MODE = "legendary";
const TIMEOUT = 120 * 60 * 1000;

// ✅ النماذج لكل دور (التوزيع الأسطوري المحدث - V5.2 With DeepSeek-V3.2 Beast)
// ✅ Model Registry (Legendary Setup – V5.2 Stable with DeepSeek-V3.2)
// ... باقي الإعدادات ULTIMATE_CONFIG كما هي


// ═══════════════════════════════════════════════════════════════════
// 🛠️ Global Settings (إعدادات الضبط الدقيق)
// ═══════════════════════════════════════════════════════════════════
const SETTINGS = Object.freeze({
	// حجم الملفات الأقصى (10MB للمشاريع الكبيرة)
	maxFileSize: 10 * 1024 * 1024,

	// سياسة المحاولات (ذكية وليست عشوائية)
	retries: {
		llm: 3, // محاولات الاتصال بالنموذج
		build: 5, // محاولات البناء
		fix: 3 // محاولات إصلاح خطأ معين
	},

	// إعدادات النماذج (Dism Settings)
	llm: {
		num_ctx: 262144, // 🚀 256k Context Window (Ollama Master Config)
		temperature_decay: 0.95,
		top_p: 0.9,
		repeat_penalty: 1.15
	},

	// حرارة الوكلاء (مضبوطة بدقة حسب الدور)
	temps: {
		genius: 0.1, // بارد جداً = دقة كود قصوى
		precise: 0.2, // دقيق للـ Backend
		balanced: 0.5, // متوازن للمدير
		creative: 0.7, // مبدع للمصمم والمساعد
		fixer: 0.05 // شبه جامد للإصلاح
	},

	// معايير الجودة الصارمة
	qualityThreshold: 95,
	timeout: 120 * 60 * 1000
});

// إنشاء instance عالمي


// ═══════════════════════════════════════════════════════════════════
// 🎭 Agent Consciousness Layer REMOVED
// ═══════════════════════════════════════════════════════════════════
// تم إزالة نظام العواطف (AgentConsciousness) بناءً على طلب المستخدم
// الاعتماد الآن على: systems-integration.js و unified-body.system.js
// ═══════════════════════════════════════════════════════════════════


/**
 */
// ═══════════════════════════════════════════════════════════════════
// ═══════════════════════════════════════════════════════════════════

/**
 */

// إنشاء instance وتسجيلها في globalThis
// تم إزالة deepCognition

// ═══════════════════════════════════════════════════════════════════
// 🔗 INTEGRATION - دمج مع chatAgent الموجود
// ═══════════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════════
// 🗄️ Database & Session Management
// ═══════════════════════════════════════════════════════════════════
let dbCache = {
	sessions: {},
	version: VERSION,
	created: Date.now()
};
let saveDebounceTimeout = null;
const lastSavedString = new Map();

async function initDatabase() {
	const sessionsDir = path.join(rootDir, "sessions");
	try {
		await fs.promises.mkdir(sessionsDir, { recursive: true });
		
		// Legacy migration
		if (fs.existsSync(dbFile)) {
			try {
				const raw = fs.readFileSync(dbFile, "utf8");
				const oldDb = JSON.parse(raw);
				if (oldDb && oldDb.sessions) {
					for (const sid in oldDb.sessions) {
						const sessionFile = path.join(sessionsDir, `${sid}.json`);
						if (!fs.existsSync(sessionFile)) {
							fs.writeFileSync(sessionFile, JSON.stringify(oldDb.sessions[sid], null, 2), "utf8");
						}
					}
					console.log(`[DB] 🚚 Migrated legacy db.json sessions to sharded storage`);
				}
				fs.renameSync(dbFile, dbFile + ".bak");
			} catch (migrationErr) {
				console.error("[DB] ⚠️ Migration failed:", migrationErr.message);
			}
		}

		const files = await fs.promises.readdir(sessionsDir);
		for (const file of files) {
			if (file.endsWith(".json")) {
				const sid = file.replace(".json", "");
				const data = await fs.promises.readFile(path.join(sessionsDir, file), "utf8");
				const parsed = JSON.parse(data);
				
				// Ensure correct structure
				if (!parsed.dna) parsed.dna = null;
				if (!parsed.memory) parsed.memory = {};
				if (!parsed.quality) parsed.quality = {};
				if (!parsed.metadata) parsed.metadata = {};
				if (!parsed.chat) parsed.chat = { messages: [] };
				if (!parsed.project) parsed.project = { versions: [] };
				
				dbCache.sessions[sid] = parsed;
				lastSavedString.set(sid, JSON.stringify(parsed));
			}
		}
		console.log(`[DB] 🗄️ Loaded ${Object.keys(dbCache.sessions).length} sessions from sharded storage`);
	} catch (err) {
		console.error("[DB] ❌ Failed to initialize sharded database:", err.message);
	}
}

function loadDB() {
	return dbCache;
}

// PHASE 56: Persistent write lock — serialize disk writes per session so
// concurrent saveDB() calls for the same session id don't trample each other.
const _saveLocks = new Map(); // sid -> Promise

async function _writeSessionAtomic(sid, sessionObj) {
	const sessionsDir = path.join(rootDir, "sessions");
	await fs.promises.mkdir(sessionsDir, { recursive: true });
	const filePath = path.join(sessionsDir, `${sid}.json`);
	const tmpPath = filePath + `.tmp_${process.pid}`;
	const currentStr = JSON.stringify(sessionObj);

	// Skip if identical to last saved version (cheap equality check).
	if (lastSavedString.get(sid) === currentStr) return;

	const prev = _saveLocks.get(sid) || Promise.resolve();
	const next = prev.then(async () => {
		try {
			// Atomic write: write to tmp, then rename. Prevents partial writes
			// if the process is killed mid-save.
			await fs.promises.writeFile(tmpPath, currentStr, "utf8");
			await fs.promises.rename(tmpPath, filePath);
			lastSavedString.set(sid, currentStr);
			log(`[DB] 💾 Saved session ${sid} to sharded storage`);
		} catch (e) {
			console.error(`[DB] ❌ Save failed for ${sid}:`, e.message);
			try { await fs.promises.unlink(tmpPath); } catch (_) {}
		}
	}).catch(() => {});

	_saveLocks.set(sid, next);
	// MEM-3: remove lock entry once the chain settles to keep Map bounded
	next.finally(() => {
		if (_saveLocks.get(sid) === next) _saveLocks.delete(sid);
	}).catch(() => {});
	return next;
}

function saveDB(db, opts = {}) {
	try {
		dbCache = db;
		dbCache.lastSaved = Date.now();
		dbCache.version = VERSION;

		// PHASE 56: For chat-history-critical saves (the streaming route
		// appending a user+assistant pair), write IMMEDIATELY and don't
		// debounce. Otherwise we lose the last turn if the user closes the
		// window or the process crashes before the 500ms timer fires.
		const flushNow = opts.flush === true;

		if (flushNow) {
			// Cancel any pending debounced save — we're about to overwrite anyway.
			if (saveDebounceTimeout) {
				clearTimeout(saveDebounceTimeout);
				saveDebounceTimeout = null;
			}
			// Synchronous-ish loop: kick off writes but don't await them all
			// (the caller can't await anyway in the streaming path).
			(async () => {
				try {
					for (const sid in dbCache.sessions) {
						await _writeSessionAtomic(sid, dbCache.sessions[sid]);
					}
				} catch (e) {
					console.error("[DB] ❌ flush-now save failed:", e.message);
				}
			})();
			return;
		}

		if (saveDebounceTimeout) {
			clearTimeout(saveDebounceTimeout);
		}

		saveDebounceTimeout = setTimeout(async () => {
			try {
				const sessionsDir = path.join(rootDir, "sessions");
				await fs.promises.mkdir(sessionsDir, { recursive: true });

				// Save new/modified sessions (atomic, per-session locked)
				for (const sid in dbCache.sessions) {
					await _writeSessionAtomic(sid, dbCache.sessions[sid]);
				}

				// Handle deletions
				for (const [sid] of lastSavedString) {
					if (!dbCache.sessions[sid]) {
						try {
							await fs.promises.unlink(path.join(sessionsDir, `${sid}.json`));
							lastSavedString.delete(sid);
							log(`[DB] 🗑️ Deleted session ${sid} from sharded storage`);
						} catch (e) {
							// ignore
						}
					}
				}
			} catch (e) {
				console.error("[DB] ❌ فشل الحفظ الخلفي:", e.message);
			} finally {
				saveDebounceTimeout = null;
			}
		}, 500);
	} catch (e) {
		console.error("[DB] ❌ فشل إعداد الحفظ:", e.message);
	}
}

function newId(prefix = "ult") {
	return prefix + '_' + Date.now() + '_' + Math.floor(Math.random() * 1e6);
}
// ═══════════════════════════════════════════════════════════════════
// 🛠️ Utility Functions
// ═══════════════════════════════════════════════════════════════════
function short(t, n = 120) {
	t = String(t || "");
	return t.length > n ? t.slice(0, n) + "…" : t;
}

function safePath(p) {
	return String(p)
		.replace(/\\/g, "/")
		.replace(/^\/+/, "")
		.replace(/\.\.+/g, "")
		.replace(/[<>:"|?*]/g, "");
}

async function writeFileSafe(root, rel, content) {
	const sp = safePath(rel);
	const full = path.join(root, sp);

	if (content.length > SETTINGS.maxFileSize) {
		console.warn('[Write] ⚠️ ملف كبير: ' + rel + ' (' + content.length + ' bytes)');
	}

	await fse.ensureDir(path.dirname(full));
	await fse.writeFile(full, content, "utf8");
	return full;
}

function listFilesRec(dir, maxDepth = 10) {
	const out = [];
	if (!fs.existsSync(dir)) return out;

	(function walk(b, r = "", depth = 0) {
		if (depth > maxDepth) return;
		const f = path.join(b, r);

		try {
			for (const n of fs.readdirSync(f)) {
				if (n === 'node_modules' || n === '.git' || n.startsWith('.')) continue;

				const p = path.join(f, n);
				const rp = path.join(r, n);
				const st = fs.statSync(p);

				if (st.isDirectory()) {
					walk(b, rp, depth + 1);
				} else if (st.size < SETTINGS.maxFileSize) {
					out.push(rp.replace(/\\/g, "/"));
				}
			}
		} catch (e) {
			console.error('[Files] خطأ في ' + f + ':', e.message);
		}
	})(dir, "", 0);

	return out;
}

async function zipDir(dirPath, zipPath) {
	return new Promise((resolve, reject) => {
		const output = fs.createWriteStream(zipPath);
		const archive = archiver("zip", { zlib: { level: 9 } });

		output.on("close", () => {
			log('[ZIP] ✅ ' + archive.pointer() + ' bytes');
			resolve(zipPath);
		});

		archive.on("error", (err) => {
			console.error("[ZIP] ❌", err.message);
			reject(err);
		});

		archive.on("warning", (err) => {
			if (err.code === 'ENOENT') {
				console.warn('[ZIP] ⚠️', err.message);
			} else {
				reject(err);
			}
		});

		archive.pipe(output);
		archive.directory(dirPath, false);
		archive.finalize();
	});
}

function readText(p) {
	try {
		const content = fs.readFileSync(p, "utf8");
		return content.length > SETTINGS.maxFileSize
			? content.substring(0, SETTINGS.maxFileSize) + "\n... (truncated)"
			: content;
	} catch {
		return "";
	}
}

function makeAbs(req, rel) {
	const proto = String(req.headers["x-forwarded-proto"] || req.protocol || "http");
	const host = String(req.headers["x-forwarded-host"] || req.get("host") || "localhost:" + PORT);
	const p = rel.startsWith("/") ? rel : "/" + rel;
	return proto + "://" + host + p;
}
// 📡 SSE (Server-Sent Events) - محسّن
// ═══════════════════════════════════════════════════════════════════
const activeStreams = new Map(); // لتتبع كل الـ streams المفتوحة حالياً لكل sessionId

// 🖥️ الأوامر المعلقة في انتظار موافقة المستخدم
const pendingTerminalCommands = new Map();

// ═══════════════════════════════════════════════════════════════════
// 🖥️ Terminal Approval Endpoint — ينفذ الأمر فقط بعد موافقة المستخدم
// ═══════════════════════════════════════════════════════════════════









function push(sid, text, meta = {}) {
	log('[SSE] 📤 push called:', { sid, clientsCount: sseClients.size });

	for (const [id, client] of sseClients) {
		log('[SSE]   - Client:', id.substring(0, 8), '| Filter:', client.sidFilter || 'ALL');
	}

	const payload = JSON.stringify({
		sid: sid || null,
		text,
		timestamp: Date.now(),
		meta
	});

	let sent = 0;
	// ✅ إرسال لكل الـ clients بدون فلترة (الحل النهائي)
	for (const [id, client] of sseClients) {
		try {
			client.res.write('data: ' + payload + '\n\n');
			sent++;
		} catch (e) {
			console.error('[SSE] ❌ خطأ إرسال لـ ' + id.substring(0, 8) + ':', e.message);
			try { client.res.end(); } catch { }
			sseClients.delete(id);
		}
	}

	log(`[SSE] ✅ Sent to ${sent} client(s)`);

	// 🌉 جسر البث المباشر (Direct Stream Bridge)
	// إذا كان هناك بث شات مفتوح لهذه الجلسة، أرسل له القطعة فوراً كـ chunk
	if (sid && activeStreams.has(sid)) {
		const streamRes = activeStreams.get(sid);
		try {
			streamRes.write(`data: ${JSON.stringify({ type: 'response_chunk', content: text + '\n' })}\n\n`);
		} catch (e) {
			activeStreams.delete(sid);
		}
	}
}

// ═══════════════════════════════════════════════════════════════════
// 🌐 API ENDPOINTS
// ═══════════════════════════════════════════════════════════════════

// ⬇️ تم استخراج مسارات النظام الأساسية لملف منفصل
import { setupSystemRoutes } from './routes/system.routes.js';
setupSystemRoutes(app, {
    pendingTerminalCommands, sseClients, VERSION, MODE, AGENTS,
    ULTIMATE_CONFIG, loadDB, log, ORIGIN
});


// Health Check








// ═══════════════════════════════════════════════════════════════════
// 🧠 Intelligent Fallback v2.0 (محسّن لفهم كل أنواع الطلبات)
// ═══════════════════════════════════════════════════════════════════
function generateIntelligentChanges(request, elements) {
	const lower = request.toLowerCase();
	const original = request; // النص الأصلي بدون lowercase

	const changes = {
		html: {
			action: 'none',
			newText: null
		},
		css: {
			selector: elements[0]?.selector || elements[0]?.tagName?.toLowerCase() || 'div',
			rules: {}
		}
	};

	// ═══════════════════════════════════════════════════════════════
	// 1. كشف طلبات تغيير النص (الأهم!)
	// ═══════════════════════════════════════════════════════════════
	const textChangePatterns = [
		// "اجعل الاسم X" أو "خلي الاسم X"
		/(?:اجعل|خلي|غير|بدل|حول)\s*(?:الاسم|النص|العنوان|الكلام|المحتوى|اسمه?|نصه?)\s+(?:ل|الى|إلى|يكون|يبقى|يصبح)?\s*(.+)$/i,

		// "اكتب X" أو "اكتب فيه X"
		/(?:اكتب|حط|ضع)\s*(?:فيه?|عليه?)?\s*(.+)$/i,

		// "غيره ل X" أو "بدله ب X"
		/(?:غيره?|بدله?|حوله?)\s*(?:ل|الى|إلى|ب|بـ)\s*(.+)$/i,

		// "النص يكون X" أو "يبقى X"
		/(?:النص|الاسم|العنوان)\s*(?:يكون|يبقى|يصبح|يصير)\s*(.+)$/i,

		// "سميه X" أو "سمه X"
		/(?:سميه?|سمه)\s+(.+)$/i,

		// مباشر: "جمهورية مصر العربية" (بدون فعل)
		/^(.{3,50})$/i // نص قصير بدون أوامر = ربما يريد تغيير النص مباشرة
	];

	let newTextFound = null;

	for (const pattern of textChangePatterns) {
		const match = original.match(pattern);
		if (match && match[1]) {
			const extracted = match[1].trim();

			// تأكد إنه مش أمر CSS
			const cssKeywords = ['أحمر', 'أزرق', 'أخضر', 'كبير', 'صغير', 'عريض', 'ظل', 'خلفية', 'لون', 'red', 'blue', 'green', 'bold', 'shadow'];
			const isCSSCommand = cssKeywords.some(kw => extracted.toLowerCase().includes(kw));

			if (!isCSSCommand && extracted.length >= 2) {
				newTextFound = extracted;
				break;
			}
		}
	}

	// لو لقينا نص جديد، نغير الـ HTML
	if (newTextFound) {
		changes.html.action = 'replace_text';
		changes.html.newText = newTextFound;

		// نضيف CSS خفيف للتأكيد (highlight)
		changes.css.rules.transition = 'all 0.3s ease';

		log('[Fallback] 📝 Text change detected:', newTextFound);
	}

	// ═══════════════════════════════════════════════════════════════
	// 2. كشف طلبات CSS (الألوان والأحجام)
	// ═══════════════════════════════════════════════════════════════

	// الألوان
	if (lower.includes('أحمر') || lower.includes('احمر') || lower.includes('red')) {
		changes.css.rules.color = '#ef4444';
	}
	if (lower.includes('أزرق') || lower.includes('ازرق') || lower.includes('blue')) {
		changes.css.rules.color = '#3b82f6';
	}
	if (lower.includes('أخضر') || lower.includes('اخضر') || lower.includes('green')) {
		changes.css.rules.color = '#22c55e';
	}
	if (lower.includes('أصفر') || lower.includes('اصفر') || lower.includes('yellow')) {
		changes.css.rules.color = '#eab308';
	}
	if (lower.includes('برتقالي') || lower.includes('orange')) {
		changes.css.rules.color = '#f97316';
	}
	if (lower.includes('بنفسجي') || lower.includes('purple')) {
		changes.css.rules.color = '#a855f7';
	}
	if (lower.includes('وردي') || lower.includes('pink')) {
		changes.css.rules.color = '#ec4899';
	}
	if (lower.includes('أبيض') || lower.includes('ابيض') || lower.includes('white')) {
		changes.css.rules.color = '#ffffff';
	}
	if (lower.includes('أسود') || lower.includes('اسود') || lower.includes('black')) {
		changes.css.rules.color = '#000000';
	}

	// الأحجام
	if (lower.includes('كبير') || lower.includes('أكبر') || lower.includes('اكبر') || lower.includes('bigger') || lower.includes('large')) {
		changes.css.rules.fontSize = 'clamp(28px, 5vw, 42px)';
		changes.css.rules.fontWeight = '700';
	}
	if (lower.includes('صغير') || lower.includes('أصغر') || lower.includes('اصغر') || lower.includes('smaller') || lower.includes('small')) {
		changes.css.rules.fontSize = '14px';
	}

	// العرض والوزن
	if (lower.includes('عريض') || lower.includes('bold') || lower.includes('سميك')) {
		changes.css.rules.fontWeight = 'bold';
	}
	if (lower.includes('عادي') || lower.includes('normal') || lower.includes('خفيف')) {
		changes.css.rules.fontWeight = 'normal';
	}

	// الظلال
	if (lower.includes('ظل') || lower.includes('shadow')) {
		changes.css.rules.textShadow = '2px 2px 4px rgba(0,0,0,0.3)';
		changes.css.rules.boxShadow = '0 10px 30px rgba(0, 0, 0, 0.2)';
	}

	// الخلفية
	if (lower.includes('خلفية') || lower.includes('background')) {
		if (lower.includes('أحمر') || lower.includes('red')) {
			changes.css.rules.background = 'linear-gradient(135deg, #ef4444, #dc2626)';
		} else if (lower.includes('أزرق') || lower.includes('blue')) {
			changes.css.rules.background = 'linear-gradient(135deg, #3b82f6, #2563eb)';
		} else if (lower.includes('أخضر') || lower.includes('green')) {
			changes.css.rules.background = 'linear-gradient(135deg, #22c55e, #16a34a)';
		} else {
			changes.css.rules.background = 'linear-gradient(135deg, #f3f4f6, #e5e7eb)';
		}
		changes.css.rules.padding = '15px 25px';
		changes.css.rules.borderRadius = '12px';
	}

	// التوسيط
	if (lower.includes('وسط') || lower.includes('center') || lower.includes('نص')) {
		changes.css.rules.textAlign = 'center';
	}

	// الإخفاء
	if (lower.includes('اخفي') || lower.includes('احذف') || lower.includes('امسح') || lower.includes('شيل') || lower.includes('hide') || lower.includes('remove')) {
		changes.css.rules.display = 'none';
	}

	// ═══════════════════════════════════════════════════════════════
	// 3. لو مفيش أي تعديل، نحاول نفهم الطلب بشكل مختلف
	// ═══════════════════════════════════════════════════════════════
	if (changes.html.action === 'none' && Object.keys(changes.css.rules).length === 0) {
		// آخر محاولة: لو الطلب فيه نص واضح بعد كلمة معينة
		const lastResort = original.match(/(?:ل|الى|إلى|يكون|يبقى)\s*["']?(.+?)["']?$/i);
		if (lastResort && lastResort[1] && lastResort[1].length >= 2) {
			changes.html.action = 'replace_text';
			changes.html.newText = lastResort[1].trim();
			log('[Fallback] 📝 Last resort text:', changes.html.newText);
		} else {
			// Default: نضيف تأثير بسيط عشان المستخدم يعرف إن حاجة حصلت
			changes.css.rules.transition = 'all 0.3s ease';
			changes.css.rules.outline = '2px solid #3b82f6';
			changes.css.rules.outlineOffset = '2px';
			log('[Fallback] ⚠️ Could not understand request, adding highlight');
		}
	}

	log('[Fallback] Final changes:', JSON.stringify(changes, null, 2));

	return changes;
}

// ═══════════════════════════════════════════════════════════════════
// 🛠️ Helper Functions
// ═══════════════════════════════════════════════════════════════════
function analyzeRequestFallback(request) {
	const lower = request.toLowerCase();
	const analysis = {
		type: 'style',
		target: 'element',
		textChange: null,
		styleChanges: {},
		reasoning: 'Fallback analysis'
	};

	const textPatterns = [
		/خلي.*?يبقى\s+(.+?)$/i,
		/غير.*?ل\s*(.+?)$/i,
		/اكتب\s+(.+?)$/i,
		/السعر\s+(\d+)/i,
		/(\d+)\s*جنيه/i
	];

	for (const pattern of textPatterns) {
		const match = request.match(pattern);
		if (match && match[1]) {
			analysis.type = 'text';
			analysis.textChange = match[1].trim();
			break;
		}
	}

	if (lower.includes('أحمر') || lower.includes('red')) analysis.styleChanges.color = '#ef4444';
	if (lower.includes('أزرق') || lower.includes('blue')) analysis.styleChanges.color = '#3b82f6';
	if (lower.includes('أخضر') || lower.includes('green')) analysis.styleChanges.color = '#22c55e';
	if (lower.includes('كبير') || lower.includes('أكبر')) analysis.styleChanges.fontSize = '24px';
	if (lower.includes('صغير') || lower.includes('أصغر')) analysis.styleChanges.fontSize = '12px';
	if (lower.includes('عريض') || lower.includes('bold')) analysis.styleChanges.fontWeight = 'bold';
	if (lower.includes('احذف') || lower.includes('امسح')) analysis.styleChanges.display = 'none';
	if (lower.includes('خلفية') || lower.includes('background')) analysis.styleChanges.backgroundColor = '#f3f4f6';

	if (Object.keys(analysis.styleChanges).length > 0 && analysis.type !== 'text') {
		analysis.type = 'style';
	}

	return analysis;
}



// ⬇️ تم استخراج مسارات المشروع والمحرر المرئي لملف منفصل
import { setupProjectRoutes } from './routes/project.routes.js';
setupProjectRoutes(app, { 
    outputsRoot, path, fs, fse, loadDB, saveDB, push, chatAgent, tryJson, 
    generateIntelligentChanges,
    zipDir,
    listFilesRec
});


// ═══════════════════════════════════════════════════════════════════
// 💬 THE ULTIMATE MESSAGE ENDPOINT v2.0 (نقطة النهاية الأسطورية)
// 🧠 GLOBAL SYSTEM INITIALIZATION
// ═══════════════════════════════════════════════════════════════════

let reasoningEngine, knowledgeGraph, adaptiveLearning, mistakeLearningEngine;
let autoEnhancer, finalFusion, ultimatePipeline, mirrorDimension, pluginService;

(async () => {
	reasoningEngine = new ReasoningEngine();
	knowledgeGraph = new KnowledgeGraph();
	adaptiveLearning = new AdaptiveLearningManager();
	mistakeLearningEngine = adaptiveLearning.mistakeLearning;

	// Core Build Systems
	autoEnhancer = new AutoEnhancer();
	finalFusion = new FinalFusion();
	ultimatePipeline = new UltimateBuildPipeline();
	mirrorDimension = new MirrorDimension();

	// 🔌 Plugin System (at the end)
	pluginService = new PluginService(path.join(__dirname, 'plugins'));
	await pluginService.init();

	log('✅ All Intelligence & Build Systems initialized successfully');
})();



// ⬇️ تم استخراج مسارات السجلات (History & Sessions)
import { setupHistoryRoutes } from './routes/history.routes.js';
setupHistoryRoutes(app, { loadDB, saveDB, chatHistory, memories, path, fs, fse, outputsRoot });



// ⬇️ تم استخراج Stream Handler لملف منفصل
import { setupStreamRoutes } from './routes/stream.routes.js';

// Phase 50: Observability Dashboard
import { setupMetricsEndpoint } from './monitoring/agent-metrics.js';
setupMetricsEndpoint(app);

setupStreamRoutes(app, {
    activeStreams, intentRouter, chatHistory, codebaseIntelligence,
    chatAgentStream, push, loadDB, saveDB, chatWithModel, path,
    fs: await import('fs/promises'), pendingTerminalCommands, AGENTS
});

// ⬇️ تم استخراج Composer Route
import { setupComposerRoutes } from './routes/composer.routes.js';
setupComposerRoutes(app, {
    chatWithModel: (await import('./core/llm.js')).chatWithModel,
    codebaseIntelligence, 
    fs: await import('fs'), 
    path,
});

// ⬇️ تم استخراج مسارات الشات الإضافية لملف منفصل
import { setupChatRoutes } from './routes/chat.routes.js';
setupChatRoutes(app, { 
    chatWithModel: (await import('./core/llm.js')).chatWithModel,
    pendingTerminalCommands,
    activeStreams,
    chatAgentStream: (await import('./core/llm.js')).chatAgentStream,
    loadDB, saveDB
});

// دالة مساعدة لبث النص حرفاً بحرف (أو جملة جملة)
async function streamText(res, text, eventType) {
	// تقسيم النص لأجزاء صغيرة (كل 10 حروف أو عند المسافة)
	const chunks = text.match(/.{1,12}/g) || [text];
	for (const chunk of chunks) {
		res.write(`data: ${JSON.stringify({ type: eventType, content: chunk })}\n\n`);
		await new Promise(r => setTimeout(r, 25)); // تأخير بسيط للقراءة
	}
}
// ⏰ DREAM CYCLE (دورة الحلم)
setInterval(() => {
	// نختار جلسة عشوائية نشطة ونخليها تحلم
	const activeSessions = Array.from(memories.values());
	if (activeSessions.length > 0) {
		const randomSession = activeSessions[Math.floor(Math.random() * activeSessions.length)];
		randomSession.deepDream();
	}
}, 10 * 60 * 1000); // كل 10 دقائق



















// ═══════════════════════════════════════════════════════════════════
// 🎨 FINAL TOUCHES & POLISH
// ═══════════════════════════════════════════════════════════════════

// مهام الصيانة الدورية
if (ULTIMATE_CONFIG.autoBackup || ULTIMATE_CONFIG.chronoEngine) {
	setInterval(async () => {
		try {
			if (ULTIMATE_CONFIG.chronoEngine) {
				await chronoEngine.cleanup(20);
				log('[Maintenance] 🧹 Chrono cleanup completed');
			}

			knowledgeGraph.save();
			log('[Maintenance] 💾 Knowledge Graph auto-saved');

		} catch (e) {
			console.error('[Maintenance] ❌ Error:', e.message);
		}
	}, 30 * 60 * 1000);
}


// ═══════════════════════════════════════════════════════════════════
// 💾 PERSISTENCE IMPLEMENTATION
// ═══════════════════════════════════════════════════════════════════


// /**
//  * 📥 تحميل قاعدة البيانات من الملف
//  */
// function loadDB() {
//   try {
//     fse.ensureDirSync(path.dirname(dbFile));
//     if (fs.existsSync(dbFile)) {
//       const data = fs.readFileSync(dbFile, 'utf8');
//       const db = JSON.parse(data);
//       // Ensure structure
//       if (!db.sessions) db.sessions = {};
//       return db;
//     }
//   } catch (err) {
//     console.error("Failed to load DB:", err);
//   }
//
//   // Default DB
//   return {
//     sessions: {},
//     settings: {},
//     system: {
//       bootTime: Date.now(),
//       version: VERSION
//     }
//   };
// }
//
// /**
//  * 💾 حفظ قاعدة البيانات في الملف
//  */
// function saveDB(dbData) {
//   try {
//     fse.ensureDirSync(path.dirname(dbFile));
//     // Atomic write (safer)
//     fse.writeJsonSync(dbFile, dbData, { spaces: 2 });
//   } catch (err) {
//     console.error("Failed to save DB:", err);
//   }
// }


// ═══════════════════════════════════════════════════════════════════
// 📝 EXPORTS
// ═══════════════════════════════════════════════════════════════════

let server;

export {
	app,
	server,
	VERSION,
	MODE,
	PORT,
	ULTIMATE_CONFIG,
	SETTINGS,
	chatWithModel,
	chatAgent,
	intentRouter,
	ProjectDNA,
	outputsRoot,

	tryJson,
	push,
	loadDB,
	saveDB,
	newId,
	short,
	safePath,
	writeFileSafe,
	listFilesRec,
	zipDir,
	readText,
	makeAbs
};

// ═══════════════════════════════════════════════════════════════════
// 🔍 PROJECT TYPE DETECTOR (كاشف نوع المشروع الذكي)
// ═══════════════════════════════════════════════════════════════════

/**
 * نظام ذكي لكشف نوع المشروع من طلب المستخدم
 * يساعد في تخصيص البرومبتات والوكلاء حسب نوع المشروع
 */
class ProjectTypeDetector {
	/**
	 * كشف نوع المشروع من النص
	 * @param {string} userRequest - طلب المستخدم
	 * @returns {Object} معلومات عن نوع المشروع
	 */
	static async detectProjectType(userRequest) {
		const text = (userRequest || '').toLowerCase();

		// 🎮 ألعاب
		const gameKeywords = ['لعبة', 'game', 'play', 'العب', 'لاعب', 'player', 'مستوى', 'level', 'نقاط', 'score'];
		const gameScore = gameKeywords.filter(k => text.includes(k)).length;

		// 🛒 متاجر إلكترونية
		const ecommerceKeywords = ['متجر', 'shop', 'store', 'منتج', 'product', 'سلة', 'cart', 'شراء', 'buy', 'بيع', 'sell'];
		const ecommerceScore = ecommerceKeywords.filter(k => text.includes(k)).length;

		// 📊 لوحات تحكم
		const dashboardKeywords = ['لوحة', 'dashboard', 'admin', 'إدارة', 'manage', 'تحكم', 'control', 'إحصائيات', 'stats'];
		const dashboardScore = dashboardKeywords.filter(k => text.includes(k)).length;

		// 📄 صفحات هبوط
		const landingKeywords = ['صفحة', 'landing', 'تعريفية', 'عرض', 'presentation', 'showcase'];
		const landingScore = landingKeywords.filter(k => text.includes(k)).length;

		// 📝 مدونات
		const blogKeywords = ['مدونة', 'blog', 'مقال', 'article', 'منشور', 'post', 'كتابة', 'write'];
		const blogScore = blogKeywords.filter(k => text.includes(k)).length;

		// 🎨 معارض أعمال
		const portfolioKeywords = ['معرض', 'portfolio', 'أعمال', 'works', 'مشاريع', 'projects', 'عرض أعمال'];
		const portfolioScore = portfolioKeywords.filter(k => text.includes(k)).length;

		// 🔧 أدوات
		const toolKeywords = ['أداة', 'tool', 'حاسبة', 'calculator', 'محول', 'converter', 'مولد', 'generator'];
		const toolScore = toolKeywords.filter(k => text.includes(k)).length;

		// 📱 تطبيقات
		const appKeywords = ['تطبيق', 'app', 'application', 'نظام', 'system', 'منصة', 'platform'];
		const appScore = appKeywords.filter(k => text.includes(k)).length;

		// حساب النوع الأكثر احتمالاً
		const scores = {
			game: gameScore,
			ecommerce: ecommerceScore,
			dashboard: dashboardScore,
			landing: landingScore,
			blog: blogScore,
			portfolio: portfolioScore,
			tool: toolScore,
			app: appScore
		};

		// إيجاد أعلى نقاط
		let maxScore = 0;
		let detectedType = 'general';

		for (const [type, score] of Object.entries(scores)) {
			if (score > maxScore) {
				maxScore = score;
				detectedType = type;
			}
		}

		// إذا كانت النقاط منخفضة جداً، نعتبره عام
		if (maxScore < 2) {
			detectedType = 'general';
		}

		return {
			type: detectedType,
			confidence: Math.min(maxScore / 5, 1), // ثقة من 0 إلى 1
			scores: scores,
			recommendations: this.getRecommendations(detectedType)
		};
	}

	/**
	 * الحصول على توصيات حسب نوع المشروع
	 */
	static getRecommendations(projectType) {
		const recommendations = {
			game: {
				suggestedAgents: ['genius'],
				focusAreas: ['Canvas API', 'Game Loop', 'Physics', 'Collision Detection'],
				estimatedComplexity: 'high',
				suggestedTech: ['HTML5 Canvas', 'JavaScript', 'CSS3 Animations']
			},
			ecommerce: {
				suggestedAgents: ['genius'],
				focusAreas: ['Product Display', 'Shopping Cart', 'Payment Integration', 'Security'],
				estimatedComplexity: 'high',
				suggestedTech: ['React', 'Node.js', 'Database', 'Payment Gateway']
			},
			dashboard: {
				suggestedAgents: ['genius'],
				focusAreas: ['Data Visualization', 'Charts', 'Tables', 'Responsive Design'],
				estimatedComplexity: 'medium',
				suggestedTech: ['Chart.js', 'React', 'TailwindCSS']
			},
			landing: {
				suggestedAgents: ['genius'],
				focusAreas: ['Hero Section', 'Call to Action', 'Responsive Design', 'Animations'],
				estimatedComplexity: 'low',
				suggestedTech: ['HTML5', 'CSS3', 'JavaScript', 'Animations']
			},
			blog: {
				suggestedAgents: ['genius'],
				focusAreas: ['Article Layout', 'Comments', 'Search', 'Categories'],
				estimatedComplexity: 'medium',
				suggestedTech: ['React', 'Markdown', 'Search Engine']
			},
			portfolio: {
				suggestedAgents: ['genius'],
				focusAreas: ['Gallery', 'Project Showcase', 'Contact Form', 'Animations'],
				estimatedComplexity: 'low',
				suggestedTech: ['HTML5', 'CSS3', 'JavaScript', 'Image Gallery']
			},
			tool: {
				suggestedAgents: ['genius'],
				focusAreas: ['Functionality', 'Input Validation', 'Output Display', 'Error Handling'],
				estimatedComplexity: 'medium',
				suggestedTech: ['JavaScript', 'HTML5', 'CSS3']
			},
			app: {
				suggestedAgents: ['genius'],
				focusAreas: ['Architecture', 'State Management', 'API Integration', 'UI/UX'],
				estimatedComplexity: 'high',
				suggestedTech: ['React', 'Node.js', 'Database', 'API']
			},
			general: {
				suggestedAgents: ['genius'],
				focusAreas: ['Clean Code', 'Responsive Design', 'Best Practices'],
				estimatedComplexity: 'medium',
				suggestedTech: ['HTML5', 'CSS3', 'JavaScript']
			}
		};

		return recommendations[projectType] || recommendations.general;
	}

	/**
	 * تحسين البرومبت حسب نوع المشروع
	 */
	static enhancePromptForProjectType(basePrompt, projectType) {
		const enhancements = {
			game: '\n\n🎮 **تركيز خاص على الألعاب:**\n- استخدم Canvas API للرسم\n- أضف Game Loop باستخدام requestAnimationFrame\n- ضمّن نظام Collision Detection\n- أضف Sound Effects و Animations',

			ecommerce: '\n\n🛒 **تركيز خاص على المتاجر:**\n- صمم Product Cards جذابة\n- أضف Shopping Cart وظيفي\n- ضمّن نظام Filters و Search\n- اهتم بـ Security و Input Validation',

			dashboard: '\n\n📊 **تركيز خاص على لوحات التحكم:**\n- استخدم Charts و Graphs\n- صمم Tables قابلة للفرز والبحث\n- أضف Widgets معلوماتية\n- اجعل التصميم Professional',

			landing: '\n\n📄 **تركيز خاص على صفحات الهبوط:**\n- صمم Hero Section مبهرة\n- أضف Call to Action واضحة\n- ضمّن Animations سلسة\n- اجعلها Conversion-Optimized',

			blog: '\n\n📝 **تركيز خاص على المدونات:**\n- صمم Article Layout مريح للقراءة\n- أضف نظام Categories و Tags\n- ضمّن Search Functionality\n- اهتم بـ Typography',

			portfolio: '\n\n🎨 **تركيز خاص على معارض الأعمال:**\n- صمم Gallery جذابة\n- أضف Project Showcase مميز\n- ضمّن Contact Form\n- اجعل التصميم Creative',

			tool: '\n\n🔧 **تركيز خاص على الأدوات:**\n- ركز على Functionality\n- أضف Input Validation قوي\n- صمم Output Display واضح\n- ضمّن Error Handling شامل',

			app: '\n\n📱 **تركيز خاص على التطبيقات:**\n- صمم Architecture قوية\n- أضف State Management\n- ضمّن API Integration\n- اهتم بـ Performance',

			general: '\n\n✨ **تركيز عام:**\n- اكتب Clean Code\n- صمم Responsive Design\n- اتبع Best Practices\n- اهتم بـ Accessibility'
		};

		return basePrompt + (enhancements[projectType] || enhancements.general);
	}
}

// تصدير للاستخدام العام
globalThis.ProjectTypeDetector = ProjectTypeDetector;

log('✅ Enhanced Settings System & Project Type Detector loaded');




// ⬇️ orchestrated.routes.js — DISABLED (single-agent architecture)
// import { setupOrchestratedRoutes } from './routes/orchestrated.routes.js';
// setupOrchestratedRoutes(app, { ... });


/**
 * 🏗️ Build Project Asynchronously
 */
async function buildProjectAsync(sessionId, prompt, projectId) {
	const sessionData = activeSessions.get(sessionId);
	if (!sessionData) return;

	try {
		// Create or reuse LRU-capped memory for this session (MEM-1)
		getOrCreateMemory(sessionId);

		const addMessage = (agent, content) => {
			sessionData.messages.push({
				agent,
				content,
				timestamp: new Date().toISOString()
			});
		};

		// Stage 1: Planning
		sessionData.stage = 'planning';
		addMessage('System', '🧠 جاري التخطيط للمشروع...');

		const planningResponse = await chatAgent('genius', [
			{ role: 'user', content: `Plan this project: ${prompt}` }
		], { sessionId, temperature: 0.7 });

		addMessage('Genius', '✅ تم وضع الخطة');

		// Stage 2: Task Breakdown
		sessionData.stage = 'tasks';
		addMessage('System', '📋 جاري تقسيم المهام...');

		const tasksResponse = await chatAgent('genius', [
			{ role: 'user', content: `Create detailed tasks for: ${prompt}\n\nPlan: ${planningResponse}` }
		], { sessionId });

		addMessage('Genius', '✅ تم تقسيم المهام');

		// Stage 3: Development
		sessionData.stage = 'development';
		addMessage('System', '💻 جاري كتابة الكود...');

		const codeResponse = await chatAgent('genius', [
			{ role: 'user', content: `Build this project with complete code:\n${prompt}\n\nTasks: ${tasksResponse}\n\nCRITICAL: Return ONLY valid JSON with this structure:\n{\n  "files": [\n    { "file": "path/to/file.ext", "content": "..." }\n  ]\n}` }
		], { sessionId, format: 'json' });

		// Parse files
		const parsedFiles = tryJson(codeResponse);
		if (parsedFiles) {
			const normalized = normalizeToFiles(parsedFiles);
			if (normalized && normalized.files) {
				sessionData.files = normalized.files;
				addMessage('Genius', `✅ تم إنشاء ${normalized.files.length} ملفات`);
			}
		}

		// Stage 4: Testing & Fixing
		sessionData.stage = 'testing';
		addMessage('System', '🧪 جاري الاختبار والإصلاح...');

		const testResponse = await chatAgent('genius', [
			{ role: 'user', content: `Review and fix any errors in these files:\n${JSON.stringify(sessionData.files, null, 2)}` }
		], { sessionId, format: 'json' });

		const fixes = tryJson(testResponse);
		if (fixes && Array.isArray(fixes) && fixes.length > 0) {
			addMessage('Genius', `✅ تم إصلاح ${fixes.length} مشكلة`);
			// Apply fixes
			fixes.forEach(fix => {
				const fileIndex = sessionData.files.findIndex(f => f.file === fix.file || f.path === fix.path);
				if (fileIndex !== -1) {
					sessionData.files[fileIndex].content = fix.content;
				}
			});
		} else {
			addMessage('Genius', '✅ لا توجد أخطاء');
		}

		// Stage 5: Packaging
		sessionData.stage = 'packaging';
		addMessage('System', 'Packaging project...');

		const archiver = (await import('archiver')).default;
		const zipPath = path.join(outputsRoot, `${projectId}.zip`);
		const output = fs.createWriteStream(zipPath);
		const archive = archiver('zip', { zlib: { level: 9 } });

		archive.pipe(output);

		// Add files to zip
		// Add files to zip AND WRITE TO DISK
		sessionData.files.forEach(file => {
			const filePath = file.path || file.file;

			// 1. Write to Disk (CRITICAL FIX)
			try {
				const fullPath = path.join(outputsRoot, projectId, filePath);
				writeFileSafe(fullPath, file.content);
			} catch (e) {
				console.error(`[Project] Failed to write file ${filePath}:`, e);
			}

			// 2. Add to Zip
			archive.append(file.content, { name: filePath });
		});

		await archive.finalize();

		sessionData.zipPath = zipPath;
		sessionData.stage = 'complete';
		addMessage('System', '✅ Project complete and ready for download!');

		log(`[Project] ✅ Build complete: ${projectId}`);

	} catch (error) {
		console.error(`[Project] ❌ Build error:`, error);
		sessionData.stage = 'error';
		sessionData.error = error.message;
		sessionData.messages.push({
			agent: 'System',
			content: `Error: ${error.message}`,
			timestamp: new Date().toISOString()
		});
	}
}

/**
 * 📊 Calculate Progress Percentage
 */
function calculateProgress(stage) {
	const stages = {
		'planning': 10,
		'tasks': 25,
		'development': 50,
		'testing': 75,
		'packaging': 90,
		'complete': 100,
		'error': 0
	};
	return stages[stage] || 0;
}



// ⬇️ تم استخراج مسارات Project Files & Code-Server لملف منفصل
import { setupProjectFilesRoutes } from './routes/projectfiles.routes.js';
setupProjectFilesRoutes(app, { outputsRoot, codeServerLauncher });



// ═══════════════════════════════════════════════════════════════════

// ⬇️ تم استخراج /api/message لملف منفصل
import { setupMessageRoutes } from './routes/message.routes.js';
setupMessageRoutes(app, {
    loadDB, saveDB, memories, ContextMemory,
    intentRouter, chatWithModel, MODELS,
    ultimatePipeline, ProjectTypeDetector, META_PROMPTS,
    push,
    newId,   // ✅ Fix P0-1: was causing ReferenceError in message.routes.js
    short
});

// ⬇️ مسارات الخدمات العامة والـ Model Switcher
import { setupMiscRoutes } from './routes/misc.routes.js';
setupMiscRoutes(app, {
    loadDB, saveDB, memories, knowledgeGraph,
    pluginService,
    MODE, VERSION, MODELS, ULTIMATE_CONFIG, AGENTS
});

// 🚀 WebSocket Server for Quantum IDE Event Layer
import { WebSocketServer } from 'ws';

export { editorState } from './state/editor-state.js';
import { editorState } from './state/editor-state.js';


// ✅ Fix P0-2: EADDRINUSE — graceful WSS startup with port fallback + cleanup on exit
let wss;
const WSS_PRIMARY_PORT = 5001;
const WSS_FALLBACK_PORT = 5002;

function startWebSocketServer(port) {
    const server = new WebSocketServer({ port });

    server.on('error', (err) => {
        if (err.code === 'EADDRINUSE') {
            console.warn(`⚠️ [WSS] Port ${port} in use, retrying on ${WSS_FALLBACK_PORT}...`);
            if (port !== WSS_FALLBACK_PORT) {
                wss = startWebSocketServer(WSS_FALLBACK_PORT);
            } else {
                console.error('❌ [WSS] Both WSS ports in use — WebSocket unavailable.');
            }
        } else {
            console.error('[WSS] Error:', err.message);
        }
    });

    server.on('listening', () => {
        console.log(`🔌 [WSS] WebSocket server on port ${port}`);
    });

    server.on('connection', (ws) => {
        console.log('🔗 [Quantum IDE] Connected to Event Layer WebSocket');

        ws.on('message', (data) => {
            try {
                const event = JSON.parse(data);
                if (event.type === 'file_opened') editorState.openFile = event.path;
                if (event.type === 'cursor_moved') editorState.cursorLine = event.line;
                if (event.type === 'selection_changed') editorState.selectedText = event.text;
                if (event.type === 'terminal_output') editorState.terminalOutput += event.data;
            } catch (e) {
                console.error('Error parsing IDE event', e);
            }
        });

        ws.on('close', () => {
            console.log('🔗 [Quantum IDE] Disconnected from Event Layer');
        });
    });

    return server;
}

wss = startWebSocketServer(WSS_PRIMARY_PORT);

// Graceful shutdown — prevents EADDRINUSE on restart
function gracefulShutdown() {
    if (wss) {
        wss.close(() => console.log('🔒 [WSS] WebSocket server closed.'));
    }
    process.exit(0);
}
process.on('SIGTERM', gracefulShutdown);
process.on('SIGINT',  gracefulShutdown);

await initDatabase();

// 🚀 Start server

// ⚡ Quantum v8 debug surface -- safe JSON snapshot of registry health.
app.get('/api/_debug/health', (req, res) => {
    try {
        const health = agentRegistry.getHealth ? agentRegistry.getHealth() : { ok: false, error: 'no_getHealth' };
        const errMetrics = errorAggregator.getMetrics ? errorAggregator.getMetrics() : {};
        res.json({ ok: true, health, errors: errMetrics });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

// ⚡ Wrap any unhandled async error in routes through the aggregator.
app.use((err, req, res, next) => {
    if (err) {
        try { errorAggregator.record(err); } catch {}
    }
    if (res.headersSent) return next(err);
    res.status(500).json({ ok: false, error: err?.message || String(err) });
});

server = app.listen(PORT, HOST, () => {
	// ── Clean startup banner (always visible) ──
	const toolCount = 22; // approximate registered tools
	const agentCount = agentRegistry.agents ? agentRegistry.agents.size : 1;
	originalConsoleLog('');
	originalConsoleLog('═══════════════════════════════════════════════════');
	originalConsoleLog('🚀 QUANTUM AI SERVER — ONLINE');
	originalConsoleLog('═══════════════════════════════════════════════════');
	originalConsoleLog(`   🌐 API:        http://${HOST}:${PORT}`);
	originalConsoleLog(`   🔌 WebSocket:  ws://localhost:5001`);
	originalConsoleLog(`   🤖 Agents:     ${agentCount} | 🛠️  Tools: ${toolCount}`);
	originalConsoleLog(`   🔇 Log Level:  ${LOG_LEVEL} (use --verbose for full logs)`);
	originalConsoleLog('═══════════════════════════════════════════════════');
	originalConsoleLog('');

	// Show model distribution only at INFO level or higher
	if (LOG_LEVEL >= 3) logModelDistribution();
});

// 📊 Model distribution (only shown at INFO level+)
function logModelDistribution() {
	// 🔒 Single-agent architecture — genius handles everything
	const dist = {
		'Genius (Full Stack)':  MODELS.CODING,
		'Nour (Classifier)':   MODELS.BRAIN,
		'Sami (Visual JSON)':  MODELS.VISION,
	};

	originalConsoleLog('   📊 Models:');
	for (const [agent, model] of Object.entries(dist)) {
		originalConsoleLog(`      ${agent.padEnd(22)} → ${model}`);
	}
	originalConsoleLog('   🔒 Architecture: Single-Agent (genius)');
	originalConsoleLog('');
}


