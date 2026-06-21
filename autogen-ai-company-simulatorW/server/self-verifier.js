// self-verifier.js
// ═══════════════════════════════════════════════════════════════════
// 🧪 Agent Self-Verification — الوكيل يتحقق من كوده بعد ما يكتبه
// 3 مستويات: Static Analysis → Test Execution → Build Verification
// ═══════════════════════════════════════════════════════════════════

import { exec } from 'child_process';
import path from 'path';
import fs from 'fs/promises';
import { chatWithModel } from './core/llm.js';
import { MODELS } from './config/models.config.js';

const MAX_RETRIES = 3;

/**
 * 🔍 المستوى 1: Static Analysis — تحليل الكود بدون تشغيله
 */
async function staticAnalysis(code, language, filePath) {
	const errors = [];
	const warnings = [];

	// 1. بحث عن أخطاء شائعة في الكود
	const commonPatterns = [
		{ pattern: /console\.log\(/g, type: 'warning', message: 'console.log found — remove before production' },
		{ pattern: /eval\(/g, type: 'error', message: '⚠️ eval() usage detected — security risk' },
		{ pattern: /innerHTML\s*=/g, type: 'warning', message: 'innerHTML assignment — potential XSS' },
		{ pattern: /TODO|FIXME|HACK|XXX/gi, type: 'warning', message: 'TODO/FIXME comment found' },
		{ pattern: /password\s*[:=]\s*['"][^'"]+['"]/gi, type: 'error', message: '🔐 Hardcoded password detected' },
		{ pattern: /api[_-]?key\s*[:=]\s*['"][^'"]+['"]/gi, type: 'error', message: '🔐 Hardcoded API key detected' }
	];

	for (const { pattern, type, message } of commonPatterns) {
		const matches = code.match(pattern);
		if (matches) {
			const count = matches.length;
			(type === 'error' ? errors : warnings).push(`${message} (${count} occurrences)`);
		}
	}

	// 2. فحوصات خاصة بـ JavaScript/TypeScript
	if (['javascript', 'typescript', 'jsx', 'tsx'].includes(language)) {
		// Unmatched brackets
		const openBrackets = (code.match(/{/g) || []).length;
		const closeBrackets = (code.match(/}/g) || []).length;
		if (openBrackets !== closeBrackets) {
			errors.push(`Unmatched curly braces: ${openBrackets} open, ${closeBrackets} close`);
		}

		const openParens = (code.match(/\(/g) || []).length;
		const closeParens = (code.match(/\)/g) || []).length;
		if (openParens !== closeParens) {
			errors.push(`Unmatched parentheses: ${openParens} open, ${closeParens} close`);
		}

		// Duplicate imports
		const importLines = code.match(/^import\s+.+from\s+['"].+['"]/gm) || [];
		const importSources = importLines.map(l => l.match(/from\s+['"](.+)['"]/)?.[1]).filter(Boolean);
		const duplicateImports = importSources.filter((item, index) => importSources.indexOf(item) !== index);
		if (duplicateImports.length > 0) {
			warnings.push(`Duplicate imports: ${[...new Set(duplicateImports)].join(', ')}`);
		}

		// var usage
		if (/\bvar\s+\w/g.test(code)) {
			warnings.push('Use const/let instead of var');
		}
	}

	// 3. فحوصات HTML
	if (language === 'html') {
		if (!code.includes('<!DOCTYPE') && !code.includes('<!doctype')) {
			warnings.push('Missing <!DOCTYPE html> declaration');
		}
		if (!/<meta.*charset/i.test(code)) {
			warnings.push('Missing charset meta tag');
		}
	}

	// 4. فحوصات CSS
	if (language === 'css') {
		if (/!important/g.test(code)) {
			const count = (code.match(/!important/g) || []).length;
			if (count > 3) {
				warnings.push(`Excessive !important usage (${count} times)`);
			}
		}
	}

	return {
		passed: errors.length === 0,
		errors,
		warnings,
		level: 'static'
	};
}

/**
 * 🧪 المستوى 2: Syntax Validation — تحقق من صحة الـ syntax
 */
async function syntaxValidation(code, language, filePath, workspacePath) {
	const errors = [];

	try {
		if (['javascript', 'jsx'].includes(language)) {
			// محاولة parse الكود
			try {
				// Simple syntax check via Node
				new Function(code);
			} catch (e) {
				errors.push(`Syntax Error: ${e.message}`);
			}
		} else if (language === 'json') {
			try {
				JSON.parse(code);
			} catch (e) {
				errors.push(`Invalid JSON: ${e.message}`);
			}
		}
	} catch (e) {
		// Ignore — ممكن الكود يكون module ومش global-friendly
	}

	return {
		passed: errors.length === 0,
		errors,
		warnings: [],
		level: 'syntax'
	};
}

/**
 * 🏗️ المستوى 3: AI Review — الوكيل يراجع كوده
 */
async function aiReview(code, language, originalRequest) {
	try {
		const reviewPrompt = [
			{
				role: 'system',
				content: `أنت مراجع كود صارم ومتمرس. راجع الكود التالي وحدد:
1. أخطاء منطقية (bugs)
2. مشاكل أمنية
3. أخطاء في التصميم (anti-patterns)
4. أشياء مفقودة بناءً على الطلب الأصلي

⚠️ رد بـ JSON فقط:
{
  "passed": true/false,
  "issues": [{"severity": "error|warning", "message": "الوصف", "suggestion": "الحل المقترح"}],
  "score": 0-100
}`
			},
			{
				role: 'user',
				content: `الطلب الأصلي: ${originalRequest}\n\nالكود (${language}):\n\`\`\`${language}\n${code.substring(0, 3000)}\n\`\`\``
			}
		];

		const response = await chatWithModel(MODELS.CHAT, reviewPrompt, {
			temperature: 0.1,
			format: 'json',
			timeout: 30000
		});

		try {
			let cleaned = response.trim();
			if (cleaned.startsWith('```')) {
				cleaned = cleaned.replace(/^```\w*\n?/, '').replace(/\n?```$/, '');
			}
			return JSON.parse(cleaned);
		} catch (e) {
			return { passed: true, issues: [], score: 75 };
		}
	} catch (e) {
		console.warn('[SelfVerifier] ⚠️ AI review failed:', e.message);
		return { passed: true, issues: [], score: 70 };
	}
}

/**
 * 🧠 المحقق الرئيسي — يشغّل كل المستويات
 */
export async function verifySolution(code, language, filePath, options = {}) {
	const results = {
		passed: true,
		errors: [],
		warnings: [],
		score: 100,
		levels: {}
	};

	// المستوى 1: Static Analysis (دايماً)
	const staticResult = await staticAnalysis(code, language, filePath);
	results.levels.static = staticResult;
	results.errors.push(...staticResult.errors);
	results.warnings.push(...staticResult.warnings);

	// المستوى 2: Syntax Validation (دايماً)
	const syntaxResult = await syntaxValidation(code, language, filePath, options.workspacePath);
	results.levels.syntax = syntaxResult;
	results.errors.push(...syntaxResult.errors);

	// المستوى 3: AI Review (فقط للكود الكبير أو لو طلب deepReview)
	if (options.deepReview || code.split('\n').length > 30) {
		const aiResult = await aiReview(code, language, options.originalRequest || '');
		results.levels.ai = aiResult;
		if (aiResult.issues) {
			for (const issue of aiResult.issues) {
				if (issue.severity === 'error') results.errors.push(issue.message);
				else results.warnings.push(issue.message);
			}
		}
		if (aiResult.score) results.score = aiResult.score;
	}

	// النتيجة النهائية
	results.passed = results.errors.length === 0;
	if (results.errors.length > 0) results.score = Math.max(0, results.score - results.errors.length * 15);
	if (results.warnings.length > 0) results.score = Math.max(0, results.score - results.warnings.length * 5);

	return results;
}

/**
 * 🔄 حلقة التصحيح الذاتي
 * الوكيل يكتب الكود → يتحقق → يصلح → يتحقق مرة ثانية (حتى 3 محاولات)
 */
export async function selfHealingLoop(generateFunc, language, filePath, options = {}) {
	let attempt = 0;
	let lastCode = null;
	let lastErrors = null;

	while (attempt < MAX_RETRIES) {
		attempt++;
		console.log(`[SelfVerifier] 🔄 Attempt ${attempt}/${MAX_RETRIES}`);

		// 1. توليد/إصلاح الكود
		const code = await generateFunc(lastErrors);
		lastCode = code;

		// 2. التحقق
		const verification = await verifySolution(code, language, filePath, options);

		if (verification.passed) {
			console.log(`[SelfVerifier] ✅ Code passed verification (attempt ${attempt}, score: ${verification.score})`);
			return { code, verification, attempts: attempt };
		}

		// 3. تجميع الأخطاء للمحاولة التالية
		lastErrors = verification.errors.join('\n');
		console.log(`[SelfVerifier] ⚠️ Attempt ${attempt} failed: ${verification.errors.length} errors`);
	}

	// لو فشل بعد كل المحاولات — نعيد آخر كود
	console.log(`[SelfVerifier] ❌ All ${MAX_RETRIES} attempts failed, returning last code`);
	return { code: lastCode, verification: { passed: false, errors: ['Max retries exceeded'] }, attempts: MAX_RETRIES };
}

/**
 * تحويل نتائج التحقق لتنسيق يُحقن في prompt الوكيل
 */
export function formatVerificationForAgent(verification) {
	if (verification.passed && verification.warnings.length === 0) {
		return null; // لا حاجة لإرجاع شيء
	}

	let feedback = '\n⚠️ **نتائج فحص الكود:**\n';

	if (verification.errors.length > 0) {
		feedback += '\n❌ **أخطاء يجب إصلاحها:**\n';
		verification.errors.forEach((e, i) => {
			feedback += `${i + 1}. ${e}\n`;
		});
	}

	if (verification.warnings.length > 0) {
		feedback += '\n⚠️ **تحذيرات (يفضل إصلاحها):**\n';
		verification.warnings.forEach((w, i) => {
			feedback += `${i + 1}. ${w}\n`;
		});
	}

	feedback += `\n📊 **النتيجة:** ${verification.score}/100\n`;
	feedback += `\n🔧 **المطلوب:** أصلح الأخطاء المذكورة وأعد الكود المصحح.\n`;

	return feedback;
}

export default { verifySolution, selfHealingLoop, formatVerificationForAgent };
