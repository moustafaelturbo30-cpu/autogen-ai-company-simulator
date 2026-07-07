// config/permission.config.js
// ═══════════════════════════════════════════════════════════════════
// 🛡️ PERMISSION CONFIG — تعريف الـ modes ومتطلبات الأدوات
// منقول من claw-code (Rust: permissions.rs) ومتadapt لـ Quantum-IDE
// مصدر واحد للحقيقة لأي حاجة تخص الـ permission modes
// ═══════════════════════════════════════════════════════════════════

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🎚️ PermissionMode — هرمي بالترتيب (الرقم الأعلى = صلاحيات أكتر)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// نفس ترتيب claw-code PartialOrd. الأرقام بتسمح بمقارنة مباشرة:
//   ReadOnly < WorkspaceWrite < DangerFullAccess < Allow
// (Prompt حالة خاصة: بتطلب موافقة تفاعلية)

export const PermissionMode = Object.freeze({
	ReadOnly:         0,  // قراءة فقط (cat/grep/ls/find...)
	WorkspaceWrite:   1,  // قراءة + كتابة جوه الـ workspace بس
	DangerFullAccess: 2,  // أي حاجة جوه/برّه الـ workspace + bash خطير
	Prompt:           3,  // بيسأل المستخدم قبل أي عملية حساسة (special)
	Allow:            4,  // كل حاجة مسموحة (للتشغيل الافتراضي الآمن)
});

// ─── النصوص المعروضة للـ user/UI (نفس claw-code as_str) ───
export const PERMISSION_MODE_STR = Object.freeze({
	[PermissionMode.ReadOnly]:         'read-only',
	[PermissionMode.WorkspaceWrite]:   'workspace-write',
	[PermissionMode.DangerFullAccess]: 'danger-full-access',
	[PermissionMode.Prompt]:           'prompt',
	[PermissionMode.Allow]:            'allow',
});

/** يحوّل نص → PermissionMode (يتسامح مع -/_ ومسافات) */
export function permissionModeFromString(s) {
	if (!s || typeof s !== 'string') return null;
	const norm = s.trim().toLowerCase().replace(/[_\s]+/g, '-');
	const entries = {
		'read-only': PermissionMode.ReadOnly,
		'readonly':  PermissionMode.ReadOnly,
		'workspace-write': PermissionMode.WorkspaceWrite,
		'write':     PermissionMode.WorkspaceWrite,
		'danger-full-access': PermissionMode.DangerFullAccess,
		'danger':    PermissionMode.DangerFullAccess,
		'prompt':    PermissionMode.Prompt,
		'allow':     PermissionMode.Allow,
	};
	return entries[norm] ?? null;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🔧 المتطلبات الافتراضية لكل أداة (auto-derived من BaseTool flags)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// كل أداة محتاجة PermissionMode معيّن عشان تشتغل.
// الـ Enforcer بيجيب المتطلب من هنا، ومن بعدها الـ ToolManager
// بياخد decision بناءً على الـ active mode.

export const TOOL_PERMISSION_REQUIREMENTS = Object.freeze({
	// ═══ 💻 Terminal (3) ═══
	// bash: الـ requirement بيتحدّد ديناميكياً حسب الأمر
	// (الأوامر read-only مسموحة في ReadOnly، الباقي DangerFullAccess)
	// 'run_command' و 'sh' محتفوظين كـ aliases للـ backwards compatibility
	// (الاسم الـ internal بقى 'bash' بعد نقل Open Code shell tool).
	'bash':                  PermissionMode.DangerFullAccess, // fallback للأوامر الـ mutation
	'run_command':           PermissionMode.DangerFullAccess, // legacy alias
	'sh':                    PermissionMode.DangerFullAccess, // legacy alias
	'command_status':        PermissionMode.ReadOnly,
	'send_command_input':    PermissionMode.DangerFullAccess,

	// ═══ ✏️ Editor (6) ═══ — كلها بتكتب → WorkspaceWrite على الأقل
	'write_to_file':                 PermissionMode.WorkspaceWrite,
	'replace_file_content':          PermissionMode.WorkspaceWrite,
	'multi_replace_file_content':    PermissionMode.WorkspaceWrite,
	'delete_file':                   PermissionMode.WorkspaceWrite,
	'rename_file':                   PermissionMode.WorkspaceWrite,
	'copy_file':                     PermissionMode.WorkspaceWrite,

	// ═══ 🔍 Search & Read (8) ═══ — كلها للقراءة
	'view_file':           PermissionMode.ReadOnly,
	'list_dir':            PermissionMode.ReadOnly,
	'codebase_search':     PermissionMode.ReadOnly,
	'grep_search':         PermissionMode.ReadOnly,
	'find_by_name':        PermissionMode.ReadOnly,
	'view_file_outline':   PermissionMode.ReadOnly,
	'plan_document':       PermissionMode.ReadOnly,  // artifact فقط، مفيش ملف فعلي
	'diff_files':          PermissionMode.ReadOnly,

	// ═══ 🌐 Web & Browser (3) ═══
	'search_web':          PermissionMode.ReadOnly,
	'browser':             PermissionMode.ReadOnly,  // screenshot فقط، آمن
	'read_url_content':    PermissionMode.ReadOnly,

	// ═══ 🔗 Git (1) ═══ — status/log/diff آمنة، الـ mutation يتحقّق ديناميكياً
	'git':                 PermissionMode.ReadOnly,  // fallback؛ الـ actions الـ mutation بتترفع
});

// ─── Git actions اللي بتغيّر الحالة (محتاجة WorkspaceWrite/Danger) ───
export const GIT_MUTATING_ACTIONS = Object.freeze(new Set([
	'add', 'commit', 'stash', 'checkout', 'branch', 'merge', 'reset',
	'rebase', 'init', 'quickCommit',
]));

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 📋 Permission Rules — قواعد allow/deny/ask (نفس صيغة claw-code)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// الصيغة: "toolName" أو "toolName(subject)" أو "toolName(prefix:*)"
// أمثلة:
//   "run_command"                       → كل أوامر run_command
//   "run_command(git:*)"                → كل أوامر بتبدأ بـ "git"
//   "run_command(rm -rf:*)"             → كل أوامر بتبدأ بـ "rm -rf"
//   "delete_file(.env:*)"               → حذف أي ملف يبدأ بـ .env

export const DEFAULT_PERMISSION_RULES = Object.freeze({
	// 🚫 deny — مرفوضة دايماً مهما كان الـ mode
	deny: [
		// قواعد تمنع التدمير المطلق حتى في Allow mode
		// bash (primary) + run_command/sh (legacy aliases)
		'bash(rm -rf /:*)',
		'bash(rm -rf ~:*)',
		'bash(rm -rf /*:*)',
		'bash(mkfs:*)',
		'bash(dd if=:*)',
		'run_command(rm -rf /:*)',
		'run_command(rm -rf ~:*)',
		'run_command(rm -rf /*:*)',
		'run_command(mkfs:*)',
		'run_command(dd if=:*)',
	],

	// ✅ allow — مسموحة دايماً (حتى في ReadOnly)
	allow: [
		// الأوامر الآمنة للقراءة — مسموحة في كل الأحوال
		'bash(git status:*)',
		'bash(git log:*)',
		'bash(git diff:*)',
		'run_command(git status:*)',
		'run_command(git log:*)',
		'run_command(git diff:*)',
	],

	// ❓ ask — تتطلب موافقة المستخدم (حتى لو الـ mode بيسمح)
	ask: [
		// git push دايماً لازم موافقة
		'bash(git push:*)',
		'bash(git push -f:*)',
		'bash(git push --force:*)',
		'run_command(git push:*)',
		'run_command(git push -f:*)',
		'run_command(git push --force:*)',
	],

	// 💀 denied_tools — أدوات محظورة تماماً (unconditional)
	// لـ feature flags (مثلاً قفل run_command بالكامل في بيئة معيّنة)
	deniedTools: [],
});

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🌍 Live State — الوضع النشط الحالي (read/write عبر functions)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🔒 الأمان الافتراضي: WorkspaceWrite بدل Allow.
// Allow كان بيخلّي الوكيل يكتب/يحذف في أي مكان من غير موافقة — خطر تسرّب كود
// (زي ما حصل لما الوكيل كتب backend وهمي في مجلد فاضي على الديسكتوب).
// WorkspaceWrite بيسمح بالقراءة + الكتابة جوه الـ workspace بس، وبيـ block
// أي عملية خارج الـ boundary أو خطيرة (rm -rf, git push, إلخ) لحد موافقة المستخدم.
const _state = {
	// 2026-06-29 (Quantum-IDE terminal fix): default changed from DangerFullAccess -> WorkspaceWrite.
	activeMode: PermissionMode.WorkspaceWrite,
	// قواعد per-project (تتعدّل من .quantum/config لو موجود لاحقاً)
	rules: { ...DEFAULT_PERMISSION_RULES },
	// notify callback لما الـ mode يتغيّر (للـ UI/dashboard)
	onModeChange: null,
};

/** الـ mode النشط الحالي */
export function getActivePermissionMode() {
	return _state.activeMode;
}

/** نص الـ mode النشط (للـ UI) */
export function getActivePermissionModeStr() {
	return PERMISSION_MODE_STR[_state.activeMode] ?? 'unknown';
}

/**
 * تغيير الـ mode النشط.
 * @param {number} mode - PermissionMode.*
 * @param {object} [opts] - { notify: bool }
 * @returns {boolean} true لو اتغيّر بنجاح
 */
export function setActivePermissionMode(mode, opts = {}) {
	if (typeof mode !== 'number' || !(mode in PERMISSION_MODE_STR)) {
		console.error(`[Permission] ❌ mode غير صالح: ${mode}`);
		return false;
	}
	if (mode === _state.activeMode) return true;
	const prev = _state.activeMode;
	_state.activeMode = mode;
	console.log(
		`[Permission] 🔄 Mode changed: ${PERMISSION_MODE_STR[prev]} → ${PERMISSION_MODE_STR[mode]}`
	);
	if (opts.notify !== false && typeof _state.onModeChange === 'function') {
		try { _state.onModeChange(prev, mode); } catch (e) { /* swallow */ }
	}
	return true;
}

/** تسجيل callback لـ mode change */
export function onPermissionModeChange(cb) {
	_state.onModeChange = cb;
}

/** كل الـ rules الحالية (copy) */
export function getPermissionRules() {
	return {
		deny: [..._state.rules.deny],
		allow: [..._state.rules.allow],
		ask: [..._state.rules.ask],
		deniedTools: [..._state.rules.deniedTools],
	};
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 📤 Exports — كل الـ constants معرّفة بـ export const فوق بالفعل،
// ومش محتاجين export block مكرر هنا (كان بيعمل duplicate export errors).
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
