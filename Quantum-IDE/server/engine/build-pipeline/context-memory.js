// Auto-extracted from build-pipeline.js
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
export { ContextMemory };
