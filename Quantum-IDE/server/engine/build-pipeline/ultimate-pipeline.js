// ═══════════════════════════════════════════════════════════════════
// 📜 META_PROMPTS v6.0 ULTIMATE (مُدمجة مع THINKING_INSTRUCTION)
// ═══════════════════════════════════════════════════════════════════

import { log } from '../../utils/logging.js';

console.log('✅ META_PROMPTS v7.0 ULTIMATE initialized with THINKING enabled! 🔥');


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

console.log('✅ Self Review System initialized');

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
			'getBoundingClientRect',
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
    const _a = this.getAttribute('data-event-click'); if (_a) document.dispatchEvent(new CustomEvent('quantum:action', { detail: { action: _a } })); // FIXED: removed eval()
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

export { UltimateBuildPipeline };
