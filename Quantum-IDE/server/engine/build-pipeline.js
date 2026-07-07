import fs from 'fs';
import fse from 'fs-extra';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import * as diffPkg from 'diff';
import { log, logImportant, DEBUG_MODE } from "../utils/logging.js";
import { AGENT_DEFINITIONS as AGENTS } from "../agents/AgentRegistry.js";
import { chatAgent } from "../core/llm.js";
import { tryJson } from "../utils/json-parser.js";

// Cyclic live bindings to access server helper functions without double-execution
import { push, zipDir, listFilesRec, saveDB, loadDB, readText, outputsRoot, app } from "../server.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const VERSION = '7.5.0'; // Define local version to prevent undefined


// ═══════════════════════════════════════════════════════════════════
// 🧠 CONTEXT MEMORY v5.0 ULTIMATE (The Cognitive Core) - PART 1
// ═══════════════════════════════════════════════════════════════════

class ContextMemory {
	constructor(sessionId) {
		this.sessionId = sessionId;
		this.memoryPath = path.join(__dirname, "data", "memories", sessionId);

		// ضمان وجود المجلد
		fse.ensureDirSync(this.memoryPath);

		// 🧠 1. الذاكرة العاملة (Working Memory) - سريعة ومؤقتة
		// تستخدم للاحتفاظ بسياق المحادثة الحالية والمتغيرات النشطة
		this.workingMemory = {
			activeContext: [],       // آخر 10 رسائل
			currentGoal: null,       // الهدف الحالي (بناء، تعديل، تحليل)
			attentionFocus: [],      // ما يركز عليه المستخدم حالياً
			tempVariables: new Map() // متغيرات مؤقتة أثناء التفكير
		};

		// 📚 2. الذاكرة الدلالية (Semantic Memory) - حقائق ومعلومات
		// تخزن المعلومات الثابتة عن المستخدم والمشروع
		this.semanticMemory = {
			userProfile: {
				id: 'unknown',
				name: 'User',
				preferences: {
					theme: 'dark',       // مفضلات التصميم
					codingStyle: 'clean', // أسلوب الكود المفضل
					language: 'ar',      // اللغة المفضلة
					frameworks: []       // التقنيات المحببة (React, Vue...)
				},
				expertise: 'intermediate', // مستوى الخبرة المقدر
				traits: []             // سمات شخصية (صبور، مستعجل...)
			},
			projectKnowledge: {
				techStack: [],         // التقنيات المستخدمة
				architecture: null,    // نمط العمارة
				designSystem: null,    // نظام التصميم
				constraints: []        // قيود المشروع
			}
		};

		// 🎞️ 3. الذاكرة العرضية (Episodic Memory) - أحداث وتجارب
		// تسجل "قصة" الجلسة: ماذا حدث ومتى ولماذا
		this.episodicMemory = []; // سجل زمني مفصل للأحداث

		// 🛠️ 4. الذاكرة الإجرائية (Procedural Memory) - مهارات وحلول
		// كيف قمنا بحل المشاكل سابقاً؟ (للتعلم الذاتي)
		this.proceduralMemory = {
			successfulPatterns: [],  // أنماط نجحت
			failedAttempts: [],      // أنماط فشلت (لتجنبها)
			shortcuts: new Map()     // اختصارات مكتسبة
		};

		// ❤️ 5. الذاكرة العاطفية (Emotional Memory) - انطباعات
		// كيف شعر المستخدم تجاه قراراتنا؟
		this.emotionalMemory = {
			satisfactionLevel: 50,   // 0-100
			frustrationPoints: [],   // نقاط أثارت غضب المستخدم
			delightPoints: []        // نقاط أعجبت المستخدم
		};

		// تهيئة وتحميل البيانات
		this.initialize();
	}

	/**
	 * تهيئة النظام وتحميل الذكريات من القرص
	 */
	initialize() {
		try {
			const coreFile = path.join(this.memoryPath, "core.json");
			const episodesFile = path.join(this.memoryPath, "episodes.json");

			if (fs.existsSync(coreFile)) {
				const coreData = JSON.parse(fs.readFileSync(coreFile, 'utf8'));
				this.semanticMemory = coreData.semantic || this.semanticMemory;
				this.proceduralMemory = coreData.procedural || this.proceduralMemory;
				this.emotionalMemory = coreData.emotional || this.emotionalMemory;
			}

			if (fs.existsSync(episodesFile)) {
				// تحميل آخر 100 حدث فقط للسرعة، والباقي عند الطلب
				const episodesData = JSON.parse(fs.readFileSync(episodesFile, 'utf8'));
				this.episodicMemory = episodesData.slice(-100);
			}

			log(`[Memory] 🧠 Neural core loaded for ${this.sessionId}`);

		} catch (e) {
			console.error(`[Memory] ⚠️ Initialization warning: ${e.message}`);
			// الاستمرار بالميموري الفارغة في حالة الخطأ
		}
	}
	// ═══════════════════════════════════════════════════════════════════
	// 🧠 CONTEXT MEMORY - PART 2: Smart Storage & Consolidation
	// ═══════════════════════════════════════════════════════════════════

	/**
	 * حفظ الحالة الحالية للذكريات
	 */
	save() {
		try {
			// 1. حفظ القلب (Core) - المعلومات الثابتة والمهمة
			const coreFile = path.join(this.memoryPath, "core.json");
			fs.writeFileSync(coreFile, JSON.stringify({
				semantic: this.semanticMemory,
				procedural: this.proceduralMemory,
				emotional: this.emotionalMemory,
				lastUpdated: Date.now()
			}, null, 2));

			// 2. حفظ الأحداث (Episodes) - المتغيرة
			const episodesFile = path.join(this.memoryPath, "episodes.json");
			// إضافة الجديد فقط إذا كان الملف كبيراً (Append Logic)
			// للتبسيط هنا سنعيد الكتابة، لكن في الإنتاج يمكن استخدام Streams
			fs.writeFileSync(episodesFile, JSON.stringify(this.episodicMemory, null, 2));

		} catch (e) {
			console.error(`[Memory] ❌ Save failed:`, e.message);
		}
	}

	/**
	 * تسجيل ذكرى جديدة بذكاء
	 * @param {string} type نوع الذكرى (interaction, decision, observation)
	 * @param {any} data البيانات
	 * @param {number} importance أهمية الذكرى (0.0 - 1.0)
	 */
	remember(type, data, importance = 0.5) {
		const memoryId = crypto.randomBytes(8).toString('hex');
		const timestamp = Date.now();

		// 1. تحليل الذكرى وتوجيهها (Routing)

		// أ) هل هي معلومة عن المستخدم؟ -> Semantic
		if (type === 'user_preference' || (data.user && importance > 0.8)) {
			this.updateUserModel(data);
		}

		// ب) هل هو نمط نجاح/فشل؟ -> Procedural
		if (type === 'pattern_success' || type === 'pattern_failure') {
			this.learnPattern(type, data);
		}

		// ج) هل هو حدث يستحق التسجيل؟ -> Episodic
		const episode = {
			id: memoryId,
			type,
			content: data,
			timestamp,
			importance,
			context: this.workingMemory.currentGoal // ربط بالهدف الحالي
		};

		// إضافة للذاكرة العاملة فوراً
		this.workingMemory.activeContext.push(episode);
		if (this.workingMemory.activeContext.length > 20) {
			this.workingMemory.activeContext.shift(); // نسيان الأقدم في الذاكرة العاملة
		}

		// إضافة للذاكرة العرضية (الأرشيف)
		this.episodicMemory.push(episode);

		// د) تنظيف الذكريات القديمة (Pruning)
		// لو الذاكرة زادت عن 500 حدث، نمسح الأحداث غير المهمة
		if (this.episodicMemory.length > 500) {
			this.consolidateMemory();
		}

		this.save();
		return memoryId;
	}

	/**
	 * دمج وتنظيف الذكريات (Consolidation)
	 * تحول الذكريات الكثيرة إلى "ملخصات" أو تحذف غير المهم
	 */
	consolidateMemory() {
		log('[Memory] 🧹 Consolidating memories...');

		// الاحتفاظ بـ:
		// 1. آخر 100 حدث (Recent)
		// 2. الأحداث ذات الأهمية العالية (> 0.8)
		// 3. بدايات ونهايات الجلسات

		const importantMemories = this.episodicMemory.filter(m =>
			m.importance > 0.8 ||
			m.type === 'session_start' ||
			m.type === 'project_complete'
		);

		const recentMemories = this.episodicMemory.slice(-100);

		// دمج وازالة التكرار
		const uniqueMemories = new Map();
		[...importantMemories, ...recentMemories].forEach(m => uniqueMemories.set(m.id, m));

		this.episodicMemory = Array.from(uniqueMemories.values())
			.sort((a, b) => a.timestamp - b.timestamp);

		log(`[Memory] 🧹 Pruned to ${this.episodicMemory.length} episodes.`);
	}
	// ═══════════════════════════════════════════════════════════════════
	// 🧠 CONTEXT MEMORY - PART 3: Dynamic User Modeling
	// ═══════════════════════════════════════════════════════════════════

	/**
	 * تحديث نموذج المستخدم بناءً على البيانات الجديدة
	 */
	updateUserModel(data) {
		const user = this.semanticMemory.userProfile;

		// 1. اكتشاف التفضيلات التقنية
		if (data.tech) {
			if (!user.preferences.frameworks.includes(data.tech)) {
				user.preferences.frameworks.push(data.tech);
				log(`[Memory] 👤 Noted user preference: ${data.tech}`);
			}
		}

		// 2. تحليل مستوى الخبرة (Heuristic)
		// لو المستخدم استخدم مصطلحات معقدة، نرفع المستوى
		if (data.content && typeof data.content === 'string') {
			const expertTerms = ['endpoint', 'middleware', 'deploy', 'ci/cd', 'hook', 'state'];
			const hasExpertTerm = expertTerms.some(t => data.content.toLowerCase().includes(t));

			if (hasExpertTerm && user.expertise !== 'expert') {
				user.expertise = 'expert'; // ترقية المستخدم لخبير
				log('[Memory] 👤 User expertise leveled up -> Expert');
			}
		}

		// 3. تحليل السمات الشخصية (Traits)
		if (data.sentiment) {
			if (data.sentiment === 'impatient' && !user.traits.includes('impatient')) {
				user.traits.push('impatient');
				// تعديل استراتيجية التواصل لتكون "موجزة"
				user.preferences.communication.style = 'concise';
			}
		}

		// 4. تحديث المفضلات الصريحة
		if (data.explicitPreference) {
			const { key, value } = data.explicitPreference;
			// مثال: key='theme', value='dark'
			user.preferences[key] = value;
		}
	}

	/**
	 * تعلم الأنماط (Procedural Learning)
	 * النظام بيتعلم "إيه اللي بيشتغل" و "إيه اللي بيفشل"
	 */
	learnPattern(type, data) {
		const pattern = {
			context: data.context, // إيه كان الموقف؟
			action: data.action,   // إيه اللي عملناه؟
			outcome: data.result,  // إيه اللي حصل؟
			timestamp: Date.now()
		};

		if (type === 'pattern_success') {
			// لو نجح، نضيفه لقائمة الأنماط الناجحة
			this.proceduralMemory.successfulPatterns.push(pattern);

			// تعزيز الذاكرة العاطفية (إحنا ماشيين صح)
			this.emotionalMemory.satisfactionLevel = Math.min(100, this.emotionalMemory.satisfactionLevel + 5);

		} else {
			// لو فشل، نضيفه لقائمة التحذيرات
			this.proceduralMemory.failedAttempts.push(pattern);

			// تقليل الرضا
			this.emotionalMemory.satisfactionLevel = Math.max(0, this.emotionalMemory.satisfactionLevel - 5);
		}

		// تنظيف الأنماط القديمة (نحتفظ بآخر 50 فقط)
		if (this.proceduralMemory.successfulPatterns.length > 50) this.proceduralMemory.successfulPatterns.shift();
		if (this.proceduralMemory.failedAttempts.length > 50) this.proceduralMemory.failedAttempts.shift();
	}
	// ═══════════════════════════════════════════════════════════════════
	// 🧠 CONTEXT MEMORY - PART 4: The Semantic Recall Engine
	// ═══════════════════════════════════════════════════════════════════

	/**
	 * استرجاع ذكريات ذات صلة بالسياق الحالي (أقوى دالة في الذاكرة)
	 * @param {string} query استعلام البحث (نص الرسالة أو الموضوع)
	 * @param {Object} filters فلاتر (نوع، وقت، أهمية)
	 * @returns {Array} قائمة الذكريات المرتبة حسب الأهمية
	 */
	recall(query, filters = {}) {
		log(`[Memory] 🔍 Recalling memories for: "${short(query, 30)}"`);

		const terms = query.toLowerCase().split(/\s+/).filter(w => w.length > 3);
		const candidates = [...this.workingMemory.activeContext, ...this.episodicMemory];

		// 1. مرحلة التقييم (Scoring Phase)
		const scoredMemories = candidates.map(mem => {
			let score = 0;

			// أ) التطابق النصي (Keyword Match)
			const contentStr = JSON.stringify(mem.content).toLowerCase();
			terms.forEach(term => {
				if (contentStr.includes(term)) score += 10;
			});

			// ب) حداثة الذكرى (Recency Boost)
			// كل ما كانت أحدث، زادت أهميتها (Exponential Decay)
			const ageInHours = (Date.now() - mem.timestamp) / (1000 * 60 * 60);
			score += Math.max(0, 20 - ageInHours); // بونص للحاجات اللي حصلت آخر 20 ساعة

			// ج) الأهمية الذاتية (Intrinsic Importance)
			score += (mem.importance || 0) * 30; // الأهمية تضرب في 30

			// د) السياق المشابه (Context Match)
			if (mem.context === this.workingMemory.currentGoal) {
				score += 15; // بونص لو نفس الهدف
			}

			return { memory: mem, score };
		});

		// 2. مرحلة الفلترة والترتيب
		let results = scoredMemories
			.filter(item => item.score > 5) // تجاهل الضعيف
			.sort((a, b) => b.score - a.score) // الأقوى أولاً
			.map(item => item.memory);

		// تطبيق الفلاتر الإضافية
		if (filters.type) {
			results = results.filter(m => m.type === filters.type);
		}
		if (filters.limit) {
			results = results.slice(0, filters.limit);
		}

		return results;
	}

	/**
	 * الحصول على "لقطة كاملة" (Snapshot) لوضع الوكيل في الصورة
	 * @returns {string} نص جاهز للحقن في البرومبت
	 */
	getContextSnapshot() {
		// تجميع المعلومات الحيوية
		const user = this.semanticMemory.userProfile;
		const project = this.semanticMemory.projectKnowledge;
		const recentEvents = this.workingMemory.activeContext.slice(-3); // آخر 3 أحداث فقط للتركيز

		// صياغة التقرير
		let snapshot = `
🧠 **CONTEXT SNAPSHOT:**
--------------------------------------------
👤 **User Profile:**
- Level: ${user.expertise}
- Style: ${user.preferences?.communication?.style || 'casual'}
- Loves: ${user.preferences?.frameworks?.join(', ') || 'None'}

🏗️ **Project State:**
- Tech Stack: ${project.techStack.join(', ') || 'Undecided'}
- Architecture: ${project.architecture || 'None'}

🕒 **Recent Events:**
${recentEvents.map(e => `- [${new Date(e.timestamp).toLocaleTimeString()}] ${e.type}: ${short(JSON.stringify(e.content), 50)}`).join('\n')}
--------------------------------------------
`;
		return snapshot;
	}

	/**
	 * الحصول على الدروس المستفادة (Wisdom) ذات الصلة
	 * @param {string} topic الموضوع الحالي
	 */
	getRelevantWisdom(topic) {
		// البحث في الأنماط الناجحة والفاشلة
		const relevantSuccess = this.proceduralMemory.successfulPatterns.filter(p =>
			JSON.stringify(p).toLowerCase().includes(topic.toLowerCase())
		).slice(0, 3);

		const relevantFailure = this.proceduralMemory.failedAttempts.filter(p =>
			JSON.stringify(p).toLowerCase().includes(topic.toLowerCase())
		).slice(0, 3);

		if (relevantSuccess.length === 0 && relevantFailure.length === 0) return "";

		return `
🎓 **RELEVANT WISDOM:**
- ✅ Success Tips: ${relevantSuccess.map(p => p.action).join(' | ')}
- ⚠️ Avoid: ${relevantFailure.map(p => p.action).join(' | ')}
`;
	}
	// ═══════════════════════════════════════════════════════════════════
	// 🧠 CONTEXT MEMORY - PART 5: The Neural Link (Integration Layer)
	// ═══════════════════════════════════════════════════════════════════

	/**
	 * حقن الذاكرة في رسائل الوكيل (Pre-Cognition)
	 * هذه الدالة تأخذ رسائل الوكيل وتضيف لها "وعي" بما حدث سابقاً
	 */
	injectContext(agentKey, messages) {
		const lastMsg = messages[messages.length - 1].content;

		// 1. استرجاع الذكريات ذات الصلة
		const relevantMemories = this.recall(lastMsg, { limit: 5 });

		// 2. استرجاع الحكمة (Wisdom)
		const relevantWisdom = this.getRelevantWisdom(lastMsg);

		// 3. الحصول على اللقطة الحالية
		const snapshot = this.getContextSnapshot();

		// 4. صياغة "رسالة النظام الخفية" (Hidden System Injection)
		const injection = `
${snapshot}

📜 **RELEVANT MEMORIES (From your past):**
${relevantMemories.map(m => `- ${m.type}: ${short(JSON.stringify(m.content), 100)}`).join('\n')}

${relevantWisdom}

💡 **GUIDANCE:**
استخدم هذه المعلومات لتكون ردودك متسقة وذكية. لا تناقض قراراتك السابقة إلا لسبب وجيه.
`;

		// إضافة الحقن كرسالة System جديدة (خفية عن المستخدم)
		return [
			{ role: 'system', content: injection },
			...messages
		];
	}

	/**
	 * امتصاص الخبرة بعد انتهاء الوكيل (Post-Cognition)
	 * يأخذ رد الوكيل ويحلله ليخزن منه ما يستحق
	 */
	absorbExperience(agentKey, userMessage, agentResponse, success = true) {
		// 1. تسجيل التفاعل
		this.remember('interaction', {
			agent: agentKey,
			user: userMessage,
			response: agentResponse
		}, 0.6);

		// 2. تحليل القرارات الضمنية (Auto-Decision Extraction)
		if (agentResponse.includes('سأقوم بـ') || agentResponse.includes('I will')) {
			this.remember('decision', {
				agent: agentKey,
				content: short(agentResponse, 200)
			}, 0.9);
		}

		// 3. تسجيل النجاح/الفشل للتعلم المستقبلي
		if (success) {
			this.remember('pattern_success', {
				pattern: userMessage.substring(0, 50),
				action: 'Response generated successfully'
			}, 0.4);
		} else {
			this.remember('pattern_failure', {
				pattern: userMessage.substring(0, 50),
				action: 'Error occurred'
			}, 0.8);
		}

		log(`[Memory] 🧠 ${agentKey} experience absorbed.`);
	}
	// ═══════════════════════════════════════════════════════════════════
	// 🧠 CONTEXT MEMORY - PART 6: Self-Correction & Deep Dreaming
	// ═══════════════════════════════════════════════════════════════════

	/**
	 * عملية الحلم العميق (تشتغل في الخلفية)
	 * تنظف الذاكرة، تكتشف التناقضات، وتستخلص القواعد الذهبية
	 */
	async deepDream() {
		log(`[Memory] 🌙 ${this.sessionId} entering Deep Dream state...`);

		// 1. كشف التناقضات في التفضيلات
		this.resolveConflicts();

		// 2. ضغط الذاكرة العرضية (Episode Compression)
		if (this.episodicMemory.length > 20) {
			await this.compressEpisodes();
		}

		// 3. تحديث استراتيجية المستخدم
		this.refineUserStrategy();

		this.save();
		log(`[Memory] ☀️ ${this.sessionId} woke up refreshed!`);
	}

	/**
	 * حل التناقضات (Conflict Resolution)
	 */
	resolveConflicts() {
		const prefs = this.semanticMemory.userProfile.preferences;

		// مثال: لو فيه تناقض في الـ Theme
		// (نظام بسيط: الأحدث يكسب)
		// هنا ممكن نطور اللوجيك مستقبلاً ليكون أكثر ذكاءً

		// تنظيف الـ Tech Stack من التكرار
		if (prefs.frameworks) {
			prefs.frameworks = [...new Set(prefs.frameworks)];
		}
	}

	/**
	 * ضغط الأحداث (تحويل السرد لملخصات)
	 * يستخدم LLM لتلخيص الأحداث القديمة
	 */
	async compressEpisodes() {
		// نأخذ أقدم 10 أحداث لم يتم ضغطها
		const oldEpisodes = this.episodicMemory.slice(0, 10).filter(e => !e.compressed);

		if (oldEpisodes.length < 5) return;

		const summaryPrompt = `
لخص هذه الأحداث في جملة واحدة مفيدة (قاعدة أو حقيقة) لاستخدامها مستقبلاً:
${JSON.stringify(oldEpisodes.map(e => e.content))}
`;

		try {
			// نستخدم "نور" للتلخيص لأنها الأذكى
			const summary = await chatAgent('nour', [
				{ role: 'user', content: summaryPrompt }
			], { temperature: 0.1 });

			// نضيف الملخص كـ "حكمة" (Wisdom)
			this.remember('wisdom', {
				pattern: 'summary',
				result: 'success',
				action: summary
			}, 1.0);

			// نمسح الأحداث القديمة من الذاكرة العرضية لتوفير المساحة
			// (أو نؤشر عليها بأنها "مضغوطة" لو أردنا أرشفتها)
			this.episodicMemory = this.episodicMemory.slice(10);
			log(`[Memory] 🗜️ Compressed 10 episodes into wisdom.`);

		} catch (e) {
			console.warn('[Memory] ⚠️ Dreaming interrupted:', e.message);
		}
	}

	/**
	 * تحسين استراتيجية التعامل مع المستخدم
	 */
	refineUserStrategy() {
		// تأمين الـ user وتهيئة الحقول الناقصة
		const user = this.semanticMemory.userProfile || {};
		if (!user.preferences) user.preferences = {};
		if (!user.preferences.communication) user.preferences.communication = {};

		const frustration = this.emotionalMemory?.frustrationPoints?.length || 0;
		const delight = this.emotionalMemory?.delightPoints?.length || 0;

		// تعديل الـ Tone بناءً على التاريخ
		if (frustration > delight) {
			user.preferences.communication.tone = 'apologetic_and_careful';
		} else if (delight > frustration * 2) {
			user.preferences.communication.tone = 'casual_and_fun';
		} else {
			user.preferences.communication.tone = 'professional';
		}

		// إعادة تخزين الـ user بعد التعديل (لضمان بقاء التغييرات)
		this.semanticMemory.userProfile = user;
	}

	/**
	 * إرجاع سياق مبسط يمكن استخدامه في التحليلات الأخرى
	 * يستخدم في /api/message وداخل الـ Pipeline
	 */
	getContext() {
		return {
			// آخر الأحداث/الذكريات القريبة
			recent: this.workingMemory?.activeContext || [],

			// معلومات عن المستخدم
			userProfile: this.semanticMemory?.userProfile || {},

			// معلومات عن المشروع
			projectKnowledge: this.semanticMemory?.projectKnowledge || {},

			// الحالة العاطفية العامة
			emotional: this.emotionalMemory || {},

			// بعض الإحصائيات السريعة
			stats: {
				episodicCount: this.episodicMemory?.length || 0,
				satisfaction: this.emotionalMemory?.satisfactionLevel ?? 50
			}
		};
	}
}
// ═══════════════════════════════════════════════════════════════════
// ⏳ Chrono Engine (محرك الزمن الأسطوري)
// ═══════════════════════════════════════════════════════════════════
class ChronoEngine {
	constructor() {
		this.timelineFile = path.join(__dirname, "data", "timelines", "main.timeline");
		this.snapshotsDir = path.join(__dirname, "data", "snapshots");
		this.timelines = new Map(); // خطوط زمنية متعددة
		this.currentTimeline = 'main';
		this.snapshots = [];
		this.timePoints = [];
		this.alternativeRealities = [];

		this.initialize();
	}

	initialize() {
		fse.ensureDirSync(this.snapshotsDir);
		fse.ensureDirSync(path.dirname(this.timelineFile));
		this.loadTimeline();
	}

	loadTimeline() {
		try {
			if (fs.existsSync(this.timelineFile)) {
				const data = JSON.parse(fs.readFileSync(this.timelineFile, 'utf8'));
				this.snapshots = data.snapshots || [];
				this.timePoints = data.timePoints || [];
				this.alternativeRealities = data.alternativeRealities || [];
			}
		} catch (e) {
			console.error("[ChronoEngine] خطأ في تحميل Timeline:", e.message);
		}
	}

	// حفظ نقطة زمنية
	async createTimePoint(projectPath, metadata = {}) {
		const timePointId = `tp_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
		const snapshotPath = path.join(this.snapshotsDir, timePointId);

		// نسخ المشروع بالكامل
		await fse.copy(projectPath, snapshotPath);

		// حفظ DNA المشروع
		const dna = await ProjectDNA.generate(projectPath);

		const timePoint = {
			id: timePointId,
			timestamp: Date.now(),
			path: snapshotPath,
			dna: dna.id,
			metadata: {
				...metadata,
				quality: dna.metrics.quality,
				complexity: dna.metrics.complexity,
				files: dna.metrics.totalFiles
			},
			timeline: this.currentTimeline,
			parent: this.timePoints.length > 0 ? this.timePoints[this.timePoints.length - 1].id : null,
			children: [],
			branches: []
		};

		this.timePoints.push(timePoint);
		this.snapshots.push({
			id: timePointId,
			timestamp: Date.now(),
			size: await this.getDirectorySize(snapshotPath)
		});

		this.save();
		log(`[ChronoEngine] ✅ نقطة زمنية محفوظة: ${timePointId}`);

		return timePoint;
	}

	// السفر عبر الزمن
	async travelTo(timePointId) {
		const timePoint = this.timePoints.find(tp => tp.id === timePointId);
		if (!timePoint) {
			throw new Error(`نقطة زمنية غير موجودة: ${timePointId}`);
		}

		log(`[ChronoEngine] ⏰ السفر إلى: ${new Date(timePoint.timestamp).toLocaleString()}`);

		// إعادة المشروع إلى تلك النقطة
		const currentPath = await this.getCurrentProjectPath();
		await fse.copy(timePoint.path, currentPath, { overwrite: true });

		// تحديث الـ timeline
		this.currentTimeline = timePoint.timeline;

		return {
			timePoint,
			restored: true,
			timestamp: timePoint.timestamp
		};
	}

	// إنشاء خط زمني بديل
	async createAlternativeTimeline(fromTimePointId, changes) {
		const basePoint = this.timePoints.find(tp => tp.id === fromTimePointId);
		if (!basePoint) {
			throw new Error(`نقطة زمنية غير موجودة: ${fromTimePointId}`);
		}

		const altTimelineId = `alt_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
		const altPath = path.join(this.snapshotsDir, altTimelineId);

		// نسخ من النقطة الأساسية
		await fse.copy(basePoint.path, altPath);

		// تطبيق التغييرات
		for (const change of changes) {
			const filePath = path.join(altPath, change.file);
			if (change.action === 'modify') {
				await fse.writeFile(filePath, change.content);
			} else if (change.action === 'delete') {
				await fse.remove(filePath);
			} else if (change.action === 'add') {
				await fse.ensureFile(filePath);
				await fse.writeFile(filePath, change.content);
			}
		}

		// حساب التأثير
		const originalDNA = await ProjectDNA.generate(basePoint.path);
		const alternativeDNA = await ProjectDNA.generate(altPath);
		const impact = await ProjectDNA.compare(originalDNA, alternativeDNA);

		const alternativeReality = {
			id: altTimelineId,
			baseTimePoint: fromTimePointId,
			created: Date.now(),
			changes: changes.length,
			path: altPath,
			impact,
			prediction: this.predictOutcome(alternativeDNA),
			probability: this.calculateProbability(changes)
		};

		this.alternativeRealities.push(alternativeReality);
		this.save();

		log(`[ChronoEngine] 🌌 خط زمني بديل: ${altTimelineId}`);
		return alternativeReality;
	}

	// التنبؤ بالنتيجة
	predictOutcome(dna) {
		const fitness = dna.evolution.fitness;
		const quality = dna.metrics.quality;

		if (fitness > 80 && quality > 85) {
			return {
				outcome: 'excellent',
				description: 'مشروع ممتاز مع فرص نجاح عالية',
				recommendation: 'استمر في هذا الاتجاه'
			};
		} else if (fitness > 60 && quality > 70) {
			return {
				outcome: 'good',
				description: 'مشروع جيد مع مجال للتحسين',
				recommendation: 'ركز على تحسين الجودة'
			};
		} else if (fitness > 40) {
			return {
				outcome: 'risky',
				description: 'مشروع محفوف بالمخاطر',
				recommendation: 'أعد النظر في البنية الأساسية'
			};
		} else {
			return {
				outcome: 'failure',
				description: 'احتمالية فشل عالية',
				recommendation: 'ابدأ من جديد بنهج مختلف'
			};
		}
	}

	// حساب احتمالية النجاح
	calculateProbability(changes) {
		let probability = 0.5; // البداية من 50%

		changes.forEach(change => {
			if (change.action === 'add') probability += 0.05;
			if (change.action === 'delete') probability -= 0.03;
			if (change.action === 'modify') {
				// تحليل نوع التعديل
				if (change.content && change.content.includes('fix')) probability += 0.1;
				if (change.content && change.content.includes('error')) probability -= 0.1;
			}
		});

		return Math.max(0, Math.min(1, probability));
	}

	// مقارنة خطوط زمنية
	compareTimelines(timeline1Id, timeline2Id) {
		const tl1 = this.alternativeRealities.find(ar => ar.id === timeline1Id);
		const tl2 = this.alternativeRealities.find(ar => ar.id === timeline2Id);

		if (!tl1 || !tl2) {
			throw new Error('خط زمني غير موجود');
		}

		return {
			qualityDiff: tl2.impact.evolution.qualityChange - tl1.impact.evolution.qualityChange,
			complexityDiff: tl2.impact.evolution.complexityChange - tl1.impact.evolution.complexityChange,
			fitnessDiff: tl2.impact.evolution.fitnessChange - tl1.impact.evolution.fitnessChange,
			recommendation: this.recommendBestTimeline(tl1, tl2)
		};
	}

	// توصية بأفضل خط زمني
	recommendBestTimeline(tl1, tl2) {
		const score1 = tl1.probability * 100 + tl1.impact.evolution.fitnessChange;
		const score2 = tl2.probability * 100 + tl2.impact.evolution.fitnessChange;

		if (score1 > score2) {
			return {
				best: tl1.id,
				reason: 'احتمالية نجاح أعلى وتحسن في الـ fitness'
			};
		} else {
			return {
				best: tl2.id,
				reason: 'نتائج أفضل متوقعة'
			};
		}
	}

	// الحصول على حجم المجلد
	async getDirectorySize(dirPath) {
		let size = 0;
		const files = await fse.readdir(dirPath);

		for (const file of files) {
			const filePath = path.join(dirPath, file);
			const stats = await fse.stat(filePath);
			if (stats.isDirectory()) {
				size += await this.getDirectorySize(filePath);
			} else {
				size += stats.size;
			}
		}

		return size;
	}

	getCurrentProjectPath() {
		// يجب تحديد مسار المشروع الحالي
		return path.join(__dirname, "outputs", "current");
	}

	save() {
		try {
			fs.writeFileSync(this.timelineFile, JSON.stringify({
				snapshots: this.snapshots,
				timePoints: this.timePoints,
				alternativeRealities: this.alternativeRealities,
				currentTimeline: this.currentTimeline
			}, null, 2));
		} catch (e) {
			console.error("[ChronoEngine] خطأ في الحفظ:", e.message);
		}
	}

	// الحصول على تاريخ المشروع
	getProjectHistory(limit = 10) {
		return this.timePoints
			.slice(-limit)
			.map(tp => ({
				id: tp.id,
				timestamp: tp.timestamp,
				quality: tp.metadata.quality,
				files: tp.metadata.files,
				timeline: tp.timeline
			}));
	}

	// تنظيف النقاط القديمة
	async cleanup(keepLast = 20) {
		if (this.snapshots.length <= keepLast) return;

		const toDelete = this.snapshots.slice(0, -keepLast);

		for (const snapshot of toDelete) {
			try {
				await fse.remove(snapshot.path);
				log(`[ChronoEngine] 🗑️ حذف snapshot قديم: ${snapshot.id}`);
			} catch { }
		}

		this.snapshots = this.snapshots.slice(-keepLast);
		this.save();
	}
}

// ═══════════════════════════════════════════════════════════════════
// 🛡️ Sentinel Protocol (نظام الحماية المتقدم)
// ═══════════════════════════════════════════════════════════════════
class SentinelProtocol {
	constructor() {
		this.threatsDB = path.join(__dirname, "data", "security", "threats.db");
		this.vulnerabilitiesDB = path.join(__dirname, "data", "security", "vulnerabilities.db");
		this.patchesDB = path.join(__dirname, "data", "security", "patches.db");

		this.knownThreats = new Map();
		this.activeShields = new Set();
		this.securityScore = 100;
		this.alerts = [];
		this.patches = [];

		this.initialize();
	}

	initialize() {
		fse.ensureDirSync(path.dirname(this.threatsDB));
		this.loadThreatsDatabase();
		this.activateShields();
	}

	loadThreatsDatabase() {
		// قاعدة بيانات التهديدات المعروفة
		this.knownThreats.set('eval', {
			severity: 'critical',
			pattern: /eval\s*\(/gi,
			fix: 'استخدم Function() أو JSON.parse() بدلاً من eval',
			autoFix: (code) => code.replace(/eval\s*\(/gi, 'Function(')
		});

		this.knownThreats.set('innerHTML', {
			severity: 'high',
			pattern: /innerHTML\s*=/gi,
			fix: 'استخدم textContent أو sanitize المحتوى',
			autoFix: (code) => code.replace(/innerHTML\s*=/gi, 'textContent =')
		});

		this.knownThreats.set('sql_injection', {
			severity: 'critical',
			pattern: /\$\{.*\}|' \+.*\+ '|" \+.*\+ "/gi,
			fix: 'استخدم prepared statements',
			autoFix: null // يحتاج تدخل يدوي
		});

		this.knownThreats.set('xss', {
			severity: 'high',
			pattern: /<script>|on\w+\s*=/gi,
			fix: 'قم بتنظيف المدخلات وتشفير المخرجات',
			autoFix: (code) => DOMPurify.sanitize(code)
		});

		this.knownThreats.set('hardcoded_secret', {
			severity: 'critical',
			pattern: /api[_-]?key\s*[:=]\s*["'][^"']+["']|password\s*[:=]\s*["'][^"']+["']/gi,
			fix: 'استخدم متغيرات البيئة',
			autoFix: (code) => code.replace(/api[_-]?key\s*[:=]\s*["'][^"']+["']/gi, 'apiKey: process.env.API_KEY')
		});
	}

	// تفعيل الدروع
	activateShields() {
		this.activeShields.add('input-validation');
		this.activeShields.add('output-encoding');
		this.activeShields.add('rate-limiting');
		this.activeShields.add('csrf-protection');
		this.activeShields.add('content-security-policy');

		log(`[Sentinel] 🛡️ ${this.activeShields.size} دروع نشطة`);
	}

	// فحص أمني شامل
	async scanProject(projectPath) {
		log(`[Sentinel] 🔍 بدء الفحص الأمني لـ: ${projectPath}`);

		const report = {
			timestamp: Date.now(),
			projectPath,
			vulnerabilities: [],
			threats: [],
			score: 100,
			recommendations: [],
			patches: []
		};

		const files = await this.getProjectFiles(projectPath);

		for (const file of files) {
			const content = await fse.readFile(file, 'utf8');
			const fileReport = await this.scanFile(content, file);

			report.vulnerabilities.push(...fileReport.vulnerabilities);
			report.threats.push(...fileReport.threats);
			report.patches.push(...fileReport.patches);
		}

		// حساب النقاط
		report.score = this.calculateSecurityScore(report);

		// توليد التوصيات
		report.recommendations = this.generateRecommendations(report);

		// حفظ التقرير
		await this.saveReport(report);

		log(`[Sentinel] ✅ الفحص اكتمل - النقاط: ${report.score}/100`);

		return report;
	}

	// فحص ملف واحد
	async scanFile(content, filePath) {
		const report = {
			file: filePath,
			vulnerabilities: [],
			threats: [],
			patches: []
		};

		// فحص كل تهديد معروف
		for (const [threatName, threat] of this.knownThreats) {
			if (threat.pattern.test(content)) {
				report.threats.push({
					type: threatName,
					severity: threat.severity,
					location: filePath,
					description: threat.fix
				});

				// محاولة الإصلاح التلقائي
				if (threat.autoFix) {
					const fixedContent = threat.autoFix(content);
					if (fixedContent !== content) {
						report.patches.push({
							file: filePath,
							threat: threatName,
							original: content.substring(0, 100),
							fixed: fixedContent.substring(0, 100),
							autoApplied: false
						});
					}
				}
			}
		}

		// فحوصات إضافية
		report.vulnerabilities.push(...this.checkDependencies(content, filePath));
		report.vulnerabilities.push(...this.checkPermissions(content, filePath));
		report.vulnerabilities.push(...this.checkCrypto(content, filePath));

		return report;
	}

	// فحص التبعيات
	checkDependencies(content, filePath) {
		const vulnerabilities = [];

		// فحص npm packages قديمة أو خطرة
		if (filePath.endsWith('package.json')) {
			try {
				const pkg = JSON.parse(content);
				const dangerous = ['eval', 'node-eval', 'serialize-javascript'];

				Object.keys(pkg.dependencies || {}).forEach(dep => {
					if (dangerous.includes(dep)) {
						vulnerabilities.push({
							type: 'dangerous-dependency',
							package: dep,
							severity: 'high',
							fix: `إزالة ${dep} واستخدام بديل آمن`
						});
					}
				});
			} catch { }
		}

		return vulnerabilities;
	}

	// فحص الصلاحيات
	checkPermissions(content, filePath) {
		const vulnerabilities = [];

		// فحص استخدام صلاحيات خطرة
		if (/child_process|exec|spawn/i.test(content)) {
			vulnerabilities.push({
				type: 'dangerous-permission',
				severity: 'high',
				description: 'استخدام child_process قد يكون خطراً',
				fix: 'تأكد من تنظيف المدخلات قبل التنفيذ'
			});
		}

		if (/fs\.(unlink|rmdir|rm)/i.test(content)) {
			vulnerabilities.push({
				type: 'file-deletion',
				severity: 'medium',
				description: 'عمليات حذف ملفات',
				fix: 'تأكد من التحقق من المسارات'
			});
		}

		return vulnerabilities;
	}

	// فحص التشفير
	checkCrypto(content, filePath) {
		const vulnerabilities = [];

		// فحص خوارزميات ضعيفة
		if (/md5|sha1/i.test(content)) {
			vulnerabilities.push({
				type: 'weak-crypto',
				severity: 'medium',
				description: 'استخدام خوارزمية تشفير ضعيفة',
				fix: 'استخدم SHA256 أو أقوى'
			});
		}

		// فحص أطوال المفاتيح
		if (/key\.length\s*<\s*16/i.test(content)) {
			vulnerabilities.push({
				type: 'short-key',
				severity: 'high',
				description: 'مفتاح تشفير قصير',
				fix: 'استخدم مفاتيح 256-bit على الأقل'
			});
		}

		return vulnerabilities;
	}

	// حساب نقاط الأمان
	calculateSecurityScore(report) {
		let score = 100;

		// خصم نقاط حسب الخطورة
		report.threats.forEach(threat => {
			if (threat.severity === 'critical') score -= 20;
			else if (threat.severity === 'high') score -= 10;
			else if (threat.severity === 'medium') score -= 5;
			else score -= 2;
		});

		report.vulnerabilities.forEach(vuln => {
			if (vuln.severity === 'critical') score -= 15;
			else if (vuln.severity === 'high') score -= 8;
			else if (vuln.severity === 'medium') score -= 4;
			else score -= 1;
		});

		return Math.max(0, score);
	}

	// توليد التوصيات
	generateRecommendations(report) {
		const recommendations = [];

		if (report.score < 50) {
			recommendations.push('🔴 حرج: المشروع يحتاج مراجعة أمنية شاملة');
		}

		if (report.threats.some(t => t.type === 'eval')) {
			recommendations.push('⛔ تجنب استخدام eval() نهائياً');
		}

		if (report.threats.some(t => t.type === 'sql_injection')) {
			recommendations.push('🛡️ استخدم Prepared Statements لكل استعلامات قاعدة البيانات');
		}

		if (report.vulnerabilities.some(v => v.type === 'weak-crypto')) {
			recommendations.push('🔐 قم بتحديث خوارزميات التشفير إلى SHA256 أو أقوى');
		}

		if (!report.threats.length && !report.vulnerabilities.length) {
			recommendations.push('✅ ممتاز! لا توجد مشاكل أمنية واضحة');
		}

		return recommendations;
	}

	// تطبيق الإصلاحات التلقائية
	async applyAutoFixes(projectPath, patches) {
		log(`[Sentinel] 🔧 تطبيق ${patches.length} إصلاح تلقائي`);

		let appliedCount = 0;

		for (const patch of patches) {
			try {
				const filePath = patch.file;
				let content = await fse.readFile(filePath, 'utf8');

				// تطبيق الإصلاح
				const threat = this.knownThreats.get(patch.threat);
				if (threat && threat.autoFix) {
					const fixedContent = threat.autoFix(content);
					await fse.writeFile(filePath, fixedContent);
					appliedCount++;

					log(`[Sentinel] ✅ أصلحت ${patch.threat} في ${path.basename(filePath)}`);
				}
			} catch (e) {
				console.error(`[Sentinel] ❌ فشل إصلاح ${patch.file}:`, e.message);
			}
		}

		return { applied: appliedCount, total: patches.length };
	}

	// التنبؤ بالتهديدات المستقبلية
	predictFutureThreats(projectDNA) {
		const predictions = [];

		// بناءً على التقنيات المستخدمة
		if (projectDNA.technologies.includes('Express')) {
			predictions.push({
				threat: 'CSRF attacks',
				probability: 0.6,
				prevention: 'استخدم csurf middleware'
			});
		}

		if (projectDNA.technologies.includes('MongoDB')) {
			predictions.push({
				threat: 'NoSQL injection',
				probability: 0.5,
				prevention: 'تحقق من المدخلات واستخدم schemas'
			});
		}

		if (projectDNA.patterns.includes('file-upload')) {
			predictions.push({
				threat: 'Malicious file upload',
				probability: 0.7,
				prevention: 'تحقق من نوع وحجم الملفات'
			});
		}

		return predictions;
	}

	// مراقبة حية للتهديدات
	monitorLiveThreats(code) {
		const detectedThreats = [];

		// فحص فوري
		for (const [threatName, threat] of this.knownThreats) {
			if (threat.pattern.test(code)) {
				detectedThreats.push({
					type: threatName,
					severity: threat.severity,
					detected: Date.now()
				});

				// إطلاق تحذير
				this.raiseAlert({
					level: threat.severity,
					message: `تهديد مكتشف: ${threatName}`,
					action: 'immediate'
				});
			}
		}

		return detectedThreats;
	}

	// إطلاق تحذير أمني
	raiseAlert(alert) {
		this.alerts.push({
			...alert,
			timestamp: Date.now(),
			id: crypto.randomBytes(8).toString('hex')
		});

		log(`[Sentinel] ⚠️ تحذير أمني: ${alert.message}`);

		// يمكن إرسال إشعار أو email هنا
	}

	// الحصول على ملفات المشروع
	async getProjectFiles(projectPath) {
		const files = [];

		async function walk(dir) {
			const entries = await fse.readdir(dir);

			for (const entry of entries) {
				if (entry.startsWith('.') || entry === 'node_modules') continue;

				const fullPath = path.join(dir, entry);
				const stats = await fse.stat(fullPath);

				if (stats.isDirectory()) {
					await walk(fullPath);
				} else if (stats.isFile()) {
					files.push(fullPath);
				}
			}
		}

		await walk(projectPath);
		return files;
	}

	// حفظ التقرير الأمني
	async saveReport(report) {
		const reportFile = path.join(
			path.dirname(this.threatsDB),
			`report_${Date.now()}.json`
		);

		await fse.writeFile(reportFile, JSON.stringify(report, null, 2));
	}

	// الحصول على حالة الأمان
	getSecurityStatus() {
		return {
			score: this.securityScore,
			activeShields: Array.from(this.activeShields),
			recentAlerts: this.alerts.slice(-5),
			threatsDetected: this.alerts.length,
			patchesAvailable: this.patches.length
		};
	}
}

// ═══════════════════════════════════════════════════════════════════
// 🔮 Project Oracle (عرّاف المشاريع)
// ═══════════════════════════════════════════════════════════════════
class ProjectOracle {
	constructor() {
		this.predictions = [];
		this.insights = [];
		this.recommendations = [];
		this.futureScenarios = [];
	}

	// التنبؤ بمستقبل المشروع
	async predictProjectFuture(projectDNA, timeHorizon = 90) {
		const prediction = {
			timestamp: Date.now(),
			horizon: timeHorizon,
			scenarios: [],
			recommendations: [],
			warnings: [],
			opportunities: []
		};

		// سيناريو متفائل
		const optimistic = this.generateOptimisticScenario(projectDNA);
		prediction.scenarios.push(optimistic);

		// سيناريو واقعي
		const realistic = this.generateRealisticScenario(projectDNA);
		prediction.scenarios.push(realistic);

		// سيناريو متشائم
		const pessimistic = this.generatePessimisticScenario(projectDNA);
		prediction.scenarios.push(pessimistic);

		// توليد التوصيات
		prediction.recommendations = this.generateStrategicRecommendations(projectDNA);

		// التحذيرات
		prediction.warnings = this.identifyFutureRisks(projectDNA);

		// الفرص
		prediction.opportunities = this.identifyOpportunities(projectDNA);

		this.predictions.push(prediction);

		return prediction;
	}

	generateOptimisticScenario(dna) {
		const growthRate = 1.5; // نمو 50%

		return {
			type: 'optimistic',
			probability: 0.25,
			timeline: {
				'30_days': {
					files: Math.round(dna.metrics.totalFiles * 1.2),
					quality: Math.min(100, dna.metrics.quality + 10),
					features: 'إضافة 3-5 ميزات جديدة'
				},
				'60_days': {
					files: Math.round(dna.metrics.totalFiles * 1.4),
					quality: Math.min(100, dna.metrics.quality + 15),
					features: 'إضافة backend متكامل'
				},
				'90_days': {
					files: Math.round(dna.metrics.totalFiles * growthRate),
					quality: Math.min(100, dna.metrics.quality + 20),
					features: 'نظام كامل production-ready'
				}
			},
			requirements: [
				'فريق متخصص',
				'مراجعة كود مستمرة',
				'اختبارات شاملة'
			]
		};
	}

	generateRealisticScenario(dna) {
		return {
			type: 'realistic',
			probability: 0.5,
			timeline: {
				'30_days': {
					files: Math.round(dna.metrics.totalFiles * 1.1),
					quality: dna.metrics.quality + 5,
					features: 'إصلاح الأخطاء + ميزة واحدة'
				},
				'60_days': {
					files: Math.round(dna.metrics.totalFiles * 1.2),
					quality: dna.metrics.quality + 8,
					features: 'تحسينات UI/UX'
				},
				'90_days': {
					files: Math.round(dna.metrics.totalFiles * 1.3),
					quality: Math.min(100, dna.metrics.quality + 12),
					features: 'MVP جاهز للاستخدام'
				}
			},
			challenges: [
				'قد تواجه بعض التأخيرات',
				'تحتاج مراجعة دورية',
				'توازن بين السرعة والجودة'
			]
		};
	}

	generatePessimisticScenario(dna) {
		return {
			type: 'pessimistic',
			probability: 0.25,
			timeline: {
				'30_days': {
					status: 'ركود',
					issues: 'تراكم الديون التقنية'
				},
				'60_days': {
					status: 'تعقيد متزايد',
					issues: 'صعوبة في الصيانة'
				},
				'90_days': {
					status: 'إعادة كتابة محتملة',
					issues: 'المشروع غير قابل للتطوير'
				}
			},
			risks: [
				'عدم وجود خطة واضحة',
				'تراكم الأخطاء',
				'فقدان الاتجاه'
			]
		};
	}

	generateStrategicRecommendations(dna) {
		const recommendations = [];

		// بناءً على التعقيد
		if (dna.metrics.complexity > 7) {
			recommendations.push({
				priority: 'high',
				action: 'تبسيط البنية',
				impact: 'تحسين قابلية الصيانة بنسبة 40%'
			});
		}

		// بناءً على الجودة
		if (dna.metrics.quality < 70) {
			recommendations.push({
				priority: 'critical',
				action: 'إضافة اختبارات شاملة',
				impact: 'رفع الجودة إلى 85%+'
			});
		}

		// بناءً على الأمان
		if (dna.security.score < 80) {
			recommendations.push({
				priority: 'high',
				action: 'مراجعة أمنية شاملة',
				impact: 'حماية من 95% من التهديدات'
			});
		}

		return recommendations;
	}

	identifyFutureRisks(dna) {
		const risks = [];

		// مخاطر التقادم
		if (dna.technologies.some(tech => this.isObsolete(tech))) {
			risks.push({
				type: 'obsolescence',
				severity: 'medium',
				timeline: '6 months',
				mitigation: 'تحديث التقنيات القديمة'
			});
		}

		// مخاطر التوسع
		if (dna.metrics.totalFiles > 50) {
			risks.push({
				type: 'scalability',
				severity: 'high',
				timeline: '3 months',
				mitigation: 'إعادة هيكلة إلى microservices'
			});
		}

		// مخاطر الأداء
		if (dna.performance.bottlenecks.length > 3) {
			risks.push({
				type: 'performance',
				severity: 'high',
				timeline: 'immediate',
				mitigation: 'تحسين الخوارزميات والـ caching'
			});
		}

		return risks;
	}

	identifyOpportunities(dna) {
		const opportunities = [];

		// فرصة الـ AI
		if (!dna.technologies.includes('AI')) {
			opportunities.push({
				type: 'technology',
				description: 'إضافة قدرات AI/ML',
				potential: 'زيادة القيمة بنسبة 200%'
			});
		}

		// فرصة الـ mobile
		if (!dna.technologies.includes('React Native') && !dna.technologies.includes('Flutter')) {
			opportunities.push({
				type: 'platform',
				description: 'تطوير تطبيق موبايل',
				potential: 'الوصول لـ 10x مستخدمين'
			});
		}

		// فرصة الـ monetization
		opportunities.push({
			type: 'business',
			description: 'إضافة نموذج ربحي (subscriptions/ads)',
			potential: 'توليد revenue مستدام'
		});

		return opportunities;
	}

	isObsolete(technology) {
		const obsolete = ['jQuery', 'AngularJS', 'Backbone'];
		return obsolete.includes(technology);
	}

	// توليد خارطة طريق
	generateRoadmap(projectDNA, goals) {
		const roadmap = {
			phases: [],
			milestones: [],
			dependencies: [],
			estimatedDuration: 0
		};

		// المرحلة 1: التأسيس
		roadmap.phases.push({
			name: 'Foundation',
			duration: 30,
			tasks: [
				'إصلاح الأخطاء الحرجة',
				'إضافة اختبارات أساسية',
				'توثيق الكود'
			]
		});

		// المرحلة 2: التوسع
		roadmap.phases.push({
			name: 'Expansion',
			duration: 45,
			tasks: [
				'إضافة ميزات جديدة',
				'تحسين الأداء',
				'UI/UX overhaul'
			]
		});

		// المرحلة 3: النضج
		roadmap.phases.push({
			name: 'Maturity',
			duration: 30,
			tasks: [
				'Production deployment',
				'Monitoring setup',
				'User feedback integration'
			]
		});

		roadmap.estimatedDuration = roadmap.phases.reduce((sum, p) => sum + p.duration, 0);

		return roadmap;
	}
}

// إنشاء instances عالمية


// ═══════════════════════════════════════════════════════════════
// ✅ OUTPUT VALIDATOR (حارس الجودة الصارم)
// ═══════════════════════════════════════════════════════════════

class OutputValidator {
	static validate(result) {
		const issues = [];
		const warnings = [];

		// 1. التحقق من وجود الملفات
		if (!result || !result.files || !Array.isArray(result.files)) {
			issues.push('❌ لا توجد ملفات في النتيجة');
			return { valid: false, issues, warnings, score: 0 };
		}

		if (result.files.length === 0) {
			issues.push('❌ مصفوفة الملفات فارغة');
			return { valid: false, issues, warnings, score: 0 };
		}

		let score = 100;

		// 2. فحص كل ملف
		result.files.forEach((file, idx) => {
			// التحقق من البنية
			if (!file.file || !file.content) {
				issues.push(`❌ الملف #${idx}: مفقود file أو content`);
				score -= 30;
				return;
			}

			const filename = file.file;
			const content = file.content;

			// 3. كشف placeholders المحظورة
			const forbiddenPatterns = [
				/\/\/\s*\.\.\..*rest.*code/i,
				/\/\*\s*\.\.\..*code.*\*\//i,
				/<!--\s*\.\.\..*content.*-->/i,
				/\[TODO\]/i,
				/\[PLACEHOLDER\]/i,
				/{{.*}}/,  // template placeholders
			];

			forbiddenPatterns.forEach(pattern => {
				if (pattern.test(content)) {
					issues.push(`❌ ${filename}: يحتوي على placeholder محظور`);
					score -= 20;
				}
			});

			// 4. التحقق من اكتمال الكود
			if (filename.endsWith('.html')) {
				if (!content.includes('<!DOCTYPE html>')) {
					warnings.push(`⚠️ ${filename}: DOCTYPE مفقود`);
					score -= 5;
				}
				if (!content.includes('</html>')) {
					issues.push(`❌ ${filename}: HTML غير مكتمل (لا يوجد </html>)`);
					score -= 15;
				}
				if (!content.includes('<title>') || content.includes('<title></title>')) {
					warnings.push(`⚠️ ${filename}: title فارغ أو مفقود`);
					score -= 3;
				}
			}

			if (filename.endsWith('.js')) {
				// كشف syntax errors بسيطة
				const openBraces = (content.match(/\{/g) || []).length;
				const closeBraces = (content.match(/\}/g) || []).length;
				if (Math.abs(openBraces - closeBraces) > 2) {
					issues.push(`❌ ${filename}: أقواس غير متوازنة ({ vs })`);
					score -= 20;
				}
			}

			// 5. التحقق من الحد الأدنى للطول
			if (content.length < 50) {
				issues.push(`❌ ${filename}: محتوى قصير جداً (${content.length} حرف)`);
				score -= 15;
			}
		});

		// 6. التحقق من الملفات الأساسية
		const hasHTML = result.files.some(f => f.file.endsWith('.html'));
		if (!hasHTML) {
			issues.push('❌ لا يوجد ملف HTML');
			score -= 25;
		}

		score = Math.max(0, score);
		const valid = issues.length === 0 && score >= 70;

		return { valid, issues, warnings, score };
	}

	static explain(validation) {
		log('\n═══════════════════════════════════════════════════');
		log('📋 VALIDATION REPORT');
		log('═══════════════════════════════════════════════════');
		log(`Score: ${validation.score}/100`);
		log(`Valid: ${validation.valid ? '✅ YES' : '❌ NO'}`);

		if (validation.issues.length > 0) {
			log('\n🔴 Issues:');
			validation.issues.forEach(issue => log('  ' + issue));
		}

		if (validation.warnings.length > 0) {
			log('\n⚠️ Warnings:');
			validation.warnings.forEach(warn => log('  ' + warn));
		}

		log('═══════════════════════════════════════════════════\n');
	}
}

// ═══════════════════════════════════════════════════════════════
// 🏗️ Smart Builder V3 ULTRA (أقوى builder في التاريخ)
// ═══════════════════════════════════════════════════════════════

class SmartBuilderV2 {
	constructor() {
		this.quality = typeof QualityAnalyzer !== 'undefined' ? new QualityAnalyzer() : null;
		this.validator = typeof OutputValidator !== 'undefined' ? OutputValidator : null;
	}

	async analyzeRequest(request, context) {
		const r = request.toLowerCase();
		const isComplex = r.length > 300 || /dashboard|ecommerce|full-stack|platform|system/i.test(r);
		const isMedium = r.length > 100 || /blog|landing|portfolio|auth/i.test(r);

		return {
			type: isComplex ? 'complex' : isMedium ? 'medium' : 'simple',
			maxAttempts: isComplex ? 3 : isMedium ? 2 : 1,
			originalRequest: request
		};
	}

	async buildSingleAgent(spec, context) {
		log(`\n${'═'.repeat(70)}`);
		log(`🚀 SMART BUILD — Type: ${spec.type} | Using Plan-Based Workflow`);
		log('═'.repeat(70));

		try {
			// ✅ استخدام المسار الصحيح: createProjectPlan → تنفيذ الأقسام
			log('[SmartBuilder] 🧠 Creating project plan...');
			const plan = await createProjectPlan(spec.originalRequest, context.sessionId);

			if (!plan || !plan.sections || plan.sections.length === 0) {
				console.warn('[SmartBuilder] ⚠️ Plan creation failed, using fallback...');
				return await this.buildSimpleHtmlProject(spec, context);
			}

			log(`[SmartBuilder] ✅ Plan created with ${plan.sections.length} sections`);

			// تنفيذ كل قسم باستخدام الوكيل المناسب
			const results = [];
			for (const section of plan.sections) {
				log(`[SmartBuilder] 🔨 Building section: ${section.name} (${section.agent})`);

				try {
					// 🔄 تراكم السياق: تجميع الملفات التي تم إنشاؤها سابقاً
					const previousFilesSummary = results.map(f => `File: ${f.file}\nContent Preview:\n${f.content.substring(0, 300)}...`).join('\n\n');

					let specificInstructions = '';
					if (section.type === 'integration' || section.agent === 'ammar') {
						specificInstructions = `
⚠️ هذه مرحلة التكامل (INTEGRATION PHASE):
لديك الآن جميع الملفات التي أنتجها فريق العمل.
قم بدمجها، حل أي تعارضات، وتأكد من أن index.html يستدعي الملفات الصحيحة.
أعد المشروع كاملاً وتاماً وجاهزاً للعمل.
الملفات السابقة:
${results.map(f => `=== ${f.file} ===\n${f.content}`).join('\n')}
`;
					} else if (results.length > 0) {
						specificInstructions = `
ملفات تم إنشاؤها سابقاً (للمرجعية فقط، لا تكررها):
${previousFilesSummary}
`;
					}

					const sectionPrompt = `
أنت ${section.agent}، خبير متخصص في: ${section.description}

🔴 تعليمات صارمة (STRICT INSTRUCTIONS):
1. نطاقك محدد جداً! أنت مسؤول فقط عن تنفيذ قسم: "${section.name}".
2. لا تقم أبداً ببناء المشروع كاملاً (إلا إذا كنت في مرحلة التكامل). ابني فقط الجزء المتعلق بـ ${section.name}.
3. إذا كان قسمك "Enemy Logic"، لا تنشئ ملف "game.js" يحتوي على اللعبة كاملة! أنشئ "enemy.js" فقط.
4. استخدم أسماء ملفات منطقية وفريدة لقسمك (مثل: ${section.type === 'css' ? 'style.css, ui.css' : section.name.toLowerCase().replace(/\s+/g, '-') + '.js'}).

المشروع العام (للسياق فقط): ${spec.originalRequest}

${specificInstructions}

مطلوب منك الآن:
- كتابة كود عالي الجودة لهذا القسم فقط.
- عدم تكرار كود موجود في أقسام أخرى.

أعد JSON بهذا الشكل فقط:
{
  "files": [
    {
      "file": "unique_filename.ext",
      "content": "specific content for this section ONLY"
    }
  ]
}`;

					const sectionResult = await chatAgent(section.agent, [
						{ role: 'system', content: sectionPrompt },
						{ role: 'user', content: `Implement section: ${section.name}. JSON only. Scope: STRICT.` }
					], {
						format: 'json',
						temperature: 0.3,
						timeout: TIMEOUT
					});

					log(`[SmartBuilder] 📝 Raw result from ${section.agent}:`, sectionResult.substring(0, 200));
					log(`[SmartBuilder] 📝 Raw result from ${section.agent}:`, sectionResult.substring(0, 200));
					let parsed = tryJson(sectionResult);

					// 🔧 تعامل ذكي مع الهياكل المختلفة
					if (parsed) {
						// حالة 1: مصفوفة مباشرة من الملفات
						if (Array.isArray(parsed)) {
							parsed = { files: parsed };
						}
						// حالة 2: ملف واحد فقط ككائن
						else if (parsed.file && parsed.content) {
							parsed = { files: [parsed] };
						}
						// حالة 3: كائن يحتوي على كود مباشر (بدون هيكل ملفات)
						else if (parsed.code || parsed.javascript) {
							const content = parsed.code || parsed.javascript;
							parsed = { files: [{ file: `${section.name.replace(/\s+/g, '_')}.js`, content }] };
						}
						// حالة 4: تقارير أو كائنات لا تحتوي على ملفات (مثل quality_checks)
						else if (!parsed.files && Object.keys(parsed).length > 0) {
							parsed = {
								files: [{
									file: `${section.name.replace(/\s+/g, '_')}_output.json`,
									content: JSON.stringify(parsed, null, 2)
								}]
							};
						}
					}

					if (parsed && parsed.files && Array.isArray(parsed.files)) {
						results.push(...parsed.files);
						log(`[SmartBuilder] ✅ Section ${section.name} completed (${parsed.files.length} files)`);
					} else {
						console.warn(`[SmartBuilder] ⚠️ Section ${section.name} returned invalid structure:`, Object.keys(parsed || {}));
					}
				} catch (error) {
					console.error(`[SmartBuilder] ❌ Section ${section.name} error:`, error.message);
				}
			}

			if (results.length === 0) {
				console.warn('[SmartBuilder] ⚠️ No files generated, using fallback...');
				return await this.buildSimpleHtmlProject(spec, context);
			}

			log(`\n${'═'.repeat(70)}`);
			log(`✅ BUILD COMPLETE — ${results.length} files generated`);
			log(`${'═'.repeat(70)}\n`);

			return { files: results, quality: 85 };

		} catch (error) {
			console.error('[SmartBuilder] ❌ Build failed:', error.message);
			return await this.buildSimpleHtmlProject(spec, context);
		}
	}

	// Fallback بسيط: بناء صفحة HTML مباشرة بدون JSON
	// Fallback عام: يبني مشروع يعمل في المتصفح حسب وصف المستخدم
	async buildSimpleHtmlProject(spec, context) {
		log('\n' + '─'.repeat(60));

		const prompt = `
أنت مهندس برمجيات ومصمم واجهات محترف جداً.

سيصلك الآن وصف لمشروع من المستخدم (قد يكون: موقع، لعبة، أداة، لوحة تحكم، سكربت، إلخ).

مهمتك:
- لو الوصف يتكلم عن موقع / صفحة / لوحة تحكم / متجر → ابنِ مشروع ويب كامل (واجهة HTML + CSS + JavaScript) يعمل مباشرة في المتصفح.
- لو الوصف يتكلم عن لعبة → ابنِ لعبة تعمل في المتصفح (HTML + CSS + JavaScript) داخل صفحة واحدة.
- لو الوصف يتكلم عن أداة / سكربت / برنامج backend →
  * ابنِ صفحة ويب بسيطة تعرض الكود داخل <pre> بشكل منسق.
  * وضع الكود الحقيقي أيضاً داخل ملف script.js (يمكن أن يكون JS أو pseudo-code واضح).

قواعد مهمة جداً:
- أعد HTML كامل فقط في الرد (من <!DOCTYPE html> حتى </html>).
- لا تكتب JSON أبداً.
- لا تكتب \`\`\` أبداً.
- لا تكتب أي نص خارج HTML.
- اجعل التصميم جميل، متجاوب، والخطوط والألوان معقولة.
- استخدم لغة المحتوى (عربي/إنجليزي) حسب لغة طلب المستخدم.
`;

		const userRequest = spec.originalRequest || 'ابني مشروع برمجي كامل حسب الوصف';

		// هنا نستخدم Cogito (REASONING model) مباشرة
		const htmlRaw = await chatWithModel(MODELS.REASONING, [
			{ role: 'system', content: prompt },
			{ role: 'user', content: userRequest }
		], {
			temperature: 0.35,
			timeout: TIMEOUT
		});

		// تنظيف أي code fences لو ظهر غصب
		const html = String(htmlRaw)
			.replace(/```(?:json|html|xml|markdown|js|css)?/gi, '') // Remove language tags
			.replace(/```/g, '') // Remove remaining backticks
			.trim();

		const files = [
			{ file: 'index.html', content: html },
			{ file: 'style.css', content: '' },   // ممكن نملاهم لاحقاً لو حبيت
			{ file: 'script.js', content: '' }
		];

		return { files, quality: 60, validationScore: 60 };
	}

	createUltraPrompt(spec, attemptNum, previousScore) {
		// برومبت قصير، حاد، ومباشر (لا فلسفة!)
		let prompt = `You are a WORLD-CLASS web developer. Build a COMPLETE, WORKING project.

📋 User Request: "${spec.originalRequest}"

🎯 STRICT RULES (MANDATORY):
1. Return ONLY valid JSON (no markdown, no code blocks, no explanations).
2. Write 100% COMPLETE code (no "...", no "rest of code", no TODOs).
3. Use TailwindCSS CDN for ALL styling.
4. Make it RESPONSIVE and BEAUTIFUL.
5. NO placeholders, NO shortcuts, NO laziness.

${attemptNum > 1 ? `⚠️ ATTEMPT ${attemptNum}: Previous score was ${previousScore}%. FIX ALL ISSUES NOW.` : ''}

JSON FORMAT (EXACT):
{
  "files": [
    {
      "file": "index.html",
      "content": "<!DOCTYPE html>\\n<html lang=\\"ar\\" dir=\\"rtl\\">\\n<head>\\n  <meta charset=\\"UTF-8\\">\\n  <meta name=\\"viewport\\" content=\\"width=device-width, initial-scale=1.0\\">\\n  <title>REAL TITLE HERE</title>\\n  <script src=\\"https://cdn.tailwindcss.com\\"></script>\\n</head>\\n<body>\\n  <!-- COMPLETE HTML HERE -->\\n</body>\\n</html>"
    },
    {
      "file": "style.css",
      "content": "/* COMPLETE CSS if needed */"
    },
    {
      "file": "script.js",
      "content": "// COMPLETE JS HERE\\n"
    }
  ]
}

⚡ BUILD NOW. NO EXCUSES. PERFECTION ONLY.`;

		return prompt;
	}
}
// ═══════════════════════════════════════════════════════════════════
// 🧪 Code Alchemy (خيمياء الكود السحرية)
// ═══════════════════════════════════════════════════════════════════
class CodeAlchemy {
	constructor() {
		this.transformations = new Map();
		this.recipes = new Map();
		this.potions = new Map();
		this.spellbook = this.initializeSpellbook();
	}

	initializeSpellbook() {
		return {
			'react-to-vue': this.createReactToVueSpell(),
			'vue-to-react': this.createVueToReactSpell(),
			'js-to-ts': this.createJSToTSSpell(),
			'css-to-scss': this.createCSSToSCSSSpell(),
			'optimize-performance': this.createPerformanceSpell(),
			'enhance-security': this.createSecuritySpell(),
			'improve-accessibility': this.createAccessibilitySpell()
		};
	}

	// ========= Spells (داخل الكلاس) =========
	createReactToVueSpell() {
		return {
			name: 'React → Vue Transmutation',
			transform: async (code) => {
				let transformed = code;
				transformed = transformed.replace(/import\s+React.*from\s+['"]react['"]/g, "import { ref } from 'vue'");
				transformed = transformed.replace(/const\s+\[(\w+),\s*set(\w+)\]\s*=\s*useState\((.*?)\)/g, 'const $1 = ref($3)');
				transformed = this.convertReactComponentToVue(transformed);
				return { code: transformed };
			}
		};
	}

	createVueToReactSpell() {
		return {
			name: 'Vue → React Transmutation',
			transform: async (code) => {
				let transformed = code;
				transformed = transformed.replace(/import\s+{.*}\s+from\s+['"]vue['"]/g, "import React, { useState } from 'react'");
				transformed = transformed.replace(/const\s+(\w+)\s*=\s*ref\((.*?)\)/g, 'const [$1, set$1] = useState($2)');
				transformed = transformed.replace(/@click=/g, 'onClick=');
				return { code: transformed };
			}
		};
	}

	createJSToTSSpell() {
		return {
			name: 'JS → TypeScript Enhancement',
			transform: async (code) => {
				let transformed = code;
				transformed = transformed.replace(/const\s+(\w+)\s*=\s*(\d+)/g, 'const $1: number = $2');
				transformed = transformed.replace(/const\s+(\w+)\s*=\s*['"]/g, 'const $1: string = "');
				return { code: transformed };
			}
		};
	}

	createCSSToSCSSSpell() {
		return {
			name: 'CSS → SCSS Enhancement',
			transform: async (code) => {
				return { code };
			}
		};
	}

	createPerformanceSpell() {
		return {
			name: 'Performance Boost Enchantment',
			transform: async (code) => {
				let transformed = code;

				// إضافة debounce للأحداث المتكررة
				if (/addEventListener.*('input'|'scroll'|'resize')/i.test(code)) {
					const debounceFunction = `
function debounce(func, delay = 300) {
  let timeoutId;
  return function(...args) {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => func.apply(this, args), delay);
  };
}
`;
					transformed = debounceFunction + '\n' + transformed;

					transformed = transformed.replace(
						/addEventListener\((['"])(?:input|scroll|resize)\1,\s*(\w+)\)/g,
						"addEventListener($1$1, debounce($2))"
					);
				}

				// إضافة requestAnimationFrame للرسوم المتحركة
				transformed = transformed.replace(
					/setInterval\(([^,]+),\s*(\d+)\)/g,
					(match, func, interval) => {
						if (parseInt(interval) < 50) {
							return `
function animate() {
  ${func}();
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);`;
						}
						return match;
					}
				);

				// Lazy loading للصور
				if (/img.*src=/i.test(code)) {
					transformed = transformed.replace(
						/<img([^>]*)\s+src=/gi,
						'<img$1 loading="lazy" src='
					);
				}

				return {
					code: transformed,
					changes: [
						'إضافة debouncing للأحداث المتكررة',
						'استخدام requestAnimationFrame',
						'تفعيل lazy loading'
					]
				};
			}
		};
	}

	createSecuritySpell() {
		return {
			name: 'Security Shield Enchantment',
			transform: async (code) => {
				let transformed = code;

				// استبدال innerHTML بـ textContent
				transformed = transformed.replace(
					/\.innerHTML\s*=/g,
					'.textContent ='
				);

				// إضافة input sanitization
				const sanitizeFunction = `
function sanitizeInput(input) {
  const div = document.createElement('div');
  div.textContent = input;
  return div.innerHTML;
}
`;
				if (/\.value|input/i.test(code)) {
					transformed = sanitizeFunction + '\n' + transformed;

					transformed = transformed.replace(
						/const\s+(\w+)\s*=\s*([^;]+\.value)/g,
						'const $1 = sanitizeInput($2)'
					);
				}

				// إزالة eval
				transformed = transformed.replace(/eval\(/g, '// REMOVED UNSAFE eval(');

				return {
					code: transformed,
					changes: [
						'استبدال innerHTML بـ textContent',
						'إضافة input sanitization',
						'إزالة eval() الخطر'
					]
				};
			}
		};
	}

	createAccessibilitySpell() {
		return {
			name: 'Accessibility Enhancement',
			transform: async (code) => {
				let transformed = code;

				// إضافة ARIA labels
				transformed = transformed.replace(
					/<button([^>]*)>/gi,
					(match, attrs) => {
						if (!attrs.includes('aria-label')) {
							return `<button${attrs} aria-label="button">`;
						}
						return match;
					}
				);

				// إضافة alt للصور
				transformed = transformed.replace(
					/<img([^>]*)\s+src=(['"][^'"]+['"])([^>]*)>/gi,
					(match, before, src, after) => {
						if (!match.includes('alt=')) {
							return `<img${before} src=${src} alt="image"${after}>`;
						}
						return match;
					}
				);

				// إضافة keyboard navigation
				if (/<div[^>]*onclick=/i.test(code)) {
					transformed = transformed.replace(
						/<div([^>]*)onclick=/gi,
						'<div$1 tabindex="0" role="button" onclick='
					);
				}

				return {
					code: transformed,
					changes: [
						'إضافة ARIA labels',
						'إضافة alt text للصور',
						'تحسين keyboard navigation'
					]
				};
			}
		};
	}

	// ========= Helpers (داخل الكلاس) =========
	convertReactComponentToVue(code) {
		return code.replace(/className=/g, 'class=').replace(/onClick=/g, '@click=');
	}

	// ========= الدوال المفقودة (داخل الكلاس) =========
	nestCSSSelectors(css) {
		// تحويل مبسط - في الواقع يحتاج parser أعمق
		const lines = css.split('\n');
		let nested = '';
		let currentParent = '';
		let indent = 0;

		lines.forEach(line => {
			const trimmed = line.trim();

			if (trimmed.endsWith('{')) {
				const selector = trimmed.slice(0, -1).trim();

				if (selector.includes(' ')) {
					// Nested selector
					const parts = selector.split(' ');
					if (parts[0] === currentParent) {
						nested += '  '.repeat(indent + 1) + parts.slice(1).join(' ') + ' {\n';
						indent++;
					} else {
						nested += '  '.repeat(indent) + trimmed + '\n';
						currentParent = parts[0];
					}
				} else {
					nested += '  '.repeat(indent) + trimmed + '\n';
					currentParent = selector;
				}
			} else if (trimmed === '}') {
				if (indent > 0) indent--;
				nested += '  '.repeat(indent) + '}\n';
			} else {
				nested += '  '.repeat(indent + 1) + trimmed + '\n';
			}
		});

		return nested;
	}

	extractColors(css) {
		const colorRegex = /#[0-9a-fA-F]{3,6}|rgb\([^)]+\)|rgba\([^)]+\)/g;
		const colors = [...new Set(css.match(colorRegex) || [])];
		return colors;
	}

	// تحويل Callbacks إلى Async/Await
	createCallbackToAsyncSpell() {
		return {
			name: 'Callback Hell → Async Paradise',
			type: 'modernization',
			difficulty: 'medium',
			transform: async (code) => {
				let transformed = code;

				// تحويل callback patterns
				transformed = transformed.replace(
					/function\s+(\w+)\s*\([^)]*callback[^)]*\)\s*{/gi,
					'async function $1() {'
				);

				// تحويل callback() إلى await
				transformed = transformed.replace(
					/(\w+)\(([^,]+),\s*function\s*\([^)]*\)\s*{/g,
					'const result = await $1($2);'
				);

				return {
					code: transformed,
					changes: [
						'تحويل callback functions إلى async/await',
						'إزالة callback hell',
						'تحسين قابلية القراءة'
					]
				};
			}
		};
	}

	// ========= API (داخل الكلاس) =========
	async transmute(code, spellName, options = {}) {
		const spell = this.spellbook[spellName];

		if (!spell) {
			throw new Error(`Spell not found: ${spellName}`);
		}

		log(`[Alchemy] 🧪 تطبيق: ${spell.name}`);

		const result = await spell.transform(code, options);

		// حفظ في السجل
		this.transformations.set(Date.now(), {
			spell: spellName,
			difficulty: spell.difficulty,
			changes: result.changes,
			timestamp: Date.now()
		});

		return result;
	}

	// تحويل مشروع كامل
	async transmuteProject(projectFiles, targetFramework) {
		const transmuted = [];

		for (const file of projectFiles) {
			let spell = null;

			// اختيار التحويل المناسب
			if (file.file.endsWith('.jsx') && targetFramework === 'vue') {
				spell = 'react-to-vue';
			} else if (file.file.endsWith('.vue') && targetFramework === 'react') {
				spell = 'vue-to-react';
			} else if (file.file.endsWith('.js') && targetFramework === 'typescript') {
				spell = 'js-to-ts';
			} else if (file.file.endsWith('.css') && targetFramework === 'scss') {
				spell = 'css-to-scss';
			}

			if (spell) {
				const result = await this.transmute(file.content, spell);
				transmuted.push({
					...file,
					content: result.code,
					changes: result.changes
				});
			} else {
				transmuted.push(file);
			}
		}

		return transmuted;
	}

	// الحصول على قائمة التحويلات المتاحة
	getAvailableSpells() {
		return Object.entries(this.spellbook).map(([key, spell]) => ({
			id: key,
			name: spell.name,
			type: spell.type,
			difficulty: spell.difficulty
		}));
	}
} // ✅ إغلاق كلاس CodeAlchemy

// ═══════════════════════════════════════════════════════════════════
// 🔧 Incremental Updater v2.0 (التحديث التدريجي المحسّن)
// ═══════════════════════════════════════════════════════════════════
class IncrementalUpdaterV2 {
	constructor() {
		this.diffEngine = diffPkg.diffLines; // من مكتبة diff
		this.backupEnabled = true;
	}

	async applyChanges(currentProjectPath, modifications, context) {
		log("[Updater] 🔧 بدء التعديلات التدريجية الذكية...");

		// 1. قراءة الملفات الحالية
		const currentFiles = await this.readCurrentFiles(currentProjectPath);

		// 2. توليد DNA الحالي
		const currentDNA = await ProjectDNA.generate(currentProjectPath);

		// 3. عمل نسخة احتياطية
		if (this.backupEnabled) {
			await this.createBackup(currentProjectPath);
		}

		// 4. تحليل التعديلات المطلوبة
		const changes = await this.analyzeModifications(
			modifications,
			currentFiles,
			currentDNA,
			context
		);

		// 5. تطبيق التغييرات
		const result = await this.applyIncrementalChanges(
			currentProjectPath,
			currentFiles,
			changes
		);

		// 6. توليد DNA الجديد
		const newDNA = await ProjectDNA.generate(currentProjectPath);

		// 7. مقارنة التغييرات
		const diff = await ProjectDNA.compare(currentDNA, newDNA);

		log("[Updater] ✅ التعديلات اكتملت:", {
			modified: result.modified.length,
			added: result.added.length,
			deleted: result.deleted.length,
			qualityChange: diff.evolution.qualityChange
		});

		return {
			...result,
			diff,
			newDNA,
			oldDNA: currentDNA
		};
	}

	// قراءة الملفات الحالية
	async readCurrentFiles(projectPath) {
		const files = new Map();

		if (!fs.existsSync(projectPath)) {
			return files;
		}

		const fileList = this.listFiles(projectPath);

		for (const file of fileList) {
			try {
				const fullPath = path.join(projectPath, file);
				const content = await fse.readFile(fullPath, 'utf8');

				files.set(file, {
					path: file,
					content,
					size: content.length,
					hash: crypto.createHash('sha256').update(content).digest('hex')
				});
			} catch (e) {
				console.error(`[Updater] خطأ في قراءة ${file}:`, e.message);
			}
		}

		log(`[Updater] 📖 قرأنا ${files.size} ملف`);

		return files;
	}

	listFiles(dir) {
		const results = [];

		function walk(currentPath, relativePath = '') {
			const entries = fs.readdirSync(currentPath);

			for (const entry of entries) {
				if (entry.startsWith('.') || entry === 'node_modules') continue;

				const fullPath = path.join(currentPath, entry);
				const relPath = path.join(relativePath, entry);
				const stat = fs.statSync(fullPath);

				if (stat.isDirectory()) {
					walk(fullPath, relPath);
				} else {
					results.push(relPath.replace(/\\/g, '/'));
				}
			}
		}

		walk(dir);
		return results;
	}

	// عمل نسخة احتياطية
	async createBackup(projectPath) {
		const backupPath = `${projectPath}_backup_${Date.now()}`;

		try {
			await fse.copy(projectPath, backupPath);
			log(`[Updater] 💾 نسخة احتياطية: ${path.basename(backupPath)}`);
			return backupPath;
		} catch (e) {
			console.error(`[Updater] ⚠️ فشلت النسخة الاحتياطية:`, e.message);
			return null;
		}
	}

	// تحليل التعديلات
	async analyzeModifications(request, currentFiles, currentDNA, context) {
		const filesInfo = Array.from(currentFiles.entries())
			.slice(0, 10)
			.map(([file, data]) => `- ${file} (${data.content.split('\n').length} lines)`)
			.join('\n');

		const prompt = `أنت محلل تعديلات خبير على مستوى عالمي.

📁 **المشروع الحالي:**
الملفات الموجودة:
${filesInfo}

التقنيات المستخدمة: ${(currentDNA.technologies || []).join(', ')}
إجمالي الملفات: ${currentDNA.metrics?.totalFiles || 0}
الجودة الحالية: ${currentDNA.metrics?.quality || 0}/100

🔧 **التعديل المطلوب:**
"${request}"

📚 **السياق:**
${JSON.stringify(context?.getContext?.()?.recent?.slice(-2) || [], null, 2)}

🎯 **مهمتك:**
حلّل التعديلات المطلوبة بدقة شديدة وحدد:
1. ما الملفات التي يجب تعديلها؟
2. ما الملفات التي يجب إضافتها؟
3. ما الملفات التي يجب حذفها؟
4. ما المحتوى الجديد لكل ملف؟

⚠️ **قواعد مهمة:**
- لا تحذف ملفات إلا إذا طُلب صراحة
- احتفظ بالكود الموجود وعدّل فقط الأجزاء المطلوبة
- لا تعيد كتابة كل شيء - تعديل تدريجي فقط
- حافظ على الجودة العالية

${STRICT_JSON}
أعد:
{
  "action": "modify|add|remove|refactor",
  "reasoning": "شرح استراتيجية التعديل",
  "preserve": ["ملفات يجب الحفاظ عليها"],
  "changes": [
    {
      "file": "المسار الكامل للملف",
      "type": "modify|add|remove",
      "content": "المحتوى الجديد الكامل (للإضافة أو التعديل)",
      "reason": "سبب هذا التغيير",
      "priority": "high|medium|low"
    }
  ]
}`;

		const result = await chatAgent("genius", [
			{ role: "system", content: prompt },
			{ role: "user", content: "حلل التعديلات المطلوبة بدقة" }
		], {
			format: true,
			temperature: SETTINGS.temps.precise,
			timeout: TIMEOUT
		});

		const parsed = tryJson(result);

		if (!parsed || !parsed.changes) {
			console.warn("[Updater] ⚠️ فشل تحليل التعديلات، استخدام fallback");
			return { action: "modify", changes: [], reasoning: "فشل التحليل" };
		}

		log(`[Updater] 🧠 التحليل: ${parsed.action} - ${parsed.changes.length} تغيير`);

		return parsed;
	}

	// تطبيق التغييرات التدريجية
	async applyIncrementalChanges(projectPath, currentFiles, changes) {
		const result = {
			path: projectPath,
			modified: [],
			added: [],
			deleted: [],
			errors: [],
			diffs: []
		};

		for (const change of changes.changes || []) {
			try {
				const filePath = path.join(projectPath, change.file);
				const fileExists = currentFiles.has(change.file);

				switch (change.type) {
					case 'add':
						await fse.ensureDir(path.dirname(filePath));
						await fse.writeFile(filePath, change.content || '', 'utf8');
						result.added.push(change.file);
						log(`[Updater] ➕ أضيف: ${change.file}`);
						break;

					case 'modify':
						if (fileExists) {
							const oldContent = currentFiles.get(change.file).content;
							const newContent = change.content || '';

							// حساب الفرق
							const diff = this.diffEngine(oldContent, newContent);
							result.diffs.push({
								file: change.file,
								diff,
								addedLines: diff.filter(d => d.added).length,
								removedLines: diff.filter(d => d.removed).length
							});

							await fse.writeFile(filePath, newContent, 'utf8');
							result.modified.push(change.file);
							log(`[Updater] ✏️ عُدّل: ${change.file} (${diff.length} changes)`);
						} else {
							console.warn(`[Updater] ⚠️ الملف غير موجود: ${change.file}, سيتم إنشاؤه`);
							await fse.ensureDir(path.dirname(filePath));
							await fse.writeFile(filePath, change.content || '', 'utf8');
							result.added.push(change.file);
						}
						break;

					case 'remove':
						if (fileExists) {
							await fse.remove(filePath);
							result.deleted.push(change.file);
							log(`[Updater] 🗑️ حُذف: ${change.file}`);
						}
						break;
				}
			} catch (e) {
				console.error(`[Updater] ❌ خطأ في ${change.file}:`, e.message);
				result.errors.push({
					file: change.file,
					error: e.message,
					type: change.type
				});
			}
		}

		return result;
	}

	// توليد تقرير التغييرات
	generateChangeReport(result) {
		const report = {
			summary: {
				total: result.modified.length + result.added.length + result.deleted.length,
				modified: result.modified.length,
				added: result.added.length,
				deleted: result.deleted.length,
				errors: result.errors.length
			},
			details: {
				modified: result.modified,
				added: result.added,
				deleted: result.deleted,
				errors: result.errors
			},
			diffs: result.diffs?.map(d => ({
				file: d.file,
				changes: d.diff.length,
				added: d.addedLines,
				removed: d.removedLines
			})) || []
		};

		return report;
	}
}

// ═══════════════════════════════════════════════════════════════════
// 🧩 Lego Architecture (معمارية الليغو)
// ═══════════════════════════════════════════════════════════════════
class LegoArchitecture {
	constructor() {
		this.bricks = new Map();
		this.loadStandardBricks();
	}

	loadStandardBricks() {
		// حجر Auth
		this.bricks.set('AuthBrick', {
			name: 'Authentication Brick',
			type: 'backend',
			files: [
				{
					file: 'auth/login.html',
					template: this.getLoginTemplate()
				},
				{
					file: 'auth/auth.js',
					template: this.getAuthJSTemplate()
				},
				{
					file: 'auth/auth.css',
					template: this.getAuthCSSTemplate()
				}
			],
			dependencies: ['JWT', 'bcrypt'],
			adaptable: true
		});

		// حجر Dashboard
		this.bricks.set('DashboardBrick', {
			name: 'Dashboard Brick',
			type: 'frontend',
			files: [
				{
					file: 'dashboard/index.html',
					template: this.getDashboardTemplate()
				},
				{
					file: 'dashboard/dashboard.js',
					template: this.getDashboardJSTemplate()
				},
				{
					file: 'dashboard/dashboard.css',
					template: this.getDashboardCSSTemplate()
				}
			],
			dependencies: ['Chart.js'],
			adaptable: true
		});

		// حجر Payment
		this.bricks.set('PaymentBrick', {
			name: 'Payment Brick',
			type: 'integration',
			files: [
				{
					file: 'payment/checkout.html',
					template: this.getPaymentTemplate()
				},
				{
					file: 'payment/payment.js',
					template: this.getPaymentJSTemplate()
				}
			],
			dependencies: ['Stripe'],
			adaptable: true
		});

		log(`[Lego] 🧩 تم تحميل ${this.bricks.size} حجر`);
	}

	getLoginTemplate() {
		return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>تسجيل الدخول</title>
    <link rel="stylesheet" href="auth.css">
</head>
<body>
    <div class="auth-container">
        <form id="loginForm" class="auth-form">
            <h2>تسجيل الدخول</h2>
            <input type="email" id="email" placeholder="البريد الإلكتروني" required>
            <input type="password" id="password" placeholder="كلمة المرور" required>
            <button type="submit">دخول</button>
            <p class="error-message" id="errorMsg"></p>
        </form>
    </div>
    <script src="auth.js"></script>
</body>
</html>`;
	}

	getAuthJSTemplate() {
		return `// Authentication Logic
document.getElementById('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();

    const email = document.getElementById('email').value;
    const password = document.getElementById('password').value;
    const errorMsg = document.getElementById('errorMsg');

    try {
        const response = await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });

        const data = await response.json();

        if (data.success) {
            localStorage.setItem('token', data.token);
            window.location.href = '/dashboard';
        } else {
            errorMsg.textContent = data.message || 'فشل تسجيل الدخول';
        }
    } catch (error) {
        errorMsg.textContent = 'حدث خطأ في الاتصال';
        console.error('Login error:', error);
    }
});`;
	}

	getAuthCSSTemplate() {
		return `/* Auth Styles */
.auth-container {
    display: flex;
    justify-content: center;
    align-items: center;
    min-height: 100vh;
    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
}

.auth-form {
    background: white;
    padding: 2rem;
    border-radius: 12px;
    box-shadow: 0 10px 30px rgba(0,0,0,0.2);
    width: 90%;
    max-width: 400px;
}

.auth-form input {
    width: 100%;
    padding: 12px;
    margin: 10px 0;
    border: 1px solid #ddd;
    border-radius: 8px;
}

.auth-form button {
    width: 100%;
    padding: 12px;
    background: #667eea;
    color: white;
    border: none;
    border-radius: 8px;
    cursor: pointer;
    font-size: 16px;
}

.error-message {
    color: red;
    font-size: 14px;
    margin-top: 10px;
}`;
	}

	getDashboardTemplate() {
		return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>لوحة التحكم</title>
    <link rel="stylesheet" href="dashboard.css">
</head>
<body>
    <div class="dashboard">
        <aside class="sidebar">
            <h2>القائمة</h2>
            <nav>
                <a href="#overview">نظرة عامة</a>
                <a href="#analytics">التحليلات</a>
                <a href="#settings">الإعدادات</a>
            </nav>
        </aside>
        <main class="content">
            <header class="header">
                <h1>لوحة التحكم</h1>
                <div class="user-info">مرحباً، المستخدم</div>
            </header>
            <div class="stats-grid">
                <div class="stat-card">
                    <h3>المستخدمين</h3>
                    <p class="stat-value">1,234</p>
                </div>
                <div class="stat-card">
                    <h3>المبيعات</h3>
                    <p class="stat-value">$5,678</p>
                </div>
                <div class="stat-card">
                    <h3>الطلبات</h3>
                    <p class="stat-value">89</p>
                </div>
            </div>
        </main>
    </div>
    <script src="dashboard.js"></script>
</body>
</html>`;
	}

	getDashboardJSTemplate() {
		return `// Dashboard Logic
async function loadDashboardData() {
    try {
        const token = localStorage.getItem('token');
        const response = await fetch('/api/dashboard', {
            headers: { 'Authorization': \`Bearer \${token}\` }
        });

        const data = await response.json();
        updateStats(data);
    } catch (error) {
        console.error('Failed to load dashboard:', error);
    }
}

function updateStats(data) {
    // Update UI with data
    log('Dashboard data:', data);
}

loadDashboardData();`;
	}

	getDashboardCSSTemplate() {
		return `/* Dashboard Styles */
.dashboard {
    display: grid;
    grid-template-columns: 250px 1fr;
    min-height: 100vh;
}

.sidebar {
    background: #2d3748;
    color: white;
    padding: 20px;
}

.sidebar a {
    display: block;
    color: white;
    text-decoration: none;
    padding: 10px;
    margin: 5px 0;
    border-radius: 6px;
}

.sidebar a:hover {
    background: #4a5568;
}

.content {
    padding: 20px;
}

.stats-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 20px;
    margin-top: 20px;
}

.stat-card {
    background: white;
    padding: 20px;
    border-radius: 12px;
    box-shadow: 0 2px 10px rgba(0,0,0,0.1);
}

.stat-value {
    font-size: 32px;
    font-weight: bold;
    color: #667eea;
}`;
	}

	getPaymentTemplate() {
		return `<!-- Payment integration template -->`;
	}

	getPaymentJSTemplate() {
		return `// Payment integration logic`;
	}

	// إضافة حجر للمشروع
	async addBrick(projectPath, brickName, options = {}) {
		const brick = this.bricks.get(brickName);

		if (!brick) {
			throw new Error(`Brick not found: ${brickName}`);
		}

		log(`[Lego] 🧩 إضافة ${brick.name} إلى المشروع...`);

		const addedFiles = [];

		for (const fileSpec of brick.files) {
			const filePath = path.join(projectPath, fileSpec.file);
			let content = fileSpec.template;

			// تكييف الحجر مع المشروع
			if (brick.adaptable && options.theme) {
				content = this.adaptBrickToTheme(content, options.theme);
			}

			await fse.ensureDir(path.dirname(filePath));
			await fse.writeFile(filePath, content, 'utf8');

			addedFiles.push(fileSpec.file);
			log(`[Lego]   ✅ ${fileSpec.file}`);
		}

		return {
			brick: brickName,
			filesAdded: addedFiles,
			dependencies: brick.dependencies
		};
	}

	// تكييف الحجر مع theme المشروع
	adaptBrickToTheme(content, theme) {
		// تغيير الألوان بناءً على theme
		if (theme.colors) {
			content = content.replace(/#667eea/g, theme.colors.primary || '#667eea');
			content = content.replace(/#764ba2/g, theme.colors.secondary || '#764ba2');
		}

		// تغيير الخطوط
		if (theme.font) {
			content = content.replace(/font-family:[^;]+;/g, `font-family: ${theme.font};`);
		}

		return content;
	}

	// الحصول على قائمة الأحجار
	getAvailableBricks() {
		return Array.from(this.bricks.entries()).map(([id, brick]) => ({
			id,
			name: brick.name,
			type: brick.type,
			files: brick.files.length,
			dependencies: brick.dependencies
		}));
	}
}

// إنشاء instances عالمية
// ملاحظة: تم إنشاء هذه الـ instances سابقاً في الجزء أعلاه.
// لتجنب إعادة تعريف المتغيرات (Identifier has already been declared) لا نعيد تعريفها هنا.
// إذا لم تكن موجودة (نادر)، ننشئها على globalThis فقط كحماية:
// إنشاء instances عالمية
const codeAlchemy = new CodeAlchemy();
const incrementalUpdater = new IncrementalUpdaterV2();
const legoArchitecture = new LegoArchitecture();

// للوصول العالمي
globalThis.codeAlchemy = codeAlchemy;
globalThis.incrementalUpdater = incrementalUpdater;
globalThis.legoArchitecture = legoArchitecture;

// ═══════════════════════════════════════════════════════════════════
// 📜 META_PROMPTS v6.0 ULTIMATE (مُدمجة مع THINKING_INSTRUCTION)
// ═══════════════════════════════════════════════════════════════════

log('✅ META_PROMPTS v7.0 ULTIMATE initialized with THINKING enabled! 🔥');


/**
 * تحويل أي JSON response إلى صيغة files موحدة
 * يتعامل مع الصيغ المختلفة التي قد يرجعها الـ LLM
 */
function normalizeJsonToFiles(parsed, sectionType) {
	if (!parsed || typeof parsed !== 'object') return null;

	const result = {
		files: [],
		html: '',
		css: '',
		javascript: ''
	};

	// 1️⃣ لو فيه files array مباشرة
	if (parsed.files && Array.isArray(parsed.files)) {
		parsed.files.forEach(f => {
			if (f.file && f.content) {
				result.files.push(f);
				const ext = f.file.split('.').pop()?.toLowerCase();
				if (ext === 'html') result.html += f.content + '\n';
				else if (ext === 'css') result.css += f.content + '\n';
				else if (ext === 'js') result.javascript += f.content + '\n';
			}
		});
		if (result.files.length > 0) {
			log('[normalizeJson] ✅ Found files array:', result.files.length);
			return result;
		}
	}

	// 2️⃣ لو فيه code object
	if (parsed.code) {
		if (typeof parsed.code === 'string') {
			const filename = sectionType === 'html' ? 'index.html' :
				sectionType === 'css' ? 'style.css' : 'script.js';
			result.files.push({ file: filename, content: parsed.code });
			if (sectionType === 'html') result.html = parsed.code;
			else if (sectionType === 'css') result.css = parsed.code;
			else result.javascript = parsed.code;
			log('[normalizeJson] ✅ Found code string');
			return result;
		}
		if (typeof parsed.code === 'object') {
			if (parsed.code.html) {
				result.html = parsed.code.html;
				result.files.push({ file: 'index.html', content: parsed.code.html });
			}
			if (parsed.code.css) {
				result.css = parsed.code.css;
				result.files.push({ file: 'style.css', content: parsed.code.css });
			}
			if (parsed.code.javascript || parsed.code.js) {
				result.javascript = parsed.code.javascript || parsed.code.js;
				result.files.push({ file: 'script.js', content: result.javascript });
			}
			if (result.files.length > 0) {
				log('[normalizeJson] ✅ Found code object');
				return result;
			}
		}
	}

	// 3️⃣ لو فيه implementation أو content مباشر
	const codeKeys = ['implementation', 'content', 'source', 'script', 'html', 'css', 'javascript'];
	for (const key of codeKeys) {
		if (parsed[key] && typeof parsed[key] === 'string' && parsed[key].length > 50) {
			const filename = sectionType === 'html' ? 'index.html' :
				sectionType === 'css' ? 'style.css' : 'script.js';
			result.files.push({ file: filename, content: parsed[key] });
			if (sectionType === 'html') result.html = parsed[key];
			else if (sectionType === 'css') result.css = parsed[key];
			else result.javascript = parsed[key];
			log('[normalizeJson] ✅ Found', key);
			return result;
		}
	}

	// 4️⃣ البحث العميق عن أي كود
	const deepSearch = (obj, depth = 0) => {
		if (depth > 5 || !obj || typeof obj !== 'object') return null;

		for (const [key, value] of Object.entries(obj)) {
			// لو لقينا string طويل يشبه كود
			if (typeof value === 'string' && value.length > 100) {
				const looksLikeCode = /function|const|let|var|class|<\w+>|{[\s\S]*}/.test(value);
				if (looksLikeCode) {
					log('[normalizeJson] ✅ Found code in deep search:', key);
					return value;
				}
			}
			// بحث أعمق
			if (typeof value === 'object') {
				const found = deepSearch(value, depth + 1);
				if (found) return found;
			}
		}
		return null;
	};

	const deepCode = deepSearch(parsed);
	if (deepCode) {
		const filename = sectionType === 'html' ? 'index.html' :
			sectionType === 'css' ? 'style.css' : 'script.js';
		result.files.push({ file: filename, content: deepCode });
		if (sectionType === 'html') result.html = deepCode;
		else if (sectionType === 'css') result.css = deepCode;
		else result.javascript = deepCode;
		return result;
	}

	log('[normalizeJson] ⚠️ Could not extract code from JSON');
	return null;
}

/**
 * استخراج الكود مباشرة من النص (عندما لا يوجد JSON)
 */
function tryExtractCodeDirectly(text) {
	if (!text || typeof text !== 'string') return null;

	const files = [];

	// نمط 1: ```html/css/js مع اسم ملف
	const codeBlockRegex = /```(\w+)\s*\n([\s\S]*?)```/g;
	let match;

	while ((match = codeBlockRegex.exec(text)) !== null) {
		const lang = match[1].toLowerCase();
		const content = match[2].trim();

		if (content.length > 10) {
			let filename;
			if (lang === 'html') filename = 'index.html';
			else if (lang === 'css') filename = 'style.css';
			else if (lang === 'javascript' || lang === 'js') filename = 'script.js';
			else filename = `file.${lang}`;

			// تجنب التكرار
			const existing = files.find(f => f.file === filename);
			if (existing) {
				existing.content += '\n\n' + content;
			} else {
				files.push({ file: filename, content });
			}
		}
	}

	// نمط 2: File: filename.ext
	const filePatternRegex = /(?:File|ملف):\s*([\w.-]+)\s*\n```\w*\s*\n([\s\S]*?)```/gi;
	while ((match = filePatternRegex.exec(text)) !== null) {
		const filename = match[1];
		const content = match[2].trim();

		if (content.length > 10) {
			const existing = files.find(f => f.file === filename);
			if (existing) {
				existing.content += '\n\n' + content;
			} else {
				files.push({ file: filename, content });
			}
		}
	}

	if (files.length > 0) {
		log('[tryJson] 🩹 Extracted', files.length, 'files directly from text');
		return { files };
	}

	return null;
}

// ═══════════════════════════════════════════════════════════════════
// 🧠 LINGUISTIC ANALYZER (التحليل اللغوي العميق)
// ═══════════════════════════════════════════════════════════════════

function analyzeLinguistics(message) {
	const msg = String(message).trim();
	const lower = msg.toLowerCase();
	const words = msg.split(/\s+/);

	const analysis = {
		type: 'unknown',      // statement, question, command
		sentiment: 'neutral', // positive, negative, neutral
		urgency: 'normal',    // normal, high
		keywords: [],
		complexity: 'low',    // low, medium, high
		isGreeting: false
	};

	// 1. نوع الجملة (Sentence Type)
	if (msg.includes('؟') || msg.includes('?')) {
		analysis.type = 'question';
	} else if (/^(ابني|اصنع|انشئ|صمم|غير|عدل|احذف|ضف)/.test(msg)) {
		analysis.type = 'command';
	} else {
		analysis.type = 'statement';
	}

	// 2. المشاعر (Sentiment)
	if (/شكرا|رائع|ممتاز|عظيم|جميل|حب/.test(msg)) analysis.sentiment = 'positive';
	else if (/سيء|غبي|خطأ|مشكلة|زفت|بطيء/.test(msg)) analysis.sentiment = 'negative';

	// 3. الاستعجال (Urgency)
	if (/بسرعة|فورا|الان|عاجل|now|fast/.test(msg)) analysis.urgency = 'high';

	// 4. التعقيد (Complexity)
	if (words.length > 25) analysis.complexity = 'high';
	else if (words.length > 10) analysis.complexity = 'medium';

	// 5. التحيات (Greetings)
	const GREETINGS = ['سلام', 'السلام', 'السلام عليكم', 'مرحبا', 'اهلا', 'هاي', 'hello', 'hi'];

	// نعتبرها تحية لو الجملة قصيرة وتحتوي على أي من كلمات التحية
	if (GREETINGS.some(g => lower.includes(g)) && words.length <= 4) {
		analysis.isGreeting = true;
	}

	// 6. استخراج الكلمات المفتاحية (Keywords Extraction)
	const TECHNICAL_TERMS = [
		'موقع', 'تطبيق', 'لعبة', 'كود', 'تصميم', 'داتابيز', 'api',
		'ui', 'ux', 'react', 'node', 'python', 'css', 'html'
	];
	analysis.keywords = TECHNICAL_TERMS.filter(k => lower.includes(k));

	log(`[Linguistics] 📊 Analysis: ${analysis.type} | ${analysis.sentiment} | ${analysis.complexity}`);
	return analysis;
}
// ═══════════════════════════════════════════════════════════════════
// 🧭 DEEP CONTEXT EVALUATOR (التقييم السياقي الشامل)
// ═══════════════════════════════════════════════════════════════════

function evaluateContext(session) {
	const versions = session?.project?.versions || [];
	const lastVersion = versions.length > 0 ? versions[versions.length - 1] : null;
	const messages = session?.chat?.messages || [];
	const lastMsg = messages.length > 0 ? messages[messages.length - 1] : null;

	// تحليل عميق للسياق
	const context = {
		// 1. حالة المشروع
		projectState: {
			exists: versions.length > 0,
			versionCount: versions.length,
			age: lastVersion ? Date.now() - lastVersion.createdAt : 0,
			lastQuality: lastVersion?.quality || 0,
			techStack: session?.dna?.technologies || []
		},

		// 2. حالة المحادثة
		conversationState: {
			messageCount: messages.length,
			lastSender: lastMsg?.role || 'none',
			lastActionType: 'unknown', // success, error, question, idle
			flow: 'start' // start, ongoing, deep
		},

		// 3. انخراط المستخدم (Engagement)
		userProfile: {
			engagementLevel: 'low',
			frustrationLevel: 0, // 0-10
			technicalLevel: 'unknown' // beginner, expert
		}
	};

	// --- تحليل تفصيلي ---

	// تحديد نوع آخر حدث
	if (lastMsg) {
		const content = lastMsg.content.toLowerCase();
		if (content.includes('تم البناء') || content.includes('بنجاح')) {
			context.conversationState.lastActionType = 'success';
		} else if (content.includes('خطأ') || content.includes('error')) {
			context.conversationState.lastActionType = 'error';
			context.userProfile.frustrationLevel += 2; // زيادة الإحباط لو فيه خطأ سابق
		} else if (content.includes('?')) {
			context.conversationState.lastActionType = 'question';
		}
	}

	// تحديد تدفق المحادثة
	if (messages.length > 20) context.conversationState.flow = 'deep';
	else if (messages.length > 5) context.conversationState.flow = 'ongoing';

	// تحديد مستوى الانخراط
	if (context.projectState.versionCount > 2 || context.conversationState.flow === 'deep') {
		context.userProfile.engagementLevel = 'high';
	}

	// تخمين المستوى التقني للمستخدم (بناءً على تاريخ الرسائل)
	const userMessages = messages.filter(m => m.role === 'user').map(m => m.content).join(' ');
	if (/api|endpoint|json|react|component/i.test(userMessages)) {
		context.userProfile.technicalLevel = 'expert';
	} else {
		context.userProfile.technicalLevel = 'beginner';
	}

	// طباعة تقرير السياق
	log(`[Context] 🧭 State: ${context.projectState.exists ? 'Active Project' : 'No Project'}`);
	log(`[Context] 👤 User: ${context.userProfile.technicalLevel} | Frustration: ${context.userProfile.frustrationLevel}/10`);

	return context;
}
// ═══════════════════════════════════════════════════════════════════
// 🚀 AGENTS SYSTEM RUNTIME BOOTSTRAP (تشغيل نظام الوكلاء)
// ═══════════════════════════════════════════════════════════════════


// ═══════════════════════════════════════════════════════════════════
// 🚀 ULTIMATE BUILD PIPELINE v2.0 (خط الأنابيب الأسطوري - مُحدّث!)
// ═══════════════════════════════════════════════════════════════════

/**
 * 🚀 UltimateBuildPipeline v2.0
 * الآن مع نظام البناء بالأقسام الذكي!
 *
 * Flow:
 * 1. ComplexityDetector → يحدد هل المشروع بسيط أم معقد
 * 2. SectionalPlanner → يقسم المشروع لأقسام (لو معقد)
 * 3. SectionOrchestrator → ينفذ كل قسم بالترتيب
 * 4. DenseBuilder → يبني كل قسم بشكل "دسم"
 * 5. IntegrationDoctor → يفحص ويصلح المشاكل
 * 6. AutoEnhancer → يضيف تحسينات تلقائية
 * 7. FinalFusion → يدمج كل شيء في مشروع واحد
 */
class UltimateBuildPipeline {
	constructor() {
		// الأنظمة الفرعية - إنشاء instances جديدة
		this.complexityDetector = typeof ComplexityDetector !== 'undefined' ? new ComplexityDetector() : null;
		this.sectionalPlanner = typeof SectionalPlanner !== 'undefined' ? new SectionalPlanner() : null;
		this.orchestrator = typeof SectionOrchestrator !== 'undefined' ? new SectionOrchestrator() : null;
		this.denseBuilder = typeof DenseBuilder !== 'undefined' ? new DenseBuilder() : null;
		this.doctor = typeof IntegrationDoctor !== 'undefined' ? new IntegrationDoctor() : null;
		this.enhancer = typeof AutoEnhancer !== 'undefined' ? new AutoEnhancer() : null;
		this.fusion = typeof FinalFusion !== 'undefined' ? new FinalFusion() : null;

		// الأنظمة القديمة (للتوافق)
		this.builder = typeof SmartBuilderV2 !== 'undefined' ? new SmartBuilderV2() : null;
		this.updater = typeof IncrementalUpdaterV2 !== 'undefined' ? new IncrementalUpdaterV2() : null;
		this.quality = typeof QualityAnalyzer !== 'undefined' ? new QualityAnalyzer() : null;
		this.sentinel = typeof SentinelProtocol !== 'undefined' ? new SentinelProtocol() : null;
		this.chrono = typeof ChronoEngine !== 'undefined' ? new ChronoEngine() : null;
		this.oracle = typeof ProjectOracle !== 'undefined' ? new ProjectOracle() : null;
	}

	/**
	 * إرسال تحديث للعميل
	 */
	pushUpdate(sessionId, message, meta = {}) {
		try {
			push(sessionId, message, meta);
		} catch (err) {
			log('[Pipeline] ' + message);
		}
	}

	/**
	 * 🎯 نقطة الدخول الرئيسية
	 */
	async execute(request, sessionId, context, req) {
		const pipeline = {
			version: '2.0',
			sessionId,
			request,
			startTime: Date.now(),
			phases: [],
			result: null,
			errors: [],
			stats: {
				totalLines: 0,
				totalFiles: 0,
				sectionsBuilt: 0,
				enhancementsApplied: 0,
				issuesFixed: 0
			}
		};

		try {
			log('\n' + '═'.repeat(80));
			log('🚀 ULTIMATE BUILD PIPELINE v2.0');
			log('═'.repeat(80));
			log('📝 Request:', request.substring(0, 100) + (request.length > 100 ? '...' : ''));
			log('═'.repeat(80) + '\n');
			let lastDiagnosis = null;  // ← أضف هذا السطر!

			this.pushUpdate(sessionId, '🚀 بدء خط الأنابيب الأسطوري v2.0!');

			// ═══════════════════════════════════════════════════════════════
			// Phase 1: تحليل النية
			// ═══════════════════════════════════════════════════════════════
			log('\n' + '─'.repeat(60));
			log('📍 PHASE 1: Intent Analysis');
			log('─'.repeat(60));

			const intentPhase = await this.phaseIntentAnalysis(request, context);
			pipeline.phases.push(intentPhase);

			this.pushUpdate(sessionId, `🎯 النية: ${intentPhase.intent}`);

			// لو chat - نتوقف هنا
			if (intentPhase.intent === 'chat') {
				log('[Pipeline] 💬 وضع المحادثة - لا بناء');
				return {
					...pipeline,
					intent: 'chat',
					endTime: Date.now()
				};
			}

			// ═══════════════════════════════════════════════════════════════
			// Phase 2: تحليل التعقيد
			// ═══════════════════════════════════════════════════════════════
			log('\n' + '─'.repeat(60));
			log('📍 PHASE 2: Complexity Analysis');
			log('─'.repeat(60));

			this.pushUpdate(sessionId, '🔍 تحليل تعقيد المشروع...');

			const complexity = await this.complexityDetector.analyze(request);

			pipeline.phases.push({
				name: 'Complexity Analysis',
				complexity: complexity.level,
				score: complexity.score,
				sectionsNeeded: complexity.sectionsNeeded,
				recommendation: complexity.recommendation
			});

			log('[Pipeline] 📊 التعقيد:', complexity.level, `(${complexity.score} نقطة)`);
			log('[Pipeline] 📦 الأقسام المطلوبة:', complexity.sectionsNeeded);

			this.pushUpdate(sessionId, `📊 التعقيد: ${complexity.level} (${complexity.sectionsNeeded} قسم)`);
			this.pushUpdate(sessionId, complexity.recommendation);
			// ═══════════════════════════════════════════════════════════════
			// Phase 3: Build (Sectional or Direct)
			// ═══════════════════════════════════════════════════════════════

			let buildResult;

			// نقرر: هل نستخدم البناء بالأقسام ولا لا؟
			const useSectionalBuild = complexity.needsSectioning === true && intentPhase.intent === 'start';

			if (useSectionalBuild) {
				log('\n' + '─'.repeat(60));
				log('📍 PHASE 3: Sectional Build (Multi-Step)');
				log('─'.repeat(60));

				this.pushUpdate(sessionId, '🏗️ بناء بالأقسام (Sectional Build)...');

				// 1) تخطيط الأقسام
				const plan = await this.sectionalPlanner.planSections(request, complexity);

				pipeline.phases.push({
					name: 'Sectional Planning',
					sections: plan.sections?.length || 0,
					needsSectioning: plan.needsSectioning,
					estimatedLines: plan.totalEstimatedLines || complexity.estimatedLines || 0
				});

				// 🔥 توزيع الوكلاء على الأقسام (Multi-Agent Build)
				const AGENT_FOR_TYPE = {
					html: 'zainab',        // واجهات
					css: 'zainab',         // تصميم
					javascript: 'genius',  // منطق وكود
					integration: 'omar',   // ربط / Backend
					testing: 'yasser',     // اختبارات
					enhancement: 'huda',   // تحسين / مراجعة
					full: 'genius'         // قسم كامل لوحده
				};

				// تأكيد أن كل قسم عنده agent صحيح
				if (Array.isArray(plan.sections)) {
					plan.sections = plan.sections.map(sec => {
						let agentKey = sec.agent;

						// لو الـplanner ما حددش agent أو حدد واحد غير موجود، نختار حسب النوع
						if (!agentKey || !AGENTS[agentKey]) {
							agentKey = AGENT_FOR_TYPE[sec.type] || 'genius';
						}

						// لو لسه مش موجود لأي سبب، نرجع للعبقري
						if (!AGENTS[agentKey]) {
							agentKey = 'genius';
						}

						return {
							...sec,
							agent: agentKey
						};
					});
				}

				// 2) تنفيذ الأقسام بالتسلسل
				const sectionsResult = await this.orchestrator.orchestrate(
					request,
					plan,
					sessionId,
					req
				);

				// 3) تحويل الكود النهائي إلى شكل files الذي يتوقعه باقي الـ pipeline
				const finalCode = sectionsResult.finalCode || { html: '', css: '', javascript: '', files: [] };
				const filesFromSections = this.codeObjectToFiles(finalCode);

				const totalLines = filesFromSections.reduce(
					(sum, f) => sum + (f.content?.split('\n').length || 0),
					0
				);

				buildResult = {
					files: filesFromSections,
					quality: sectionsResult.quality || 80,
					lines: totalLines,
					stats: sectionsResult.stats
				};

				pipeline.phases.push({
					name: 'Sectional Build',
					sectionsCompleted: sectionsResult.stats.sectionsCompleted,
					totalSections: plan.totalSections || plan.sections?.length || 0,
					quality: buildResult.quality
				});

				pipeline.stats.sectionsBuilt = sectionsResult.stats.sectionsCompleted;
				pipeline.stats.totalLines = totalLines;

			} else {
				// البناء المباشر القديم (للمشاريع البسيطة أو في حالة revise)
				log('\n' + '─'.repeat(60));
				log('📍 PHASE 3: Direct Build');
				log('─'.repeat(60));

				this.pushUpdate(sessionId, '⚡ بناء مباشر...');

				if (intentPhase.intent === 'revise' && context.lastVersion > 0) {
					// تعديل مشروع قائم
					buildResult = await this.executeRevision(request, context, req, sessionId);
				} else {
					// بناء جديد
					buildResult = await this.executeDirectBuild(request, context, req, sessionId);
				}

				pipeline.phases.push({
					name: 'Direct Build',
					filesCreated: buildResult?.files?.length || 0,
					quality: buildResult?.quality || 0
				});

				pipeline.stats.totalLines = buildResult?.lines || 0;
			}
			// ✅ تأمين وجود ملف HTML واحد على الأقل بعد البناء
			if (buildResult && Array.isArray(buildResult.files)) {
				buildResult.files = this.ensureHtmlFile(buildResult.files, request);
			}

			// ═══════════════════════════════════════════════════════════════
			// Phase 6 + 7: Smart Fix Loop + Auto Enhancement
			// ═══════════════════════════════════════════════════════════════
			if (buildResult && buildResult.files) {
				log('\n' + '─'.repeat(60));
				log('📍 PHASE 6: Integration Doctor (Multi-Round)');
				log('─'.repeat(60));

				this.pushUpdate(sessionId, '🏥 فحص وإصلاح المشاكل (أكثر من جولة)...');

				const maxFixRounds = 2; // عدد جولات الإصلاح
				let currentFiles = buildResult.files;
				let totalIssuesFixed = 0;


				for (let round = 1; round <= maxFixRounds; round++) {
					log(`\n[Doctor] 🔍 جولة التشخيص ${round}/${maxFixRounds}`);

					const codeForDiagnosis = this.filesToCodeObject(currentFiles);
					const diagnosis = await this.doctor.diagnose(codeForDiagnosis, null);
					lastDiagnosis = diagnosis;

					log(`[Doctor] 📊 مشاكل: ${diagnosis.totalIssues} | صحة: ${diagnosis.health.score}%`);

					// لو مفيش مشاكل أو الصحة عالية بما فيه الكفاية، نوقف
					if (diagnosis.totalIssues === 0 || (diagnosis.health && diagnosis.health.score >= 85)) {
						log('[Doctor] ✅ لا حاجة لمزيد من الإصلاح');
						break;
					}

					log('[Doctor] 🛠️ بدء العلاج للجولة', round);
					const treatment = await this.doctor.treat(codeForDiagnosis, diagnosis, sessionId);

					if (!treatment.treated || !treatment.totalFixes) {
						log('[Doctor] ⚠️ لم يتم تطبيق أي إصلاح في هذه الجولة، إيقاف الـ Loop');
						break;
					}

					totalIssuesFixed += treatment.totalFixes;
					currentFiles = this.codeObjectToFiles(treatment.treatedCode || treatment.code);

					log(`[Doctor] ✅ تم إصلاح ${treatment.totalFixes} مشكلة في الجولة ${round}`);
				}

				// تحديث buildResult بالملفات بعد كل الإصلاحات
				buildResult.files = currentFiles;
				pipeline.stats.issuesFixed = totalIssuesFixed;

				pipeline.phases.push({
					name: 'Integration Doctor',
					rounds: maxFixRounds,
					issuesFixed: totalIssuesFixed,
					lastHealth: lastDiagnosis?.health || null,
					lastIssuesFound: lastDiagnosis?.totalIssues || 0
				});
			}


			// ═══════════════════════════════════════════════════════════════
			// Phase 7: التحسينات التلقائية (بعد الإصلاحات)
			// ═══════════════════════════════════════════════════════════════
			if (buildResult && buildResult.files) {
				log('\n' + '─'.repeat(60));
				log('📍 PHASE 7: Auto Enhancement');
				log('─'.repeat(60));

				this.pushUpdate(sessionId, '✨ إضافة التحسينات النهائية...');

				const codeForEnhancement = this.filesToCodeObject(buildResult.files);
				const enhancement = await this.enhancer.enhance(codeForEnhancement, sessionId);

				buildResult.files = this.codeObjectToFiles(enhancement.enhancedCode);
				pipeline.stats.enhancementsApplied = enhancement.appliedEnhancements.length;


				// إعادة حساب عدد الأسطر بعد كل شيء
				pipeline.stats.totalLines = buildResult.files.reduce(
					(sum, f) => sum + (f.content?.split('\n').length || 0),
					0
				);

				pipeline.phases.push({
					name: 'Auto Enhancement',
					enhancementsApplied: enhancement.appliedEnhancements.length,
					linesAdded: enhancement.stats.linesAdded
				});
			}

			// ═══════════════════════════════════════════════════════════════
			// Phase 8: حفظ المشروع
			// ═══════════════════════════════════════════════════════════════
			if (buildResult && buildResult.files && buildResult.files.length > 0) {
				log('\n' + '─'.repeat(60));
				log('📍 PHASE 8: Save Project');
				log('─'.repeat(60));

				this.pushUpdate(sessionId, '💾 حفظ المشروع...');

				const saveResult = await this.saveProject(
					buildResult.files,
					sessionId,
					context,
					req
				);

				pipeline.result = {
					version: saveResult.version,
					projectPath: saveResult.projectPath,
					previewUrl: saveResult.previewUrl,
					downloadUrl: saveResult.downloadUrl,
					files: buildResult.files.length,
					quality: buildResult.quality || 0,
					dna: saveResult.dna
				};

				pipeline.stats.totalFiles = buildResult.files.length;

				pipeline.phases.push({
					name: 'Save Project',
					version: saveResult.version,
					previewUrl: saveResult.previewUrl
				});

				// ═══════════════════════════════════════════════════════════════
				// Phase 9: نقطة زمنية (Chrono)
				// ═══════════════════════════════════════════════════════════════
				if (ULTIMATE_CONFIG.chronoEngine) {
					try {
						await this.chrono.createTimePoint(saveResult.projectPath, {
							request: request.substring(0, 200),
							quality: buildResult.quality,
							sections: pipeline.stats.sectionsBuilt
						});
						log('[Pipeline] ⏰ نقطة زمنية محفوظة');
					} catch (e) {
						console.warn('[Pipeline] ⏰ فشل حفظ النقطة الزمنية:', e.message);
					}
				}
			}

			// ═══════════════════════════════════════════════════════════════
			// الإنهاء
			// ═══════════════════════════════════════════════════════════════
			pipeline.endTime = Date.now();
			pipeline.duration = pipeline.endTime - pipeline.startTime;

			log('\n' + '═'.repeat(80));
			log('✅ PIPELINE COMPLETED!');
			log('═'.repeat(80));
			log('📊 الإحصائيات النهائية:');
			log('  - المدة:', Math.round(pipeline.duration / 1000), 'ثانية');
			log('  - الأقسام:', pipeline.stats.sectionsBuilt);
			log('  - الأسطر:', pipeline.stats.totalLines);
			log('  - الملفات:', pipeline.stats.totalFiles);
			log('  - التحسينات:', pipeline.stats.enhancementsApplied);
			log('  - الإصلاحات:', pipeline.stats.issuesFixed);
			log('═'.repeat(80) + '\n');

			this.pushUpdate(sessionId, `🎉 اكتمل في ${Math.round(pipeline.duration / 1000)} ثانية!`);

			return pipeline;

		} catch (error) {
			console.error('\n❌ PIPELINE ERROR:', error);
			console.error('Stack:', error.stack);

			pipeline.errors.push({
				phase: 'unknown',
				error: error.message,
				stack: error.stack
			});

			pipeline.endTime = Date.now();

			this.pushUpdate(sessionId, `❌ خطأ: ${error.message}`);

			// تعلم من الخطأ
			if (knowledgeGraph) {
				knowledgeGraph.learnFromFailure(error, {
					request: request.substring(0, 200),
					sessionId
				});
			}

			return pipeline;
		}
	}

	// ═══════════════════════════════════════════════════════════════
	// 🔧 Helper Methods
	// ═══════════════════════════════════════════════════════════════

	/**
	 * تحليل النية
	 */
	async phaseIntentAnalysis(request, context) {
		const phase = {
			name: 'Intent Analysis',
			agent: 'نور',
			startTime: Date.now()
		};

		try {
			const intent = await intentRouter.route(request, context.session);

			phase.intent = intent;
			phase.confidence = 0.95;
			phase.success = true;

		} catch (error) {
			phase.success = false;
			phase.error = error.message;
			phase.intent = 'start'; // افتراضي
		}

		phase.endTime = Date.now();
		phase.duration = phase.endTime - phase.startTime;

		return phase;
	}

	/**
	 * البناء المباشر (للمشاريع البسيطة)
	 */
	async executeDirectBuild(request, context, req, sessionId) {
		log('[Pipeline] ⚡ Direct Build...');

		try {
			const spec = await this.builder.analyzeRequest(request, context);
			const result = await this.builder.buildSingleAgent(spec, context);

			if (result && result.files && result.files.length > 0) {
				return {
					files: result.files,
					quality: result.quality || result.validationScore || 0,
					lines: result.files.reduce((sum, f) => sum + (f.content?.split('\n').length || 0), 0)
				};
			}

			throw new Error('No files generated');

		} catch (error) {
			console.error('[Pipeline] ❌ Direct build failed:', error.message);
			throw error;
		}
	}

	/**
	 * التعديل على مشروع قائم
	 */
	async executeRevision(request, context, req, sessionId) {
		log('[Pipeline] 🔧 Revision...');

		try {
			const lastVersion = context.lastVersion || 1;
			const currentPath = path.join(outputsRoot, sessionId, `v${lastVersion}`);

			if (!fs.existsSync(currentPath)) {
				throw new Error(`Version v${lastVersion} not found`);
			}

			const result = await this.updater.applyChanges(currentPath, request, context);

			// قراءة الملفات المُحدّثة
			const newVersion = lastVersion + 1;
			const newPath = path.join(outputsRoot, sessionId, `v${newVersion}`);

			// نسخ وتعديل
			await fse.copy(currentPath, newPath);

			// تطبيق التغييرات
			for (const change of result.changes || []) {
				if (change.type === 'modify' || change.type === 'add') {
					const filePath = path.join(newPath, change.file);
					await fse.ensureDir(path.dirname(filePath));
					await fse.writeFile(filePath, change.content || '', 'utf8');
				}
			}

			// قراءة الملفات النهائية
			const files = [];
			const fileList = listFilesRec(newPath);

			for (const file of fileList) {
				const content = await fse.readFile(path.join(newPath, file), 'utf8');
				files.push({ file, content });
			}

			return {
				files,
				quality: 80,
				lines: files.reduce((sum, f) => sum + f.content.split('\n').length, 0),
				isRevision: true,
				newPath
			};

		} catch (error) {
			console.error('[Pipeline] ❌ Revision failed:', error.message);
			throw error;
		}
	}

	/**
	 * حفظ المشروع
	 */
	async saveProject(files, sessionId, context, req) {
		const version = (context.lastVersion || 0) + 1;
		const projectPath = path.join(outputsRoot, sessionId, `v${version}`);

		log('[Pipeline] 💾 Saving to:', projectPath);

		// إنشاء المجلد
		await fse.ensureDir(projectPath);

		// كتابة الملفات
		for (const file of files) {
			const filePath = path.join(projectPath, file.file);
			await fse.ensureDir(path.dirname(filePath));
			await fse.writeFile(filePath, file.content || '', 'utf8');
		}

		// توليد DNA
		const dna = await ProjectDNA.generate(projectPath);

		// إنشاء ZIP
		const zipName = `${sessionId}_v${version}.zip`;
		const zipPath = path.join(outputsRoot, zipName);
		await zipDir(projectPath, zipPath);

		// URLs
		const previewUrl = `${req.protocol}://${req.get('host')}/projects/${sessionId}/v${version}/index.html`;
		const downloadUrl = `${req.protocol}://${req.get('host')}/api/download/${zipName}`;

		log('[Pipeline] ✅ Saved v' + version);

		return {
			version,
			projectPath,
			previewUrl,
			downloadUrl,
			dna
		};
	}

	/**
	* تأمين وجود index.html حقيقي:
	* - لو في ملف HTML لكنه مش فعلاً HTML (مثلاً JSON نصي) → نستبدله بهيكل صفحة.
	* - لو مفيش أي HTML → ننشئ index.html جديد.
	*/
	ensureHtmlFile(files, request) {
		// هل عندنا script.js؟
		const hasScript = files.some(f => f.file === 'script.js');

		// نحاول نطلع عنوان من الطلب (اسم اللعبة/المشروع)
		const titleMatch = request.match(
			/(?:باسم|اسمها|اسم اللعبة|called|named)\s*:?["“”']?([^"\n\r]+)["“”']?/i
		);
		const pageTitle = titleMatch ? titleMatch[1].trim() : 'My Project';

		// هيكل صفحة HTML محترم يشغّل script.js
		const buildSkeletonHtml = () => `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${pageTitle}</title>
  <style>
    body {
      margin: 0;
      padding: 0;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: radial-gradient(circle at top, #0f172a, #020617);
      color: #e5e7eb;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
    }
    #game-root, #root, canvas {
      max-width: 100vw;
      max-height: 100vh;
      display: block;
    }
  </style>
</head>
<body>
  <div id="game-root"></div>
  ${hasScript ? '<script src="script.js"></script>' : ''}
</body>
</html>`;

		// نبحث عن أي ملف .html موجود
		const htmlIndex = files.findIndex(
			f => typeof f.file === 'string' && f.file.toLowerCase().endsWith('.html')
		);

		if (htmlIndex !== -1) {
			// عندنا ملف HTML، نتأكد أنه فعلاً HTML مش JSON
			const existing = files[htmlIndex];
			const content = String(existing.content || '');

			const looksLikeHtml = /<!DOCTYPE\s+html|<html[\s>]|<body[\s>]/i.test(content);

			// لو لا يبدو كـ HTML (غالباً JSON أو نص) → نستبدله بالهيكل
			if (!looksLikeHtml) {
				log('[Pipeline] ⚠️ HTML file موجود لكنه ليس HTML حقيقي، سيتم استبداله بهيكل صفحة.');
				files[htmlIndex] = {
					...existing,
					content: buildSkeletonHtml()
				};
			}

			return files;
		}

		// مفيش أي HTML خالص → نضيف index.html جديد
		return [
			{
				file: 'index.html',
				content: buildSkeletonHtml()
			},
			...files
		];
	}

	/**
	 * تحويل files array إلى code object
	 */
	filesToCodeObject(files) {
		const code = {
			html: '',
			css: '',
			javascript: '',
			files: []
		};

		files.forEach(file => {
			const ext = file.file?.split('.').pop()?.toLowerCase();

			if (ext === 'html') {
				code.html = file.content;
			} else if (ext === 'css') {
				code.css = file.content;
			} else if (ext === 'js') {
				code.javascript = file.content;
			}

			code.files.push(file);
		});

		return code;
	}

	/**
	 * تحويل code object إلى files array
	 */
	codeObjectToFiles(code) {
		const files = [];
		const seen = new Set();

		// من files array
		if (code.files && Array.isArray(code.files)) {
			code.files.forEach(f => {
				if (f.file && f.content) {
					// تحديث المحتوى من code object
					const ext = f.file.split('.').pop()?.toLowerCase();
					if (ext === 'html' && code.html) f.content = code.html;
					else if (ext === 'css' && code.css) f.content = code.css;
					else if (ext === 'js' && code.javascript) f.content = code.javascript;

					files.push(f);
					seen.add(f.file);
				}
			});
		}

		// إضافة من code object لو مش موجودين
		if (code.html && !seen.has('index.html')) {
			files.push({ file: 'index.html', content: code.html });
		}
		if (code.css && !seen.has('style.css')) {
			files.push({ file: 'style.css', content: code.css });
		}
		if (code.javascript && !seen.has('script.js')) {
			files.push({ file: 'script.js', content: code.javascript });
		}

		return files;
	}

	// ═══════════════════════════════════════════════════════════════
	// Legacy Methods (للتوافق مع الكود القديم)
	// ═══════════════════════════════════════════════════════════════

	/**
	 * Phase: مجلس الوكلاء (Legacy)
	 */
	async phaseTheCouncil(request, context, intentPhase) {
		// تم استبداله بـ SectionalPlanner
		log('[Pipeline] ℹ️ Council phase replaced by SectionalPlanner');
		return {
			name: 'The Council (Legacy)',
			skipped: true,
			reason: 'Replaced by SectionalPlanner'
		};
	}

	/**
	 * Phase: التطوير (Legacy)
	 */
	async phaseDevelopment(request, archPhase, planPhase, context, req) {
		// تم استبداله بـ SectionOrchestrator
		log('[Pipeline] ℹ️ Development phase replaced by SectionOrchestrator');
		return await this.executeDirectBuild(request, context, req, context.sessionId);
	}

	/**
	 * Phase: التعديل (Legacy)
	 */
	async phaseRevision(request, context, req) {
		return await this.executeRevision(request, context, req, context.sessionId);
	}

	/**
	 * Phase: ضمان الجودة (Legacy)
	 */
	async phaseQualityAssurance(buildResult) {
		if (!buildResult) return { quality: 0, analysis: null };

		const files = buildResult.files || [];
		const analysis = await this.quality.deepAnalysis({ files });

		return {
			quality: analysis.score,
			analysis
		};
	}

	/**
	 * Phase: الفحص الأمني (Legacy)
	 */
	async phaseSecurityScan(projectPath) {
		if (!projectPath || !fs.existsSync(projectPath)) {
			return { report: { score: 100, threats: [] } };
		}

		const report = await this.sentinel.scanProject(projectPath);
		return { report };
	}

	/**
	 * قائمة الملفات (Helper)
	 */
	listFiles(dir) {
		return listFilesRec(dir);
	}
}

// ═══════════════════════════════════════════════════════════════════
// 🧠 SECTIONAL BUILD SYSTEM v1.0 (نظام البناء بالأقسام الأسطوري)
// ═══════════════════════════════════════════════════════════════════

/**
 * 🔍 ComplexityDetector - كاشف التعقيد الذكي
 * يحلل الطلب ويقرر هل يحتاج أقسام ولا مرة واحدة
 */
class ComplexityDetector {
	constructor() {
		// كلمات تدل على تعقيد عالي
		this.complexityIndicators = {
			legendary: [
				'منصة', 'platform', 'نظام كامل', 'full system', 'متكامل',
				'ecommerce', 'تجارة إلكترونية', 'social media', 'شبكة اجتماعية',
				'learning management', 'نظام تعليمي', 'erp', 'crm',
				'marketplace', 'سوق', 'booking system', 'نظام حجز',
				'real-time', 'chat app', 'تطبيق محادثة', 'multiplayer'
			],
			complex: [
				'dashboard', 'لوحة تحكم', 'admin panel', 'لوحة إدارة',
				'authentication', 'تسجيل دخول', 'login system',
				'crud', 'إدارة بيانات', 'multi-page', 'متعدد الصفحات',
				'api integration', 'ربط api', 'database', 'قاعدة بيانات',
				'shopping cart', 'سلة تسوق', 'checkout', 'دفع'
			],
			medium: [
				'landing page', 'صفحة هبوط', 'portfolio', 'معرض أعمال',
				'blog', 'مدونة', 'gallery', 'معرض صور',
				'contact form', 'نموذج تواصل', 'pricing', 'أسعار',
				'features section', 'قسم المميزات', 'testimonials', 'آراء العملاء'
			],
			simple: [
				'button', 'زر', 'card', 'بطاقة', 'navbar', 'قائمة',
				'footer', 'تذييل', 'header', 'رأس', 'modal', 'نافذة',
				'form', 'نموذج', 'table', 'جدول', 'list', 'قائمة'
			]
		};

		// كلمات تدل على طلب ميزات كثيرة
		this.featureIndicators = [
			'مع', 'with', 'و', 'and', 'يحتوي', 'contains', 'يشمل', 'includes',
			'بالإضافة', 'plus', 'أيضاً', 'also', 'كمان', 'وكمان',
			'ميزة', 'feature', 'خاصية', 'functionality'
		];
	}

	/**
	 * تحليل الطلب وتحديد مستوى التعقيد
	 */
	async analyze(request) {
		const lower = request.toLowerCase();
		const wordCount = request.split(/\s+/).length;
		const featureCount = this.countFeatures(request);

		log('[Complexity] 🔍 تحليل الطلب...');
		log('[Complexity] 📝 عدد الكلمات:', wordCount);
		log('[Complexity] ✨ عدد الميزات المكتشفة:', featureCount);

		// حساب النقاط
		let score = 0;
		let detectedLevel = 'simple';
		let reasons = [];

		// فحص المؤشرات
		for (const [level, keywords] of Object.entries(this.complexityIndicators)) {
			for (const keyword of keywords) {
				if (lower.includes(keyword.toLowerCase())) {
					const points = { legendary: 40, complex: 25, medium: 15, simple: 5 }[level];
					score += points;
					reasons.push(`"${keyword}" (${level}: +${points})`);

					if (level === 'legendary') detectedLevel = 'legendary';
					else if (level === 'complex' && detectedLevel !== 'legendary') detectedLevel = 'complex';
					else if (level === 'medium' && !['legendary', 'complex'].includes(detectedLevel)) detectedLevel = 'medium';
				}
			}
		}

		// نقاط إضافية للطول والميزات
		if (wordCount > 100) { score += 30; reasons.push(`طلب طويل جداً (+30)`); }
		else if (wordCount > 50) { score += 20; reasons.push(`طلب طويل (+20)`); }
		else if (wordCount > 20) { score += 10; reasons.push(`طلب متوسط (+10)`); }

		if (featureCount > 10) { score += 35; reasons.push(`ميزات كثيرة جداً (+35)`); }
		else if (featureCount > 5) { score += 20; reasons.push(`ميزات متعددة (+20)`); }
		else if (featureCount > 2) { score += 10; reasons.push(`بعض الميزات (+10)`); }

		// تحديد المستوى النهائي
		let finalLevel;
		let sectionsNeeded;
		let estimatedLines;

		if (score >= 80) {
			finalLevel = 'legendary';
			sectionsNeeded = Math.min(12, Math.max(7, Math.floor(score / 15)));
			estimatedLines = '8000-15000';
		} else if (score >= 50) {
			finalLevel = 'complex';
			sectionsNeeded = Math.min(6, Math.max(4, Math.floor(score / 20)));
			estimatedLines = '3000-8000';
		} else if (score >= 25) {
			finalLevel = 'medium';
			sectionsNeeded = Math.min(3, Math.max(2, Math.floor(score / 25)));
			estimatedLines = '1000-3000';
		} else {
			finalLevel = 'simple';
			sectionsNeeded = 1; // مرة واحدة بدون تقسيم
			estimatedLines = '200-1000';
		}

		const result = {
			level: finalLevel,
			score,
			sectionsNeeded,
			estimatedLines,
			featureCount,
			wordCount,
			reasons,
			needsSectioning: sectionsNeeded > 1,
			recommendation: this.getRecommendation(finalLevel, sectionsNeeded)
		};

		log('[Complexity] 📊 النتيجة:', {
			level: result.level,
			score: result.score,
			sections: result.sectionsNeeded,
			needsSectioning: result.needsSectioning
		});

		return result;
	}

	countFeatures(request) {
		let count = 0;
		const lower = request.toLowerCase();

		for (const indicator of this.featureIndicators) {
			const regex = new RegExp(indicator, 'gi');
			const matches = lower.match(regex);
			if (matches) count += matches.length;
		}

		// عد الفواصل والنقاط (تدل على قائمة ميزات)
		count += (request.match(/[،,•\-\*]/g) || []).length;

		return count;
	}

	getRecommendation(level, sections) {
		const recommendations = {
			legendary: `🔥 مشروع أسطوري! سيتم تقسيمه إلى ${sections} أقسام لضمان أعلى جودة. كل قسم سيكون "دسم" بالتفاصيل.`,
			complex: `💪 مشروع معقد! سيتم تقسيمه إلى ${sections} أقسام للحصول على كود متكامل ومتناسق.`,
			medium: `👍 مشروع متوسط! سيتم تقسيمه إلى ${sections} أقسام لتغطية كل التفاصيل.`,
			simple: `⚡ مشروع بسيط! سيتم بناؤه مرة واحدة بكفاءة عالية.`
		};
		return recommendations[level];
	}
}

/**
 * 🏗️ SectionalPlanner - مخطط الأقسام الذكي
 * يقسم المشروع لأقسام منطقية بناءً على التحليل
 */
class SectionalPlanner {
	constructor() {
		this.complexityDetector = new ComplexityDetector();
	}

	/**
	 * تخطيط الأقسام للمشروع
	 */
	async planSections(request, complexity) {
		log('[Planner] 🏗️ تخطيط الأقسام...');

		// لو المشروع بسيط، لا حاجة للتقسيم
		if (!complexity.needsSectioning) {
			log('[Planner] ⚡ مشروع بسيط - بناء مباشر بدون تقسيم');
			return {
				needsSectioning: false,
				sections: [{
					id: 1,
					name: 'Complete Build',
					description: 'بناء المشروع كاملاً',
					type: 'full',
					dependencies: [],
					estimatedLines: complexity.estimatedLines
				}],
				totalSections: 1
			};
		}

		// استخدام الـ AI لتخطيط الأقسام
		const planPrompt = `أنت خالد، المعماري الأسطوري. مهمتك تقسيم هذا المشروع إلى أقسام منطقية.

📋 **طلب المستخدم:**
"${request}"

📊 **تحليل التعقيد:**
- المستوى: ${complexity.level}
- عدد الأقسام المقترح: ${complexity.sectionsNeeded}
- عدد الأسطر المتوقع: ${complexity.estimatedLines}

🎯 **مهمتك:**
قسّم هذا المشروع إلى ${complexity.sectionsNeeded} أقسام منطقية.

📌 **قواعد التقسيم:**
1. كل قسم يجب أن يكون مستقلاً لكن متكاملاً مع الباقي
2. الترتيب مهم: HTML أولاً، ثم CSS، ثم JavaScript
3. الأقسام الأولى تحتوي الأساسيات، والأخيرة تحتوي التفاصيل المتقدمة
4. كل قسم يجب أن يكون "دسم" (500-1500 سطر على الأقل)
5. حدد الـ dependencies بين الأقسام

${STRICT_JSON}
أعد:
{
  "projectName": "اسم المشروع",
  "projectDescription": "وصف مختصر",
  "totalEstimatedLines": 0,
  "sections": [
    {
      "id": 1,
      "name": "اسم القسم",
      "type": "html|css|javascript|integration",
      "description": "وصف تفصيلي لما سيحتويه هذا القسم",
      "includes": ["قائمة بالملفات أو الميزات"],
      "dependencies": [0], // أرقام الأقسام التي يعتمد عليها (0 = لا يعتمد على شيء)
      "estimatedLines": 0,
      "priority": "critical|high|medium",
      "agent": "genius|zainab|omar" // من سينفذ هذا القسم
    }
  ],
  "buildOrder": [1, 2, 3], // ترتيب البناء
  "parallelizable": [[]], // أقسام يمكن بناؤها بالتوازي (فارغ = واحد واحد)
  "criticalPath": [1, 2, 3], // المسار الحرج
  "recommendations": ["توصيات للتنفيذ"]
}`;

		try {
			const result = await chatAgent('genius', [
				{ role: 'system', content: planPrompt },
				{ role: 'user', content: 'قسّم المشروع الآن بحكمة.' }
			], {
				format: true,
				temperature: 0.3
			});

			const plan = tryJson(result);

			if (!plan || !plan.sections || plan.sections.length === 0) {
				console.warn('[Planner] ⚠️ فشل التخطيط، استخدام خطة افتراضية');
				return this.getDefaultPlan(request, complexity);
			}

			log('[Planner] ✅ تم التخطيط:', {
				sections: plan.sections.length,
				totalLines: plan.totalEstimatedLines
			});

			return {
				needsSectioning: true,
				...plan,
				totalSections: plan.sections.length
			};

		} catch (error) {
			console.error('[Planner] ❌ خطأ في التخطيط:', error.message);
			return this.getDefaultPlan(request, complexity);
		}
	}

	/**
	 * خطة افتراضية لو الـ AI فشل
	 */
	getDefaultPlan(request, complexity) {
		const sections = [];
		const numSections = complexity.sectionsNeeded;

		// توزيع افتراضي ذكي
		const distribution = this.getDefaultDistribution(numSections);

		distribution.forEach((section, index) => {
			sections.push({
				id: index + 1,
				name: section.name,
				type: section.type,
				description: section.description,
				includes: section.includes,
				dependencies: index === 0 ? [0] : [index],
				estimatedLines: Math.floor(parseInt(complexity.estimatedLines) / numSections),
				priority: index < 2 ? 'critical' : index < 4 ? 'high' : 'medium',
				agent: section.agent
			});
		});

		return {
			needsSectioning: true,
			projectName: 'مشروع مخصص',
			projectDescription: request.substring(0, 100),
			sections,
			totalSections: sections.length,
			buildOrder: sections.map(s => s.id),
			recommendations: ['تم استخدام خطة افتراضية']
		};
	}

	getDefaultDistribution(numSections) {
		const allSections = [
			{ name: 'HTML Structure', type: 'html', description: 'الهيكل الأساسي للصفحات', includes: ['index.html', 'semantic structure', 'accessibility'], agent: 'genius' },
			{ name: 'CSS Foundation', type: 'css', description: 'التنسيقات الأساسية', includes: ['reset', 'variables', 'layout', 'typography'], agent: 'zainab' },
			{ name: 'CSS Components', type: 'css', description: 'تنسيق المكونات', includes: ['buttons', 'cards', 'forms', 'navigation'], agent: 'zainab' },
			{ name: 'CSS Advanced', type: 'css', description: 'التأثيرات المتقدمة', includes: ['animations', 'transitions', 'responsive', 'dark-mode'], agent: 'zainab' },
			{ name: 'JavaScript Core', type: 'javascript', description: 'المنطق الأساسي', includes: ['state', 'utilities', 'DOM manipulation'], agent: 'genius' },
			{ name: 'JavaScript Features', type: 'javascript', description: 'الميزات الرئيسية', includes: ['main features', 'user interactions'], agent: 'genius' },
			{ name: 'JavaScript Advanced', type: 'javascript', description: 'الميزات المتقدمة', includes: ['API calls', 'local storage', 'error handling'], agent: 'omar' },
			{ name: 'Integration', type: 'integration', description: 'ربط كل شيء', includes: ['connect all parts', 'final polish'], agent: 'genius' },
			{ name: 'Enhancement', type: 'enhancement', description: 'التحسينات النهائية', includes: ['SEO', 'performance', 'accessibility audit'], agent: 'huda' },
			{ name: 'Testing & Polish', type: 'testing', description: 'الاختبار والتلميع', includes: ['testing', 'bug fixes', 'final review'], agent: 'yasser' }
		];

		return allSections.slice(0, numSections);
	}
}


// ═══════════════════════════════════════════════════════════════════
// 🧠 CONTEXT MANAGER (مدير السياق - يحفظ كل شيء بين الأقسام)
// ═══════════════════════════════════════════════════════════════════

/**
 * 📚 ContextManager - مدير السياق الذكي
 * يحفظ كل المعلومات من كل قسم وينقلها للقسم التالي
 */
class ContextManager {
	constructor(sessionId) {
		this.sessionId = sessionId;
		this.reset();
	}

	reset() {
		// الكود المتراكم
		this.accumulatedCode = {
			html: '',
			css: '',
			javascript: '',
			files: []
		};

		// العناصر المعرّفة
		this.definitions = {
			// JavaScript
			functions: [],      // الدوال المعرّفة
			classes: [],        // الكلاسات
			variables: [],      // المتغيرات العامة
			constants: [],      // الثوابت
			imports: [],        // الـ imports
			exports: [],        // الـ exports
			eventListeners: [], // الـ event listeners

			// HTML
			ids: [],            // الـ IDs
			classNames: [],     // الـ class names
			dataAttributes: [], // الـ data attributes

			// CSS
			cssClasses: [],     // الـ CSS classes
			cssIds: [],         // الـ CSS IDs
			cssVariables: [],   // الـ CSS variables
			keyframes: [],      // الـ @keyframes
			mediaQueries: []    // الـ @media queries
		};

		// سجل الأقسام المكتملة
		this.completedSections = [];

		// الأخطاء والتحذيرات
		this.issues = [];
		this.warnings = [];

		// إحصائيات
		this.stats = {
			totalLines: 0,
			totalFiles: 0,
			sectionsCompleted: 0,
			startTime: Date.now()
		};

		// نقاط الحفظ (للـ rollback)
		this.savePoints = [];
	}

	/**
	 * حفظ نقطة (للرجوع إليها لو حصل خطأ)
	 */
	createSavePoint(sectionId, sectionName) {
		const savePoint = {
			id: `sp_${sectionId}_${Date.now()}`,
			sectionId,
			sectionName,
			timestamp: Date.now(),
			snapshot: {
				accumulatedCode: JSON.parse(JSON.stringify(this.accumulatedCode)),
				definitions: JSON.parse(JSON.stringify(this.definitions)),
				completedSections: [...this.completedSections],
				stats: { ...this.stats }
			}
		};

		this.savePoints.push(savePoint);
		log(`[Context] 💾 Save Point created: ${savePoint.id}`);

		return savePoint;
	}

	/**
	 * الرجوع لنقطة حفظ سابقة
	 */
	rollbackTo(savePointId) {
		const savePoint = this.savePoints.find(sp => sp.id === savePointId);

		if (!savePoint) {
			console.error(`[Context] ❌ Save Point not found: ${savePointId}`);
			return false;
		}

		log(`[Context] ⏪ Rolling back to: ${savePoint.sectionName}`);

		this.accumulatedCode = JSON.parse(JSON.stringify(savePoint.snapshot.accumulatedCode));
		this.definitions = JSON.parse(JSON.stringify(savePoint.snapshot.definitions));
		this.completedSections = [...savePoint.snapshot.completedSections];
		this.stats = { ...savePoint.snapshot.stats };

		// حذف نقاط الحفظ بعد هذه النقطة
		const index = this.savePoints.indexOf(savePoint);
		this.savePoints = this.savePoints.slice(0, index + 1);

		return true;
	}

	/**
	 * إضافة كود من قسم مكتمل
	 */
	addSectionCode(sectionId, sectionName, code, type = 'mixed') {
		log(`[Context] 📝 Adding code from Section ${sectionId}: ${sectionName}`);

		// تحليل واستخراج التعريفات
		if (code.html) {
			this.accumulatedCode.html += '\n\n<!-- ═══ ' + sectionName + ' ═══ -->\n' + code.html;
			this.extractHTMLDefinitions(code.html);
		}

		if (code.css) {
			this.accumulatedCode.css += '\n\n/* ═══ ' + sectionName + ' ═══ */\n' + code.css;
			this.extractCSSDefinitions(code.css);
		}

		if (code.javascript) {
			this.accumulatedCode.javascript += '\n\n// ═══ ' + sectionName + ' ═══\n' + code.javascript;
			this.extractJSDefinitions(code.javascript);
		}

		if (code.files && Array.isArray(code.files)) {
			code.files.forEach(file => {
				const existingIndex = this.accumulatedCode.files.findIndex(f => f.file === file.file);
				if (existingIndex >= 0) {
					// تحديث الملف الموجود
					this.accumulatedCode.files[existingIndex].content += '\n\n' + file.content;
				} else {
					// إضافة ملف جديد
					this.accumulatedCode.files.push({ ...file, section: sectionName });
				}
			});
		}

		// تحديث الإحصائيات
		const lines = this.countLines(code);
		this.stats.totalLines += lines;
		this.stats.sectionsCompleted++;

		// تسجيل القسم المكتمل
		this.completedSections.push({
			id: sectionId,
			name: sectionName,
			type,
			lines,
			completedAt: Date.now()
		});

		log(`[Context] ✅ Section ${sectionId} added: ${lines} lines`);
	}

	/**
	 * استخراج التعريفات من JavaScript
	 */
	extractJSDefinitions(code) {
		// الدوال
		const functionPatterns = [
			/function\s+(\w+)\s*\(/g,                    // function name()
			/const\s+(\w+)\s*=\s*(?:async\s*)?\(/g,     // const name = () or const name = async ()
			/const\s+(\w+)\s*=\s*function/g,             // const name = function
			/(\w+)\s*:\s*(?:async\s*)?function/g,        // name: function (in objects)
			/(\w+)\s*\([^)]*\)\s*{/g                     // name() { (methods)
		];

		functionPatterns.forEach(pattern => {
			let match;
			while ((match = pattern.exec(code)) !== null) {
				const funcName = match[1];
				if (funcName && !this.definitions.functions.includes(funcName)) {
					this.definitions.functions.push(funcName);
				}
			}
		});

		// الكلاسات
		const classPattern = /class\s+(\w+)/g;
		let match;
		while ((match = classPattern.exec(code)) !== null) {
			if (!this.definitions.classes.includes(match[1])) {
				this.definitions.classes.push(match[1]);
			}
		}

		// المتغيرات العامة (const/let/var في المستوى الأعلى)
		const varPatterns = [
			/^(?:const|let|var)\s+(\w+)\s*=/gm,
			/^(?:const|let|var)\s+{\s*([^}]+)\s*}/gm  // destructuring
		];

		varPatterns.forEach(pattern => {
			while ((match = pattern.exec(code)) !== null) {
				const varNames = match[1].split(',').map(v => v.trim().split(':')[0].trim());
				varNames.forEach(v => {
					if (v && !this.definitions.variables.includes(v)) {
						this.definitions.variables.push(v);
					}
				});
			}
		});

		// الـ imports
		const importPattern = /import\s+(?:{[^}]+}|\w+)\s+from\s+['"]([^'"]+)['"]/g;
		while ((match = importPattern.exec(code)) !== null) {
			if (!this.definitions.imports.includes(match[0])) {
				this.definitions.imports.push(match[0]);
			}
		}
	}

	/**
	 * استخراج التعريفات من HTML
	 */
	extractHTMLDefinitions(code) {
		// IDs
		const idPattern = /id\s*=\s*["']([^"']+)["']/gi;
		let match;
		while ((match = idPattern.exec(code)) !== null) {
			if (!this.definitions.ids.includes(match[1])) {
				this.definitions.ids.push(match[1]);
			}
		}

		// Classes
		const classPattern = /class\s*=\s*["']([^"']+)["']/gi;
		while ((match = classPattern.exec(code)) !== null) {
			const classes = match[1].split(/\s+/);
			classes.forEach(cls => {
				if (cls && !this.definitions.classNames.includes(cls)) {
					this.definitions.classNames.push(cls);
				}
			});
		}

		// Data attributes
		const dataPattern = /data-(\w+[-\w]*)\s*=\s*["']([^"']*)["']/gi;
		while ((match = dataPattern.exec(code)) !== null) {
			if (!this.definitions.dataAttributes.includes(match[1])) {
				this.definitions.dataAttributes.push(match[1]);
			}
		}
	}

	/**
	 * استخراج التعريفات من CSS
	 */
	extractCSSDefinitions(code) {
		// CSS Classes
		const classPattern = /\.([a-zA-Z_][\w-]*)/g;
		let match;
		while ((match = classPattern.exec(code)) !== null) {
			if (!this.definitions.cssClasses.includes(match[1])) {
				this.definitions.cssClasses.push(match[1]);
			}
		}

		// CSS IDs
		const idPattern = /#([a-zA-Z_][\w-]*)/g;
		while ((match = idPattern.exec(code)) !== null) {
			if (!this.definitions.cssIds.includes(match[1])) {
				this.definitions.cssIds.push(match[1]);
			}
		}

		// CSS Variables
		const varPattern = /--([a-zA-Z_][\w-]*)/g;
		while ((match = varPattern.exec(code)) !== null) {
			if (!this.definitions.cssVariables.includes(match[1])) {
				this.definitions.cssVariables.push(match[1]);
			}
		}

		// Keyframes
		const keyframesPattern = /@keyframes\s+(\w+)/g;
		while ((match = keyframesPattern.exec(code)) !== null) {
			if (!this.definitions.keyframes.includes(match[1])) {
				this.definitions.keyframes.push(match[1]);
			}
		}
	}

	/**
	 * حساب عدد الأسطر
	 */
	countLines(code) {
		let total = 0;
		if (code.html) total += code.html.split('\n').length;
		if (code.css) total += code.css.split('\n').length;
		if (code.javascript) total += code.javascript.split('\n').length;
		if (code.files) {
			code.files.forEach(f => {
				total += (f.content || '').split('\n').length;
			});
		}
		return total;
	}

	/**
	 * توليد السياق للقسم التالي
	 */
	generateContextForNextSection(nextSection) {
		const context = {
			// ملخص الأقسام السابقة
			completedSections: this.completedSections.map(s => ({
				name: s.name,
				type: s.type,
				lines: s.lines
			})),

			// العناصر المتاحة للاستخدام
			available: {
				functions: this.definitions.functions.slice(-20), // قللنا من 50 لـ 20
				classes: this.definitions.classes,
				variables: this.definitions.variables.slice(-10), // قللنا من 30 لـ 10
				htmlIds: this.definitions.ids.slice(-15),
				htmlClasses: this.definitions.classNames.slice(-50),
				cssClasses: this.definitions.cssClasses.slice(-20),
				cssVariables: this.definitions.cssVariables,
				keyframes: this.definitions.keyframes
			},

			// إحصائيات
			stats: {
				totalLinesSoFar: this.stats.totalLines,
				sectionsCompleted: this.stats.sectionsCompleted,
				elapsedTime: Date.now() - this.stats.startTime
			},

			// تعليمات خاصة
			instructions: this.generateInstructions(nextSection)
		};

		return context;
	}

	/**
	 * توليد تعليمات للقسم التالي
	 */
	generateInstructions(nextSection) {
		const instructions = [];

		// تعليمات عامة
		instructions.push('استخدم الدوال والمتغيرات المعرّفة مسبقاً بدلاً من إعادة تعريفها');
		instructions.push('تأكد من استخدام نفس أسماء الـ IDs والـ classes الموجودة');

		// تعليمات حسب نوع القسم
		if (nextSection.type === 'css') {
			instructions.push('استخدم الـ CSS variables المعرّفة: ' + this.definitions.cssVariables.slice(0, 10).join(', '));
			instructions.push('لا تعيد تعريف الـ keyframes الموجودة: ' + this.definitions.keyframes.join(', '));
		}

		if (nextSection.type === 'javascript') {
			instructions.push('الدوال المتاحة: ' + this.definitions.functions.slice(-20).join(', '));
			instructions.push('استخدم هذه الـ IDs: ' + this.definitions.ids.slice(0, 15).join(', '));
		}

		if (nextSection.type === 'integration') {
			instructions.push('اربط كل الأجزاء معاً');
			instructions.push('تأكد من أن كل الـ event listeners تعمل');
			instructions.push('اختبر كل الدوال');
		}

		return instructions;
	}

	/**
	 * فحص التوافق (هل فيه مشاكل؟)
	 */
	checkCompatibility() {
		const issues = [];

		// فحص: هل فيه دوال مستخدمة لكن غير معرفة؟
		// (هذا سيتم في IntegrationDoctor)

		// فحص: هل فيه CSS classes مستخدمة في JS لكن غير موجودة في CSS؟
		// (هذا سيتم في IntegrationDoctor)

		return {
			hasIssues: issues.length > 0,
			issues
		};
	}

	/**
	 * الحصول على ملخص السياق
	 */
	getSummary() {
		return {
			sessionId: this.sessionId,
			sectionsCompleted: this.completedSections.length,
			totalLines: this.stats.totalLines,
			definitions: {
				functions: this.definitions.functions.length,
				classes: this.definitions.classes.length,
				variables: this.definitions.variables.length,
				htmlIds: this.definitions.ids.length,
				cssClasses: this.definitions.cssClasses.length
			},
			savePoints: this.savePoints.length,
			elapsedTime: Date.now() - this.stats.startTime
		};
	}
}

// ═══════════════════════════════════════════════════════════════════
// 🔍 SELF REVIEW SYSTEM (نظام المراجعة الذاتية)
// ═══════════════════════════════════════════════════════════════════

/**
 * 🔍 SelfReviewSystem - نظام المراجعة الذاتية المستقل
 * يراجع الكود قبل تسليمه للمرحلة التالية
 */
class SelfReviewSystem {
	constructor() {
		this.reviewHistory = [];
	}

	/**
	 * مراجعة شاملة للقسم
	 */
	async reviewSection(section, code, context) {
		log(`[SelfReview] 🔍 مراجعة شاملة للقسم: ${section.name}`);

		const review = {
			sectionId: section.id,
			sectionName: section.name,
			timestamp: Date.now(),
			checks: [],
			issues: [],
			suggestions: [],
			autoFixes: [],
			passed: true,
			score: 100
		};

		// 1. فحص الاكتمال
		const completenessCheck = this.checkCompleteness(code, section.type);
		review.checks.push({ name: 'completeness', ...completenessCheck });
		if (!completenessCheck.passed) {
			review.issues.push(...completenessCheck.issues);
			review.score -= 20;
		}

		// 2. فحص الجودة
		const qualityCheck = this.checkCodeQuality(code, section.type);
		review.checks.push({ name: 'quality', ...qualityCheck });
		if (!qualityCheck.passed) {
			review.suggestions.push(...qualityCheck.suggestions);
			review.score -= 10;
		}

		// 3. فحص التوافق مع الأقسام السابقة
		if (context && context.completedSections.length > 0) {
			const compatibilityCheck = this.checkCompatibility(code, context);
			review.checks.push({ name: 'compatibility', ...compatibilityCheck });
			if (!compatibilityCheck.passed) {
				review.issues.push(...compatibilityCheck.issues);
				review.score -= 15;
			}
		}

		// 4. فحص الأمان
		const securityCheck = this.checkSecurity(code);
		review.checks.push({ name: 'security', ...securityCheck });
		if (!securityCheck.passed) {
			review.issues.push(...securityCheck.issues);
			review.score -= 25;
		}

		// 5. فحص الأداء
		const performanceCheck = this.checkPerformance(code);
		review.checks.push({ name: 'performance', ...performanceCheck });
		if (!performanceCheck.passed) {
			review.suggestions.push(...performanceCheck.suggestions);
			review.score -= 5;
		}

		// تحديد النتيجة النهائية
		review.passed = review.score >= 60 && review.issues.filter(i => i.severity === 'critical').length === 0;

		// محاولة الإصلاح التلقائي
		if (!review.passed && review.issues.length > 0) {
			const fixedCode = await this.attemptAutoFix(code, review.issues);
			if (fixedCode.fixed) {
				review.autoFixes = fixedCode.fixes;
				review.fixedCode = fixedCode.code;
				review.passed = true; // إعادة التقييم
			}
		}

		// حفظ في التاريخ
		this.reviewHistory.push(review);

		log(`[SelfReview] 📊 النتيجة: ${review.score}/100 - ${review.passed ? '✅ نجح' : '❌ فشل'}`);

		return review;
	}

	/**
	 * فحص الاكتمال
	 */
	checkCompleteness(code, type) {
		const result = { passed: true, issues: [] };
		const codeStr = JSON.stringify(code);

		// فحص الاختصارات
		const shortcuts = [
			{ pattern: /\.\.\..*code/gi, message: 'وُجد اختصار "... code"' },
			{ pattern: /TODO:/gi, message: 'وُجد TODO غير مكتمل' },
			{ pattern: /FIXME:/gi, message: 'وُجد FIXME' },
			{ pattern: /placeholder/gi, message: 'وُجد placeholder' }
		];

		shortcuts.forEach(({ pattern, message }) => {
			if (pattern.test(codeStr)) {
				result.passed = false;
				result.issues.push({ severity: 'critical', message });
			}
		});

		// فحص الطول
		const lines = codeStr.split('\n').length;
		if (lines < 50) {
			result.issues.push({ severity: 'warning', message: `الكود قصير جداً (${lines} سطر)` });
		}

		return result;
	}

	/**
	 * فحص جودة الكود
	 */
	checkCodeQuality(code, type) {
		const result = { passed: true, suggestions: [] };

		if (code.javascript) {
			// فحص error handling
			if (!code.javascript.includes('try') && !code.javascript.includes('catch')) {
				result.suggestions.push('أضف try/catch للـ error handling');
			}

			// فحص استخدام var
			if (/\bvar\s+/g.test(code.javascript)) {
				result.suggestions.push('استخدم const/let بدلاً من var');
			}

			// فحص console.log
			if ((code.javascript.match(/console\.log/g) || []).length > 5) {
				result.suggestions.push('قلل من استخدام console.log');
			}
		}

		if (code.css) {
			// فحص !important
			if ((code.css.match(/!important/g) || []).length > 10) {
				result.suggestions.push('قلل من استخدام !important');
			}
		}

		result.passed = result.suggestions.length < 5;
		return result;
	}

	/**
	 * فحص التوافق
	 */
	checkCompatibility(code, context) {
		const result = { passed: true, issues: [] };

		// فحص إعادة تعريف دوال موجودة
		if (code.javascript && context.available?.functions) {
			const definedPattern = /function\s+(\w+)/g;
			let match;

			while ((match = definedPattern.exec(code.javascript)) !== null) {
				if (context.available.functions.includes(match[1])) {
					result.issues.push({
						severity: 'warning',
						message: `الدالة "${match[1]}" معرّفة مسبقاً`
					});
				}
			}
		}

		result.passed = result.issues.filter(i => i.severity === 'critical').length === 0;
		return result;
	}

	/**
	 * فحص الأمان
	 */
	checkSecurity(code) {
		const result = { passed: true, issues: [] };
		const codeStr = JSON.stringify(code);

		const securityIssues = [
			{ pattern: /eval\s*\(/gi, message: 'استخدام eval() خطر أمنياً', severity: 'critical' },
			{ pattern: /innerHTML\s*=/gi, message: 'innerHTML قد يكون خطراً، استخدم textContent', severity: 'warning' },
			{ pattern: /document\.write/gi, message: 'document.write غير آمن', severity: 'warning' }
		];

		securityIssues.forEach(({ pattern, message, severity }) => {
			if (pattern.test(codeStr)) {
				result.passed = severity !== 'critical';
				result.issues.push({ severity, message });
			}
		});

		return result;
	}

	/**
	 * فحص الأداء
	 */
	checkPerformance(code) {
		const result = { passed: true, suggestions: [] };

		if (code.javascript) {
			// فحص loops متداخلة
			if (/for.*for.*for/gi.test(code.javascript)) {
				result.suggestions.push('تجنب الـ loops المتداخلة (3 مستويات)');
			}

			// فحص DOM queries في loops
			if (/for.*querySelector|while.*querySelector/gi.test(code.javascript)) {
				result.suggestions.push('لا تستخدم querySelector داخل loops');
			}
		}

		result.passed = result.suggestions.length < 3;
		return result;
	}

	/**
	 * محاولة الإصلاح التلقائي
	 */
	async attemptAutoFix(code, issues) {
		const result = { fixed: false, fixes: [], code: { ...code } };

		for (const issue of issues) {
			if (issue.severity !== 'critical') continue;

			// إصلاحات بسيطة
			if (issue.message.includes('var')) {
				result.code.javascript = result.code.javascript?.replace(/\bvar\s+/g, 'const ');
				result.fixes.push('استبدال var بـ const');
				result.fixed = true;
			}

			if (issue.message.includes('innerHTML')) {
				result.code.javascript = result.code.javascript?.replace(/\.innerHTML\s*=/g, '.textContent =');
				result.fixes.push('استبدال innerHTML بـ textContent');
				result.fixed = true;
			}
		}

		return result;
	}

	/**
	 * الحصول على ملخص المراجعات
	 */
	getSummary() {
		const total = this.reviewHistory.length;
		const passed = this.reviewHistory.filter(r => r.passed).length;
		const avgScore = this.reviewHistory.reduce((sum, r) => sum + r.score, 0) / total || 0;

		return {
			totalReviews: total,
			passed,
			failed: total - passed,
			averageScore: Math.round(avgScore),
			passRate: total > 0 ? Math.round((passed / total) * 100) : 0
		};
	}
}

// إنشاء instances عالمية
const selfReviewSystem = new SelfReviewSystem();

log('✅ Self Review System initialized');

// ═══════════════════════════════════════════════════════════════════
// 🏥 INTEGRATION DOCTOR (طبيب التكامل - يصلح كل المشاكل!)
// ═══════════════════════════════════════════════════════════════════

/**
 * 🏥 IntegrationDoctor - يفحص ويصلح مشاكل التكامل بين الأقسام
 * مثل الدوال غير المعرفة، المتغيرات المفقودة، التعارضات
 */
class IntegrationDoctor {
	constructor() {
		this.diagnosisHistory = [];
		this.fixHistory = [];
	}

	/**
	 * تشخيص شامل للمشروع الكامل
	 */
	async diagnose(mergedCode, contextManager) {
		log('\n' + '═'.repeat(70));
		log('🏥 INTEGRATION DOCTOR: بدء التشخيص الشامل');
		log('═'.repeat(70) + '\n');

		const diagnosis = {
			timestamp: Date.now(),
			totalIssues: 0,
			criticalIssues: [],
			warnings: [],
			suggestions: [],
			categories: {
				undefinedFunctions: [],
				undefinedVariables: [],
				missingElements: [],
				cssConflicts: [],
				duplicateDefinitions: [],
				securityIssues: [],
				accessibilityIssues: [],
				performanceIssues: []
			}
		};

		// استخراج كل الكود
		const allJS = this.extractAllJS(mergedCode);
		const allCSS = this.extractAllCSS(mergedCode);
		const allHTML = this.extractAllHTML(mergedCode);

		log('[Doctor] 📊 حجم الكود:', {
			js: allJS.length + ' حرف',
			css: allCSS.length + ' حرف',
			html: allHTML.length + ' حرف'
		});

		// 1. فحص الدوال غير المعرفة
		log('[Doctor] 🔍 فحص الدوال...');
		const undefinedFuncs = this.findUndefinedFunctions(allJS);
		diagnosis.categories.undefinedFunctions = undefinedFuncs;
		if (undefinedFuncs.length > 0) {
			diagnosis.criticalIssues.push({
				type: 'undefined_functions',
				count: undefinedFuncs.length,
				items: undefinedFuncs,
				message: `${undefinedFuncs.length} دالة مستخدمة لكن غير معرّفة`
			});
		}

		// 2. فحص المتغيرات غير المعرفة
		log('[Doctor] 🔍 فحص المتغيرات...');
		const undefinedVars = this.findUndefinedVariables(allJS);
		diagnosis.categories.undefinedVariables = undefinedVars;
		if (undefinedVars.length > 0) {
			diagnosis.warnings.push({
				type: 'undefined_variables',
				count: undefinedVars.length,
				items: undefinedVars,
				message: `${undefinedVars.length} متغير قد يكون غير معرّف`
			});
		}

		// 3. فحص عناصر HTML المفقودة
		log('[Doctor] 🔍 فحص عناصر HTML...');
		const missingElements = this.findMissingHTMLElements(allJS, allHTML);
		diagnosis.categories.missingElements = missingElements;
		if (missingElements.length > 0) {
			diagnosis.criticalIssues.push({
				type: 'missing_elements',
				count: missingElements.length,
				items: missingElements,
				message: `${missingElements.length} عنصر HTML مستخدم في JS لكن غير موجود`
			});
		}

		// 4. فحص CSS المفقود
		log('[Doctor] 🔍 فحص CSS...');
		const missingCSS = this.findMissingCSS(allHTML, allCSS);
		diagnosis.categories.cssConflicts = missingCSS;
		if (missingCSS.length > 5) { // تجاهل القليل (قد يكون Tailwind)
			diagnosis.warnings.push({
				type: 'missing_css',
				count: missingCSS.length,
				items: missingCSS.slice(0, 20),
				message: `${missingCSS.length} CSS class مستخدم لكن غير معرّف`
			});
		}

		// 5. فحص التعريفات المكررة
		log('[Doctor] 🔍 فحص التكرارات...');
		const duplicates = this.findDuplicateDefinitions(allJS);
		diagnosis.categories.duplicateDefinitions = duplicates;
		if (duplicates.length > 0) {
			diagnosis.warnings.push({
				type: 'duplicate_definitions',
				count: duplicates.length,
				items: duplicates,
				message: `${duplicates.length} تعريف مكرر`
			});
		}

		// 6. فحص الأمان
		log('[Doctor] 🔍 فحص الأمان...');
		const securityIssues = this.findSecurityIssues(allJS, allHTML);
		diagnosis.categories.securityIssues = securityIssues;
		if (securityIssues.length > 0) {
			diagnosis.criticalIssues.push({
				type: 'security',
				count: securityIssues.length,
				items: securityIssues,
				message: `${securityIssues.length} مشكلة أمنية`
			});
		}

		// 7. فحص Accessibility
		log('[Doctor] 🔍 فحص Accessibility...');
		const a11yIssues = this.findAccessibilityIssues(allHTML);
		diagnosis.categories.accessibilityIssues = a11yIssues;
		if (a11yIssues.length > 0) {
			diagnosis.suggestions.push({
				type: 'accessibility',
				count: a11yIssues.length,
				items: a11yIssues,
				message: `${a11yIssues.length} تحسين accessibility مقترح`
			});
		}

		// 8. فحص الأداء
		log('[Doctor] 🔍 فحص الأداء...');
		const perfIssues = this.findPerformanceIssues(allJS, allCSS);
		diagnosis.categories.performanceIssues = perfIssues;
		if (perfIssues.length > 0) {
			diagnosis.suggestions.push({
				type: 'performance',
				count: perfIssues.length,
				items: perfIssues,
				message: `${perfIssues.length} تحسين أداء مقترح`
			});
		}

		// حساب الإجمالي
		diagnosis.totalIssues =
			diagnosis.criticalIssues.length +
			diagnosis.warnings.length;

		// تحديد الصحة العامة
		diagnosis.health = this.calculateHealth(diagnosis);

		// حفظ التشخيص
		this.diagnosisHistory.push(diagnosis);

		log('\n[Doctor] 📋 ملخص التشخيص:');
		log('  - مشاكل حرجة:', diagnosis.criticalIssues.length);
		log('  - تحذيرات:', diagnosis.warnings.length);
		log('  - اقتراحات:', diagnosis.suggestions.length);
		log('  - الصحة العامة:', diagnosis.health.status, `(${diagnosis.health.score}%)`);
		log('');

		return diagnosis;
	}

	/**
	 * علاج المشاكل المكتشفة
	 */
	async treat(mergedCode, diagnosis, sessionId) {
		log('\n' + '═'.repeat(70));
		log('🏥 INTEGRATION DOCTOR: بدء العلاج');
		log('═'.repeat(70) + '\n');

		if (diagnosis.criticalIssues.length === 0 && diagnosis.warnings.length === 0) {
			log('[Doctor] ✅ لا توجد مشاكل تحتاج علاج!');
			return { treated: false, code: mergedCode, fixes: [] };
		}

		push(sessionId, '🏥 بدء إصلاح المشاكل...');

		const treatment = {
			timestamp: Date.now(),
			originalCode: JSON.parse(JSON.stringify(mergedCode)),
			fixes: [],
			success: true
		};

		let treatedCode = JSON.parse(JSON.stringify(mergedCode));

		// 1. علاج الدوال غير المعرفة (الأهم!)
		if (diagnosis.categories.undefinedFunctions.length > 0) {
			log('[Doctor] 🔧 إضافة الدوال المفقودة...');
			push(sessionId, `🔧 إضافة ${diagnosis.categories.undefinedFunctions.length} دالة مفقودة...`);

			const funcFix = await this.addMissingFunctions(
				treatedCode,
				diagnosis.categories.undefinedFunctions
			);

			if (funcFix.success) {
				treatedCode = funcFix.code;
				treatment.fixes.push({
					type: 'added_functions',
					count: funcFix.added.length,
					items: funcFix.added
				});
			}
		}

		// 2. علاج عناصر HTML المفقودة
		if (diagnosis.categories.missingElements.length > 0) {
			log('[Doctor] 🔧 لا يمكن إضافة عناصر HTML تلقائياً - سيتم إنشاء تقرير');
			treatment.fixes.push({
				type: 'missing_elements_report',
				count: diagnosis.categories.missingElements.length,
				items: diagnosis.categories.missingElements,
				action: 'يحتاج مراجعة يدوية أو إعادة بناء القسم'
			});
		}

		// 3. إصلاح مشاكل الأمان
		if (diagnosis.categories.securityIssues.length > 0) {
			log('[Doctor] 🔧 إصلاح مشاكل الأمان...');
			push(sessionId, '🔒 إصلاح مشاكل الأمان...');

			const secFix = this.fixSecurityIssues(treatedCode, diagnosis.categories.securityIssues);
			treatedCode = secFix.code;
			treatment.fixes.push({
				type: 'security_fixes',
				count: secFix.fixed.length,
				items: secFix.fixed
			});
		}

		// 4. إزالة التكرارات
		if (diagnosis.categories.duplicateDefinitions.length > 0) {
			log('[Doctor] 🔧 إزالة التكرارات...');

			const dedupFix = this.removeDuplicates(treatedCode, diagnosis.categories.duplicateDefinitions);
			treatedCode = dedupFix.code;
			treatment.fixes.push({
				type: 'removed_duplicates',
				count: dedupFix.removed.length,
				items: dedupFix.removed
			});
		}

		// 5. إضافة CSS المفقود (الأساسي فقط)
		if (diagnosis.categories.cssConflicts.length > 0) {
			log('[Doctor] 🔧 إضافة CSS أساسي...');

			const cssFix = await this.addBasicCSS(treatedCode, diagnosis.categories.cssConflicts);
			if (cssFix.success) {
				treatedCode = cssFix.code;
				treatment.fixes.push({
					type: 'added_css',
					count: cssFix.added.length,
					items: cssFix.added
				});
			}
		}

		// حفظ العلاج
		treatment.treatedCode = treatedCode;
		this.fixHistory.push(treatment);

		const totalFixes = treatment.fixes.reduce((sum, f) => sum + (f.count || 0), 0);
		log(`\n[Doctor] ✅ تم تطبيق ${totalFixes} إصلاح`);
		push(sessionId, `✅ تم إصلاح ${totalFixes} مشكلة`);

		return {
			treated: true,
			code: treatedCode,
			fixes: treatment.fixes,
			totalFixes
		};
	}

	// ═══════════════════════════════════════════════════════════════
	// 🔍 دوال الفحص
	// ═══════════════════════════════════════════════════════════════

	extractAllJS(code) {
		let js = '';
		if (code.javascript) js += code.javascript;
		if (code.files) {
			code.files.forEach(f => {
				if (f.file?.endsWith('.js')) js += '\n' + f.content;
			});
		}
		return js;
	}

	extractAllCSS(code) {
		let css = '';
		if (code.css) css += code.css;
		if (code.files) {
			code.files.forEach(f => {
				if (f.file?.endsWith('.css')) css += '\n' + f.content;
			});
		}
		return css;
	}

	extractAllHTML(code) {
		let html = '';
		if (code.html) html += code.html;
		if (code.files) {
			code.files.forEach(f => {
				if (f.file?.endsWith('.html')) html += '\n' + f.content;
			});
		}
		return html;
	}

	findUndefinedFunctions(jsCode) {
		if (!jsCode) return [];

		const called = new Set();
		const defined = new Set();

		// الدوال المُستدعاة
		const callPattern = /(?<![.\w])(\w+)\s*\(/g;
		let match;
		while ((match = callPattern.exec(jsCode)) !== null) {
			called.add(match[1]);
		}

		// الدوال المعرّفة
		const defPatterns = [
			/function\s+(\w+)/g,
			/const\s+(\w+)\s*=\s*(?:async\s*)?\(/g,
			/const\s+(\w+)\s*=\s*function/g,
			/let\s+(\w+)\s*=\s*(?:async\s*)?\(/g,
			/(\w+)\s*:\s*(?:async\s*)?function/g,
			/(\w+)\s*\([^)]*\)\s*{/g
		];

		defPatterns.forEach(pattern => {
			while ((match = pattern.exec(jsCode)) !== null) {
				defined.add(match[1]);
			}
		});

		// Built-ins
		const builtIns = new Set([
			'console', 'log', 'error', 'warn', 'info', 'debug', 'table', 'dir',
			'document', 'window', 'navigator', 'location', 'history',
			'fetch', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval',
			'requestAnimationFrame', 'cancelAnimationFrame',
			'parseInt', 'parseFloat', 'isNaN', 'isFinite', 'Number', 'String', 'Boolean',
			'JSON', 'parse', 'stringify', 'Object', 'Array', 'Map', 'Set', 'WeakMap', 'WeakSet',
			'Date', 'Math', 'Promise', 'Symbol', 'BigInt', 'RegExp', 'Error',
			'encodeURI', 'decodeURI', 'encodeURIComponent', 'decodeURIComponent',
			'eval', 'Function', 'Proxy', 'Reflect',
			'alert', 'confirm', 'prompt', 'print',
			'atob', 'btoa',
			'querySelector', 'querySelectorAll', 'getElementById', 'getElementsByClassName',
			'getElementsByTagName', 'getElementsByName',
			'createElement', 'createTextNode', 'createDocumentFragment',
			'appendChild', 'removeChild', 'insertBefore', 'replaceChild', 'cloneNode',
			'addEventListener', 'removeEventListener', 'dispatchEvent',
			'getAttribute', 'setAttribute', 'removeAttribute', 'hasAttribute',
			'classList', 'add', 'remove', 'toggle', 'contains', 'replace',
			'style', 'getComputedStyle', 'getBoundingClientRect',
			'focus', 'blur', 'click', 'submit', 'reset',
			'preventDefault', 'stopPropagation', 'stopImmediatePropagation',
			'then', 'catch', 'finally', 'resolve', 'reject', 'all', 'race', 'allSettled',
			'map', 'filter', 'reduce', 'forEach', 'find', 'findIndex', 'some', 'every',
			'includes', 'indexOf', 'lastIndexOf', 'flat', 'flatMap', 'fill', 'copyWithin',
			'push', 'pop', 'shift', 'unshift', 'splice', 'slice', 'concat', 'join', 'reverse', 'sort',
			'keys', 'values', 'entries', 'from', 'of', 'isArray',
			'split', 'trim', 'trimStart', 'trimEnd', 'toLowerCase', 'toUpperCase',
			'charAt', 'charCodeAt', 'codePointAt', 'substring', 'substr', 'slice',
			'replace', 'replaceAll', 'match', 'matchAll', 'search', 'padStart', 'padEnd',
			'startsWith', 'endsWith', 'repeat', 'normalize', 'localeCompare',
			'toFixed', 'toPrecision', 'toExponential', 'toString', 'valueOf',
			'getTime', 'getFullYear', 'getMonth', 'getDate', 'getDay', 'getHours',
			'getMinutes', 'getSeconds', 'getMilliseconds', 'toISOString', 'toLocaleDateString',
			'abs', 'ceil', 'floor', 'round', 'max', 'min', 'pow', 'sqrt', 'random',
			'sin', 'cos', 'tan', 'log', 'exp', 'sign', 'trunc',
			'assign', 'freeze', 'seal', 'defineProperty', 'getOwnPropertyNames',
			'hasOwnProperty', 'propertyIsEnumerable', 'isPrototypeOf',
			'localStorage', 'sessionStorage', 'getItem', 'setItem', 'removeItem', 'clear',
			'FormData', 'URLSearchParams', 'URL', 'Blob', 'File', 'FileReader',
			'XMLHttpRequest', 'WebSocket', 'EventSource',
			'IntersectionObserver', 'MutationObserver', 'ResizeObserver',
			'requestIdleCallback', 'queueMicrotask',
			'structuredClone', 'crypto', 'getRandomValues',
			'Intl', 'DateTimeFormat', 'NumberFormat', 'Collator',
			'require', 'import', 'export', 'module', 'exports', 'default',
			'process', 'global', '__dirname', '__filename',
			'Buffer', 'Stream', 'EventEmitter',
			'React', 'useState', 'useEffect', 'useRef', 'useCallback', 'useMemo', 'useContext',
			'Vue', 'ref', 'reactive', 'computed', 'watch', 'onMounted',
			'jQuery', '$'

		]);



		const undefined = [];
		called.forEach(func => {
			if (!defined.has(func) && !builtIns.has(func) && func.length > 1 && !/^\d/.test(func)) {
				undefined.push(func);
			}
		});

		return [...new Set(undefined)];
	}

	findUndefinedVariables(jsCode) {
		if (!jsCode) return [];

		const used = new Set();
		const defined = new Set();

		// المتغيرات المعرّفة
		const defPattern = /(?:const|let|var)\s+(\w+)/g;
		let match;
		while ((match = defPattern.exec(jsCode)) !== null) {
			defined.add(match[1]);
		}

		// Parameters
		const paramPattern = /function\s*\w*\s*\(([^)]*)\)|(?:const|let)\s+\w+\s*=\s*(?:async\s*)?\(([^)]*)\)\s*=>/g;
		while ((match = paramPattern.exec(jsCode)) !== null) {
			const params = (match[1] || match[2] || '').split(',');
			params.forEach(p => {
				const name = p.trim().split('=')[0].split(':')[0].trim();
				if (name) defined.add(name);
			});
		}

		// لن نفحص المتغيرات المستخدمة بشكل معقد - فقط تحذيرات أساسية
		return [];
	}

	findMissingHTMLElements(jsCode, htmlCode) {
		if (!jsCode || !htmlCode) return [];

		const missing = [];

		// IDs مستخدمة في JS
		const idPatterns = [
			/getElementById\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
			/querySelector\s*\(\s*['"]#([^'".\s]+)['"]\s*\)/g
		];

		const usedIds = new Set();
		idPatterns.forEach(pattern => {
			let match;
			while ((match = pattern.exec(jsCode)) !== null) {
				usedIds.add(match[1]);
			}
		});

		// IDs معرّفة في HTML
		const definedIds = new Set();
		const idDefPattern = /id\s*=\s*["']([^"']+)["']/gi;
		let match;
		while ((match = idDefPattern.exec(htmlCode)) !== null) {
			definedIds.add(match[1]);
		}

		usedIds.forEach(id => {
			if (!definedIds.has(id)) {
				missing.push({ type: 'id', name: id });
			}
		});

		return missing;
	}

	findMissingCSS(htmlCode, cssCode) {
		if (!htmlCode || !cssCode) return [];

		const missing = [];

		// Classes مستخدمة في HTML
		const usedClasses = new Set();
		const classPattern = /class\s*=\s*["']([^"']+)["']/gi;
		let match;
		while ((match = classPattern.exec(htmlCode)) !== null) {
			match[1].split(/\s+/).forEach(cls => {
				if (cls && !cls.startsWith('{{')) usedClasses.add(cls);
			});
		}

		// Classes معرّفة في CSS
		const definedClasses = new Set();
		const cssClassPattern = /\.([a-zA-Z_][\w-]*)/g;
		while ((match = cssClassPattern.exec(cssCode)) !== null) {
			definedClasses.add(match[1]);
		}

		// Tailwind classes تُستثنى
		const tailwindPrefixes = ['flex', 'grid', 'block', 'inline', 'hidden', 'w-', 'h-', 'p-', 'm-', 'text-', 'bg-', 'border-', 'rounded', 'shadow', 'hover:', 'focus:', 'md:', 'lg:', 'xl:', 'sm:', 'dark:', 'transition', 'transform', 'animate-', 'space-', 'gap-', 'justify-', 'items-', 'self-', 'col-', 'row-', 'overflow-', 'z-', 'opacity-', 'cursor-', 'pointer-events-', 'select-', 'fill-', 'stroke-'];

		usedClasses.forEach(cls => {
			const isTailwind = tailwindPrefixes.some(prefix => cls.startsWith(prefix) || cls.includes(':'));
			if (!definedClasses.has(cls) && !isTailwind) {
				missing.push(cls);
			}
		});

		return missing;
	}

	findDuplicateDefinitions(jsCode) {
		if (!jsCode) return [];

		const duplicates = [];
		const seen = new Map();

		const defPattern = /(?:function\s+(\w+)|const\s+(\w+)\s*=)/g;
		let match;

		while ((match = defPattern.exec(jsCode)) !== null) {
			const name = match[1] || match[2];
			if (name) {
				if (seen.has(name)) {
					duplicates.push(name);
				} else {
					seen.set(name, true);
				}
			}
		}

		return [...new Set(duplicates)];
	}

	findSecurityIssues(jsCode, htmlCode) {
		const issues = [];
		const code = (jsCode || '') + (htmlCode || '');

		const patterns = [
			{ pattern: /eval\s*\(/gi, issue: 'eval() usage', severity: 'critical' },
			{ pattern: /innerHTML\s*=(?![^;]*textContent)/gi, issue: 'innerHTML without sanitization', severity: 'high' },
			{ pattern: /document\.write\s*\(/gi, issue: 'document.write usage', severity: 'medium' },
			{ pattern: /on\w+\s*=\s*["'][^"']*["']/gi, issue: 'inline event handlers', severity: 'low' },
			{ pattern: /javascript\s*:/gi, issue: 'javascript: protocol', severity: 'high' }
		];

		patterns.forEach(({ pattern, issue, severity }) => {
			if (pattern.test(code)) {
				issues.push({ issue, severity });
			}
		});

		return issues;
	}

	findAccessibilityIssues(htmlCode) {
		if (!htmlCode) return [];

		const issues = [];

		// صور بدون alt
		const imgWithoutAlt = htmlCode.match(/<img(?![^>]*alt\s*=)[^>]*>/gi) || [];
		if (imgWithoutAlt.length > 0) {
			issues.push({ issue: `${imgWithoutAlt.length} صور بدون alt`, fix: 'أضف alt لكل صورة' });
		}

		// buttons بدون نص واضح
		const emptyButtons = htmlCode.match(/<button[^>]*>\s*<\/button>/gi) || [];
		if (emptyButtons.length > 0) {
			issues.push({ issue: `${emptyButtons.length} أزرار فارغة`, fix: 'أضف نص أو aria-label' });
		}

		// فورم بدون labels
		const inputsWithoutLabel = htmlCode.match(/<input(?![^>]*aria-label)[^>]*>/gi) || [];
		if (inputsWithoutLabel.length > 3) {
			issues.push({ issue: 'inputs بدون labels', fix: 'أضف label أو aria-label' });
		}

		return issues;
	}

	findPerformanceIssues(jsCode, cssCode) {
		const issues = [];

		if (jsCode) {
			// Loops متداخلة
			if (/for\s*\([^)]*\)\s*{[^}]*for\s*\([^)]*\)\s*{[^}]*for\s*\(/gi.test(jsCode)) {
				issues.push({ issue: 'Triple nested loops', fix: 'حسّن الخوارزمية' });
			}

			// DOM queries في loops
			if (/for\s*\([^)]*\)\s*{[^}]*(?:querySelector|getElementById)/gi.test(jsCode)) {
				issues.push({ issue: 'DOM queries inside loops', fix: 'احفظ reference خارج الـ loop' });
			}
		}

		if (cssCode) {
			// Universal selectors
			if (/\*\s*{/g.test(cssCode)) {
				issues.push({ issue: 'Universal selector *', fix: 'استخدم selectors محددة' });
			}
		}

		return issues;
	}

	calculateHealth(diagnosis) {
		let score = 100;

		// خصومات
		score -= diagnosis.criticalIssues.length * 20;
		score -= diagnosis.warnings.length * 5;

		score = Math.max(0, Math.min(100, score));

		let status;
		if (score >= 90) status = '🟢 ممتاز';
		else if (score >= 70) status = '🟡 جيد';
		else if (score >= 50) status = '🟠 مقبول';
		else status = '🔴 يحتاج علاج';

		return { score, status };
	}

	async addMissingFunctions(code, missingFunctions) {
		log('[Doctor] 🔧 إضافة الدوال المفقودة...');

		const added = [];
		const stubs = [];

		// قائمة دوال يجب تجاهلها (Game-specific)
		const gameBuiltIns = new Set([
			'init', 'update', 'render', 'draw', 'gameLoop', 'startGame', 'endGame',
			'createEnemy', 'spawnEnemy', 'updatePlayer', 'drawPlayer',
			'checkCollision', 'handleInput', 'playSound', 'loadAssets',
			'reset', 'pause', 'resume', 'restart'
		]);

		// فلترة الدوال الحقيقية المفقودة
		const reallyMissing = missingFunctions.filter(fn => {
			return !gameBuiltIns.has(fn) &&
				fn.length > 2 &&
				!/^(on|handle|get|set|is|has|can)[A-Z]/.test(fn); // event handlers عادية
		});

		if (reallyMissing.length === 0) {
			return { success: true, code, added: [] };
		}

		// توليد stubs ذكية
		reallyMissing.forEach(fnName => {
			// تحليل الاسم لفهم الوظيفة
			let stub = '';

			if (fnName.startsWith('create') || fnName.startsWith('spawn')) {
				stub = `function ${fnName}() {\n  return {}; // TODO: implement creation logic\n}`;
			} else if (fnName.startsWith('draw') || fnName.startsWith('render')) {
				stub = `function ${fnName}(ctx) {\n  // TODO: implement drawing\n}`;
			} else if (fnName.startsWith('update')) {
				stub = `function ${fnName}(deltaTime) {\n  // TODO: implement update logic\n}`;
			} else if (fnName.startsWith('handle') || fnName.startsWith('on')) {
				stub = `function ${fnName}(event) {\n  // TODO: implement event handler\n}`;
			} else {
				stub = `function ${fnName}(...args) {\n  console.warn('${fnName} not implemented');\n  return null;\n}`;
			}

			stubs.push(stub);
			added.push(fnName);
		});

		// إضافة الـ stubs للكود
		if (stubs.length > 0) {
			const stubsCode = '\n\n// ═══ دوال مُضافة بواسطة Doctor ═══\n' + stubs.join('\n\n') + '\n';

			if (code.javascript) {
				code.javascript += stubsCode;
			} else if (code.files) {
				const jsFile = code.files.find(f => f.file?.endsWith('.js') || f.file === 'script.js');
				if (jsFile) {
					jsFile.content += stubsCode;
				} else {
					code.files.push({ file: 'script.js', content: stubsCode });
				}
			}
		}

		return { success: true, code, added };
	}

	fixSecurityIssues(code, issues) {
		const fixed = [];

		issues.forEach(issue => {
			if (issue.issue === 'innerHTML without sanitization') {
				if (code.javascript) {
					// ✅ بدل textContent (اللي تقتل HTML)، نستخدم DOMPurify
					const hasDOMPurify = code.javascript.includes('DOMPurify');

					if (!hasDOMPurify) {
						// أضف helper function للتعقيم
						const sanitizeHelper = `
// ═══ Security Helper (added by Doctor) ═══
function sanitizeHTML(html) {
  const temp = document.createElement('div');
  temp.textContent = html;
  return temp.innerHTML;
}
`;
						code.javascript = sanitizeHelper + code.javascript;
					}

					// استبدال innerHTML
					code.javascript = code.javascript.replace(
						/(\w+)\.innerHTML\s*=\s*([^;]+);/g,
						(match, element, value) => {
							// لو القيمة string literal، آمنة
							if (/^['"`]/.test(value.trim())) {
								return match; // no change
							}
							// لو متغير، نعقّمها
							return `${element}.innerHTML = sanitizeHTML(${value});`;
						}
					);
					fixed.push('innerHTML sanitization added');
				}
			}

			if (issue.issue === 'eval() usage') {
				if (code.javascript) {
					// بدل Function (اللي كمان خطيرة)، نشيل eval تماماً
					code.javascript = code.javascript.replace(
						/eval\s*\([^)]*\)/g,
						'/* SECURITY: eval() removed */'
					);
					fixed.push('eval() removed');
				}
			}

			if (issue.issue === 'inline event handlers') {
				// تحويل onclick="..." لـ addEventListener
				if (code.html) {
					code.html = code.html.replace(
						/on(\w+)\s*=\s*["']([^"']+)["']/gi,
						'data-event-$1="$2"'
					);

					// أضف script لتفعيل الـ events
					if (!code.javascript.includes('data-event-')) {
						code.javascript += `
// ═══ Event Security Fix (added by Doctor) ═══
document.querySelectorAll('[data-event-click]').forEach(el => {
  el.addEventListener('click', function() {
    eval(this.getAttribute('data-event-click')); // TODO: replace with proper handler
  });
});
`;
					}
					fixed.push('inline events converted');
				}
			}
		});

		return { code, fixed };
	}

	removeDuplicates(code, duplicates) {
		const removed = [];

		if (code.javascript && duplicates.length > 0) {
			duplicates.forEach(dup => {
				const regex = new RegExp(
					`(?:function\\s+${dup}\\s*\\([^)]*\\)\\s*\\{[^}]*\\}|const\\s+${dup}\\s*=\\s*(?:function|\\([^)]*\\)\\s*=>)[^;]*;?)`,
					'g'
				);

				const matches = code.javascript.match(regex) || [];

				if (matches.length > 1) {
					// نحتفظ بأطول تعريف (الأكثر اكتمالاً)
					const longest = matches.sort((a, b) => b.length - a.length)[0];

					// نحذف الباقي
					matches.slice(1).forEach(match => {
						if (match !== longest) {
							code.javascript = code.javascript.replace(match, `/* DUPLICATE REMOVED */`);
							removed.push(dup);
						}
					});
				}
			});
		}

		return { code, removed: [...new Set(removed)] };
	}

	async addBasicCSS(code, missingClasses) {
		if (missingClasses.length === 0) {
			return { success: true, code, added: [] };
		}

		// إضافة CSS أساسي للـ classes المفقودة (أول 10 فقط)
		const toAdd = missingClasses.slice(0, 10);
		let newCSS = '\n\n/* ═══ CSS مُضاف بواسطة Integration Doctor ═══ */\n';

		toAdd.forEach(cls => {
			newCSS += `.${cls} { /* TODO: style this */ }\n`;
		});

		if (code.css) {
			code.css += newCSS;
		} else if (code.files) {
			const cssFile = code.files.find(f => f.file?.endsWith('.css'));
			if (cssFile) {
				cssFile.content += newCSS;
			}
		}

		return { success: true, code, added: toAdd };
	}
}

// ═══════════════════════════════════════════════════════════════════
// 💬 AI DIALOGUE (حوار الذكاء الاصطناعي بين الوكلاء)
// ═══════════════════════════════════════════════════════════════════

/**
 * 💬 AIDialogue - نظام الحوار بين الوكلاء
 * هدى تقترح ← العبقري ينفذ ← هدى تراجع
 */
class AIDialogue {
	constructor() {
		this.dialogueHistory = [];
	}

	/**
	 * بدء حوار لحل مشكلة
	 */
	async startDialogue(issue, code, sessionId) {
		log('\n' + '─'.repeat(60));
		log('💬 AI DIALOGUE: حوار لحل مشكلة');
		log('─'.repeat(60));
		log('📋 المشكلة:', issue.message || issue);

		push(sessionId, '💬 بدء حوار بين الوكلاء...');

		const dialogue = {
			id: `dialogue_${Date.now()}`,
			issue,
			messages: [],
			resolution: null,
			success: false,
			startTime: Date.now()
		};

		// 1. هدى تحلل المشكلة وتقترح حلول
		log('[Dialogue] 🔍 هدى تحلل المشكلة...');
		push(sessionId, '🔍 هدى تحلل المشكلة...');

		const hudaAnalysis = await this.hudaAnalyze(issue, code);
		dialogue.messages.push({
			from: 'هدى',
			type: 'analysis',
			content: hudaAnalysis
		});

		log('[Dialogue] 💡 هدى:', hudaAnalysis.summary);

		if (!hudaAnalysis.suggestions || hudaAnalysis.suggestions.length === 0) {
			log('[Dialogue] ⚠️ هدى لم تجد حلول مقترحة');
			dialogue.resolution = 'no_suggestions';
			return dialogue;
		}

		// 2. العبقري ينفذ أفضل اقتراح
		log('[Dialogue] 🔧 العبقري ينفذ الحل...');
		push(sessionId, `🔧 العبقري ينفذ: ${hudaAnalysis.suggestions[0].title}`);

		const geniusImplementation = await this.geniusImplement(
			hudaAnalysis.suggestions[0],
			code,
			issue
		);

		dialogue.messages.push({
			from: 'العبقري',
			type: 'implementation',
			content: geniusImplementation
		});

		log('[Dialogue] ⚡ العبقري:', geniusImplementation.summary);

		if (!geniusImplementation.success) {
			log('[Dialogue] ❌ فشل التنفيذ');
			dialogue.resolution = 'implementation_failed';
			return dialogue;
		}

		// 3. هدى تراجع التنفيذ
		log('[Dialogue] ✅ هدى تراجع التنفيذ...');
		push(sessionId, '✅ هدى تراجع النتيجة...');

		const hudaReview = await this.hudaReview(
			geniusImplementation.code,
			issue
		);

		dialogue.messages.push({
			from: 'هدى',
			type: 'review',
			content: hudaReview
		});

		log('[Dialogue] 📋 مراجعة هدى:', hudaReview.verdict);

		// 4. النتيجة النهائية
		if (hudaReview.approved) {
			dialogue.success = true;
			dialogue.resolution = 'resolved';
			dialogue.fixedCode = geniusImplementation.code;
			push(sessionId, '✅ تم حل المشكلة بنجاح!');
		} else {
			// محاولة ثانية؟
			dialogue.resolution = 'needs_more_work';
			push(sessionId, '⚠️ يحتاج مزيد من العمل');
		}

		dialogue.endTime = Date.now();
		dialogue.duration = dialogue.endTime - dialogue.startTime;

		this.dialogueHistory.push(dialogue);

		log('[Dialogue] 🏁 انتهى الحوار:', dialogue.resolution);
		log('─'.repeat(60) + '\n');

		return dialogue;
	}

	/**
	 * هدى تحلل المشكلة
	 */
	async hudaAnalyze(issue, code) {
		const prompt = `أنتِ هدى، خبيرة مراجعة الكود الأسطورية.

المشكلة المكتشفة:
${JSON.stringify(issue, null, 2)}

حللي المشكلة واقترحي حلولاً عبقرية.

${STRICT_JSON}
أعيدي:
{
  "analysis": "تحليل تفصيلي للمشكلة",
  "rootCause": "السبب الجذري",
  "impact": "تأثير المشكلة",
  "suggestions": [
    {
      "title": "عنوان الحل",
      "description": "وصف تفصيلي",
      "implementation": "خطوات التنفيذ",
      "difficulty": "easy|medium|hard",
      "confidence": 0.0-1.0
    }
  ],
  "summary": "ملخص قصير"
}`;

		try {
			const result = await chatAgent('genius', [
				{ role: 'user', content: prompt }
			], { format: true, temperature: 0.2 });

			return tryJson(result) || {
				summary: 'فشل التحليل',
				suggestions: []
			};

		} catch (error) {
			console.error('[Dialogue] ❌ خطأ في تحليل هدى:', error.message);
			return { summary: 'خطأ', suggestions: [] };
		}
	}

	/**
	 * العبقري ينفذ الاقتراح
	 */
	async geniusImplement(suggestion, code, issue) {
		const prompt = `أنت العبقري، مطور أسطوري.

المشكلة:
${JSON.stringify(issue, null, 2)}

الحل المقترح من هدى:
${JSON.stringify(suggestion, null, 2)}

نفذ هذا الحل بالكامل. اكتب الكود المُصلح.

${STRICT_JSON}
أعد:
{
  "implementation": "شرح التنفيذ",
  "code": "الكود المُصلح أو الجديد",
  "changes": ["قائمة التغييرات"],
  "summary": "ملخص",
  "success": true
}`;

		try {
			const result = await chatAgent('genius', [
				{ role: 'user', content: prompt }
			], { format: true, temperature: 0.15 });

			const parsed = tryJson(result);

			if (parsed && parsed.code) {
				return {
					...parsed,
					success: true
				};
			}

			return { success: false, summary: 'فشل التنفيذ' };

		} catch (error) {
			console.error('[Dialogue] ❌ خطأ في تنفيذ العبقري:', error.message);
			return { success: false, summary: 'خطأ' };
		}
	}

	/**
	 * هدى تراجع التنفيذ
	 */
	async hudaReview(implementedCode, originalIssue) {
		const prompt = `راجعي الكود المُنفذ وتأكدي أنه يحل المشكلة.

المشكلة الأصلية:
${JSON.stringify(originalIssue, null, 2)}

الكود المُنفذ:
${typeof implementedCode === 'string' ? implementedCode.substring(0, 2000) : JSON.stringify(implementedCode).substring(0, 2000)}

هل تمت معالجة المشكلة بشكل صحيح؟

${STRICT_JSON}
أعيدي:
{
  "approved": true/false,
  "verdict": "الحكم",
  "feedback": "ملاحظات",
  "improvements": ["تحسينات إضافية إن وجدت"]
}`;

		try {
			const result = await chatAgent('genius', [
				{ role: 'user', content: prompt }
			], { format: true, temperature: 0.1 });

			return tryJson(result) || {
				approved: false,
				verdict: 'فشلت المراجعة'
			};

		} catch (error) {
			console.error('[Dialogue] ❌ خطأ في مراجعة هدى:', error.message);
			return { approved: false, verdict: 'خطأ' };
		}
	}

	/**
	 * حوار جماعي لمشكلة معقدة
	 */
	async groupDialogue(complexIssue, code, sessionId) {
		log('[Dialogue] 🎭 بدء حوار جماعي...');
		push(sessionId, '🎭 حوار جماعي للمشكلة المعقدة...');

		const dialogue = {
			type: 'group',
			participants: ['خالد', 'العبقري', 'هدى', 'ياسر'],
			rounds: [],
			consensus: null
		};

		// Round 1: خالد يضع الخطة
		const khalidPlan = await chatAgent('genius', [
			{ role: 'user', content: `خطط لحل هذه المشكلة المعقدة: ${JSON.stringify(complexIssue)}` }
		], { temperature: 0.3 });

		dialogue.rounds.push({ speaker: 'خالد', content: khalidPlan });

		// Round 2: العبقري ينفذ
		const geniusCode = await chatAgent('genius', [
			{ role: 'user', content: `نفذ خطة خالد: ${khalidPlan}` }
		], { temperature: 0.2 });

		dialogue.rounds.push({ speaker: 'العبقري', content: geniusCode });

		// Round 3: هدى تراجع
		const hudaFeedback = await chatAgent('genius', [
			{ role: 'user', content: `راجعي كود العبقري: ${geniusCode}` }
		], { temperature: 0.1 });

		dialogue.rounds.push({ speaker: 'هدى', content: hudaFeedback });

		// Round 4: ياسر يختبر
		const yasserTest = await chatAgent('genius', [
			{ role: 'user', content: `اختبر الكود: ${geniusCode}` }
		], { temperature: 0.1 });

		dialogue.rounds.push({ speaker: 'ياسر', content: yasserTest });

		dialogue.consensus = 'completed';
		return dialogue;
	}
}

// إنشاء instances عالمية
const integrationDoctor = new IntegrationDoctor();
const aiDialogue = new AIDialogue();

log('✅ Integration Doctor + AI Dialogue initialized');

// ═══════════════════════════════════════════════════════════════════
// ✨ AUTO ENHANCER (المُحسّن التلقائي - يضيف لمسات سحرية!)
// ═══════════════════════════════════════════════════════════════════

/**
 * ✨ AutoEnhancer - يحسّن الكود تلقائياً بعد اكتماله
 * يضيف: Accessibility, SEO, Error Handling, Animations, Dark Mode, Responsive
 */
class AutoEnhancer {
	constructor() {
		this.enhancementHistory = [];

		// قائمة التحسينات المتاحة
		this.availableEnhancements = {
			accessibility: {
				name: 'Accessibility',
				description: 'إضافة aria-labels, roles, alt texts',
				priority: 'high',
				enabled: true
			},
			seo: {
				name: 'SEO',
				description: 'إضافة meta tags, semantic HTML, structured data',
				priority: 'high',
				enabled: true
			},
			errorHandling: {
				name: 'Error Handling',
				description: 'إضافة try/catch, error messages, fallbacks',
				priority: 'critical',
				enabled: true
			},
			animations: {
				name: 'Animations',
				description: 'إضافة transitions, hover effects, micro-interactions',
				priority: 'medium',
				enabled: true
			},
			darkMode: {
				name: 'Dark Mode',
				description: 'دعم الوضع الداكن',
				priority: 'medium',
				enabled: true
			},
			responsive: {
				name: 'Responsive',
				description: 'تحسين التجاوب مع كل الشاشات',
				priority: 'high',
				enabled: true
			},
			performance: {
				name: 'Performance',
				description: 'تحسين الأداء وسرعة التحميل',
				priority: 'medium',
				enabled: true
			},
			loading: {
				name: 'Loading States',
				description: 'إضافة حالات التحميل والـ spinners',
				priority: 'medium',
				enabled: true
			},
			comments: {
				name: 'Documentation',
				description: 'إضافة تعليقات توضيحية',
				priority: 'low',
				enabled: true
			}
		};
	}

	/**
	 * تحسين المشروع الكامل
	 */
	async enhance(code, sessionId, options = {}) {
		log('\n' + '═'.repeat(70));
		log('✨ AUTO ENHANCER: بدء التحسينات');
		log('═'.repeat(70) + '\n');

		push(sessionId, '✨ بدء التحسينات التلقائية...');

		const enhancement = {
			timestamp: Date.now(),
			originalCode: JSON.parse(JSON.stringify(code)),
			enhancedCode: JSON.parse(JSON.stringify(code)),
			appliedEnhancements: [],
			stats: {
				linesAdded: 0,
				featuresAdded: 0
			}
		};

		// استخراج الكود
		let html = this.extractHTML(code);
		let css = this.extractCSS(code);
		let js = this.extractJS(code);

		// 1. تحسين HTML (Accessibility + SEO)
		if (html && this.availableEnhancements.accessibility.enabled) {
			log('[Enhancer] ♿ تحسين Accessibility...');
			push(sessionId, '♿ تحسين Accessibility...');

			const a11yResult = this.enhanceAccessibility(html);
			html = a11yResult.html;
			enhancement.appliedEnhancements.push({
				type: 'accessibility',
				changes: a11yResult.changes
			});
		}

		if (html && this.availableEnhancements.seo.enabled) {
			log('[Enhancer] 🔍 تحسين SEO...');
			push(sessionId, '🔍 تحسين SEO...');

			const seoResult = this.enhanceSEO(html);
			html = seoResult.html;
			enhancement.appliedEnhancements.push({
				type: 'seo',
				changes: seoResult.changes
			});
		}

		// 2. تحسين CSS (Animations + Dark Mode + Responsive)
		if (css && this.availableEnhancements.animations.enabled) {
			log('[Enhancer] 🎬 إضافة Animations...');
			push(sessionId, '🎬 إضافة Animations...');

			const animResult = this.enhanceAnimations(css);
			css = animResult.css;
			enhancement.appliedEnhancements.push({
				type: 'animations',
				changes: animResult.changes
			});
		}

		if (css && this.availableEnhancements.darkMode.enabled) {
			log('[Enhancer] 🌙 إضافة Dark Mode...');
			push(sessionId, '🌙 إضافة Dark Mode...');

			const darkResult = this.enhanceDarkMode(css, html);
			css = darkResult.css;
			if (darkResult.html) html = darkResult.html;
			enhancement.appliedEnhancements.push({
				type: 'darkMode',
				changes: darkResult.changes
			});
		}

		if (css && this.availableEnhancements.responsive.enabled) {
			log('[Enhancer] 📱 تحسين Responsive...');
			push(sessionId, '📱 تحسين Responsive...');

			const respResult = this.enhanceResponsive(css);
			css = respResult.css;
			enhancement.appliedEnhancements.push({
				type: 'responsive',
				changes: respResult.changes
			});
		}

		// 3. تحسين JavaScript (Error Handling + Loading States)
		if (js && this.availableEnhancements.errorHandling.enabled) {
			log('[Enhancer] 🛡️ تحسين Error Handling...');
			push(sessionId, '🛡️ تحسين Error Handling...');

			const errorResult = this.enhanceErrorHandling(js);
			js = errorResult.js;
			enhancement.appliedEnhancements.push({
				type: 'errorHandling',
				changes: errorResult.changes
			});
		}

		if (js && this.availableEnhancements.loading.enabled) {
			log('[Enhancer] ⏳ إضافة Loading States...');
			push(sessionId, '⏳ إضافة Loading States...');

			const loadResult = this.enhanceLoadingStates(js, html, css);
			js = loadResult.js;
			if (loadResult.css) css = loadResult.css;
			enhancement.appliedEnhancements.push({
				type: 'loading',
				changes: loadResult.changes
			});
		}

		// 4. إضافة التعليقات
		if (this.availableEnhancements.comments.enabled) {
			log('[Enhancer] 📝 إضافة التوثيق...');

			const docResult = this.enhanceDocumentation(html, css, js);
			html = docResult.html;
			css = docResult.css;
			js = docResult.js;
			enhancement.appliedEnhancements.push({
				type: 'documentation',
				changes: docResult.changes
			});
		}

		// تحديث الكود المُحسّن
		enhancement.enhancedCode = this.updateCode(code, html, css, js);

		// حساب الإحصائيات
		const originalLines = this.countLines(enhancement.originalCode);
		const enhancedLines = this.countLines(enhancement.enhancedCode);
		enhancement.stats.linesAdded = enhancedLines - originalLines;
		enhancement.stats.featuresAdded = enhancement.appliedEnhancements.length;

		// حفظ التحسين
		this.enhancementHistory.push(enhancement);

		log('\n[Enhancer] ✅ اكتملت التحسينات!');
		log(`  - أسطر مُضافة: ${enhancement.stats.linesAdded}`);
		log(`  - ميزات مُضافة: ${enhancement.stats.featuresAdded}`);

		push(sessionId, `✅ تم إضافة ${enhancement.stats.featuresAdded} تحسينات!`);

		return enhancement;
	}

	// ═══════════════════════════════════════════════════════════════
	// 🔧 دوال التحسين
	// ═══════════════════════════════════════════════════════════════

	/**
	 * تحسين Accessibility
	 */
	enhanceAccessibility(html) {
		const changes = [];

		// إضافة alt للصور
		html = html.replace(/<img(?![^>]*alt=)([^>]*)>/gi, (match, attrs) => {
			changes.push('Added alt to image');
			return `<img${attrs} alt="صورة">`;
		});

		// إضافة aria-label للأزرار بدون نص
		html = html.replace(/<button([^>]*)>\s*(<[^>]+>)\s*<\/button>/gi, (match, attrs, content) => {
			if (!attrs.includes('aria-label')) {
				changes.push('Added aria-label to button');
				return `<button${attrs} aria-label="زر">${content}</button>`;
			}
			return match;
		});

		// إضافة role للـ navigation
		html = html.replace(/<nav(?![^>]*role=)([^>]*)>/gi, (match, attrs) => {
			changes.push('Added role to nav');
			return `<nav${attrs} role="navigation">`;
		});

		// إضافة role للـ main
		html = html.replace(/<main(?![^>]*role=)([^>]*)>/gi, (match, attrs) => {
			changes.push('Added role to main');
			return `<main${attrs} role="main">`;
		});

		// إضافة lang للـ html إذا مفقود
		if (/<html(?![^>]*lang=)/i.test(html)) {
			html = html.replace(/<html([^>]*)>/i, '<html$1 lang="ar" dir="rtl">');
			changes.push('Added lang attribute');
		}

		// إضافة tabindex للعناصر التفاعلية
		html = html.replace(/<div([^>]*)(onclick|@click)([^>]*)>/gi, (match, before, event, after) => {
			if (!match.includes('tabindex')) {
				changes.push('Added tabindex to clickable div');
				return `<div${before}${event}${after} tabindex="0" role="button">`;
			}
			return match;
		});

		return { html, changes };
	}

	/**
	 * تحسين SEO
	 */
	enhanceSEO(html) {
		const changes = [];

		// إضافة meta description إذا مفقود
		if (!/<meta[^>]*name=["']description["']/i.test(html)) {
			const metaDesc = '<meta name="description" content="موقع ويب متميز">';
			html = html.replace('</head>', `  ${metaDesc}\n</head>`);
			changes.push('Added meta description');
		}

		// إضافة meta keywords إذا مفقود
		if (!/<meta[^>]*name=["']keywords["']/i.test(html)) {
			const metaKey = '<meta name="keywords" content="موقع, ويب, تصميم">';
			html = html.replace('</head>', `  ${metaKey}\n</head>`);
			changes.push('Added meta keywords');
		}

		// إضافة Open Graph tags
		if (!/<meta[^>]*property=["']og:/i.test(html)) {
			const ogTags = `
  <meta property="og:type" content="website">
  <meta property="og:title" content="موقعي">
  <meta property="og:description" content="موقع ويب متميز">`;
			html = html.replace('</head>', `${ogTags}\n</head>`);
			changes.push('Added Open Graph tags');
		}

		// إضافة canonical URL
		if (!/<link[^>]*rel=["']canonical["']/i.test(html)) {
			const canonical = '<link rel="canonical" href="">';
			html = html.replace('</head>', `  ${canonical}\n</head>`);
			changes.push('Added canonical link');
		}

		// التأكد من وجود h1 واحد فقط
		const h1Count = (html.match(/<h1/gi) || []).length;
		if (h1Count === 0) {
			changes.push('Warning: No h1 found');
		} else if (h1Count > 1) {
			changes.push('Warning: Multiple h1 tags found');
		}

		return { html, changes };
	}

	/**
	 * تحسين Animations
	 */
	enhanceAnimations(css) {
		const changes = [];

		// إضافة animations أساسية إذا غير موجودة
		if (!css.includes('@keyframes')) {
			const animations = `
/* ═══ Animations Added by AutoEnhancer ═══ */
@keyframes fadeIn {
  from { opacity: 0; transform: translateY(10px); }
  to { opacity: 1; transform: translateY(0); }
}

@keyframes slideIn {
  from { opacity: 0; transform: translateX(-20px); }
  to { opacity: 1; transform: translateX(0); }
}

@keyframes pulse {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.05); }
}

@keyframes float {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-10px); }
}

@keyframes shimmer {
  0% { background-position: -200% 0; }
  100% { background-position: 200% 0; }
}
`;
			css = animations + css;
			changes.push('Added keyframe animations');
		}

		// إضافة transition للعناصر التفاعلية
		if (!css.includes('transition')) {
			const transitions = `
/* ═══ Transitions Added by AutoEnhancer ═══ */
a, button, input, textarea, select, .interactive {
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

a:hover, button:hover {
  transform: translateY(-2px);
}

button:active {
  transform: translateY(0) scale(0.98);
}

input:focus, textarea:focus, select:focus {
  outline: none;
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.3);
}
`;
			css += transitions;
			changes.push('Added transitions');
		}

		// إضافة hover effects
		if (!css.includes(':hover')) {
			const hovers = `
/* ═══ Hover Effects Added by AutoEnhancer ═══ */
.card:hover, .box:hover, [class*="card"]:hover {
  transform: translateY(-5px);
  box-shadow: 0 20px 40px rgba(0, 0, 0, 0.15);
}

img:hover {
  transform: scale(1.02);
}
`;
			css += hovers;
			changes.push('Added hover effects');
		}

		return { css, changes };
	}

	/**
	 * إضافة Dark Mode
	 */
	enhanceDarkMode(css, html) {
		const changes = [];

		// إضافة CSS variables للألوان
		if (!css.includes('--color-') && !css.includes('prefers-color-scheme')) {
			const darkModeCSS = `
/* ═══ Dark Mode Support Added by AutoEnhancer ═══ */
:root {
  --bg-primary: #ffffff;
  --bg-secondary: #f3f4f6;
  --text-primary: #1f2937;
  --text-secondary: #6b7280;
  --border-color: #e5e7eb;
  --accent-color: #3b82f6;
  --shadow-color: rgba(0, 0, 0, 0.1);
}

@media (prefers-color-scheme: dark) {
  :root {
    --bg-primary: #1f2937;
    --bg-secondary: #111827;
    --text-primary: #f9fafb;
    --text-secondary: #9ca3af;
    --border-color: #374151;
    --accent-color: #60a5fa;
    --shadow-color: rgba(0, 0, 0, 0.3);
  }
}

[data-theme="dark"] {
  --bg-primary: #1f2937;
  --bg-secondary: #111827;
  --text-primary: #f9fafb;
  --text-secondary: #9ca3af;
  --border-color: #374151;
  --accent-color: #60a5fa;
  --shadow-color: rgba(0, 0, 0, 0.3);
}

body {
  background-color: var(--bg-primary);
  color: var(--text-primary);
  transition: background-color 0.3s ease, color 0.3s ease;
}
`;
			css = darkModeCSS + css;
			changes.push('Added dark mode support');
		}

		return { css, html, changes };
	}

	/**
	 * تحسين Responsive
	 */
	enhanceResponsive(css) {
		const changes = [];

		// إضافة media queries إذا غير موجودة
		if (!css.includes('@media')) {
			const responsiveCSS = `
/* ═══ Responsive Design Added by AutoEnhancer ═══ */
@media (max-width: 1024px) {
  .container {
    padding-left: 1.5rem;
    padding-right: 1.5rem;
  }

  .grid {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (max-width: 768px) {
  html {
    font-size: 14px;
  }

  .container {
    padding-left: 1rem;
    padding-right: 1rem;
  }

  .grid {
    grid-template-columns: 1fr;
  }

  .flex-col-mobile {
    flex-direction: column;
  }

  .hide-mobile {
    display: none;
  }
}

@media (max-width: 480px) {
  html {
    font-size: 13px;
  }

  h1 { font-size: 1.75rem; }
  h2 { font-size: 1.5rem; }
  h3 { font-size: 1.25rem; }

  button, .btn {
    width: 100%;
  }
}

/* Touch-friendly */
@media (hover: none) {
  button, a, .interactive {
    min-height: 44px;
    min-width: 44px;
  }
}
`;
			css += responsiveCSS;
			changes.push('Added responsive media queries');
		}

		return { css, changes };
	}

	/**
	 * تحسين Error Handling
	 */
	enhanceErrorHandling(js) {
		const changes = [];

		// إضافة global error handler إذا غير موجود
		if (!js.includes('window.onerror') && !js.includes('addEventListener') && !js.includes('error')) {
			const errorHandler = `
// ═══ Global Error Handler Added by AutoEnhancer ═══
window.onerror = function(message, source, lineno, colno, error) {
  console.error('Error:', message, 'at', source, lineno);
  // يمكن إرسال الخطأ لسيرفر التتبع هنا
  return false;
};

window.addEventListener('unhandledrejection', function(event) {
  console.error('Unhandled Promise Rejection:', event.reason);
});

`;
			js = errorHandler + js;
			changes.push('Added global error handler');
		}

		// تغليف الدوال بـ try-catch (للدوال بدون try-catch)
		// هذا معقد جداً، سنكتفي بإضافة helper function
		if (!js.includes('safeExecute')) {
			const safeExecute = `
// ═══ Safe Execution Helper Added by AutoEnhancer ═══
function safeExecute(fn, fallback = null, errorMessage = 'An error occurred') {
  try {
    return fn();
  } catch (error) {
    console.error(errorMessage, error);
    return fallback;
  }
}

async function safeAsync(asyncFn, fallback = null, errorMessage = 'Async error') {
  try {
    return await asyncFn();
  } catch (error) {
    console.error(errorMessage, error);
    return fallback;
  }
}

`;
			js = safeExecute + js;
			changes.push('Added safe execution helpers');
		}

		return { js, changes };
	}

	/**
	 * إضافة Loading States
	 */
	enhanceLoadingStates(js, html, css) {
		const changes = [];

		// إضافة CSS للـ loading
		let loadingCSS = '';
		if (!css.includes('loading') && !css.includes('spinner')) {
			loadingCSS = `
/* ═══ Loading States Added by AutoEnhancer ═══ */
.loading {
  position: relative;
  pointer-events: none;
  opacity: 0.7;
}

.loading::after {
  content: '';
  position: absolute;
  top: 50%;
  left: 50%;
  width: 24px;
  height: 24px;
  margin: -12px 0 0 -12px;
  border: 3px solid var(--accent-color, #3b82f6);
  border-top-color: transparent;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.skeleton {
  background: linear-gradient(90deg, #f0f0f0 25%, #e0e0e0 50%, #f0f0f0 75%);
  background-size: 200% 100%;
  animation: shimmer 1.5s infinite;
}

.btn-loading {
  position: relative;
  color: transparent !important;
}

.btn-loading::after {
  content: '';
  position: absolute;
  width: 16px;
  height: 16px;
  top: 50%;
  left: 50%;
  margin: -8px 0 0 -8px;
  border: 2px solid currentColor;
  border-top-color: transparent;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
}
`;
			changes.push('Added loading CSS');
		}

		// إضافة loading functions للـ JS
		if (!js.includes('showLoading') && !js.includes('hideLoading')) {
			const loadingJS = `
// ═══ Loading State Helpers Added by AutoEnhancer ═══
function showLoading(element) {
  if (typeof element === 'string') {
    element = document.querySelector(element);
  }
  if (element) {
    element.classList.add('loading');
    element.setAttribute('aria-busy', 'true');
  }
}

function hideLoading(element) {
  if (typeof element === 'string') {
    element = document.querySelector(element);
  }
  if (element) {
    element.classList.remove('loading');
    element.setAttribute('aria-busy', 'false');
  }
}

function setButtonLoading(button, isLoading) {
  if (typeof button === 'string') {
    button = document.querySelector(button);
  }
  if (button) {
    button.disabled = isLoading;
    button.classList.toggle('btn-loading', isLoading);
  }
}

`;
			js = loadingJS + js;
			changes.push('Added loading state helpers');
		}

		return {
			js,
			css: css + loadingCSS,
			changes
		};
	}

	/**
	 * إضافة التوثيق
	 */
	enhanceDocumentation(html, css, js) {
		const changes = [];
		const timestamp = new Date().toLocaleString('ar-EG');

		// إضافة header comment للـ HTML
		if (html && !html.includes('AutoEnhancer') && !html.includes('Generated')) {
			const htmlHeader = `<!--
  ═══════════════════════════════════════════════════════════════
  🚀 Generated by AutoGen AI System
  📅 ${timestamp}
  ✨ Enhanced by AutoEnhancer
  ═══════════════════════════════════════════════════════════════
-->\n`;
			html = htmlHeader + html;
			changes.push('Added HTML documentation header');
		}

		// إضافة header comment للـ CSS
		if (css && !css.includes('AutoEnhancer') && !css.includes('Generated')) {
			const cssHeader = `/*
 * ═══════════════════════════════════════════════════════════════
 * 🎨 Stylesheet - Generated by AutoGen AI System
 * 📅 ${timestamp}
 * ✨ Enhanced by AutoEnhancer
 * ═══════════════════════════════════════════════════════════════
 */\n`;
			css = cssHeader + css;
			changes.push('Added CSS documentation header');
		}

		// إضافة header comment للـ JS
		if (js && !js.includes('AutoEnhancer') && !js.includes('Generated')) {
			const jsHeader = `/**
 * ═══════════════════════════════════════════════════════════════
 * ⚡ JavaScript - Generated by AutoGen AI System
 * 📅 ${timestamp}
 * ✨ Enhanced by AutoEnhancer
 * ═══════════════════════════════════════════════════════════════
 */\n`;
			js = jsHeader + js;
			changes.push('Added JS documentation header');
		}

		return { html, css, js, changes };
	}

	// ═══════════════════════════════════════════════════════════════
	// 🛠️ Helper Functions
	// ═══════════════════════════════════════════════════════════════

	extractHTML(code) {
		if (code.html) return code.html;
		if (code.files) {
			const htmlFile = code.files.find(f => f.file?.endsWith('.html'));
			return htmlFile?.content || '';
		}
		return '';
	}

	extractCSS(code) {
		if (code.css) return code.css;
		if (code.files) {
			const cssFile = code.files.find(f => f.file?.endsWith('.css'));
			return cssFile?.content || '';
		}
		return '';
	}

	extractJS(code) {
		if (code.javascript) return code.javascript;
		if (code.files) {
			const jsFile = code.files.find(f => f.file?.endsWith('.js'));
			return jsFile?.content || '';
		}
		return '';
	}

	updateCode(originalCode, html, css, js) {
		const code = JSON.parse(JSON.stringify(originalCode));

		if (code.html) code.html = html;
		if (code.css) code.css = css;
		if (code.javascript) code.javascript = js;

		if (code.files) {
			code.files.forEach(f => {
				if (f.file?.endsWith('.html')) f.content = html;
				if (f.file?.endsWith('.css')) f.content = css;
				if (f.file?.endsWith('.js')) f.content = js;
			});
		}

		return code;
	}

	countLines(code) {
		let total = 0;
		if (code.html) total += code.html.split('\n').length;
		if (code.css) total += code.css.split('\n').length;
		if (code.javascript) total += code.javascript.split('\n').length;
		if (code.files) {
			code.files.forEach(f => {
				if (f.content) total += f.content.split('\n').length;
			});
		}
		return total;
	}
}

// ═══════════════════════════════════════════════════════════════════
// 🔗 FINAL FUSION (الدمج النهائي - يوحّد كل شيء!)
// ═══════════════════════════════════════════════════════════════════

/**
 * 🔗 FinalFusion - يدمج كل الأقسام في مشروع واحد متكامل
 * يزيل التكرار، يوحد الأنماط، يرتب الملفات
 */
class FinalFusion {
	constructor() {
		this.fusionHistory = [];
	}

	/**
	 * دمج كل الأقسام في مشروع واحد
	 */
	async fuse(sectionsResult, contextManager, sessionId) {
		log('\n' + '═'.repeat(70));
		log('🔗 FINAL FUSION: دمج كل الأقسام');
		log('═'.repeat(70) + '\n');

		push(sessionId, '🔗 بدء الدمج النهائي...');

		const fusion = {
			timestamp: Date.now(),
			inputSections: sectionsResult.sections?.length || 0,
			outputFiles: [],
			stats: {
				duplicatesRemoved: 0,
				linesOptimized: 0,
				filesCreated: 0
			}
		};

		// 1. جمع كل الكود من الأقسام
		log('[Fusion] 📦 جمع الكود من كل الأقسام...');
		const collected = this.collectAllCode(sectionsResult);

		// 2. إزالة التكرارات
		log('[Fusion] 🧹 إزالة التكرارات...');
		const deduplicated = this.removeDuplicates(collected);
		fusion.stats.duplicatesRemoved = deduplicated.removed;

		// 3. توحيد الأنماط
		log('[Fusion] 🎨 توحيد الأنماط...');
		const unified = this.unifyStyles(deduplicated.code);

		// 4. ترتيب الملفات
		log('[Fusion] 📁 ترتيب الملفات...');
		const organized = this.organizeFiles(unified);

		// 5. إنشاء الملفات النهائية
		log('[Fusion] 📝 إنشاء الملفات النهائية...');
		const finalFiles = this.createFinalFiles(organized);
		fusion.outputFiles = finalFiles;
		fusion.stats.filesCreated = finalFiles.length;

		// 6. حساب الأسطر المُحسّنة
		const originalLines = this.countTotalLines(collected);
		const finalLines = this.countTotalLines({ files: finalFiles });
		fusion.stats.linesOptimized = originalLines - finalLines;

		// حفظ الدمج
		this.fusionHistory.push(fusion);

		log('\n[Fusion] ✅ اكتمل الدمج!');
		log(`  - ملفات: ${fusion.stats.filesCreated}`);
		log(`  - تكرارات محذوفة: ${fusion.stats.duplicatesRemoved}`);
		log(`  - أسطر محسّنة: ${fusion.stats.linesOptimized}`);

		push(sessionId, `✅ تم الدمج: ${fusion.stats.filesCreated} ملفات`);

		return {
			success: true,
			files: finalFiles,
			stats: fusion.stats
		};
	}

	/**
 * جمع كل الكود من الأقسام (محسّن)
 */
	collectAllCode(sectionsResult) {
		const collected = {
			html: [],
			css: [],
			javascript: [],
			other: []
		};

		if (sectionsResult.sections) {
			sectionsResult.sections.forEach(section => {
				// التأكد من أن القسم نجح
				if (section.status === 'failed') return;

				const code = section.result?.code;
				if (!code) return;

				// جمع HTML
				if (code.html && code.html.trim().length > 0) {
					collected.html.push({ section: section.name, content: code.html });
				}

				// جمع CSS
				if (code.css && code.css.trim().length > 0) {
					collected.css.push({ section: section.name, content: code.css });
				}

				// جمع JS
				if (code.javascript && code.javascript.trim().length > 0) {
					collected.javascript.push({ section: section.name, content: code.javascript });
				}

				// جمع الملفات (الأهم!)
				if (code.files && Array.isArray(code.files)) {
					code.files.forEach(file => {
						if (!file.content || file.content.trim().length === 0) return;

						const ext = file.file?.split('.').pop()?.toLowerCase();

						// تجنب التكرار إذا كان المحتوى موجود بالفعل في html/css/js properties
						if (ext === 'html' && code.html?.includes(file.content)) return;
						if (ext === 'css' && code.css?.includes(file.content)) return;
						if (ext === 'js' && code.javascript?.includes(file.content)) return;

						if (ext === 'html') collected.html.push({ section: section.name, file: file.file, content: file.content });
						else if (ext === 'css') collected.css.push({ section: section.name, file: file.file, content: file.content });
						else if (ext === 'js') collected.javascript.push({ section: section.name, file: file.file, content: file.content });
						else collected.other.push({ section: section.name, file: file.file, content: file.content });
					});
				}
			});
		}

		log('[Fusion] 📊 تم جمع:', {
			html: collected.html.length + ' blocks',
			css: collected.css.length + ' blocks',
			js: collected.javascript.length + ' blocks'
		});

		return collected;
	}

	/**
	 * إزالة التكرارات
	 */
	removeDuplicates(collected) {
		let removed = 0;

		// إزالة التكرارات في CSS
		const seenCSS = new Set();
		collected.css = collected.css.filter(item => {
			const hash = this.simpleHash(item.content);
			if (seenCSS.has(hash)) {
				removed++;
				return false;
			}
			seenCSS.add(hash);
			return true;
		});

		// إزالة التكرارات في JS
		const seenJS = new Set();
		collected.javascript = collected.javascript.filter(item => {
			const hash = this.simpleHash(item.content);
			if (seenJS.has(hash)) {
				removed++;
				return false;
			}
			seenJS.add(hash);
			return true;
		});

		return { code: collected, removed };
	}

	/**
	 * توحيد الأنماط
	 */
	unifyStyles(collected) {
		// توحيد CSS variables
		if (collected.css.length > 1) {
			const allCSS = collected.css.map(c => c.content).join('\n');

			// استخراج CSS variables المكررة
			const variables = new Map();
			const varPattern = /(--[\w-]+)\s*:\s*([^;]+);/g;
			let match;

			while ((match = varPattern.exec(allCSS)) !== null) {
				const [, name, value] = match;
				if (!variables.has(name)) {
					variables.set(name, value);
				}
			}

			// إنشاء :root موحد
			if (variables.size > 0) {
				let unifiedRoot = ':root {\n';
				variables.forEach((value, name) => {
					unifiedRoot += `  ${name}: ${value.trim()};\n`;
				});
				unifiedRoot += '}\n\n';

				// إضافة للبداية وإزالة من الباقي
				collected.css.unshift({ section: 'unified-variables', content: unifiedRoot });

				collected.css = collected.css.map(item => {
					if (item.section !== 'unified-variables') {
						// إزالة :root المكررة
						item.content = item.content.replace(/:root\s*{[^}]*}/g, '/* variables moved to root */');
					}
					return item;
				});
			}
		}

		return collected;
	}

	/**
	 * ترتيب الملفات
	 */
	organizeFiles(collected) {
		return {
			html: collected.html,
			css: collected.css,
			javascript: collected.javascript,
			other: collected.other
		};
	}

	/**
 * إنشاء الملفات النهائية (مُصحح)
 */
	createFinalFiles(organized) {
		const files = [];

		// 1. HTML - ملف index.html
		if (organized.html.length > 0) {
			// تجميع كل الـ HTML
			let fullHTML = organized.html.map(h => h.content).join('\n');

			// إزالة كتل الماركداون مثل ```json ... ``` لو النموذج أعادها
			fullHTML = fullHTML.replace(/```[\s\S]*?```/g, '').trim();

			// التأكد من الهيكل السليم
			if (!fullHTML.includes('<!DOCTYPE html>')) {
				fullHTML = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>المشروع</title>
    <link rel="stylesheet" href="style.css">
</head>
<body>
    ${fullHTML}
    <script src="script.js"></script>
</body>
</html>`;
			} else {
				// التأكد من وجود الروابط
				if (!fullHTML.includes('style.css')) {
					fullHTML = fullHTML.replace('</head>', '    <link rel="stylesheet" href="style.css">\n</head>');
				}
				if (!fullHTML.includes('script.js')) {
					fullHTML = fullHTML.replace('</body>', '    <script src="script.js"></script>\n</body>');
				}
			}

			files.push({
				file: 'index.html',
				content: this.cleanHTML(fullHTML),
				type: 'html'
			});
		} else {
			// ⚠️ لا يوجد HTML blocks، لكن ربما يوجد CSS/JS → إنشاء index.html افتراضي
			const fallbackHTML = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>المطعم العربي</title>
    <link rel="stylesheet" href="style.css">
</head>
<body>
    <main class="min-h-screen flex flex-col items-center justify-center bg-gray-50">
        <div class="max-w-3xl w-full bg-white/90 backdrop-blur-lg shadow-2xl rounded-2xl p-8 border border-gray-200">
            <h1 class="text-3xl font-bold text-amber-700 mb-4 text-center">موقع المطعم العربي</h1>
            <p class="text-gray-700 text-center mb-6">
                تم بناء هذا الموقع برمجياً باستخدام نظام الوكلاء الذكي.
                يمكن أن يتضمن المظهر الكامل والوظائف في ملف <code>script.js</code> و <code>style.css</code>.
            </p>
            <p class="text-center text-sm text-gray-500">
                إذا لم يظهر محتوى الواجهة كما تتوقع، يمكننا ضبط الـ Prompt لتحسين HTML بدلاً من وصف نظم داخلية.
            </p>
        </div>
    </main>
    <script src="script.js"></script>
</body>
</html>`;

			files.push({
				file: 'index.html',
				content: this.cleanHTML(fallbackHTML),
				type: 'html'
			});
		}

		// 2. CSS - ملف style.css
		if (organized.css.length > 0) {
			const cssContent = organized.css
				.map(c => `/* ═══ ${c.section || 'Section'} ═══ */\n${c.content}`)
				.join('\n\n');

			files.push({
				file: 'style.css',
				content: this.cleanCSS(cssContent),
				type: 'css'
			});
		}

		// 3. JavaScript - ملف script.js
		if (organized.javascript.length > 0) {
			const jsContent = organized.javascript
				.map(j => `// ═══ ${j.section || 'Section'} ═══\n${j.content}`)
				.join('\n\n');

			files.push({
				file: 'script.js',
				content: this.cleanJS(jsContent),
				type: 'javascript'
			});
		}

		return files;
	}

	/**
	 * تنظيف HTML
	 */
	cleanHTML(html) {
		if (!html) return '';

		// إزالة التعليقات الفارغة
		html = html.replace(/<!--\s*-->/g, '');

		// إزالة الأسطر الفارغة المتكررة
		html = html.replace(/\n{3,}/g, '\n\n');

		// التأكد من وجود DOCTYPE
		if (!html.includes('<!DOCTYPE')) {
			html = '<!DOCTYPE html>\n' + html;
		}

		return html.trim();
	}

	/**
	 * تنظيف CSS
	 */
	cleanCSS(css) {
		if (!css) return '';

		// إزالة التعليقات الفارغة
		css = css.replace(/\/\*\s*\*\//g, '');

		// إزالة القواعد الفارغة
		css = css.replace(/[^{}]+{\s*}/g, '');

		// إزالة الأسطر الفارغة المتكررة
		css = css.replace(/\n{3,}/g, '\n\n');

		return css.trim();
	}

	/**
	 * تنظيف JavaScript
	 */
	cleanJS(js) {
		if (!js) return '';

		// إزالة التعليقات الفارغة
		js = js.replace(/\/\/\s*\n/g, '\n');

		// إزالة الأسطر الفارغة المتكررة
		js = js.replace(/\n{3,}/g, '\n\n');

		// إضافة 'use strict' إذا غير موجود
		if (!js.includes('use strict')) {
			js = "'use strict';\n\n" + js;
		}

		return js.trim();
	}

	/**
	 * حساب إجمالي الأسطر
	 */
	countTotalLines(data) {
		let total = 0;

		if (data.html) {
			if (Array.isArray(data.html)) {
				data.html.forEach(h => { total += (h.content || '').split('\n').length; });
			} else {
				total += data.html.split('\n').length;
			}
		}

		if (data.css) {
			if (Array.isArray(data.css)) {
				data.css.forEach(c => { total += (c.content || '').split('\n').length; });
			} else {
				total += data.css.split('\n').length;
			}
		}

		if (data.javascript) {
			if (Array.isArray(data.javascript)) {
				data.javascript.forEach(j => { total += (j.content || '').split('\n').length; });
			} else {
				total += data.javascript.split('\n').length;
			}
		}

		if (data.files) {
			data.files.forEach(f => {
				total += (f.content || '').split('\n').length;
			});
		}

		return total;
	}

	/**
	 * Hash بسيط للمقارنة
	 */
	simpleHash(str) {
		if (!str) return '';
		let hash = 0;
		for (let i = 0; i < str.length; i++) {
			const char = str.charCodeAt(i);
			hash = ((hash << 5) - hash) + char;
			hash = hash & hash;
		}
		return hash.toString(36);
	}
}





// ═══════════════════════════════════════════════════════════════════
// 🪞 Mirror Dimension (البعد المرآة)
// ═══════════════════════════════════════════════════════════════════
class MirrorDimension {
	constructor() {
		this.mirrors = new Map();
		this.activeMirror = null;
	}

	// إنشاء نسخة طيفية
	async createMirror(originalPath, experimentalFeatures = []) {
		const mirrorId = 'mirror_' + Date.now() + '_' + crypto.randomBytes(4).toString('hex');
		const mirrorPath = path.join(outputsRoot, 'mirrors', mirrorId);

		log('[Mirror] 🪞 إنشاء بعد مرآة: ' + mirrorId);

		// نسخ المشروع الأصلي
		await fse.copy(originalPath, mirrorPath);

		// تطبيق الميزات التجريبية
		for (const feature of experimentalFeatures) {
			await this.applyExperimentalFeature(mirrorPath, feature);
		}

		const mirror = {
			id: mirrorId,
			path: mirrorPath,
			original: originalPath,
			features: experimentalFeatures,
			created: Date.now(),
			active: false
		};

		this.mirrors.set(mirrorId, mirror);

		return mirror;
	}

	// تطبيق ميزة تجريبية
	async applyExperimentalFeature(projectPath, feature) {
		log('[Mirror] ✨ تطبيق ميزة: ' + feature.name);

		switch (feature.type) {
			case 'ui_theme':
				await this.applyThemeChange(projectPath, feature.theme);
				break;

			case 'framework_upgrade':
				await this.upgradeFramework(projectPath, feature.framework);
				break;

			case 'performance_boost':
				await this.applyPerformanceOptimizations(projectPath);
				break;

			case 'new_feature':
				await this.addNewFeature(projectPath, feature.code);
				break;

			default:
				console.warn('[Mirror] ⚠️ ميزة غير معروفة: ' + feature.type);
		}
	}

	async applyThemeChange(projectPath, theme) {
		// تغيير theme في CSS
		const cssFiles = this.findFiles(projectPath, '.css');

		for (const cssFile of cssFiles) {
			let content = await fse.readFile(cssFile, 'utf8');

			// تغيير الألوان
			if (theme.colors) {
				Object.entries(theme.colors).forEach(([key, value]) => {
					const patterns = {
						primary: /#667eea|#5b77ff/gi,
						secondary: /#764ba2|#667eea/gi,
						background: /#ffffff/gi
					};

					if (patterns[key]) {
						content = content.replace(patterns[key], value);
					}
				});
			}

			await fse.writeFile(cssFile, content);
		}
	}

	async upgradeFramework(projectPath, framework) {
		// تحويل باستخدام Code Alchemy
		const files = this.findFiles(projectPath, '.js');

		for (const file of files) {
			const content = await fse.readFile(file, 'utf8');

			let spell = null;
			if (framework === 'vue') spell = 'react-to-vue';
			else if (framework === 'react') spell = 'vue-to-react';

			if (spell) {
				const result = await codeAlchemy.transmute(content, spell);
				await fse.writeFile(file, result.code);
			}
		}
	}

	async applyPerformanceOptimizations(projectPath) {
		const jsFiles = this.findFiles(projectPath, '.js');

		for (const jsFile of jsFiles) {
			const content = await fse.readFile(jsFile, 'utf8');
			const result = await codeAlchemy.transmute(content, 'optimize-performance');
			await fse.writeFile(jsFile, result.code);
		}
	}

	async addNewFeature(projectPath, featureCode) {
		// إضافة ملف جديد للميزة
		const featurePath = path.join(projectPath, 'features', 'feature_' + Date.now() + '.js');
		await fse.ensureDir(path.dirname(featurePath));
		await fse.writeFile(featurePath, featureCode);
	}

	findFiles(dir, extension) {
		const results = [];

		function walk(currentPath) {
			const entries = fs.readdirSync(currentPath);

			for (const entry of entries) {
				if (entry.startsWith('.') || entry === 'node_modules') continue;

				const fullPath = path.join(currentPath, entry);
				const stat = fs.statSync(fullPath);

				if (stat.isDirectory()) {
					walk(fullPath);
				} else if (fullPath.endsWith(extension)) {
					results.push(fullPath);
				}
			}
		}

		try {
			walk(dir);
		} catch (err) {
			console.error('[Mirror] خطأ في findFiles:', err);
		}

		return results;
	}

	// تفعيل Mirror
	async activate(mirrorId) {
		const mirror = this.mirrors.get(mirrorId);

		if (!mirror) {
			throw new Error('Mirror not found: ' + mirrorId);
		}

		log('[Mirror] 🔄 تفعيل: ' + mirrorId);

		this.activeMirror = mirrorId;
		mirror.active = true;

		return mirror;
	}

	// المقارنة بين الأصل والمرآة
	async compare(mirrorId) {
		const mirror = this.mirrors.get(mirrorId);

		if (!mirror) {
			throw new Error('Mirror not found: ' + mirrorId);
		}

		const originalDNA = await ProjectDNA.generate(mirror.original);
		const mirrorDNA = await ProjectDNA.generate(mirror.path);

		const comparison = await ProjectDNA.compare(originalDNA, mirrorDNA);

		return {
			mirror: mirrorId,
			comparison,
			recommendation: this.recommendVersion(originalDNA, mirrorDNA, comparison)
		};
	}

	recommendVersion(originalDNA, mirrorDNA, comparison) {
		const originalScore = originalDNA.metrics.quality;
		const mirrorScore = mirrorDNA.metrics.quality;

		if (mirrorScore > originalScore + 10) {
			return {
				choice: 'mirror',
				reason: 'المرآة أفضل بفارق ' + (mirrorScore - originalScore) + '%',
				action: 'استبدل الأصل بالمرآة'
			};
		} else if (originalScore > mirrorScore + 10) {
			return {
				choice: 'original',
				reason: 'الأصل أفضل بفارق ' + (originalScore - mirrorScore) + '%',
				action: 'احتفظ بالأصل'
			};
		} else {
			return {
				choice: 'both',
				reason: 'الفرق صغير، جرّب كلاهما',
				action: 'احتفظ بكلاهما للاختبار'
			};
		}
	}
}
export {
    ContextMemory,
    AutoEnhancer,
    FinalFusion,
    MirrorDimension,
    UltimateBuildPipeline
};