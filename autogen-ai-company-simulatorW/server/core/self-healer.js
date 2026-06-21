// server/core/self-healer.js
// ═══════════════════════════════════════════════════════════════════════════
// 🔧 SELF-HEALER - نظام الإصلاح الذاتي للكود
// ═══════════════════════════════════════════════════════════════════════════

import { log } from '../utils/logging.js';

// ═══════════════════════════════════════════════════════════════════════════
// 🔍 CODE ANALYZERS
// ═══════════════════════════════════════════════════════════════════════════

/**
 * تحليل HTML للأخطاء
 */
export function analyzeHTML(html) {
    const issues = [];
    const fixes = [];

    if (!html || typeof html !== 'string') {
        return { issues: [{ type: 'critical', message: 'HTML فارغ أو غير صالح' }], fixes: [] };
    }

    // فحص DOCTYPE
    if (!html.includes('<!DOCTYPE html>') && !html.includes('<!doctype html>')) {
        issues.push({ type: 'error', message: 'DOCTYPE مفقود' });
        fixes.push({ action: 'prepend', content: '<!DOCTYPE html>\n' });
    }

    // فحص html tag
    if (!/<html[^>]*>/.test(html)) {
        issues.push({ type: 'error', message: '<html> tag مفقود' });
    }

    // فحص lang attribute
    if (/<html[^>]*>/.test(html) && !/<html[^>]*lang=/.test(html)) {
        issues.push({ type: 'warning', message: 'lang attribute مفقود' });
        fixes.push({
            action: 'replace',
            find: /<html([^>]*)>/i,
            replace: '<html$1 lang="ar" dir="rtl">'
        });
    }

    // فحص head و body
    if (!/<head[^>]*>/.test(html)) {
        issues.push({ type: 'error', message: '<head> مفقود' });
    }
    if (!/<body[^>]*>/.test(html)) {
        issues.push({ type: 'error', message: '<body> مفقود' });
    }

    // فحص meta charset
    if (!/<meta[^>]*charset/i.test(html)) {
        issues.push({ type: 'warning', message: 'meta charset مفقود' });
        fixes.push({
            action: 'insert_after',
            find: '<head>',
            content: '\n  <meta charset="UTF-8">'
        });
    }

    // فحص viewport
    if (!/<meta[^>]*viewport/i.test(html)) {
        issues.push({ type: 'warning', message: 'viewport meta مفقود' });
        fixes.push({
            action: 'insert_after',
            find: '<head>',
            content: '\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">'
        });
    }

    // فحص title
    if (!/<title[^>]*>/.test(html)) {
        issues.push({ type: 'warning', message: '<title> مفقود' });
    }

    // فحص الـ tags غير المغلقة
    const selfClosing = ['br', 'hr', 'img', 'input', 'meta', 'link', 'area', 'base', 'col', 'embed', 'source', 'track', 'wbr'];
    const tagPattern = /<(\w+)[^>]*(?<!\/)\>/g;
    const closingPattern = /<\/(\w+)>/g;

    const openTags = new Map();
    const closedTags = new Map();

    let match;
    while ((match = tagPattern.exec(html)) !== null) {
        const tag = match[1].toLowerCase();
        if (!selfClosing.includes(tag)) {
            openTags.set(tag, (openTags.get(tag) || 0) + 1);
        }
    }

    while ((match = closingPattern.exec(html)) !== null) {
        const tag = match[1].toLowerCase();
        closedTags.set(tag, (closedTags.get(tag) || 0) + 1);
    }

    openTags.forEach((count, tag) => {
        const closed = closedTags.get(tag) || 0;
        if (count > closed) {
            issues.push({ type: 'error', message: `<${tag}> غير مغلق (${count - closed} مرات)` });
        }
    });

    // فحص alt للصور
    const imgsWithoutAlt = html.match(/<img(?![^>]*alt=)[^>]*>/gi) || [];
    if (imgsWithoutAlt.length > 0) {
        issues.push({ type: 'accessibility', message: `${imgsWithoutAlt.length} صورة بدون alt` });
    }

    // فحص الروابط الفارغة
    const emptyLinks = html.match(/<a[^>]*href=["']?#?["']?[^>]*>/gi) || [];
    if (emptyLinks.length > 3) {
        issues.push({ type: 'warning', message: `${emptyLinks.length} روابط فارغة` });
    }

    return { issues, fixes };
}

/**
 * تحليل CSS للأخطاء
 */
export function analyzeCSS(css) {
    const issues = [];
    const fixes = [];

    if (!css || typeof css !== 'string') {
        return { issues: [{ type: 'critical', message: 'CSS فارغ أو غير صالح' }], fixes: [] };
    }

    // فحص الأقواس
    const openBraces = (css.match(/{/g) || []).length;
    const closeBraces = (css.match(/}/g) || []).length;
    if (openBraces !== closeBraces) {
        issues.push({
            type: 'error',
            message: `أقواس غير متوازنة: ${openBraces} فتح، ${closeBraces} إغلاق`
        });
    }

    // فحص !important المفرط
    const importantCount = (css.match(/!important/gi) || []).length;
    if (importantCount > 10) {
        issues.push({
            type: 'warning',
            message: `استخدام مفرط لـ !important (${importantCount} مرة)`
        });
    }

    // فحص selectors غير صالحة
    const invalidSelectors = css.match(/[^{]*\.[0-9][^{]*/g) || [];
    if (invalidSelectors.length > 0) {
        issues.push({ type: 'error', message: 'class names تبدأ برقم' });
    }

    // فحص الألوان الصلبة
    const hardcodedColors = (css.match(/#[0-9a-f]{3,6}/gi) || []).length;
    const hasVariables = css.includes('--');
    if (hardcodedColors > 20 && !hasVariables) {
        issues.push({
            type: 'suggestion',
            message: 'استخدم CSS variables للألوان'
        });
    }

    // فحص vendor prefixes مفقودة
    if (css.includes('backdrop-filter') && !css.includes('-webkit-backdrop-filter')) {
        issues.push({ type: 'compatibility', message: '-webkit-backdrop-filter مفقود' });
        fixes.push({
            action: 'replace',
            find: /backdrop-filter:\s*([^;]+);/g,
            replace: '-webkit-backdrop-filter: $1; backdrop-filter: $1;'
        });
    }

    // فحص media queries
    const mediaQueries = (css.match(/@media/g) || []).length;
    if (mediaQueries === 0 && css.length > 500) {
        issues.push({ type: 'warning', message: 'لا يوجد responsive design' });
    }

    // فحص font-family fallbacks
    const fontFamilies = css.match(/font-family:\s*([^;]+)/g) || [];
    fontFamilies.forEach(ff => {
        if (!ff.includes(',') && !ff.includes('sans-serif') && !ff.includes('serif')) {
            issues.push({ type: 'warning', message: 'font fallback مفقود' });
        }
    });

    return { issues, fixes };
}

/**
 * تحليل JavaScript للأخطاء
 */
export function analyzeJavaScript(js) {
    const issues = [];
    const fixes = [];

    if (!js || typeof js !== 'string') {
        return { issues: [{ type: 'critical', message: 'JavaScript فارغ أو غير صالح' }], fixes: [] };
    }

    // فحص var (يفضل const/let)
    const varUsage = (js.match(/\bvar\s+/g) || []).length;
    if (varUsage > 0) {
        issues.push({
            type: 'modernize',
            message: `استخدم const/let بدل var (${varUsage} مرة)`
        });
        fixes.push({
            action: 'replace',
            find: /\bvar\s+/g,
            replace: 'let '
        });
    }

    // فحص console.log
    const consoleLogs = (js.match(/console\.log/g) || []).length;
    if (consoleLogs > 5) {
        issues.push({ type: 'cleanup', message: `${consoleLogs} console.log للحذف` });
    }

    // فحص try-catch
    const hasAsync = /async\s+(function|\()/.test(js);
    const hasTryCatch = /try\s*{/.test(js);
    if (hasAsync && !hasTryCatch) {
        issues.push({ type: 'error_handling', message: 'async بدون try-catch' });
    }

    // فحص الأقواس
    const openParens = (js.match(/\(/g) || []).length;
    const closeParens = (js.match(/\)/g) || []).length;
    if (openParens !== closeParens) {
        issues.push({ type: 'syntax', message: 'أقواس () غير متوازنة' });
    }

    const openBraces = (js.match(/{/g) || []).length;
    const closeBraces = (js.match(/}/g) || []).length;
    if (openBraces !== closeBraces) {
        issues.push({ type: 'syntax', message: 'أقواس {} غير متوازنة' });
    }

    const openBrackets = (js.match(/\[/g) || []).length;
    const closeBrackets = (js.match(/\]/g) || []).length;
    if (openBrackets !== closeBrackets) {
        issues.push({ type: 'syntax', message: 'أقواس [] غير متوازنة' });
    }

    // فحص الدوال المعرفة لكن غير مستخدمة
    const definedFunctions = js.match(/function\s+(\w+)/g) || [];
    definedFunctions.forEach(def => {
        const funcName = def.replace('function ', '');
        const usageCount = (js.match(new RegExp(`\\b${funcName}\\s*\\(`, 'g')) || []).length;
        if (usageCount === 1) { // مرة واحدة = التعريف فقط
            issues.push({ type: 'cleanup', message: `${funcName} معرفة لكن غير مستخدمة` });
        }
    });

    // فحص event listeners بدون cleanup
    if (js.includes('addEventListener') && !js.includes('removeEventListener')) {
        if (js.length > 500) {
            issues.push({ type: 'memory', message: 'addEventListener بدون removeEventListener' });
        }
    }

    // فحص == بدل ===
    const looseEquality = (js.match(/[^=!]==[^=]/g) || []).length;
    if (looseEquality > 3) {
        issues.push({ type: 'best_practice', message: `استخدم === بدل == (${looseEquality} مرة)` });
    }

    return { issues, fixes };
}

// ═══════════════════════════════════════════════════════════════════════════
// 🔧 AUTO-FIXERS
// ═══════════════════════════════════════════════════════════════════════════

/**
 * تطبيق الإصلاحات تلقائياً
 */
export function applyFixes(code, fixes) {
    let fixed = code;

    for (const fix of fixes) {
        try {
            switch (fix.action) {
                case 'prepend':
                    fixed = fix.content + fixed;
                    break;
                case 'append':
                    fixed = fixed + fix.content;
                    break;
                case 'replace':
                    if (fix.find instanceof RegExp) {
                        fixed = fixed.replace(fix.find, fix.replace);
                    } else {
                        fixed = fixed.split(fix.find).join(fix.replace);
                    }
                    break;
                case 'insert_after':
                    fixed = fixed.replace(fix.find, fix.find + fix.content);
                    break;
                case 'insert_before':
                    fixed = fixed.replace(fix.find, fix.content + fix.find);
                    break;
                case 'remove':
                    if (fix.find instanceof RegExp) {
                        fixed = fixed.replace(fix.find, '');
                    } else {
                        fixed = fixed.split(fix.find).join('');
                    }
                    break;
            }
        } catch (err) {
            log(`[SelfHealer] ⚠️ Fix failed: ${err.message}`);
        }
    }

    return fixed;
}

/**
 * إصلاح HTML تلقائياً
 */
export function healHTML(html) {
    const { issues, fixes } = analyzeHTML(html);
    const healed = applyFixes(html, fixes);

    log(`[SelfHealer] 🏥 HTML: ${issues.length} مشكلة، ${fixes.length} إصلاح`);

    return {
        original: html,
        healed,
        issues,
        fixesApplied: fixes.length
    };
}

/**
 * إصلاح CSS تلقائياً
 */
export function healCSS(css) {
    const { issues, fixes } = analyzeCSS(css);
    let healed = applyFixes(css, fixes);

    // إضافة vendor prefixes إضافية
    healed = addVendorPrefixes(healed);

    log(`[SelfHealer] 🏥 CSS: ${issues.length} مشكلة، ${fixes.length} إصلاح`);

    return {
        original: css,
        healed,
        issues,
        fixesApplied: fixes.length
    };
}

/**
 * إصلاح JavaScript تلقائياً
 */
export function healJavaScript(js) {
    const { issues, fixes } = analyzeJavaScript(js);
    let healed = applyFixes(js, fixes);

    // إضافة 'use strict' إذا غير موجود
    if (!healed.includes("'use strict'") && !healed.includes('"use strict"')) {
        healed = "'use strict';\n\n" + healed;
    }

    log(`[SelfHealer] 🏥 JavaScript: ${issues.length} مشكلة، ${fixes.length} إصلاح`);

    return {
        original: js,
        healed,
        issues,
        fixesApplied: fixes.length
    };
}

/**
 * إضافة vendor prefixes
 */
function addVendorPrefixes(css) {
    const prefixRules = [
        { property: 'backdrop-filter', prefix: '-webkit-backdrop-filter' },
        { property: 'background-clip', prefix: '-webkit-background-clip' },
        { property: 'text-fill-color', prefix: '-webkit-text-fill-color' },
        { property: 'user-select', prefix: '-webkit-user-select' },
        { property: 'appearance', prefix: '-webkit-appearance' }
    ];

    let prefixed = css;

    for (const rule of prefixRules) {
        const regex = new RegExp(`(?<!-webkit-)${rule.property}:\\s*([^;]+);`, 'g');
        prefixed = prefixed.replace(regex, `${rule.prefix}: $1; ${rule.property}: $1;`);
    }

    return prefixed;
}

// ═══════════════════════════════════════════════════════════════════════════
// 🏥 FULL HEAL
// ═══════════════════════════════════════════════════════════════════════════

/**
 * إصلاح مشروع كامل
 */
export function healProject(code) {
    log('[SelfHealer] 🏥 بدء إصلاح المشروع...');

    const results = {
        html: null,
        css: null,
        javascript: null,
        totalIssues: 0,
        totalFixes: 0,
        summary: []
    };

    if (code.html) {
        results.html = healHTML(code.html);
        results.totalIssues += results.html.issues.length;
        results.totalFixes += results.html.fixesApplied;
        if (results.html.issues.length > 0) {
            results.summary.push(`HTML: ${results.html.issues.length} مشكلة`);
        }
    }

    if (code.css) {
        results.css = healCSS(code.css);
        results.totalIssues += results.css.issues.length;
        results.totalFixes += results.css.fixesApplied;
        if (results.css.issues.length > 0) {
            results.summary.push(`CSS: ${results.css.issues.length} مشكلة`);
        }
    }

    if (code.javascript) {
        results.javascript = healJavaScript(code.javascript);
        results.totalIssues += results.javascript.issues.length;
        results.totalFixes += results.javascript.fixesApplied;
        if (results.javascript.issues.length > 0) {
            results.summary.push(`JS: ${results.javascript.issues.length} مشكلة`);
        }
    }

    log(`[SelfHealer] ✅ اكتمل: ${results.totalIssues} مشكلة، ${results.totalFixes} إصلاح`);

    return results;
}

/**
 * تقييم صحة الكود
 */
export function getHealthScore(code) {
    let score = 100;
    const penalties = [];

    const htmlResult = code.html ? analyzeHTML(code.html) : { issues: [] };
    const cssResult = code.css ? analyzeCSS(code.css) : { issues: [] };
    const jsResult = code.javascript ? analyzeJavaScript(code.javascript) : { issues: [] };

    const allIssues = [
        ...htmlResult.issues,
        ...cssResult.issues,
        ...jsResult.issues
    ];

    allIssues.forEach(issue => {
        switch (issue.type) {
            case 'critical':
            case 'error':
            case 'syntax':
                score -= 10;
                penalties.push(`-10: ${issue.message}`);
                break;
            case 'warning':
            case 'accessibility':
            case 'compatibility':
                score -= 5;
                penalties.push(`-5: ${issue.message}`);
                break;
            case 'suggestion':
            case 'cleanup':
            case 'best_practice':
                score -= 2;
                penalties.push(`-2: ${issue.message}`);
                break;
        }
    });

    return {
        score: Math.max(0, score),
        grade: score >= 90 ? 'A' : score >= 80 ? 'B' : score >= 70 ? 'C' : score >= 60 ? 'D' : 'F',
        penalties,
        issueCount: allIssues.length
    };
}

export default {
    analyzeHTML,
    analyzeCSS,
    analyzeJavaScript,
    applyFixes,
    healHTML,
    healCSS,
    healJavaScript,
    healProject,
    getHealthScore
};
