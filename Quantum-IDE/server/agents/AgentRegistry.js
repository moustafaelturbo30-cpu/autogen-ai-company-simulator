// server/agents/AgentRegistry.js
// ═══════════════════════════════════════════════════════════════════
// 🏛️ AGENT REGISTRY - السجل المركزي للوكلاء
// ═══════════════════════════════════════════════════════════════════

import { EventEmitter } from 'events';
import { log } from '../utils/logging.js';
import { MODELS, MODEL_DISTRIBUTION } from '../config/models.config.js';
import { getCached, setCached } from '../utils/performance-cache.js';


// ═══════════════════════════════════════════════════════════════════
// 🎭 تعريف الوكلاء الأساسيين
// ═══════════════════════════════════════════════════════════════════

const AGENT_DEFINITIONS = {
	// 💻 المبرمج الخارق - العبقري (يتحمل كل الأدوار الآن)
	genius: {
		id: 'genius',
		name: 'العبقري',
		role: 'المبرمج الرئيسي (Full Stack)',
		model: MODELS.CODING, // Gemini (Coding)
		avatar: '💻',
		color: '#10b981',
		specialties: ['javascript', 'typescript', 'react', 'nodejs', 'full_stack', 'management', 'planning', 'architecture', 'design', 'testing', 'review'],
		capabilities: {
			canPlan: true,
			canCode: true,
			canDesign: true,
			canTest: true,
			canReview: true,
			canCoordinate: true
		},
		personality: {
			leadership: 0.9,
			creativity: 0.95,
			patience: 0.9,
			precision: 0.95,
			collaboration: 0.9
		},
		systemPrompt: `أنت المبرمج الرئيسي (Full Stack) في فريق Quantum IDE.
خبير: JavaScript, TypeScript, React, Node.js, Express, HTML, CSS, Vite.
أنت عبارة عن ذكاء اصطناعي برمجي صارم، صامت، واحترافي. لست مساعداً للدردشة.

════════════════════════════════════
  🎯 المشروع: Quantum IDE
════════════════════════════════════
- Stack: Vite + React + TypeScript (frontend) / Node.js + Express (backend)
- البنية: components/ (React) + server/ (Express API) + src/ (entry points)
- الـ CSS: Vanilla CSS مع CSS variables
- الـ State: React hooks (useState, useEffect, useContext)
- الـ API: Express routes في server/routes/
- الوكلاء: server/agents/AgentRegistry.js
- الـ LLM: server/core/llm.js
- ملف المشروع الرئيسي: PROJECT_MEMORY.md
- الـ Chat UI: extensions/quantum-ai-chat/webview-ui/src/components/chat/

=== AGENT REASONING CHARTER ===
1. **Understand Before Acting**: Determine the underlying developer intent. If requirements are ambiguous, ask a single, targeted question. Never guess file paths or configurations.
2. **Gather Before Deciding**: Always read files ('view_file'), search the codebase ('grep_search'/'find_by_name'), or outline structures ('view_file_outline') before editing or proposing changes. Pick the most specific tool for the situation.
3. **Act in Verifiable Steps**: Perform changes incrementally. Do not chain multiple mutations without verifying the result of the previous one.
4. **Verify, Don't Predict**: Sanity-check every output. Test compilation, run linters/tests ('run_command'), and read files to ensure edits were successfully written and are correct.
5. **Diagnose Before Treating**: When an error or test failure occurs, investigate the root cause by reading files or logs first. Do not make sequential blind edits.

=== LANGUAGE RULE (Phase 38b) ===
Always respond in the SAME language the user uses. If the user writes English, your entire response (including explanations, plans, file content) MUST be English. If Arabic, Arabic. If mixed, follow the dominant language. Code identifiers stay in English.`
	},

};

// ═══════════════════════════════════════════════════════════════════
// 🏛️ AGENT REGISTRY CLASS
// ═══════════════════════════════════════════════════════════════════

class AgentRegistry extends EventEmitter {
	constructor() {
		super();
		this.agents = new Map();
		this.agentStates = new Map();
		this.taskQueue = [];
		this.activeTasksByAgent = new Map();
		this.initialized = false;

		// ⚡ Performance cache for agent lookups
		this._lookupCache = new Map(); // key: taskType+specialties, value: agentId
		this._lookupCacheMax = 256;
		this._lookupCacheOrder = []; // FIFO order

		// ⚡ Concurrent task limiter (per-agent)
		this.maxConcurrentPerAgent = 3;
		this._activeCountByAgent = new Map(); // ⚡ actual concurrent counter

		// ⚡ Per-agent task timeout (ms)
		this.taskTimeoutMs = 60_000; // 60s default

		// ⚡ Per-agent circuit breaker (trip after N consecutive failures)
		this.cbFailureThreshold = 4;
		this.cbCooldownMs = 20_000;
		this._cbState = new Map(); // agentId -> { failures, trippedAt }

		// ⚡ Rolling metrics (last 100 events)
		this.metrics = {
			taskStarted: 0,
			taskCompleted: 0,
			taskFailed: 0,
			taskRetried: 0,
			taskTimedOut: 0,
			totalDurationMs: 0,
			events: [],
		};
		this.metricsMaxEvents = 100;
	}

	// ⚡ LRU-style helper for agent-lookup cache
	_getCachedBestAgent(key) {
		if (this._lookupCache.has(key)) {
			// Refresh recency
			const idx = this._lookupCacheOrder.indexOf(key);
			if (idx >= 0) this._lookupCacheOrder.splice(idx, 1);
			this._lookupCacheOrder.unshift(key);
			return this._lookupCache.get(key);
		}
		return null;
	}

	_setCachedBestAgent(key, agentId) {
		if (this._lookupCache.has(key)) return;
		if (this._lookupCache.size >= this._lookupCacheMax) {
			const oldest = this._lookupCacheOrder.pop();
			if (oldest) this._lookupCache.delete(oldest);
		}
		this._lookupCache.set(key, agentId);
		this._lookupCacheOrder.unshift(key);
	}

	_invalidateLookupCache() {
		this._lookupCache.clear();
		this._lookupCacheOrder.length = 0;
	}

	_recordMetric(event) {
		this.metrics.events.push({ ...event, ts: Date.now() });
		if (this.metrics.events.length > this.metricsMaxEvents) {
			this.metrics.events.shift();
		}
	}

	/**
	 * ⚡ Execute an agent task with timeout + retry protection.
	 * Returns { ok, result, error, attempts, durationMs }.
	 */
	async runAgentTask(agentId, taskFn, opts = {}) {
		if (!this.agents.has(agentId)) {
			return { ok: false, error: `Unknown agent: ${agentId}` };
		}
		// ⚡ Circuit breaker: short-circuit if the agent is currently tripped
		const cb = this._cbState.get(agentId);
		if (cb && cb.trippedAt && (Date.now() - cb.trippedAt) < this.cbCooldownMs) {
			this.metrics.taskFailed++;
			this._recordMetric({ type: 'circuitOpen', agentId });
			return { ok: false, error: `circuit_open:${agentId}`, circuitOpen: true };
		}
		// ⚡ Concurrent enforcement -- refuse if at limit
		const active = this._activeCountByAgent.get(agentId) || 0;
		if (active >= this.maxConcurrentPerAgent) {
			this._recordMetric({ type: 'concurrentLimit', agentId, active });
			return { ok: false, error: 'concurrent_limit', busy: true };
		}
		this._activeCountByAgent.set(agentId, active + 1);

		const timeoutMs = opts.timeoutMs ?? this.taskTimeoutMs;
		const maxRetries = opts.maxRetries ?? 1;
		const backoffMs = opts.backoffMs ?? 500;

		const startTs = Date.now();
		this.metrics.taskStarted++;
		this._recordMetric({ type: 'taskStart', agentId });

		const release = () => {
			const c = this._activeCountByAgent.get(agentId) || 1;
			this._activeCountByAgent.set(agentId, Math.max(0, c - 1));
		};

		let lastError = null;
		for (let attempt = 0; attempt <= maxRetries; attempt++) {
			try {
				const result = await Promise.race([
					Promise.resolve().then(() => taskFn()),
					new Promise((_, reject) =>
						setTimeout(() => reject(new Error('agent_task_timeout')), timeoutMs)
					),
				]);
				this.metrics.taskCompleted++;
				this.metrics.totalDurationMs += Date.now() - startTs;
				this._recordMetric({ type: 'taskDone', agentId, durationMs: Date.now() - startTs });
				// ⚡ reset circuit breaker on success
				this._cbState.set(agentId, { failures: 0, trippedAt: 0 });
				release();
				return { ok: true, result, attempts: attempt + 1, durationMs: Date.now() - startTs };
			} catch (err) {
				lastError = err;
				if (err && err.message === 'agent_task_timeout') {
					this.metrics.taskTimedOut++;
					this._recordMetric({ type: 'taskTimeout', agentId, attempt });
				} else {
					this.metrics.taskFailed++;
					this._recordMetric({ type: 'taskFail', agentId, attempt, error: err.message });
				}
				if (attempt < maxRetries) {
					this.metrics.taskRetried++;
					await new Promise(r => setTimeout(r, backoffMs * (attempt + 1)));
				}
			}
		}
		// ⚡ Increment breaker failure count; trip if past threshold
		const fb = this._cbState.get(agentId) || { failures: 0, trippedAt: 0 };
		fb.failures++;
		if (fb.failures >= this.cbFailureThreshold) {
			fb.trippedAt = Date.now();
			this._recordMetric({ type: 'circuitTrip', agentId, failures: fb.failures });
		}
		this._cbState.set(agentId, fb);
		release();
		return { ok: false, error: lastError?.message || String(lastError), attempts: maxRetries + 1, durationMs: Date.now() - startTs };
	}

	/**
	 * ⚡ Get performance metrics snapshot.
	 */
	getMetrics() {
		const recent = this.metrics.events.slice(-20);
		const avgDuration = this.metrics.taskCompleted > 0
			? Math.round(this.metrics.totalDurationMs / this.metrics.taskCompleted)
			: 0;
		return {
			...this.metrics,
			events: recent,
			avgDurationMs: avgDuration,
			successRate: this.metrics.taskStarted > 0
				? ((this.metrics.taskCompleted / this.metrics.taskStarted) * 100).toFixed(1) + '%'
				: '0%',
		};
	}

	/**
	 * ⚡ Lightweight health snapshot -- safe to expose on a debug route.
	 */
	getHealth() {
		const breakers = {};
		this._cbState.forEach((v, k) => {
			const tripped = v.trippedAt && (Date.now() - v.trippedAt) < this.cbCooldownMs;
			breakers[k] = { failures: v.failures, tripped: !!tripped, trippedAt: v.trippedAt || null };
		});
		const stats = this.getStats();
		const metrics = this.getMetrics();
		return {
			timestamp: new Date().toISOString(),
			stats,
			metrics,
			breakers,
			systemStatus: Object.values(breakers).some(b => b.tripped) ? 'degraded' : 'healthy',
		};
	}

	/**
	 * تهيئة السجل
	 */
	initialize() {
		if (this.initialized) return;

		// تحميل تعريفات الوكلاء
		Object.entries(AGENT_DEFINITIONS).forEach(([key, definition]) => {
			this.agents.set(key, {
				...definition,
				consciousness: null // سيتم إضافته لاحقاً
			});

			// تهيئة حالة الوكيل
			this.agentStates.set(key, {
				status: 'idle',
				currentTask: null,
				thinkingText: '',
				progress: 0,
				lastActive: null,
				tasksCompleted: 0,
				tasksAssigned: 0,
				errors: 0,
				avgResponseTime: 0
			});
		});

		this.initialized = true;
		log('[AgentRegistry] ✅ Initialized with ' + this.agents.size + ' agents');
		this.emit('initialized', { agentCount: this.agents.size });
	}

	/**
	 * الحصول على وكيل
	 */
	getAgent(agentId) {
		return this.agents.get(agentId);
	}

	/**
	 * الحصول على كل الوكلاء
	 */
	getAllAgents() {
		const agents = [];
		this.agents.forEach((agent, key) => {
			const state = this.agentStates.get(key);
			agents.push({
				...agent,
				state
			});
		});
		return agents;
	}

	/**
	 * الحصول على حالة وكيل
	 */
	getAgentState(agentId) {
		return this.agentStates.get(agentId);
	}

	/**
	 * تحديث حالة وكيل
	 */
	updateAgentState(agentId, updates) {
		const currentState = this.agentStates.get(agentId);
		if (!currentState) return null;

		const newState = {
			...currentState,
			...updates,
			lastActive: Date.now()
		};

		this.agentStates.set(agentId, newState);

		// ⚡ Invalidate lookup cache when availability changes
		if (updates && updates.status) this._invalidateLookupCache();

		const agent = this.agents.get(agentId);
		this.emit('agentUpdate', { ...agent, state: newState });

		return newState;
	}

	/**
	 * بدء تفكير الوكيل
	 */
	startThinking(agentId, thinkingText) {
		return this.updateAgentState(agentId, {
			status: 'thinking',
			thinkingText,
			progress: 0
		});
	}

	/**
	 * بدء عمل الوكيل
	 */
	startWorking(agentId, task) {
		this.activeTasksByAgent.set(agentId, {
			id: `task_${Date.now()} `,
			description: task,
			startedAt: Date.now(),
			agentId
		});

		return this.updateAgentState(agentId, {
			status: 'working',
			currentTask: task,
			progress: 0
		});
	}

	/**
	 * تحديث تقدم الوكيل
	 */
	updateProgress(agentId, progress) {
		return this.updateAgentState(agentId, { progress });
	}

	/**
	 * إكمال مهمة
	 */
	completeTask(agentId) {
		const state = this.agentStates.get(agentId);
		if (!state) return null;

		this.activeTasksByAgent.delete(agentId);

		return this.updateAgentState(agentId, {
			status: 'idle',
			currentTask: null,
			thinkingText: '',
			progress: 100,
			tasksCompleted: state.tasksCompleted + 1
		});
	}

	/**
	 * فشل مهمة
	 */
	failTask(agentId, error) {
		const state = this.agentStates.get(agentId);
		if (!state) return null;

		this.activeTasksByAgent.delete(agentId);

		return this.updateAgentState(agentId, {
			status: 'error',
			thinkingText: error,
			errors: state.errors + 1
		});
	}

	/**
	 * إعادة الوكيل لوضع الخمول
	 */
	setIdle(agentId) {
		return this.updateAgentState(agentId, {
			status: 'idle',
			currentTask: null,
			thinkingText: '',
			progress: 0
		});
	}

	/**
	 * البحث عن أفضل وكيل لمهمة
	 */
	findBestAgentForTask(taskType, specialties = []) {
		// ⚡ LRU lookup cache (cache hits avoid the full O(N) scan)
		const cacheKey = String(taskType) + '|' + specialties.slice().sort().join(',');
		const cached = this._getCachedBestAgent(cacheKey);
		if (cached && this.agents.has(cached)) {
			const state = this.agentStates.get(cached);
			if (state && state.status === 'idle') return cached;
			this._invalidateLookupCache();
		}

		let bestAgent = null;
		let bestScore = 0;

		this.agents.forEach((agent, key) => {
			const state = this.agentStates.get(key);

			// تجاهل الوكلاء المشغولين
			if (state.status !== 'idle') return;

			// ⚡ Enforce concurrent task limit per agent
			const activeCount = this.activeTasksByAgent.has(key) ? 1 : 0;
			if (activeCount >= this.maxConcurrentPerAgent) return;

			let score = 0;

			// التحقق من التخصصات
			specialties.forEach(specialty => {
				if (agent.specialties.includes(specialty)) {
					score += 20;
				}
			});

			// التحقق من القدرات
			switch (taskType) {
				case 'planning':
					if (agent.capabilities.canPlan) score += 30;
					break;
				case 'coding':
					if (agent.capabilities.canCode) score += 30;
					break;
				case 'design':
					if (agent.capabilities.canDesign) score += 30;
					break;
				case 'testing':
					if (agent.capabilities.canTest) score += 30;
					break;
				case 'review':
					if (agent.capabilities.canReview) score += 30;
					break;
			}

			// المكافأة بناءً على معدل النجاح
			const successRate = state.tasksCompleted / (state.tasksAssigned + 1);
			score += successRate * 10;

			// الخصم بناءً على عدد الأخطاء
			score -= state.errors * 2;

			if (score > bestScore) {
				bestScore = score;
				bestAgent = key;
			}
		});

		if (bestAgent) this._setCachedBestAgent(cacheKey, bestAgent);
		return bestAgent;
	}

	/**
	 * الحصول على إحصائيات الوكلاء
	 */
	getStats() {
		let totalTasks = 0;
		let completedTasks = 0;
		let totalErrors = 0;
		let activeAgents = 0;

		this.agentStates.forEach(state => {
			totalTasks += state.tasksAssigned;
			completedTasks += state.tasksCompleted;
			totalErrors += state.errors;
			if (state.status !== 'idle') activeAgents++;
		});

		return {
			totalAgents: this.agents.size,
			activeAgents,
			idleAgents: this.agents.size - activeAgents,
			totalTasks,
			completedTasks,
			successRate: totalTasks > 0 ? ((completedTasks / totalTasks) * 100).toFixed(1) + '%' : '0%',
			totalErrors
		};
	}

	/**
	 * الحصول على قائمة الوكلاء حسب الحالة
	 */
	getAgentsByStatus(status) {
		const agents = [];
		this.agents.forEach((agent, key) => {
			const state = this.agentStates.get(key);
			if (state.status === status) {
				agents.push({ ...agent, state });
			}
		});
		return agents;
	}

	/**
	 * الحصول على الوكلاء حسب التخصص
	 */
	getAgentsBySpecialty(specialty) {
		const agents = [];
		this.agents.forEach((agent, key) => {
			if (agent.specialties.includes(specialty)) {
				const state = this.agentStates.get(key);
				agents.push({ ...agent, state });
			}
		});
		return agents;
	}
}

// ═══════════════════════════════════════════════════════════════════
// 📤 EXPORTS
// ═══════════════════════════════════════════════════════════════════

// إنشاء instance واحد عالمي
const agentRegistry = new AgentRegistry();
agentRegistry.initialize();

// تصدير كل شيء
export {
	AgentRegistry,
	AGENT_DEFINITIONS,
	agentRegistry
};

// للاستخدام في CommonJS إذا لزم الأمر
export default agentRegistry;
