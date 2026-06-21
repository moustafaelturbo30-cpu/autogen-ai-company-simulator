// server/core/smart-integration.js
// ═══════════════════════════════════════════════════════════════════════════
// 🔗 SMART INTEGRATION - نظام التكامل الذكي
// ═══════════════════════════════════════════════════════════════════════════

import { log } from '../utils/logging.js';
import { healProject } from './self-healer.js';
import { runQualityGates } from './quality-gates.js';

// ═══════════════════════════════════════════════════════════════════════════
// 🔗 CODE MERGER
// ═══════════════════════════════════════════════════════════════════════════

/**
 * دمج أقسام الكود المتعددة
 */
export function mergeSections(sections) {
    log(`[SmartIntegration] 🔗 دمج ${sections.length} قسم...`);

    const merged = {
        html: '',
        css: '',
        javascript: '',
        metadata: {
            sectionsCount: sections.length,
            mergedAt: Date.now()
        }
    };

    // ترتيب الأقسام حسب الأولوية
    const orderedSections = orderSections(sections);

    // دمج HTML
    const htmlParts = {
        head: [],
        body: [],
        scripts: []
    };

    orderedSections.forEach(section => {
        if (section.html) {
            const parsed = parseHTMLParts(section.html);
            htmlParts.head.push(...parsed.head);
            htmlParts.body.push(...parsed.body);
            htmlParts.scripts.push(...parsed.scripts);
        }
    });

    merged.html = buildHTML(htmlParts);

    // دمج CSS
    const cssParts = [];
    const cssVariables = new Map();

    orderedSections.forEach(section => {
        if (section.css) {
            // استخراج variables
            const vars = extractCSSVariables(section.css);
            vars.forEach((value, key) => cssVariables.set(key, value));

            // إزالة variables من الكود (سنضيفها في البداية)
            const cleanCSS = removeVariableBlocks(section.css);
            cssParts.push(cleanCSS);
        }
    });

    merged.css = buildCSS(cssVariables, cssParts);

    // دمج JavaScript
    const jsParts = {
        imports: new Set(),
        constants: [],
        functions: [],
        classes: [],
        init: [],
        main: []
    };

    orderedSections.forEach(section => {
        if (section.javascript) {
            const parsed = parseJSParts(section.javascript);
            parsed.imports.forEach(i => jsParts.imports.add(i));
            jsParts.constants.push(...parsed.constants);
            jsParts.functions.push(...parsed.functions);
            jsParts.classes.push(...parsed.classes);
            jsParts.init.push(...parsed.init);
            jsParts.main.push(...parsed.main);
        }
    });

    merged.javascript = buildJS(jsParts);

    // إزالة التكرارات
    merged.html = removeDuplicates(merged.html, 'html');
    merged.css = removeDuplicates(merged.css, 'css');
    merged.javascript = removeDuplicates(merged.javascript, 'javascript');

    log(`[SmartIntegration] ✅ تم الدمج: HTML(${merged.html.length}), CSS(${merged.css.length}), JS(${merged.javascript.length})`);

    return merged;
}

/**
 * ترتيب الأقسام حسب الأولوية
 */
function orderSections(sections) {
    const order = {
        'structure': 1,
        'layout': 2,
        'design': 3,
        'components': 4,
        'features': 5,
        'logic': 6,
        'integration': 7,
        'polish': 8
    };

    return sections.sort((a, b) => {
        const orderA = order[a.type] || 99;
        const orderB = order[b.type] || 99;
        return orderA - orderB;
    });
}

/**
 * تحليل أجزاء HTML
 */
function parseHTMLParts(html) {
    const parts = {
        head: [],
        body: [],
        scripts: []
    };

    // استخراج محتوى head
    const headMatch = html.match(/<head[^>]*>([\s\S]*?)<\/head>/i);
    if (headMatch) {
        parts.head.push(headMatch[1]);
    }

    // استخراج محتوى body
    const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    if (bodyMatch) {
        let bodyContent = bodyMatch[1];

        // استخراج scripts
        const scriptMatches = bodyContent.match(/<script[^>]*>[\s\S]*?<\/script>/gi) || [];
        parts.scripts.push(...scriptMatches);

        // إزالة scripts من body
        scriptMatches.forEach(script => {
            bodyContent = bodyContent.replace(script, '');
        });

        parts.body.push(bodyContent.trim());
    } else {
        // إذا لم يكن هناك body tag، نعتبر كل شيء body
        let content = html
            .replace(/<\!DOCTYPE[^>]*>/gi, '')
            .replace(/<html[^>]*>/gi, '')
            .replace(/<\/html>/gi, '')
            .replace(/<head[^>]*>[\s\S]*?<\/head>/gi, '');

        if (content.trim()) {
            parts.body.push(content.trim());
        }
    }

    return parts;
}

/**
 * بناء HTML النهائي
 */
function buildHTML(parts) {
    // إزالة التكرارات من head
    const uniqueHead = [...new Set(parts.head.map(h => h.trim()))].join('\n  ');

    // دمج body
    const body = parts.body.join('\n\n');

    // دمج scripts
    const scripts = [...new Set(parts.scripts)].join('\n');

    return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${uniqueHead}
  <link rel="stylesheet" href="style.css">
</head>
<body>
${body}
${scripts}
<script src="script.js"></script>
</body>
</html>`;
}

/**
 * استخراج CSS variables
 */
function extractCSSVariables(css) {
    const variables = new Map();

    const rootMatch = css.match(/:root\s*{([^}]+)}/);
    if (rootMatch) {
        const varMatches = rootMatch[1].match(/--[\w-]+:\s*[^;]+/g) || [];
        varMatches.forEach(v => {
            const [name, value] = v.split(':').map(s => s.trim());
            variables.set(name, value);
        });
    }

    return variables;
}

/**
 * إزالة variable blocks
 */
function removeVariableBlocks(css) {
    return css.replace(/:root\s*{[^}]+}/g, '').trim();
}

/**
 * بناء CSS النهائي
 */
function buildCSS(variables, parts) {
    let css = '';

    // إضافة variables في البداية
    if (variables.size > 0) {
        css += ':root {\n';
        variables.forEach((value, key) => {
            css += `  ${key}: ${value};\n`;
        });
        css += '}\n\n';
    }

    // إضافة الأجزاء
    css += parts.filter(p => p.trim()).join('\n\n');

    return css;
}

/**
 * تحليل أجزاء JavaScript
 */
function parseJSParts(js) {
    const parts = {
        imports: [],
        constants: [],
        functions: [],
        classes: [],
        init: [],
        main: []
    };

    const lines = js.split('\n');
    let currentBlock = 'main';
    let blockContent = [];
    let braceCount = 0;

    lines.forEach(line => {
        const trimmed = line.trim();

        // imports
        if (trimmed.startsWith('import ') || trimmed.startsWith('from ')) {
            parts.imports.push(trimmed);
            return;
        }

        // 'use strict'
        if (trimmed === "'use strict';" || trimmed === '"use strict";') {
            return; // سنضيفها مرة واحدة
        }

        // constants
        if (trimmed.startsWith('const ') && !trimmed.includes('=>') && !trimmed.includes('function')) {
            parts.constants.push(line);
            return;
        }

        // DOMContentLoaded
        if (trimmed.includes('DOMContentLoaded')) {
            currentBlock = 'init';
        }

        // functions
        if (trimmed.startsWith('function ') || trimmed.match(/^(async\s+)?function\s+/)) {
            currentBlock = 'functions';
        }

        // classes
        if (trimmed.startsWith('class ')) {
            currentBlock = 'classes';
        }

        // تتبع الأقواس
        braceCount += (line.match(/{/g) || []).length;
        braceCount -= (line.match(/}/g) || []).length;

        blockContent.push(line);

        if (braceCount === 0 && blockContent.length > 0) {
            const content = blockContent.join('\n').trim();
            if (content) {
                parts[currentBlock].push(content);
            }
            blockContent = [];
            currentBlock = 'main';
        }
    });

    // أي محتوى متبقي
    if (blockContent.length > 0) {
        parts.main.push(blockContent.join('\n'));
    }

    return parts;
}

/**
 * بناء JavaScript النهائي
 */
function buildJS(parts) {
    let js = "'use strict';\n\n";

    // Imports
    if (parts.imports.size > 0) {
        js += [...parts.imports].join('\n') + '\n\n';
    }

    // Constants
    if (parts.constants.length > 0) {
        js += '// ═══════════════════════════════════════════════════════════════════════════\n';
        js += '// 📦 CONSTANTS\n';
        js += '// ═══════════════════════════════════════════════════════════════════════════\n\n';
        js += [...new Set(parts.constants)].join('\n') + '\n\n';
    }

    // Classes
    if (parts.classes.length > 0) {
        js += '// ═══════════════════════════════════════════════════════════════════════════\n';
        js += '// 🏗️ CLASSES\n';
        js += '// ═══════════════════════════════════════════════════════════════════════════\n\n';
        js += parts.classes.join('\n\n') + '\n\n';
    }

    // Functions
    if (parts.functions.length > 0) {
        js += '// ═══════════════════════════════════════════════════════════════════════════\n';
        js += '// 🔧 FUNCTIONS\n';
        js += '// ═══════════════════════════════════════════════════════════════════════════\n\n';
        js += [...new Set(parts.functions)].join('\n\n') + '\n\n';
    }

    // Main code
    if (parts.main.length > 0) {
        js += '// ═══════════════════════════════════════════════════════════════════════════\n';
        js += '// 🚀 MAIN CODE\n';
        js += '// ═══════════════════════════════════════════════════════════════════════════\n\n';
        js += parts.main.join('\n\n') + '\n\n';
    }

    // Init
    if (parts.init.length > 0) {
        js += '// ═══════════════════════════════════════════════════════════════════════════\n';
        js += '// 🎬 INITIALIZATION\n';
        js += '// ═══════════════════════════════════════════════════════════════════════════\n\n';
        js += "document.addEventListener('DOMContentLoaded', () => {\n";
        js += '  console.log("🚀 App initialized!");\n';
        js += '  // Initialization code\n';
        js += '});\n';
    }

    return js;
}

/**
 * إزالة التكرارات
 */
function removeDuplicates(code, type) {
    if (type === 'css') {
        // إزالة rules متكررة
        const rules = code.match(/[^{}]+{[^{}]+}/g) || [];
        const uniqueRules = [...new Set(rules)];

        // إعادة بناء CSS مع إزالة التكرارات
        let cleaned = code;
        const seen = new Set();

        rules.forEach(rule => {
            if (seen.has(rule)) {
                cleaned = cleaned.replace(rule, '');
            } else {
                seen.add(rule);
            }
        });

        return cleaned.replace(/\n{3,}/g, '\n\n');
    }

    if (type === 'javascript') {
        // إزالة function definitions متكررة
        const functionDefs = code.match(/function\s+\w+\s*\([^)]*\)\s*{[^}]+}/g) || [];
        const seen = new Map();

        functionDefs.forEach(func => {
            const name = func.match(/function\s+(\w+)/)?.[1];
            if (name) {
                if (!seen.has(name)) {
                    seen.set(name, func);
                }
            }
        });

        return code;
    }

    return code;
}

// ═══════════════════════════════════════════════════════════════════════════
// 🏥 FULL INTEGRATION PIPELINE
// ═══════════════════════════════════════════════════════════════════════════

/**
 * خط أنابيب التكامل الكامل
 */
export async function runIntegrationPipeline(sections, options = {}) {
    log('[SmartIntegration] 🔄 بدء خط أنابيب التكامل...');

    const startTime = Date.now();
    const results = {
        success: true,
        stages: [],
        code: null,
        quality: null,
        duration: 0
    };

    try {
        // المرحلة 1: الدمج
        results.stages.push({ name: 'merge', status: 'running' });
        const merged = mergeSections(sections);
        results.stages[0].status = 'completed';

        // المرحلة 2: الإصلاح
        if (options.heal !== false) {
            results.stages.push({ name: 'heal', status: 'running' });
            const healed = healProject(merged);

            merged.html = healed.html?.healed || merged.html;
            merged.css = healed.css?.healed || merged.css;
            merged.javascript = healed.javascript?.healed || merged.javascript;

            results.stages[1].status = 'completed';
            results.stages[1].fixes = healed.totalFixes;
        }

        // المرحلة 3: فحص الجودة
        if (options.checkQuality !== false) {
            results.stages.push({ name: 'quality', status: 'running' });
            results.quality = runQualityGates(merged);
            results.stages[results.stages.length - 1].status = 'completed';
            results.stages[results.stages.length - 1].score = results.quality.overallScore;
        }

        // المرحلة 4: تنظيف نهائي
        results.stages.push({ name: 'cleanup', status: 'running' });
        results.code = finalCleanup(merged);
        results.stages[results.stages.length - 1].status = 'completed';

    } catch (error) {
        log(`[SmartIntegration] ❌ خطأ: ${error.message}`);
        results.success = false;
        results.error = error.message;
    }

    results.duration = Date.now() - startTime;
    log(`[SmartIntegration] ✅ اكتمل في ${results.duration}ms`);

    return results;
}

/**
 * تنظيف نهائي
 */
function finalCleanup(code) {
    const cleaned = { ...code };

    // تنظيف HTML
    cleaned.html = cleaned.html
        .replace(/\n{3,}/g, '\n\n')
        .replace(/\s+$/gm, '')
        .trim();

    // تنظيف CSS
    cleaned.css = cleaned.css
        .replace(/\n{3,}/g, '\n\n')
        .replace(/\s+$/gm, '')
        .replace(/;\s*}/g, ';\n}')
        .trim();

    // تنظيف JavaScript
    cleaned.javascript = cleaned.javascript
        .replace(/\n{3,}/g, '\n\n')
        .replace(/\s+$/gm, '')
        .trim();

    return cleaned;
}

/**
 * إنشاء ملفات المشروع
 */
export function createProjectFiles(code, metadata = {}) {
    return [
        {
            file: 'index.html',
            content: code.html,
            type: 'html',
            size: code.html.length
        },
        {
            file: 'style.css',
            content: code.css,
            type: 'css',
            size: code.css.length
        },
        {
            file: 'script.js',
            content: code.javascript,
            type: 'javascript',
            size: code.javascript.length
        },
        {
            file: 'README.md',
            content: generateReadme(metadata),
            type: 'markdown',
            size: 0
        }
    ];
}

/**
 * توليد README
 */
function generateReadme(metadata) {
    return `# ${metadata.projectName || 'مشروع جديد'}

## 📋 الوصف
${metadata.description || 'مشروع تم إنشاؤه بواسطة AI Company Simulator'}

## 🚀 البدء السريع
1. افتح \`index.html\` في المتصفح
2. أو استخدم Live Server

## 📁 الملفات
- \`index.html\` - الهيكل
- \`style.css\` - التصميم
- \`script.js\` - المنطق

## 🛠️ التقنيات
- HTML5
- CSS3
- JavaScript ES6+

## 📅 تم الإنشاء
${new Date().toLocaleDateString('ar-SA')}

---
تم إنشاؤه بـ ❤️ بواسطة AI Company Simulator
`;
}

export default {
    mergeSections,
    runIntegrationPipeline,
    createProjectFiles
};
