
import { log } from '../utils/logging.js';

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

export { ContextManager };
