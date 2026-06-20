// core/agent-memory.js
// ═══════════════════════════════════════════════════════════════════
// 🧠 Phase D: Per-Agent Long-Term Memory System
// Each agent maintains its own memory store of learned preferences,
// architectural decisions, bugs encountered, and code patterns.
// ═══════════════════════════════════════════════════════════════════

import fs from 'fs/promises';
import path from 'path';
import { chatWithModel } from './llm.js';
import { MODELS } from '../config/models.config.js';

const MEMORY_DIR = path.join(process.cwd(), 'server', 'data', 'agent-memories');
const MAX_MEMORIES_PER_AGENT = 200;

class AgentMemorySystem {
	constructor() {
		this.memories = new Map(); // agentId → Memory[]
		this._loaded = false;
	}

	/**
	 * 🚀 تحميل كل الذكريات من القرص
	 */
	async loadAll() {
		if (this._loaded) return;
		try {
			await fs.mkdir(MEMORY_DIR, { recursive: true });
			const files = await fs.readdir(MEMORY_DIR);
			for (const file of files) {
				if (!file.endsWith('.json')) continue;
				const agentId = file.replace('.json', '');
				const data = await fs.readFile(path.join(MEMORY_DIR, file), 'utf8');
				this.memories.set(agentId, JSON.parse(data));
				this.pruneMemories(agentId);
			}
			this._loaded = true;
			const total = [...this.memories.values()].reduce((s, m) => s + m.length, 0);
			console.log(`[AgentMemory] 📂 Loaded ${total} memories for ${this.memories.size} agents`);
		} catch (e) {
			console.warn(`[AgentMemory] ⚠️ Failed to load memories: ${e.message}`);
		}
	}

	/**
	 * 🧹 Prune old/stale memories based on age and importance
	 */
	pruneMemories(agentId) {
		if (!this.memories.has(agentId)) return;
		const memList = this.memories.get(agentId);
		const now = Date.now();
		const MS_IN_DAY = 24 * 60 * 60 * 1000;

		const pruned = memList.filter(m => {
			const ageDays = (now - m.timestamp) / MS_IN_DAY;
			if (m.importance === 'low' && ageDays > 7) return false;
			if (m.importance === 'medium' && ageDays > 30) return false;
			return true;
		});

		if (pruned.length !== memList.length) {
			this.memories.set(agentId, pruned);
			console.log(`[AgentMemory] 🧹 Pruned ${memList.length - pruned.length} stale memories for ${agentId}`);
		}
	}

	/**
	 * 💾 حفظ ذكريات وكيل محدد
	 */
	async saveAgent(agentId) {
		try {
			await fs.mkdir(MEMORY_DIR, { recursive: true });
			const data = JSON.stringify(this.memories.get(agentId) || [], null, 2);
			await fs.writeFile(path.join(MEMORY_DIR, `${agentId}.json`), data, 'utf8');
		} catch (e) {
			console.warn(`[AgentMemory] ⚠️ Failed to save ${agentId} memories: ${e.message}`);
		}
	}

	/**
	 * 📝 تذكُّر شيء جديد
	 */
	async remember(agentId, key, value, importance = 'medium', category = 'general') {
		if (!this.memories.has(agentId)) this.memories.set(agentId, []);
		const memList = this.memories.get(agentId);

		// تحقق من التكرار (لو نفس الـ key موجود → حدّثه)
		const existing = memList.findIndex(m => m.key === key);
		const memory = {
			key,
			value,
			importance, // 'critical' | 'high' | 'medium' | 'low'
			category,   // 'architecture' | 'preference' | 'bug' | 'pattern' | 'general'
			timestamp: Date.now(),
			accessCount: 0
		};

		if (existing >= 0) {
			memList[existing] = { ...memList[existing], ...memory, accessCount: memList[existing].accessCount };
		} else {
			memList.push(memory);
		}

		// حد أقصى للذكريات (حذف الأقل أهمية)
		if (memList.length > MAX_MEMORIES_PER_AGENT) {
			const importanceOrder = { critical: 4, high: 3, medium: 2, low: 1 };
			memList.sort((a, b) => {
				const iDiff = (importanceOrder[b.importance] || 0) - (importanceOrder[a.importance] || 0);
				if (iDiff !== 0) return iDiff;
				return b.accessCount - a.accessCount; // الأكثر استخداماً أولاً
			});
			memList.length = MAX_MEMORIES_PER_AGENT;
		}

		this.pruneMemories(agentId);
		await this.saveAgent(agentId);
		console.log(`[AgentMemory] 💾 ${agentId} remembered: "${key}" [${importance}/${category}]`);
	}

	/**
	 * 🔍 استرجاع ذكريات ذات صلة بسؤال/مهمة
	 */
	recall(agentId, query, topK = 5) {
		const memList = this.memories.get(agentId) || [];
		if (memList.length === 0) return [];

		const queryLower = query.toLowerCase();
		const scored = memList.map(m => {
			let score = 0;
			const keyLower = m.key.toLowerCase();
			const valueLower = m.value.toLowerCase();

			// Match keywords in query
			const queryWords = queryLower.split(/\s+/).filter(w => w.length > 2);
			for (const word of queryWords) {
				if (keyLower.includes(word)) score += 3;
				if (valueLower.includes(word)) score += 1;
			}

			// Importance bonus
			const importanceBonus = { critical: 2, high: 1.5, medium: 1, low: 0.5 };
			score *= (importanceBonus[m.importance] || 1);

			// Recency bonus (newer = higher)
			const ageHours = (Date.now() - m.timestamp) / (1000 * 60 * 60);
			if (ageHours < 1) score *= 1.3;
			else if (ageHours < 24) score *= 1.1;

			// Access count bonus
			m.accessCount = (m.accessCount || 0);
			score += m.accessCount * 0.1;

			return { ...m, _score: score };
		});

		scored.sort((a, b) => b._score - a._score);
		const results = scored.filter(m => m._score > 0).slice(0, topK);

		// Update access counts
		for (const r of results) {
			const original = memList.find(m => m.key === r.key);
			if (original) original.accessCount = (original.accessCount || 0) + 1;
		}

		return results;
	}

	/**
	 * 🤖 Auto-summarize: بعد كل محادثة، LLM يحلل ويقرر ما يستحق التذكر
	 */
	async autoSummarize(agentId, conversationMessages) {
		if (!conversationMessages || conversationMessages.length < 3) return;

		try {
			const response = await chatWithModel(MODELS.CHAT, [
				{
					role: 'system',
					content: `حلل هذه المحادثة واستخرج أهم المعلومات التي يجب تذكرها للمحادثات القادمة.

أنواع المعلومات المطلوبة:
- قرارات معمارية (architectural decisions)
- تفضيلات المستخدم (user preferences)
- أخطاء تم اكتشافها وحلها (bugs & fixes)
- أنماط كود متفق عليها (code patterns)
- معلومات عن المشروع (project context)

رد بـ JSON array فقط:
[{"key": "اسم مختصر", "value": "الوصف التفصيلي", "importance": "high/medium/low", "category": "architecture/preference/bug/pattern/general"}]

لو لا توجد معلومات مهمة، أعد مصفوفة فارغة [].`
				},
				{
					role: 'user',
					content: `المحادثة (آخر ${Math.min(conversationMessages.length, 10)} رسائل):\n\n${conversationMessages.slice(-10).map(m => `[${m.role}]: ${m.content?.substring(0, 200)}`).join('\n')}`
				}
			], { temperature: 0.2, format: 'json', timeout: 15000 });

			// Parse memories
			let newMemories;
			try {
				let cleaned = response.trim();
				if (cleaned.startsWith('```')) cleaned = cleaned.replace(/^```\w*\n?/, '').replace(/\n?```$/, '');
				newMemories = JSON.parse(cleaned);
			} catch (e) {
				return; // Failed to parse — skip
			}

			if (!Array.isArray(newMemories)) return;

			// Store each memory
			for (const mem of newMemories.slice(0, 5)) { // Max 5 memories per conversation
				if (mem.key && mem.value) {
					await this.remember(agentId, mem.key, mem.value, mem.importance || 'medium', mem.category || 'general');
				}
			}

			console.log(`[AgentMemory] 🤖 Auto-summarized ${newMemories.length} memories for ${agentId}`);
		} catch (e) {
			// AutoSummarize is optional — don't crash
			console.warn(`[AgentMemory] ⚠️ Auto-summarize failed for ${agentId}: ${e.message}`);
		}
	}

	/**
	 * 📋 Build context string to inject into agent prompt
	 */
	buildMemoryContext(agentId, query) {
		const memories = this.recall(agentId, query, 5);
		if (memories.length === 0) return '';

		let context = '\n\n🧠 ═══ ذاكرة الوكيل (Agent Memory) ═══\n';
		for (const m of memories) {
			const icon = { architecture: '🏗️', preference: '💎', bug: '🐛', pattern: '📐', general: '📝' };
			context += `${icon[m.category] || '📝'} [${m.importance}] ${m.key}: ${m.value}\n`;
		}
		context += '═══ نهاية الذاكرة ═══\n';
		return context;
	}

	/**
	 * 📊 إحصائيات
	 */
	getStats() {
		const stats = {};
		for (const [agentId, mems] of this.memories) {
			stats[agentId] = {
				total: mems.length,
				byCategory: {},
				byImportance: {}
			};
			for (const m of mems) {
				stats[agentId].byCategory[m.category] = (stats[agentId].byCategory[m.category] || 0) + 1;
				stats[agentId].byImportance[m.importance] = (stats[agentId].byImportance[m.importance] || 0) + 1;
			}
		}
		return stats;
	}

	// ═══════════════════════════════════════════════════════════════════
	// 🐛 Error Pattern Memory — Learn from past failures
	// ═══════════════════════════════════════════════════════════════════

	/**
	 * Record an error and its fix (if found)
	 * @param {string} agentId
	 * @param {string} errorMessage - The error that was encountered
	 * @param {string} fix - How it was fixed (null if not fixed yet)
	 * @param {string} file - Which file had the error
	 */
	async rememberError(agentId, errorMessage, fix = null, file = '') {
		const key = `error:${errorMessage.substring(0, 80)}`;
		const value = fix 
			? `Error in ${file}: "${errorMessage.substring(0, 100)}"\nFix: ${fix.substring(0, 200)}`
			: `Error in ${file}: "${errorMessage.substring(0, 100)}"\nStatus: UNSOLVED`;
		
		await this.remember(agentId, key, value, fix ? 'high' : 'medium', 'bug');
	}

	/**
	 * Check if we've seen a similar error before and know the fix
	 * @param {string} agentId
	 * @param {string} errorMessage
	 * @returns {Object|null} { error, fix } or null
	 */
	recallErrorFix(agentId, errorMessage) {
		const memories = this.recall(agentId, `error ${errorMessage}`, 3);
		const errorMems = memories.filter(m => m.category === 'bug' && m.value.includes('Fix:'));
		
		if (errorMems.length > 0) {
			const best = errorMems[0];
			const fixMatch = best.value.match(/Fix:\s*(.+)/s);
			return {
				error: best.key,
				fix: fixMatch ? fixMatch[1].trim() : null,
				confidence: best._score
			};
		}
		return null;
	}

	/**
	 * Build error history prompt for the agent
	 */
	buildErrorHistoryPrompt(agentId, currentErrors = []) {
		if (currentErrors.length === 0) return '';

		const knownFixes = [];
		for (const err of currentErrors.slice(0, 5)) {
			const known = this.recallErrorFix(agentId, err.message || err);
			if (known && known.fix) {
				knownFixes.push(`• "${(err.message || err).substring(0, 60)}" → Known fix: ${known.fix}`);
			}
		}

		if (knownFixes.length === 0) return '';

		return `\n<known_error_fixes>
You've seen these errors before and fixed them:
${knownFixes.join('\n')}
Apply the known fixes first before trying new approaches.
</known_error_fixes>\n`;
	}
}

// Singleton
export const agentMemory = new AgentMemorySystem();
export default agentMemory;
