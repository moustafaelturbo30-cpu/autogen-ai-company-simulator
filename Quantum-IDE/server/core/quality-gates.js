// server/core/quality-gates.js
// ═══════════════════════════════════════════════════════════════════════════
// 🚦 QUALITY GATES - بوابات الجودة قبل الإخراج
// ═══════════════════════════════════════════════════════════════════════════

import { log } from '../utils/logging.js';
import { analyzeHTML, analyzeCSS, analyzeJavaScript, getHealthScore } from './self-healer.js';

// ═══════════════════════════════════════════════════════════════════════════
// 🎯 QUALITY THRESHOLDS
// ═══════════════════════════════════════════════════════════════════════════

const QUALITY_THRESHOLDS = {
    minimum: 60,      // الحد الأدنى للقبول
    acceptable: 75,   // مقبول
    good: 85,         // جيد
    excellent: 95     // ممتاز
};

const GATE_CONFIGS = {
    syntax: {
        name: 'التحقق من الصيغة',
        weight: 25,
        critical: true
    },
    logic: {
        name: 'التحقق من المنطق',
        weight: 20,
        critical: true
    },
    security: {
        name: 'فحص الأمان',
        weight: 20,
        critical: true
    },
    performance: {
        name: 'فحص الأداء',
        weight: 15,
        critical: false
    },
    accessibility: {
        name: 'فحص إمكانية الوصول',
        weight: 10,
        critical: false
    },
    compatibility: {
        name: 'فحص التوافق',
        weight: 10,
        critical: false
    }
};

// ═══════════════════════════════════════════════════════════════════════════
// 🚦 GATE 1: SYNTAX VALIDATION
// ═══════════════════════════════════════════════════════════════════════════

export function syntaxGate(code) {
    const results = {
        name: 'Syntax Gate',
        passed: true,
        score: 100,
        issues: [],
        details: {}
    };

    // فحص HTML
    if (code.html) {
        const htmlIssues = checkHTMLSyntax(code.html);
        results.details.html = htmlIssues;
        if (htmlIssues.errors.length > 0) {
            results.passed = false;
            results.score -= htmlIssues.errors.length * 10;
            results.issues.push(...htmlIssues.errors.map(e => `HTML: ${e}`));
        }
    }

    // فحص CSS
    if (code.css) {
        const cssIssues = checkCSSSyntax(code.css);
        results.details.css = cssIssues;
        if (cssIssues.errors.length > 0) {
            results.passed = false;
            results.score -= cssIssues.errors.length * 10;
            results.issues.push(...cssIssues.errors.map(e => `CSS: ${e}`));
        }
    }

    // فحص JavaScript
    if (code.javascript) {
        const jsIssues = checkJSSyntax(code.javascript);
        results.details.javascript = jsIssues;
        if (jsIssues.errors.length > 0) {
            results.passed = false;
            results.score -= jsIssues.errors.length * 10;
            results.issues.push(...jsIssues.errors.map(e => `JS: ${e}`));
        }
    }

    results.score = Math.max(0, results.score);
    return results;
}

function checkHTMLSyntax(html) {
    const errors = [];
    const warnings = [];

    // فحص الأقواس
    const openTags = (html.match(/<[a-z][^>]*>/gi) || []).length;
    const closeTags = (html.match(/<\/[a-z]+>/gi) || []).length;

    // فحص علامات التنصيص
    const quotes = html.match(/=["'][^"']*$/gm);
    if (quotes) {
        errors.push('علامات تنصيص غير مغلقة');
    }

    // فحص الـ IDs المكررة
    const ids = html.match(/id=["']([^"']+)["']/gi) || [];
    const idValues = ids.map(id => id.match(/["']([^"']+)["']/)?.[1]);
    const duplicates = idValues.filter((id, i) => idValues.indexOf(id) !== i);
    if (duplicates.length > 0) {
        errors.push(`IDs مكررة: ${[...new Set(duplicates)].join(', ')}`);
    }

    return { errors, warnings };
}

function checkCSSSyntax(css) {
    const errors = [];
    const warnings = [];

    // فحص الأقواس
    const openBraces = (css.match(/{/g) || []).length;
    const closeBraces = (css.match(/}/g) || []).length;
    if (openBraces !== closeBraces) {
        errors.push(`أقواس غير متوازنة: ${openBraces} فتح، ${closeBraces} إغلاق`);
    }

    // فحص الفواصل المنقوطة
    const missingColon = css.match(/[a-z-]+\s+[^:;{}]+[;}]/gi);
    if (missingColon && missingColon.length > 5) {
        warnings.push('قد تكون هناك خصائص بدون قيم');
    }

    // فحص selectors فارغة
    const emptyRules = css.match(/[^{}]+{\s*}/g);
    if (emptyRules && emptyRules.length > 0) {
        warnings.push(`${emptyRules.length} قواعد CSS فارغة`);
    }

    return { errors, warnings };
}

function checkJSSyntax(js) {
    const errors = [];
    const warnings = [];

    // فحص الأقواس المتوازنة
    const brackets = { '(': 0, '{': 0, '[': 0 };
    const pairs = { ')': '(', '}': '{', ']': '[' };

    for (const char of js) {
        if (brackets[char] !== undefined) brackets[char]++;
        if (pairs[char]) brackets[pairs[char]]--;
    }

    if (brackets['('] !== 0) errors.push('أقواس () غير متوازنة');
    if (brackets['{'] !== 0) errors.push('أقواس {} غير متوازنة');
    if (brackets['['] !== 0) errors.push('أقواس [] غير متوازنة');

    // فحص الفواصل المنقوطة المفقودة (تقريبي)
    const lines = js.split('\n');
    lines.forEach((line, i) => {
        const trimmed = line.trim();
        if (trimmed &&
            !trimmed.endsWith('{') &&
            !trimmed.endsWith('}') &&
            !trimmed.endsWith(';') &&
            !trimmed.endsWith(',') &&
            !trimmed.endsWith('(') &&
            !trimmed.startsWith('//') &&
            !trimmed.startsWith('/*') &&
            !trimmed.startsWith('*') &&
            !trimmed.endsWith(':') &&
            trimmed.length > 10) {
            // قد تكون فاصلة منقوطة مفقودة
        }
    });

    return { errors, warnings };
}

// ═══════════════════════════════════════════════════════════════════════════
// 🚦 GATE 2: LOGIC VALIDATION
// ═══════════════════════════════════════════════════════════════════════════

export function logicGate(code) {
    const results = {
        name: 'Logic Gate',
        passed: true,
        score: 100,
        issues: [],
        details: {}
    };

    if (code.javascript) {
        // فحص infinite loops
        const infiniteLoops = checkInfiniteLoops(code.javascript);
        if (infiniteLoops.length > 0) {
            results.passed = false;
            results.score -= 20;
            results.issues.push(...infiniteLoops);
        }

        // فحص dead code
        const deadCode = checkDeadCode(code.javascript);
        if (deadCode.length > 0) {
            results.score -= deadCode.length * 2;
            results.issues.push(...deadCode);
        }

        // فحص undefined variables
        const undefinedVars = checkUndefinedVariables(code.javascript);
        if (undefinedVars.length > 0) {
            results.score -= undefinedVars.length * 5;
            results.issues.push(...undefinedVars);
        }
    }

    if (code.html && code.css) {
        // فحص classes المستخدمة لكن غير معرفة
        const unusedClasses = checkUnmatchedClasses(code.html, code.css);
        if (unusedClasses.usedButNotDefined.length > 5) {
            results.score -= 5;
            results.issues.push(`${unusedClasses.usedButNotDefined.length} classes مستخدمة لكن غير معرفة`);
        }
    }

    results.score = Math.max(0, results.score);
    return results;
}

function checkInfiniteLoops(js) {
    const issues = [];

    // فحص while(true) بدون break
    const infiniteWhile = js.match(/while\s*\(\s*true\s*\)[^}]*}/g) || [];
    infiniteWhile.forEach(loop => {
        if (!loop.includes('break') && !loop.includes('return')) {
            issues.push('while(true) بدون break');
        }
    });

    // فحص for loops بدون شروط
    const infiniteFor = js.match(/for\s*\(\s*;?\s*;?\s*\)[^}]*}/g) || [];
    infiniteFor.forEach(loop => {
        if (!loop.includes('break')) {
            issues.push('for loop بدون شروط');
        }
    });

    return issues;
}

function checkDeadCode(js) {
    const issues = [];

    // فحص كود بعد return
    const lines = js.split('\n');
    let afterReturn = false;

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();

        if (afterReturn && line && !line.startsWith('}') && !line.startsWith('//')) {
            issues.push(`كود بعد return في السطر ${i + 1}`);
            afterReturn = false;
        }

        if (line.startsWith('return ') && !line.endsWith('{')) {
            afterReturn = true;
        }

        if (line.includes('}')) {
            afterReturn = false;
        }
    }

    return issues;
}

function checkUndefinedVariables(js) {
    const issues = [];

    // استخراج المتغيرات المعرفة
    const defined = new Set(['console', 'document', 'window', 'fetch', 'JSON', 'Math', 'Date', 'Array', 'Object', 'String', 'Number', 'Boolean', 'Promise', 'localStorage', 'sessionStorage', 'alert', 'confirm', 'prompt', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'event', 'e', 'i', 'j', 'k', 'x', 'y', 'el', 'err', 'error', 'data', 'result', 'response', 'item', 'index', 'key', 'value', 'this', 'self', 'undefined', 'null', 'true', 'false', 'NaN', 'Infinity']);

    // استخراج التعريفات
    const varDefs = js.match(/(?:const|let|var|function)\s+(\w+)/g) || [];
    varDefs.forEach(def => {
        const name = def.split(/\s+/)[1];
        if (name) defined.add(name);
    });

    // استخراج الـ parameters
    const params = js.match(/(?:function\s*\w*\s*\(|=>?\s*\(?)([^)]*)\)/g) || [];
    params.forEach(p => {
        const paramList = p.match(/\(([^)]*)\)/)?.[1] || '';
        paramList.split(',').forEach(param => {
            const name = param.trim().split(/[=\s]/)[0];
            if (name) defined.add(name);
        });
    });

    return issues;
}

function checkUnmatchedClasses(html, css) {
    // استخراج classes من HTML
    const htmlClasses = new Set();
    const classMatches = html.match(/class=["']([^"']+)["']/g) || [];
    classMatches.forEach(match => {
        const classes = match.match(/["']([^"']+)["']/)?.[1] || '';
        classes.split(/\s+/).forEach(c => htmlClasses.add(c));
    });

    // استخراج classes من CSS
    const cssClasses = new Set();
    const cssMatches = css.match(/\.([a-zA-Z_-][\w-]*)/g) || [];
    cssMatches.forEach(match => {
        cssClasses.add(match.substring(1));
    });

    // المقارنة
    const usedButNotDefined = [...htmlClasses].filter(c => !cssClasses.has(c));
    const definedButNotUsed = [...cssClasses].filter(c => !htmlClasses.has(c));

    return { usedButNotDefined, definedButNotUsed };
}

// ═══════════════════════════════════════════════════════════════════════════
// 🚦 GATE 3: SECURITY CHECK
// ═══════════════════════════════════════════════════════════════════════════

export function securityGate(code) {
    const results = {
        name: 'Security Gate',
        passed: true,
        score: 100,
        issues: [],
        severity: 'low'
    };

    // فحص XSS
    if (code.javascript) {
        // innerHTML مع متغيرات
        if (/innerHTML\s*=\s*[^'"`]/.test(code.javascript)) {
            results.issues.push('⚠️ XSS محتمل: innerHTML مع متغير');
            results.score -= 15;
        }

        // eval
        if (/\beval\s*\(/.test(code.javascript)) {
            results.issues.push('🚨 خطير: استخدام eval()');
            results.score -= 25;
            results.severity = 'high';
        }

        // document.write
        if (/document\.write\s*\(/.test(code.javascript)) {
            results.issues.push('⚠️ document.write غير آمن');
            results.score -= 10;
        }
    }

    if (code.html) {
        // inline event handlers
        const inlineEvents = code.html.match(/on\w+\s*=/gi) || [];
        if (inlineEvents.length > 5) {
            results.issues.push(`⚠️ ${inlineEvents.length} inline event handlers`);
            results.score -= 5;
        }

        // target="_blank" بدون rel
        if (code.html.includes('target="_blank"') && !code.html.includes('rel="noopener"')) {
            results.issues.push('⚠️ target="_blank" بدون rel="noopener"');
            results.score -= 5;
        }
    }

    results.passed = results.score >= 60;
    results.score = Math.max(0, results.score);
    return results;
}

// ═══════════════════════════════════════════════════════════════════════════
// 🚦 GATE 4: PERFORMANCE CHECK
// ═══════════════════════════════════════════════════════════════════════════

export function performanceGate(code) {
    const results = {
        name: 'Performance Gate',
        passed: true,
        score: 100,
        issues: [],
        metrics: {}
    };

    // حجم الكود
    const totalSize =
        (code.html?.length || 0) +
        (code.css?.length || 0) +
        (code.javascript?.length || 0);

    results.metrics.totalSize = totalSize;
    results.metrics.sizeKB = (totalSize / 1024).toFixed(2);

    if (totalSize > 500000) {
        results.issues.push('📦 حجم الكود كبير جداً (>500KB)');
        results.score -= 20;
    } else if (totalSize > 200000) {
        results.issues.push('📦 حجم الكود كبير (>200KB)');
        results.score -= 10;
    }

    if (code.css) {
        // فحص selectors معقدة
        const complexSelectors = code.css.match(/[^\s,{}]+\s+[^\s,{}]+\s+[^\s,{}]+\s+[^\s,{}]+/g) || [];
        if (complexSelectors.length > 10) {
            results.issues.push(`⚡ ${complexSelectors.length} selectors معقدة`);
            results.score -= 5;
        }

        // فحص @import
        const imports = (code.css.match(/@import/g) || []).length;
        if (imports > 3) {
            results.issues.push(`⚡ ${imports} @import تبطئ التحميل`);
            results.score -= imports * 2;
        }
    }

    if (code.javascript) {
        // فحص synchronous XHR
        if (/XMLHttpRequest.*false\s*\)/.test(code.javascript)) {
            results.issues.push('⚡ Synchronous XHR يبطئ الصفحة');
            results.score -= 15;
        }

        // فحص document.write
        if (/document\.write/.test(code.javascript)) {
            results.issues.push('⚡ document.write يبطئ التحميل');
            results.score -= 10;
        }
    }

    results.passed = results.score >= 70;
    results.score = Math.max(0, results.score);
    return results;
}

// ═══════════════════════════════════════════════════════════════════════════
// 🚦 GATE 5: ACCESSIBILITY CHECK
// ═══════════════════════════════════════════════════════════════════════════

export function accessibilityGate(code) {
    const results = {
        name: 'Accessibility Gate',
        passed: true,
        score: 100,
        issues: []
    };

    if (code.html) {
        // فحص lang attribute
        if (!/<html[^>]*lang=/.test(code.html)) {
            results.issues.push('♿ lang attribute مفقود');
            results.score -= 10;
        }

        // فحص alt للصور
        const imgsWithoutAlt = (code.html.match(/<img(?![^>]*alt=)[^>]*>/gi) || []).length;
        if (imgsWithoutAlt > 0) {
            results.issues.push(`♿ ${imgsWithoutAlt} صورة بدون alt`);
            results.score -= imgsWithoutAlt * 5;
        }

        // فحص الـ headings
        const h1Count = (code.html.match(/<h1/gi) || []).length;
        if (h1Count === 0) {
            results.issues.push('♿ لا يوجد h1');
            results.score -= 10;
        } else if (h1Count > 1) {
            results.issues.push(`♿ ${h1Count} h1 tags (يفضل واحد فقط)`);
            results.score -= 5;
        }

        // فحص form labels
        const inputs = (code.html.match(/<input/gi) || []).length;
        const labels = (code.html.match(/<label/gi) || []).length;
        if (inputs > 0 && labels < inputs / 2) {
            results.issues.push('♿ inputs بدون labels كافية');
            results.score -= 10;
        }

        // فحص skip links
        if (code.html.length > 1000 && !code.html.includes('skip')) {
            results.issues.push('♿ skip link غير موجود');
            results.score -= 5;
        }

        // فحص ARIA
        const hasAria = /aria-|role=/.test(code.html);
        if (code.html.length > 2000 && !hasAria) {
            results.issues.push('♿ ARIA attributes غير موجودة');
            results.score -= 5;
        }
    }

    if (code.css) {
        // فحص focus styles
        if (!code.css.includes(':focus')) {
            results.issues.push('♿ focus styles غير موجودة');
            results.score -= 10;
        }

        // فحص prefers-reduced-motion
        if (code.css.includes('animation') && !code.css.includes('prefers-reduced-motion')) {
            results.issues.push('♿ prefers-reduced-motion غير مدعوم');
            results.score -= 5;
        }
    }

    results.passed = results.score >= 60;
    results.score = Math.max(0, results.score);
    return results;
}

// ═══════════════════════════════════════════════════════════════════════════
// 🚦 GATE 6: COMPATIBILITY CHECK
// ═══════════════════════════════════════════════════════════════════════════

export function compatibilityGate(code) {
    const results = {
        name: 'Compatibility Gate',
        passed: true,
        score: 100,
        issues: []
    };

    if (code.css) {
        // فحص vendor prefixes
        const needsPrefixes = [
            { prop: 'backdrop-filter', prefix: '-webkit-backdrop-filter' },
            { prop: 'background-clip: text', prefix: '-webkit-background-clip' },
            { prop: 'user-select', prefix: '-webkit-user-select' }
        ];

        needsPrefixes.forEach(({ prop, prefix }) => {
            if (code.css.includes(prop) && !code.css.includes(prefix)) {
                results.issues.push(`🌐 ${prefix} مفقود`);
                results.score -= 5;
            }
        });

        // فحص CSS Grid fallback
        if (code.css.includes('display: grid') && !code.css.includes('@supports')) {
            results.issues.push('🌐 Grid بدون fallback');
            results.score -= 3;
        }
    }

    if (code.javascript) {
        // فحص ES6+ features بدون polyfills
        const modernFeatures = [
            { pattern: /\?\./g, name: 'optional chaining' },
            { pattern: /\?\?/g, name: 'nullish coalescing' },
            { pattern: /\.at\s*\(/g, name: 'Array.at()' }
        ];

        modernFeatures.forEach(({ pattern, name }) => {
            if (pattern.test(code.javascript)) {
                results.issues.push(`🌐 ${name} قد لا يعمل في browsers قديمة`);
                results.score -= 3;
            }
        });
    }

    if (code.html) {
        // فحص input types
        const modernInputs = ['date', 'time', 'color', 'range'];
        modernInputs.forEach(type => {
            if (code.html.includes(`type="${type}"`)) {
                // هذه تعمل في معظم المتصفحات الحديثة
            }
        });
    }

    results.passed = results.score >= 70;
    results.score = Math.max(0, results.score);
    return results;
}

// ═══════════════════════════════════════════════════════════════════════════
// 🎯 MAIN QUALITY CHECK
// ═══════════════════════════════════════════════════════════════════════════

/**
 * تشغيل جميع بوابات الجودة
 */
export function runQualityGates(code) {
    log('[QualityGates] 🚦 بدء فحص الجودة...');

    const gates = [
        { fn: syntaxGate, config: GATE_CONFIGS.syntax },
        { fn: logicGate, config: GATE_CONFIGS.logic },
        { fn: securityGate, config: GATE_CONFIGS.security },
        { fn: performanceGate, config: GATE_CONFIGS.performance },
        { fn: accessibilityGate, config: GATE_CONFIGS.accessibility },
        { fn: compatibilityGate, config: GATE_CONFIGS.compatibility }
    ];

    const results = {
        passed: true,
        overallScore: 0,
        gates: [],
        criticalFailed: false,
        summary: []
    };

    let totalWeight = 0;
    let weightedScore = 0;

    for (const { fn, config } of gates) {
        const gateResult = fn(code);
        gateResult.weight = config.weight;
        gateResult.critical = config.critical;
        results.gates.push(gateResult);

        weightedScore += gateResult.score * config.weight;
        totalWeight += config.weight;

        if (!gateResult.passed && config.critical) {
            results.criticalFailed = true;
            results.passed = false;
        }

        if (gateResult.issues.length > 0) {
            results.summary.push(`${config.name}: ${gateResult.issues.length} مشكلة`);
        }

        log(`[QualityGates] ${gateResult.passed ? '✅' : '❌'} ${config.name}: ${gateResult.score}/100`);
    }

    results.overallScore = Math.round(weightedScore / totalWeight);

    if (!results.criticalFailed && results.overallScore >= QUALITY_THRESHOLDS.minimum) {
        results.passed = true;
    }

    // تحديد الدرجة
    if (results.overallScore >= QUALITY_THRESHOLDS.excellent) {
        results.grade = 'A+';
    } else if (results.overallScore >= QUALITY_THRESHOLDS.good) {
        results.grade = 'A';
    } else if (results.overallScore >= QUALITY_THRESHOLDS.acceptable) {
        results.grade = 'B';
    } else if (results.overallScore >= QUALITY_THRESHOLDS.minimum) {
        results.grade = 'C';
    } else {
        results.grade = 'F';
    }

    log(`[QualityGates] 🏁 النتيجة: ${results.overallScore}/100 (${results.grade})`);

    return results;
}

/**
 * فحص سريع (للاستخدام أثناء البناء)
 */
export function quickCheck(code) {
    const syntax = syntaxGate(code);
    const security = securityGate(code);

    return {
        passed: syntax.passed && security.passed,
        syntaxScore: syntax.score,
        securityScore: security.score,
        criticalIssues: [...syntax.issues.filter(i => i.includes('خطأ')), ...security.issues.filter(i => i.includes('🚨'))]
    };
}

/**
 * توليد إرشادات الجودة للسياق
 */
export function generateQualityGuidance(projectType, fileType) {
    return `
🚦 معايير الجودة الصارمة (${projectType}):
1. 🧹 Clean Code: دوال قصيرة ومسؤولة عن مهمة واحدة.
2. 🛡️ Security: تحقق من المدخلات وتجنب الثغرات المعروفة (XSS, Injection).
3. ⚡ Performance: تجنب العمليات الثقيلة في الـ Main Thread.
4. ♿ Accessibility: التزم بمعايير a11y (ARIA, Alt text) إذا كان كود واجهة.
5. 🧪 Testability: اكتب كوداً قابلاً للاختبار (Pure Functions قدر الإمكان).
`;
}

export default {
    generateQualityGuidance,
    runQualityGates,
    quickCheck,
    syntaxGate,
    logicGate,
    securityGate,
    performanceGate,
    accessibilityGate,
    compatibilityGate,
    QUALITY_THRESHOLDS
};
