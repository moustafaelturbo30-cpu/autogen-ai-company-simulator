// core/permissions.js
// ═══════════════════════════════════════════════════════════════════
// 🛡️ PERMISSION ENFORCER — طبقة فرض الصلاحيات قبل تنفيذ أي أداة
// ═══════════════════════════════════════════════════════════════════
// منقول من claw-code (Rust: permissions.rs + permission_enforcer.rs)
// ومتadapt لـ Quantum-IDE (Node.js ESM).
//
// الفكرة الجوهرية: قبل ما أي أداة تشتغل، نسأل الـ Enforcer:
//   "هل الأداة دي مسموحة تحت الـ mode الحالي + الـ params دي؟"
// الجواب: Allowed أو Denied (مع سبب واضح يرجع للوكيل).
// ═══════════════════════════════════════════════════════════════════

import {
	PermissionMode,
	PERMISSION_MODE_STR,
	TOOL_PERMISSION_REQUIREMENTS,
	GIT_MUTATING_ACTIONS,
	getActivePermissionMode,
	getPermissionRules,
} from '../config/permission.config.js';

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 📦 EnforcementResult — نتيجة فحص الصلاحية
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/** يصنع نتيجة Allowed */
export function allowed() {
	return { outcome: 'Allowed' };
}

/** يصنع نتيجة Denied مع سبب واضح */
export function denied(tool, activeMode, requiredMode, reason) {
	return {
		outcome: 'Denied',
		tool,
		activeMode: PERMISSION_MODE_STR[activeMode] ?? String(activeMode),
		requiredMode: PERMISSION_MODE_STR[requiredMode] ?? String(requiredMode),
		reason,
	};
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🔍 Rule parsing & matching (ترجمة PermissionRule من Rust)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// الصيغة: "toolName" | "toolName(content)" | "toolName(prefix:*)"

/**
 * Parses one rule string → { toolName, matcher }
 * matcher = { kind: 'Any' } | { kind: 'Exact', value } | { kind: 'Prefix', value }
 */
function parseRule(raw) {
	const trimmed = (raw || '').trim();
	if (!trimmed) return null;

	// دور على أول قوس مفتوح غير escaped وآخر قوس مقفول غير escaped
	const open = _findFirstUnescaped(trimmed, '(');
	const close = _findLastUnescaped(trimmed, ')');

	if (open !== -1 && close !== -1 && close === trimmed.length - 1 && open < close) {
		const toolName = trimmed.slice(0, open).trim().toLowerCase();
		const content = trimmed.slice(open + 1, close);
		if (toolName) {
			return { raw: trimmed, toolName, matcher: _parseMatcher(content) };
		}
	}

	return { raw: trimmed, toolName: trimmed.toLowerCase(), matcher: { kind: 'Any' } };
}

function _parseMatcher(content) {
	const unescaped = content
		.trim()
		.replace(/\\\(/g, '(')
		.replace(/\\\)/g, ')')
		.replace(/\\\\/g, '\\');
	if (unescaped === '' || unescaped === '*') return { kind: 'Any' };
	if (unescaped.endsWith(':*')) return { kind: 'Prefix', value: unescaped.slice(0, -2) };
	return { kind: 'Exact', value: unescaped };
}

function _findFirstUnescaped(value, needle) {
	let escaped = false;
	for (let i = 0; i < value.length; i++) {
		const ch = value[i];
		if (ch === '\\') { escaped = !escaped; continue; }
		if (ch === needle && !escaped) return i;
		escaped = false;
	}
	return -1;
}

function _findLastUnescaped(value, needle) {
	for (let i = value.length - 1; i >= 0; i--) {
		if (value[i] !== needle) continue;
		// عدّ الـ backslashes قبله
		let backslashes = 0;
		for (let j = i - 1; j >= 0 && value[j] === '\\'; j--) backslashes++;
		if (backslashes % 2 === 0) return i;
	}
	return -1;
}

/**
 * يستخرج "الموضوع" (subject) من params الأداة عشان نقارنه بالقاعدة.
 * يدوّر على: command, path, file_path, filePath, source, destination,
 *           url, pattern, code, message, action, query.
 */
function extractSubject(params) {
	if (!params || typeof params !== 'object') return null;
	const keys = [
		'command', 'path', 'file_path', 'filePath', 'file',
		'source', 'destination', 'url', 'pattern', 'code', 'message',
		'action', 'query', 'name', 'fileA', 'fileB',
	];
	for (const k of keys) {
		const v = params[k];
		if (typeof v === 'string' && v.length > 0) return v;
	}
	return null;
}

/** هل الـ rule دي بتطابق الأداة + الـ params؟ */
function ruleMatches(rule, toolName, params) {
	if (rule.toolName !== toolName.toLowerCase()) return false;
	const subject = extractSubject(params);
	switch (rule.matcher.kind) {
		case 'Any':   return true;
		case 'Exact': return subject === rule.matcher.value;
		case 'Prefix': return typeof subject === 'string' && subject.startsWith(rule.matcher.value);
	}
	return false;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🎛️ Required mode resolver — يحدّد المتطلب الفعلي للأداة
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
/**
 * يجيب المتطلب المطلوب لأداة مع params معيّنة.
 * بعض الأدوات (bash, git) متطلبها ديناميكي حسب المحتوى.
 * ('bash' الاسم الـ internal بعد نقل Open Code shell tool، 'run_command' و 'sh' aliases)
 *
 * @param {string} toolName
 * @param {object} params
 * @param {function} [opts.isReadOnlyCommand] — heuristic لتحديد read-only (من bash-validation)
 * @returns {number} PermissionMode
 */
export function resolveRequiredMode(toolName, params, opts = {}) {
	const fallback = TOOL_PERMISSION_REQUIREMENTS[toolName];

	// bash (الاسم الأساسي بعد نقل Open Code shell tool): ديناميكي حسب نص الأمر
	// run_command و sh = legacy aliases للـ backwards compatibility
	if (toolName === 'bash' || toolName === 'run_command' || toolName === 'sh') {
		const cmd = params?.command || params?.CommandLine || params?.cmd || '';
		if (typeof opts.isReadOnlyCommand === 'function' && opts.isReadOnlyCommand(cmd)) {
			return PermissionMode.ReadOnly;
		}
		return PermissionMode.DangerFullAccess;
	}

	// git: ديناميكي حسب الـ action
	if (toolName === 'git') {
		const action = params?.action || '';
		if (GIT_MUTATING_ACTIONS.has(action)) {
			return PermissionMode.WorkspaceWrite;
		}
		return PermissionMode.ReadOnly;
	}

	// الأدوات اللي بتعدّل الملفات من برّه الـ workspace (delete/rename على .env مثلاً)
	// ممكن تترفع لـ DangerFullAccess لاحقاً عبر rules، بس fallback هنا:
	return fallback ?? PermissionMode.DangerFullAccess;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🏛️ PermissionEnforcer — الفئة الأساسية
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━══━━━━━━━━━━━━━━━━━━━━━━━━━

export class PermissionEnforcer {
	/**
	 * @param {object} [opts]
	 * @param {function} [opts.isReadOnlyCommand] — heuristic للأوامر read-only
	 * @param {object} [opts.workspaceRoot] — مسار الـ workspace للـ file checks
	 */
	constructor(opts = {}) {
		this.isReadOnlyCommand = opts.isReadOnlyCommand || null;
		this.workspaceRoot = opts.workspaceRoot || null;
	}

	/**
	 * فحص رئيسي: هل الأداة مسموحة؟
	 *
	 * @param {string} toolName
	 * @param {object} params
	 * @returns {{ outcome: 'Allowed' } | { outcome: 'Denied', tool, activeMode, requiredMode, reason }}
	 */
	check(toolName, params = {}) {
		const activeMode = getActivePermissionMode();
		const rules = getPermissionRules();

		// ── 1) denied_tools (unconditional block) ──
		if (rules.deniedTools.includes(toolName.toLowerCase())) {
			return denied(toolName, activeMode, PermissionMode.ReadOnly,
				`Tool '${toolName}' has been denied by denied_tools configuration.`);
		}

		// ── 2) deny rules ──
		for (const raw of rules.deny) {
			const rule = parseRule(raw);
			if (rule && ruleMatches(rule, toolName, params)) {
				return denied(toolName, activeMode, PermissionMode.ReadOnly,
					`Permission to use ${toolName} has been denied by rule '${rule.raw}'.`);
			}
		}

		// ── 3) ask rules (بتطلب موافقة) ──
		// في النسخة دي (بلا prompter تفاعلي)، ask = Denied مع سبب واضح.
		// لما نضيف UI prompt في phase لاحقة، هنا هنطرح السؤال.
		for (const raw of rules.ask) {
			const rule = parseRule(raw);
			if (rule && ruleMatches(rule, toolName, params)) {
				return denied(toolName, activeMode, PermissionMode.DangerFullAccess,
					`Tool '${toolName}' requires approval due to ask rule '${rule.raw}'. ` +
					`Please approve via the UI prompt or remove the ask rule.`);
			}
		}

		// ── 4) allow rules (بتسمح حتى لو الـ mode أقل) ──
		for (const raw of rules.allow) {
			const rule = parseRule(raw);
			if (rule && ruleMatches(rule, toolName, params)) {
				return allowed();
			}
		}

		// ── 5) Allow mode = كل حاجة مسموحة ──
		if (activeMode === PermissionMode.Allow) {
			return allowed();
		}

		// ── 6) مقارنة active vs required ──
		const requiredMode = resolveRequiredMode(toolName, params, {
			isReadOnlyCommand: this.isReadOnlyCommand,
		});

		// Prompt mode: بيدّي للـ caller يطرح السؤال؛ هنا بدون prompter = Denied
		if (activeMode === PermissionMode.Prompt) {
			return denied(toolName, activeMode, requiredMode,
				`Tool '${toolName}' requires interactive approval (prompt mode).`);
		}

		// الـ mode الهرمي: active >= required → Allowed
		if (activeMode >= requiredMode) {
			return allowed();
		}

		// ── 7) Denied: active < required ──
		return denied(toolName, activeMode, requiredMode,
			`Tool '${toolName}' requires ${PERMISSION_MODE_STR[requiredMode]} permission; ` +
			`current mode is ${PERMISSION_MODE_STR[activeMode]}.`);
	}

	/**
	 * فحص مخصوص لكتابة ملف — يتحقق كمان من الـ workspace boundary.
	 * @param {string} absPath - المسار المطلق
	 * @returns {EnforcementResult}
	 */
	checkFileWrite(absPath) {
		const activeMode = getActivePermissionMode();
		const root = this.workspaceRoot;

		if (activeMode === PermissionMode.Allow || activeMode === PermissionMode.DangerFullAccess) {
			return allowed();
		}

		if (activeMode === PermissionMode.ReadOnly) {
			return denied('write_file', activeMode, PermissionMode.WorkspaceWrite,
				`File writes are not allowed in 'read-only' mode.`);
		}

		if (activeMode === PermissionMode.Prompt) {
			return denied('write_file', activeMode, PermissionMode.WorkspaceWrite,
				`File write requires confirmation in prompt mode.`);
		}

		// WorkspaceWrite: لازم جوه الـ workspace
		if (!root) {
			// مفيش root معروف — اسمح (الـ tools الفردية هتتحقق)
			return allowed();
		}
		if (isWithinWorkspace(absPath, root)) {
			return allowed();
		}
		return denied('write_file', activeMode, PermissionMode.DangerFullAccess,
			`Path '${absPath}' is outside workspace root '${root}'.`);
	}

	/** اختصار: هل الأداة مسموحة؟ */
	isAllowed(toolName, params = {}) {
		return this.check(toolName, params).outcome === 'Allowed';
	}

	/** الـ mode النشط */
	activeMode() {
		return getActivePermissionMode();
	}
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🧱 Workspace Jail — حماية الـ path traversal
// (ترجمة is_within_workspace + lexically_normalize من Rust)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/**
 * يطوي `.` و `..` segments بدون ما يلمس الـ filesystem.
 * `..` اللي بترفع فوق الـ root بـ clamp عند الـ root.
 *
 * 🔒 Cross-platform: يتعامل مع `/` و `\` معاً (Unix + Windows).
 * (المشكلة الأصلية من claw-code كانت Unix-only؛ Quantum-IDE بيشتغل
 *  على WSL/Windows فلازم ندعم الاتنين.)
 *
 * @param {string} p
 * @returns {string}
 */
export function lexicallyNormalize(p) {
	// حافظ على الـ prefix المطلق: `/` (Unix) أو `C:\` / `\\server\` (Windows)
	let prefix = '';
	let rest = p;
	// UNC paths: \\server\share\...
	if (/^[/\\]{2}[^/\\]+[/\\][^/\\]+[/\\]?/.test(p)) {
		const m = p.match(/^[/\\]{2}[^/\\]+[/\\][^/\\]+([/\\]?)/);
		prefix = m[0];
		rest = p.slice(prefix.length);
	} else if (/^[A-Za-z]:[/\\]/.test(p)) {
		// Windows drive: C:\  أو C:/
		const m = p.match(/^([A-Za-z]:)([/\\])/);
		prefix = m[1] + m[2];
		rest = p.slice(prefix.length);
	} else if (p.startsWith('/') || p.startsWith('\\')) {
		prefix = p[0];
		rest = p.slice(1);
	}

	// اتقسم على `/` أو `\`
	const stack = [];
	for (const component of rest.split(/[/\\]/)) {
		if (component === '' || component === '.') continue;
		if (component === '..') { stack.pop(); continue; }
		stack.push(component);
	}
	const joined = stack.join('/');
	return prefix ? `${prefix}${joined}` : joined;
}

/**
 * فحص workspace boundary آمن ضد الـ `..` traversal.
 * يعمل normalize lexically قبل المقارنة (مش string prefix ساذج).
 *
 * 🔒 Cross-platform: يتعامل مع `/` و `\`.
 *
 * @param {string} path - المسار المطلق (أو relative لـ workspaceRoot)
 * @param {string} workspaceRoot - جذر الـ workspace
 * @returns {boolean}
 */
export function isWithinWorkspace(path, workspaceRoot) {
	// لو الـ path مطلق (Unix / أو Windows drive/UNC) نستخدمه؛ غير كده نضمّه للـ root
	const isPathAbs = path.startsWith('/') || path.startsWith('\\') ||
		/^[A-Za-z]:[/\\]/.test(path) || /^[/\\]{2}/.test(path);
	const combined = isPathAbs ? path : `${workspaceRoot}/${path}`;
	const normalized = lexicallyNormalize(combined);
	const root = lexicallyNormalize(workspaceRoot);
	const rootWithSlash = root.endsWith('/') ? root : `${root}/`;
	return normalized === root || normalized.startsWith(rootWithSlash);
}

/**
 * يتحقق إن المسار النسبي سليم (مفيش backslashes ولا `..` ولا absolute).
 * يرفض Windows backslash paths زي Rust (anti-bypass).
 * @param {string} rel
 * @returns {{ ok: true } | { ok: false, reason: string }}
 */
export function validateRelPath(rel) {
	if (typeof rel !== 'string' || rel.length === 0) {
		return { ok: false, reason: 'path is empty' };
	}
	// Windows backslash traversal bypass: "..\\x" بـ components واحدة في Unix
	if (rel.includes('\\')) {
		return { ok: false, reason: 'path must not contain backslashes' };
	}
	const parts = rel.split('/');
	for (const part of parts) {
		if (part === '..') {
			return { ok: false, reason: "path must not contain '..' (parent traversal)" };
		}
		if (part === '') continue; // leading/trailing/double slash — اسمح
	}
	if (rel.startsWith('/')) {
		return { ok: false, reason: 'path must be relative (no leading /)' };
	}
	return { ok: true };
}

/**
 * يربط root + rel بأمان، بعد التحقق من rel.
 * @param {string} root
 * @param {string} rel
 * @returns {{ ok: true, path: string } | { ok: false, reason: string }}
 */
export function joinUnderRoot(root, rel) {
	const v = validateRelPath(rel);
	if (!v.ok) return v;
	// استخدام path.join العادي آمن بعد فحص rel
	const path = require('path');
	return { ok: true, path: path.join(root, rel) };
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🌍 Singleton + factory
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

let _enforcerInstance = null;

/**
 * يجيب/يصنع singleton enforcer (يستخدم في كل الـ ToolManager).
 * @param {object} [opts]
 */
export function getEnforcer(opts = {}) {
	if (!_enforcerInstance) {
		_enforcerInstance = new PermissionEnforcer(opts);
	} else if (opts.workspaceRoot) {
		// تحديث الـ workspace لو اتغيّر
		_enforcerInstance.workspaceRoot = opts.workspaceRoot;
	}
	return _enforcerInstance;
}

/** إعادة تعيين الـ singleton (للـ tests) */
export function _resetEnforcer() {
	_enforcerInstance = null;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 📤 Exports
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
export {
	PermissionMode,          // re-export لراحة الاستيراد
	PERMISSION_MODE_STR,
};
