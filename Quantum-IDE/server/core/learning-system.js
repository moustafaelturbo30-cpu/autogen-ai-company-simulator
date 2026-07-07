import fs from 'fs';
import fse from 'fs-extra';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import os from 'os';
const require = createRequire(import.meta.url);
import { log, logImportant, DEBUG_MODE } from "../utils/logging.js";
import { AGENT_DEFINITIONS as AGENTS } from "../agents/AgentRegistry.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VERSION = '7.5.0'; // Adding local version constant if used

function resolveDataDir(subdir = 'learning') {
    const candidates = [
        process.env.DATA_DIR ? path.join(process.env.DATA_DIR, subdir) : null,
        path.join(process.cwd(), 'data', subdir),
        path.join(__dirname, '..', '..', 'data', subdir),
    ].filter(Boolean);
    for (const candidate of candidates) {
        try {
            fs.mkdirSync(candidate, { recursive: true });
            const probe = path.join(candidate, '.write-probe');
            fs.writeFileSync(probe, 'ok');
            fs.unlinkSync(probe);
            return candidate;
        } catch (e) {}
    }
    const tmp = path.join(os.tmpdir(), 'quantum-data', subdir);
    try { fs.mkdirSync(tmp, { recursive: true }); } catch {}
    return tmp;
}

// 🔒 Defensive: resolveDataDir can throw if every candidate dir fails (BUN SEA).
// Wrap DATA_LEARNING_DIR/DATA_EXPERIENCE_DIR in try/catch and fall back to a
// memory-only stub so that even if disk is unavailable the engine never boots
// with a half-initialized state and crashes MistakeLearningEngine.load().
function _safeResolveDataDir(subdir) {
    try { return resolveDataDir(subdir); }
    catch (e1) {
        try {
            const tmp = path.join(os.tmpdir(), 'quantum-data', subdir);
            fs.mkdirSync(tmp, { recursive: true });
            return tmp;
        } catch (e2) { return null; }
    }
}
const DATA_LEARNING_DIR    = _safeResolveDataDir('learning')   || path.join(os.tmpdir(), 'quantum-data', 'learning');
const DATA_EXPERIENCE_DIR  = _safeResolveDataDir('experience') || path.join(os.tmpdir(), 'quantum-data', 'experience');


// ═══════════════════════════════════════════════════════════════════
// ═══════════════════════════════════════════════════════════════════
// 📚📚📚 ADAPTIVE LEARNING SYSTEM v1.0 📚📚📚
// ═══════════════════════════════════════════════════════════════════
// نظام التعلم التكيفي للوكلاء:
// - ExperienceBank: بنك الخبرات
// - SkillEvolutionEngine: تطور المهارات
// - MistakeLearningEngine: التعلم من الأخطاء
// - AdaptiveLearningManager: المدير العام للتعلم
// ═══════════════════════════════════════════════════════════════════

/**
 * 🏦 ExperienceBank - بنك الخبرات
 * يخزن ويسترجع تجارب الوكلاء السابقة
 */
class ExperienceBank {
	constructor() {
		this.experienceFile = path.join(DATA_EXPERIENCE_DIR, "experience_bank.json");
		this.experiences = this.load();
	}

	summarizeAgent(agentName) {
		return { name: agentName, level: 1, xp: 0, skills: [] };
	}

	getBestExperiences(agentName, taskType, limit = 5) {
		return [];
	}

	load() {
		try {
			fse.ensureDirSync(path.dirname(this.experienceFile));
			if (fs.existsSync(this.experienceFile)) {
				return JSON.parse(fs.readFileSync(this.experienceFile, 'utf8'));
			}
		} catch (e) {
			console.error("[ExperienceBank] خطأ في التحميل:", e.message);
		}
		return { agents: {}, global: [], created: Date.now() };
	}

	save() {
		try {
			fse.ensureDirSync(path.dirname(this.experienceFile));
			fs.writeFileSync(this.experienceFile, JSON.stringify(this.experiences, null, 2));
		} catch (e) {
			console.error("[ExperienceBank] خطأ في الحفظ:", e.message);
		}
	}

	// تخزين تجربة جديدة
	recordExperience(experience) {
		const { agentKey } = experience;
		if (!this.experiences.agents[agentKey]) {
			this.experiences.agents[agentKey] = [];
		}

		const expId = `exp_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
		const newExperience = {
			id: expId,
			...experience,
			timestamp: Date.now()
		};

		this.experiences.agents[agentKey].push(newExperience);

		// الاحتفاظ بآخر 100 تجربة لكل وكيل
		if (this.experiences.agents[agentKey].length > 100) {
			this.experiences.agents[agentKey] = this.experiences.agents[agentKey].slice(-100);
		}
		this.save();

		return expId;
	}

	// استرجاع تجارب وكيل
	getAgentExperiences(agentKey, limit = 10) {
		return (this.experiences.agents[agentKey] || []).slice(-limit);
	}

	// البحث عن تجارب مشابهة
	findSimilar(query, limit = 5) {
		const allExperiences = Object.values(this.experiences.agents).flat();
		return allExperiences
			.filter(exp => exp.taskDescription?.toLowerCase().includes(query.toLowerCase()))
			.slice(-limit);
	}

	// إحصائيات الوكيل
	getAgentStats(agentKey) {
		const experiences = this.experiences.agents[agentKey] || [];
		const successes = experiences.filter(e => e.success).length;
		return {
			total: experiences.length,
			successes,
			failures: experiences.length - successes,
			successRate: experiences.length > 0 ? (successes / experiences.length) * 100 : 0
		};
	}
}


/**
 * 🚀 SkillEvolutionEngine - محرك تطور مهارات الوكلاء
 * يتابع تطور أداء كل وكيل ويعدل "شخصيته" تدريجياً
 */
class SkillEvolutionEngine {
	constructor(experienceBank) {
		this.experienceBank = experienceBank;
		this.evolutionFile = path.join(__dirname, "data", "learning", "agent_evolution.json");
		this.evolution = {
			agents: {}, // لكل وكيل: level, xp, traits...
			lastUpdated: null,
			version: VERSION
		};

		this.load();
	}

	load() {
		try {
			fse.ensureDirSync(path.dirname(this.evolutionFile));
			if (fs.existsSync(this.evolutionFile)) {
				const raw = fs.readFileSync(this.evolutionFile, "utf8");
				if (raw.trim()) {
					this.evolution = JSON.parse(raw);
				}
			}
		} catch (e) {
			console.error("[SkillEvolution] ❌ Error loading:", e.message);
		}
	}

	save() {
		try {
			this.evolution.lastUpdated = Date.now();
			fse.ensureDirSync(path.dirname(this.evolutionFile));
			fs.writeFileSync(this.evolutionFile, JSON.stringify(this.evolution, null, 2));
		} catch (e) {
			console.error("[SkillEvolution] ❌ Error saving:", e.message);
		}
	}

	/**
	 * 📈 تحديث مستوى وكيل بناءً على تجربة
	 */
	updateAgentProgress(agentKey, experience) {
		if (!this.evolution.agents[agentKey]) {
			this.evolution.agents[agentKey] = {
				xp: 0,
				level: 1,
				streak: 0,
				lastSuccess: null,
				lastFailure: null,
				specialties: {}, // projectType → score
				traits: []       // أوصاف مثل: "حذر", "سريع", "مبدع"
			};
		}

		const profile = this.evolution.agents[agentKey];

		// حساب XP
		let gainedXp = 10;
		if (experience.success) {
			gainedXp += (experience.quality || 0) / 10;
			profile.streak++;
			profile.lastSuccess = Date.now();
		} else {
			gainedXp = 5;
			profile.streak = 0;
			profile.lastFailure = Date.now();
		}

		if (experience.projectType) {
			profile.specialties[experience.projectType] =
				(profile.specialties[experience.projectType] || 0) + (experience.success ? 2 : 0.5);
		}

		profile.xp += Math.round(gainedXp);

		// ترقية المستوى
		const oldLevel = profile.level;
		const newLevel = this.calculateLevel(profile.xp);
		profile.level = newLevel;

		if (newLevel > oldLevel) {
			log(`[SkillEvolution] ⭐ ${agentKey} leveled up ${oldLevel} → ${newLevel}`);
		}

		// تحديث traits بسيطة
		this.updateTraits(profile, experience);

		return profile;
	}

	calculateLevel(xp) {
		// منحنى بسيط: كل مستوى يحتاج 100 * LVL
		let level = 1;
		let threshold = 100;

		while (xp >= threshold && level < 50) {
			level++;
			threshold += level * 100;
		}

		return level;
	}

	updateTraits(profile, experience) {
		const traits = new Set(profile.traits || []);

		if (experience.success && (experience.quality || 0) >= 90) {
			traits.add("perfectionist");
		}

		if (experience.success && (experience.duration || 0) < 2000) {
			traits.add("fast_executor");
		}

		if (!experience.success) {
			traits.add("resilient"); // يواجه الفشل ويتعلم
		}

		profile.traits = Array.from(traits);
	}

	/**
	 * 🧬 الحصول على ملف تطور وكيل
	 */
	getAgentProfile(agentKey) {
		const base = this.experienceBank.summarizeAgent(agentKey);
		const evo = this.evolution.agents[agentKey] || {
			xp: 0,
			level: 1,
			streak: 0,
			traits: [],
			specialties: {}
		};

		return {
			...base,
			xp: evo.xp,
			level: evo.level,
			streak: evo.streak,
			traits: evo.traits,
			specialties: evo.specialties
		};
	}
}

/**
 * ❌ MistakeLearningEngine - التعلم من الأخطاء
 * يحول الأخطاء المتكررة إلى "قواعد ذهبية" يتجنبها الوكلاء
 */
class MistakeLearningEngine {
	constructor(experienceBank) {
		this.experienceBank = experienceBank;
		this.mistakesFile = path.join(DATA_LEARNING_DIR, "common_mistakes.json");
		this.mistakes = {
			patterns: [], // قائمة بأنماط الأخطاء
			lastUpdated: null
		};

		this.load();
	}

	load() {
		if (!this.mistakesFile) { console.warn('[MistakeLearning] ⚠️ no writable dir; running in-memory'); return; }
		const tryLoad = () => {
			try { fse.ensureDirSync(path.dirname(this.mistakesFile)); } catch {}
			if (fs.existsSync(this.mistakesFile)) {
				const raw = fs.readFileSync(this.mistakesFile, 'utf8');
				if (raw.trim()) this.mistakes = JSON.parse(raw);
			}
		};
		try {
			tryLoad();
		} catch (e1) {
			try {
				const altDir = _safeResolveDataDir('learning');
				if (!altDir) { console.warn('[MistakeLearning] ⚠️ filesystem unavailable; staying in-memory'); return; }
				this.mistakesFile = path.join(altDir, 'common_mistakes.json');
				tryLoad();
				console.warn('[MistakeLearning] ⚠️ Relocated data file to:', altDir);
			} catch (e2) {
				console.warn('[MistakeLearning] ⚠️ staying in-memory (load failed):', e2.message);
			}
		}
	}

	save() {
		if (!this.mistakesFile) return; // in-memory mode
		const doSave = () => {
			this.mistakes.lastUpdated = Date.now();
			try { fse.ensureDirSync(path.dirname(this.mistakesFile)); } catch {}
			fs.writeFileSync(this.mistakesFile, JSON.stringify(this.mistakes, null, 2));
		};
		try {
			doSave();
		} catch (e1) {
			try {
				const altDir = _safeResolveDataDir('learning');
				if (!altDir) { console.warn('[MistakeLearning] ⚠️ cannot save; staying in-memory'); return; }
				this.mistakesFile = path.join(altDir, 'common_mistakes.json');
				doSave();
			} catch (e2) {
				console.warn('[MistakeLearning] ⚠️ save failed (non-fatal):', e2.message);
			}
		}
	}

	/**
	 * 🧨 تسجيل خطأ وتحليله
	 */
	recordMistake(agentKey, error, context = {}) {
		const msg = String(error?.message || error || "").toLowerCase();
		if (!msg || msg.length < 5) return;

		const patternKey = this.extractPatternKey(msg);
		if (!patternKey) return;

		let pattern = this.mistakes.patterns.find(p => p.key === patternKey);
		if (!pattern) {
			pattern = {
				key: patternKey,
				samples: [],
				count: 0,
				agents: {},
				lastOccurred: null,
				prevention: knowledgeGraph?.generatePrevention?.(error) || 'أضف معالجة أخطاء أفضل',
				severity: this.estimateSeverity(msg)
			};
			this.mistakes.patterns.push(pattern);
		}

		pattern.count++;
		pattern.lastOccurred = Date.now();
		pattern.agents[agentKey] = (pattern.agents[agentKey] || 0) + 1;

		if (pattern.samples.length < 5) {
			pattern.samples.push({
				agentKey,
				message: msg.substring(0, 200),
				context: short(JSON.stringify(context || {}), 300),
				timestamp: Date.now()
			});
		}

		// تنظيف: الاحتفاظ فقط بأعلى 50 نمط
		this.mistakes.patterns.sort((a, b) => b.count - a.count);
		if (this.mistakes.patterns.length > 50) {
			this.mistakes.patterns = this.mistakes.patterns.slice(0, 50);
		}
	}

	extractPatternKey(msg) {
		if (msg.includes("timeout")) return "timeout_error";
		if (msg.includes("network")) return "network_error";
		if (msg.includes("syntax")) return "syntax_error";
		if (msg.includes("referenceerror")) return "reference_error";
		if (msg.includes("typeerror")) return "type_error";
		if (msg.includes("validation")) return "validation_error";
		if (msg.includes("database")) return "database_error";
		if (msg.includes("auth") || msg.includes("unauthorized")) return "auth_error";
		if (msg.includes("not found")) return "not_found";
		if (msg.includes("rate limit")) return "rate_limit";

		// fallback: أول 3 كلمات
		const words = msg.split(/\s+/).slice(0, 3).join(" ");
		return words || null;
	}

	estimateSeverity(msg) {
		if (msg.includes("crash") || msg.includes("fatal") || msg.includes("security")) return "critical";
		if (msg.includes("timeout") || msg.includes("network")) return "high";
		if (msg.includes("validation") || msg.includes("not found")) return "medium";
		return "low";
	}

	/**
	 * 🧯 الحصول على إرشادات الوقاية لوكيل معين
	 */
	getPreventionGuidelines(agentKey) {
		const relevant = this.mistakes.patterns.filter(p => p.agents[agentKey]);
		const sorted = relevant.sort((a, b) => b.count - a.count);

		return sorted.slice(0, 10).map(p => ({
			key: p.key,
			severity: p.severity,
			prevention: p.prevention,
			occurrences: p.count,
			yourOccurrences: p.agents[agentKey] || 0
		}));
	}

	/**
	 * 🧯 توليد نص تعليمات للوقاية
	 */
	generatePreventionPrompt(agentKey) {
		const guides = this.getPreventionGuidelines(agentKey);
		if (!guides.length) return "";

		let prompt = `\n\n⚠️ **تعليمات خاصة لك (مبنية على أخطائك السابقة):**\n`;
		guides.forEach(g => {
			prompt += `- (${g.severity}) ${g.prevention} [ظهرت ${g.occurrences} مرات، عندك ${g.yourOccurrences}]\n`;
		});

		return prompt;
	}
}

/**
 * 🧠 AdaptiveLearningManager - المدير العام للتعلم التكيفي
 */
class AdaptiveLearningManager {
	constructor() {
		this.experienceBank = new ExperienceBank();
		this.skillEvolution = new SkillEvolutionEngine(this.experienceBank);
		this.mistakeLearning = new MistakeLearningEngine(this.experienceBank);

		// ربط مع DeepCognition إن وجد
	}

	/**
	 * 🧾 تسجيل تجربة كاملة لوكيل
	 */
	async logAgentExperience({
		agentKey,
		projectType,
		taskDescription,
		input,
		output,
		success,
		quality,
		duration,
		metadata = {},
		expectedOutcome = null,
		actualOutcome = null
	}) {
		// 1) سجل في بنك الخبرات
		const expId = this.experienceBank.recordExperience({
			agentKey,
			projectType,
			taskDescription,
			inputSummary: input,
			outputSummary: output,
			success,
			quality,
			duration,
			metadata
		});

		// 2) حدث مستوى الوكيل
		const profile = this.skillEvolution.updateAgentProgress(agentKey, {
			agentKey,
			projectType,
			success,
			quality,
			duration
		});

		// 3) مراجعة ذاتية (اختيارية لكن مفيدة)
		if (expectedOutcome || actualOutcome) {
			await this.selfReflection.reflect(
				output || taskDescription || input,
				expectedOutcome,
				actualOutcome,
				AGENTS[agentKey]?.name || agentKey
			);
		}

		// 4) حفظ كل شيء
		this.experienceBank.save();
		this.skillEvolution.save();

		return { expId, profile };
	}

	/**
	 * ❌ تسجيل خطأ وتحديث أنماط الأخطاء
	 */
	recordAgentError(agentKey, error, context = {}) {
		this.mistakeLearning.recordMistake(agentKey, error, context);
		this.mistakeLearning.save();
	}

	/**
	 * 📌 الحصول على "توجيه تعلّمي" ليُحقن في برومبت الوكيل
	 */
	getLearningGuidance(agentKey, projectType = "general") {
		const profile = this.skillEvolution.getAgentProfile(agentKey);
		const bestExps = this.experienceBank.getBestExperiences(agentKey, projectType, 3);
		const preventions = this.mistakeLearning.getPreventionGuidelines(agentKey);

		let guidance = `\n\n📚 **تعليمات تعلم ذاتي (${profile.agentKey}):**\n`;
		guidance += `- المستوى الحالي: ${profile.level} (XP: ${profile.xp})\n`;
		guidance += `- معدل النجاح: ${profile.successRate}\n`;

		if (profile.traits?.length) {
			guidance += `- سماتك الحالية: ${profile.traits.join(', ')}\n`;
		}

		if (bestExps.length) {
			guidance += `\n✅ **تجارب ناجحة سابقة في مشاريع مشابهة:**\n`;
			bestExps.forEach((e, idx) => {
				guidance += `  ${idx + 1}) ${e.task} (جودة: ${e.quality || 'N/A'})\n`;
			});
		}

		if (preventions.length) {
			guidance += `\n🧯 **أشياء يجب تجنبها بناءً على أخطائك السابقة:**\n`;
			preventions.slice(0, 5).forEach(p => {
				guidance += `- (${p.severity}) ${p.prevention}\n`;
			});
		}

		return guidance;
	}

	/**
	 * 🧠 حقن التعلّم داخل برومبت الوكيل
	 */
	injectLearningIntoPrompt(agentKey, basePrompt, projectType = "general") {
		const learning = this.getLearningGuidance(agentKey, projectType);
		return basePrompt + learning;
	}

	/**
	 * 📊 إحصائيات عامة
	 */
	getStats() {
		const agents = Object.keys(AGENTS || {});
		const profiles = agents.map(a => this.skillEvolution.getAgentProfile(a));

		const avgLevel = profiles.length
			? profiles.reduce((sum, p) => sum + (p.level || 1), 0) / profiles.length
			: 1;

		return {
			experienceStats: this.experienceBank.data.stats,
			averageLevel: avgLevel.toFixed(1),
			topAgents: profiles
				.sort((a, b) => (b.level || 1) - (a.level || 1))
				.slice(0, 5)
				.map(p => ({ agentKey: p.agentKey, level: p.level, successRate: p.successRate })),
			mistakesCount: this.mistakeLearning.mistakes.patterns.length
		};
	}
}

// ═══════════════════════════════════════════════════════════════════
// 🌍 GLOBAL INSTANCES & HELPERS
// ═══════════════════════════════════════════════════════════════════



// 🔗 دوال مساعدة بسيطة للاستخدام من أي مكان في الكود:

/**
 * تسجيل تجربة لوكيل بعد تنفيذ مهمة
 */
async function recordAgentExperienceHelper(params) {
	return await adaptiveLearning.logAgentExperience(params);
}

/**
 * تسجيل خطأ لوكيل
 */
function recordAgentErrorHelper(agentKey, error, context = {}) {
	adaptiveLearning.recordAgentError(agentKey, error, context);
}

/**
 * الحصول على توصيات تعلّم لدمجها في برومبت الوكيل
 */
function getAgentLearningPrompt(agentKey, projectType = "general") {
	return adaptiveLearning.getLearningGuidance(agentKey, projectType);
}

globalThis.recordAgentExperienceHelper = recordAgentExperienceHelper;
globalThis.recordAgentErrorHelper = recordAgentErrorHelper;
globalThis.getAgentLearningPrompt = getAgentLearningPrompt;
export { 
    ExperienceBank, 
    SkillEvolutionEngine, 
    MistakeLearningEngine, 
    AdaptiveLearningManager,
    recordAgentExperienceHelper,
    recordAgentErrorHelper,
    getAgentLearningPrompt
};