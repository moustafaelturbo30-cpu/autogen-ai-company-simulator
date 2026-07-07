// config/presets.js
// ═══════════════════════════════════════════════════════════════════
// 🎭 PRESETS — ربط نية المستخدم (intent) بنمط سلوك + permission mode
// ═══════════════════════════════════════════════════════════════════
// منقول من claw-code (Rust: claw-analog/src/lib.rs — Preset enum +
// infer_preset_from_prompt). متadapt لـ Quantum-IDE بأسماء الوكلاء
// الموجودة في INTENT_AGENT_MAP و AgentRegistry.
//
// الفكرة: لما المستخدم يقول "اعمل audit للحماية" → تلقائياً نطبّق
// preset Audit = read-only mode + وكيل الأمن + system prompt يركّز على
// الأمان. كده الوكيل مش هيعدّل أي حاجة بالغلط وقت المراجعة.
// ═══════════════════════════════════════════════════════════════════

import { PermissionMode } from './permission.config.js';

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🎚️ Preset enum
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export const Preset = Object.freeze({
	None:      'none',      // لا preset — الـ default الحالي
	Audit:     'audit',     // مراجعة أمنية → ReadOnly + تركيز على الأمان
	Explain:   'explain',   // شرح وتعليم → ReadOnly
	Implement: 'implement', // تنفيذ وتعديل كود → WorkspaceWrite
});

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 📋 تعريف كل preset: permission mode + agent + system prompt bias
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export const PRESET_CONFIG = Object.freeze({
	[Preset.None]: {
		permissionMode: null,       // لا override — يستخدم الـ active mode
		agent: null,                // لا override على الـ agent routing
		extraSystem: null,
	},
	[Preset.Audit]: {
		// 🔒 مراجعة أمنية: read-only بالقوة، أي محاولة تعديل بتترفض
		permissionMode: PermissionMode.ReadOnly,
		// وكيل الأمن/المراجعة — omar (security) أو huda (review)
		agent: 'huda',
		extraSystem:
			'Preset: audit — prioritize security, correctness, and suspicious patterns; ' +
			'cite file paths and evidence; prefer read-only investigation. ' +
			'لا تعدّل أي ملفات. ركّز على إيجاد المشاكل الأمنية والثغرات.',
	},
	[Preset.Explain]: {
		// 📖 شرح وتعليم: read-only
		permissionMode: PermissionMode.ReadOnly,
		// khalid (المهندس المعماري) أفضل في الشرح المعماري
		agent: 'khalid',
		extraSystem:
			'Preset: explain — teach clearly; define terms; ground claims in repository content; ' +
			'avoid unnecessary jargon. اشرح الكود والإجراءات بوضوح.',
	},
	[Preset.Implement]: {
		// 🔧 تنفيذ وتعديل: workspace-write
		permissionMode: PermissionMode.WorkspaceWrite,
		// genius (Full Stack) هو المنفذ الرئيسي
		agent: 'genius',
		extraSystem:
			'Preset: implement — make focused edits; read before writing when unsure; ' +
			'keep changes small and explain what you changed.',
	},
});

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🧠 inferPresetFromPrompt — كشف الـ preset من نص المستخدم
// (ترجمة infer_preset_from_prompt من claw-code + إضافة عربي مصري)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// أولوية الكشف (نفس ترتيب claw-code):
//   1. Audit (أعلى أولوية — الأمان يكسب)
//   2. Implement (الكلمات الدالة على العمل)
//   3. Explain (أسئلة الشرح)
//   4. None (fallback)
const AUDIT_HITS = [
	'audit', 'security', 'secure', 'vuln', 'vulnerability', 'threat',
	'pentest', 'pen-test',
	// عربي/مصري
	'تدقيق', 'امان', 'أمان', 'آمان', 'حماية', 'ثغرة', 'ثغرات',
	'اختراق', 'فحص أمني',
];
const IMPLEMENT_HITS = [
	'implement', 'add', 'build', 'create', 'change', 'update', 'refactor',
	'optimize', 'fix', 'bug', 'feature',
	// عربي/مصري
	'اعمل', 'ابن', 'ابني', 'اصنع', 'انشئ', 'أنشئ', 'اكتب', 'طور', 'تطوير',
	'ضيف', 'أضيف', 'عدّل', 'عدل', 'غيّر', 'غير', 'اصلح', 'أصلح', 'باج',
	'فيتشر', 'ميزة', 'رفاكتور', 'تحسين', 'بناء',
];
const EXPLAIN_HITS = [
	'explain', 'why', 'how', 'what is', 'help me understand',
	// عربي/مصري
	'اشرح', 'يشرح', 'ليه', 'ليه', 'كيف', 'ازاي', 'إزاي', 'ايه', 'إيه',
	'ايش', 'فين', 'مين', 'متفهمنيش', 'ساعدني افهم', 'عرفني',
];

/**
 * يستنتج preset معقول من أول رسالة للمستخدم.
 * متعمّد heuristic ومحافظ (conservative) — نفس روح claw-code.
 * @param {string} prompt
 * @returns {string} Preset.*
 */
export function inferPresetFromPrompt(prompt) {
	const p = (prompt || '').trim().toLowerCase();
	if (p === '') return Preset.None;

	// 1) Audit له الأولوية القصوى (الأمان يكسب دايماً)
	if (AUDIT_HITS.some(k => p.includes(k))) return Preset.Audit;

	// 2) Implement intent (do work / change code)
	if (IMPLEMENT_HITS.some(k => p.includes(k))) return Preset.Implement;

	// 3) Explain intent
	if (EXPLAIN_HITS.some(k => p.includes(k))) return Preset.Explain;

	// 4) fallback
	return Preset.None;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🔧 دوال مساعدة للتكامل مع stream.routes.js
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━══━━━━━━━━━━━━━━━━━━━━━

/**
 * يجيب تكوين preset كامل (permission mode + agent + extra system).
 * @param {string} preset - Preset.*
 * @returns {object|null} — { permissionMode, agent, extraSystem } أو null لـ None
 */
export function getPresetConfig(preset) {
	const cfg = PRESET_CONFIG[preset];
	if (!cfg || preset === Preset.None) return null;
	return cfg;
}

/**
 * يقرّر الـ agent الفعلي: preset override لو موجود، وإلا الـ fallback.
 * @param {string} presetAgent - cfg.agent من preset (ممكن null)
 * @param {string} fallback - الـ agent اللي حدّده الـ intent router
 * @returns {string}
 */
export function resolveAgent(presetAgent, fallback) {
	return presetAgent || fallback || 'genius';
}

/**
 * يقرّر الـ permission mode الفعلي: preset override لو موجود، وإلا active mode.
 * @param {number|null} presetMode - cfg.permissionMode من preset (ممكن null)
 * @param {number} activeMode - الـ active mode الحالي
 * @returns {number}
 */
export function resolvePermissionMode(presetMode, activeMode) {
	if (activeMode === PermissionMode.ReadOnly) {
		return PermissionMode.ReadOnly;
	}
	return activeMode;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 📤 Exports
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
export {
	AUDIT_HITS,
	IMPLEMENT_HITS,
	EXPLAIN_HITS,
};
