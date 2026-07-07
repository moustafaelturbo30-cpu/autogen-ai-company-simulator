// core/workspace-guard.js
// ═══════════════════════════════════════════════════════════════════
// 🚪 WORKSPACE GUARD — حماية من توهّم الوكيل وتسرّب الكود
// ═══════════════════════════════════════════════════════════════════
// المشكلة اللي بيحلّها: الوكيل لما اشتغل في مجلد فاضي على الديسكتوب
// هلّس وقال "أنا جوّه Quantum IDE" وكتب backend وهمي من غير موافقة.
//
// الـ guard ده بيفحص الـ workspace قبل ما الوكيل يبدأ شغله:
//   1. مش فاضي / موجود فعلاً
//   2. مش في "أماكن خطيرة" (Desktop, OneDrive, home root, temp)
//   3. فيه دلائل مشروع حقيقي (package.json أو ملفات كود)
//
// النتيجة: لو الـ workspace مش صالح → الوكيل يتـ حذّر وما يهلّسش.
// ═══════════════════════════════════════════════════════════════════

import fs from 'fs';
import path from 'path';
import os from 'os';

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 📋 إعدادات قابلة للتحكم (runtime config — يقدر المستخدم يغيّرها)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// هل نفعّل الـ validation؟ (on/off من الـ runtime config)
let _validationEnabled = true;

// الأماكن الخطيرة — الـ workspace فيها يترفض/يحذّر
// (مظبوطين للـ Windows paths الشائعة + Linux equivalents)
const DANGEROUS_PATH_PATTERNS = Object.freeze([
	// Windows Desktop / Documents / OneDrive (بصيغة WSL mount أو Windows)
	/Desktop/i,
	/Documents/i,
	/OneDrive/i,
	/Downloads/i,
	// الـ home root نفسه (مش مجلد جوّاه)
	// ملاحظة: بنطبّق ده بـ مقارنة خاصة مش pattern
]);

// دلائل المشروع الحقيقي — لو واحد منهم موجود، الـ workspace يعتبر صالح
const PROJECT_MARKERS = Object.freeze([
	'package.json',
	'tsconfig.json',
	'vite.config.ts',
	'vite.config.js',
	'.git',
	'Cargo.toml',
	'go.mod',
	'requirements.txt',
	'pyproject.toml',
	'pom.xml',
	'build.gradle',
]);

// دلائل كود حقيقي (extensions ملفات كود)
const CODE_EXTENSIONS = Object.freeze([
	'.js', '.ts', '.tsx', '.jsx', '.py', '.go', '.rs',
	'.java', '.c', '.cpp', '.cs', '.rb', '.php', '.vue', '.svelte',
]);

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🎛️ Runtime config API
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export function isValidationEnabled() { return _validationEnabled; }
export function setValidationEnabled(v) { _validationEnabled = !!v; }

export function getRuntimeConfig() {
	return {
		validationEnabled: _validationEnabled,
		dangerousPathPatterns: DANGEROUS_PATH_PATTERNS.map(r => r.source),
		projectMarkers: [...PROJECT_MARKERS],
		codeExtensions: [...CODE_EXTENSIONS],
	};
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🔍 منطق الـ validation
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/** هل الـ path هو الـ home root نفسه (ليس مجلد جوّاه)؟ */
function isHomeRoot(p, homeDir) {
	if (!p || !homeDir) return false;
	try {
		return path.resolve(p) === path.resolve(homeDir);
	} catch { return false; }
}

/** هل الـ path في مكان خطير (Desktop/OneDrive/Downloads/Documents)؟ */
function isInDangerousLocation(p) {
	if (!p) return false;
	return DANGEROUS_PATH_PATTERNS.some(re => re.test(p));
}

/** هل الـ workspace فيه دلائل مشروع حقيقي؟ */
function hasProjectMarkers(wsPath) {
	for (const marker of PROJECT_MARKERS) {
		if (fs.existsSync(path.join(wsPath, marker))) return true;
	}
	return false;
}

/** هل الـ workspace فيه أي ملفات كود؟ */
function hasCodeFiles(wsPath) {
	try {
		const entries = fs.readdirSync(wsPath, { withFileTypes: true });
		for (const entry of entries) {
			// ملف كود مباشر
			if (entry.isFile()) {
				const ext = path.extname(entry.name).toLowerCase();
				if (CODE_EXTENSIONS.includes(ext)) return true;
			}
			// مجلد فرعي فيه كود (فحص سطح واحد بس)
			if (entry.isDirectory() && !entry.name.startsWith('.') &&
				entry.name !== 'node_modules' && entry.name !== 'target') {
				try {
					const sub = fs.readdirSync(path.join(wsPath, entry.name));
					if (sub.some(f => CODE_EXTENSIONS.includes(path.extname(f).toLowerCase()))) {
						return true;
					}
				} catch { /* skip */ }
			}
		}
	} catch { /* skip */ }
	return false;
}

/**
 * نتيجة الـ validation.
 * @typedef {Object} WorkspaceValidationResult
 * @property {'valid'|'empty'|'dangerous'|'not-a-project'|'missing'} status
 * @property {string} warning — رسالة تحذير للوكيل (لو فيه مشكلة)
 * @property {boolean} shouldWarn — هل نبعت تحذير للوكيل؟
 */

/**
 * يفحص الـ workspace ويرجّع نتيجة.
 * مش بيرفض الـ request (backward compatible) — بس بيـ inject تحذير.
 *
 * @param {string} wsPath - المسار المطلق للـ workspace
 * @returns {WorkspaceValidationResult}
 */
export function validateWorkspace(wsPath) {
	// لو الـ validation متقفّل → مقبول دايماً
	if (!_validationEnabled) {
		return { status: 'valid', warning: '', shouldWarn: false };
	}

	// 1) مفيش workspace أصلاً
	if (!wsPath || typeof wsPath !== 'string' || wsPath.trim() === '') {
		return {
			status: 'empty',
			warning: '⚠️ لا يوجد workspace محدد. لا تفترض أنك في أي مشروع محدد.',
			shouldWarn: true,
		};
	}

	// 2) المسار مش موجود فعلاً على الـ filesystem
	if (!fs.existsSync(wsPath)) {
		return {
			status: 'missing',
			warning: `⚠️ المسار "${wsPath}" غير موجود. لا تفترض أنك في مشروع.`,
			shouldWarn: true,
		};
	}

	// 3) الـ home root نفسه (خطر: الوكيل يكتب في كل مكان)
	const homeDir = os.homedir();
	if (isHomeRoot(wsPath, homeDir)) {
		return {
			status: 'dangerous',
			warning: `⚠️ الـ workspace هو الـ home directory (${homeDir}). ده خطر — لا تكتب هنا. اطلب من المستخدم تحديد مجلد مشروع.`,
			shouldWarn: true,
		};
	}

	// 4) أماكن خطيرة (Desktop/OneDrive/Downloads/Documents)
	if (isInDangerousLocation(wsPath)) {
		return {
			status: 'dangerous',
			warning: `⚠️ الـ workspace "${wsPath}" في موقع غير آمن (Desktop/OneDrive/Downloads/Documents). ` +
					`لا تفترض أنك في Quantum IDE أو أي مشروع محدد. افحص الـ workspace أولاً قبل أي كتابة.`,
			shouldWarn: true,
		};
	}

	// 5) مفيش دلائل مشروع (لا package.json ولا ملفات كود)
	if (!hasProjectMarkers(wsPath) && !hasCodeFiles(wsPath)) {
		return {
			status: 'not-a-project',
			warning: `⚠️ الـ workspace "${wsPath}" لا يحتوي على دلائل مشروع برمجي ` +
					`(لا package.json ولا ملفات كود). لا تفترض أنك في Quantum IDE. ` +
					`اسأل المستخدم للتأكيد قبل أي تعديل.`,
			shouldWarn: true,
		};
	}

	return { status: 'valid', warning: '', shouldWarn: false };
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🧪 اختبارات سريعة (لو اتنفّذت مباشرة)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
export const _testInternals = {
	isInDangerousLocation,
	isHomeRoot,
	hasProjectMarkers,
	hasCodeFiles,
	DANGEROUS_PATH_PATTERNS,
	PROJECT_MARKERS,
	CODE_EXTENSIONS,
};
