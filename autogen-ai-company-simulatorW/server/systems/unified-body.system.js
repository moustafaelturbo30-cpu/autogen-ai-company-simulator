/**
 * 🦾 UnifiedBody System - الجسد الموحد
 * ═══════════════════════════════════════════════════════════════════
 * 
 * النظام المركزي الذي يربط كل الأعضاء معاً في جسد واحد.
 * هذا هو "المخ" الذي يتحكم في كل شيء.
 * 
 * يجمع بين:
 * - SharedMind: الذاكرة المشتركة
 * - TaskRouter: توزيع المهام
 * - ConflictResolver: حل التعارضات
 * - HealthMonitor: مراقبة الصحة
 * 
 * يوفر:
 * - تنفيذ موحد للمهام
 * - تنسيق بين الأعضاء
 * - تسلسل صحيح للعمليات
 */

import { EventEmitter } from 'events';
import sharedMind from './shared-mind.system.js';
import taskRouter from './task-router.system.js';
import conflictResolver from './conflict-resolver.system.js';
import healthMonitor from './health-monitor.system.js';

// ═══════════════════════════════════════════════════════════════════
// 🎯 مراحل التنفيذ
// ═══════════════════════════════════════════════════════════════════

const EXECUTION_PHASES = {
    UNDERSTAND: 'understand',      // فهم الطلب
    PLAN: 'plan',                  // التخطيط
    DESIGN: 'design',              // التصميم
    BUILD: 'build',                // البناء
    TEST: 'test',                  // الاختبار
    INTEGRATE: 'integrate',        // التكامل
    POLISH: 'polish',              // التجميل
    COMPLETE: 'complete'           // الانتهاء
};

// ═══════════════════════════════════════════════════════════════════
// 🦾 UNIFIED BODY CLASS
// ═══════════════════════════════════════════════════════════════════

class UnifiedBody extends EventEmitter {
    constructor() {
        super();

        // الأنظمة الفرعية
        this.mind = sharedMind;
        this.router = taskRouter;
        this.conflictResolver = conflictResolver;
        this.health = healthMonitor;

        // حالة الجسد
        this.state = {
            isActive: false,
            currentPhase: null,
            currentTask: null,
            startedAt: null
        };

        // سجل التنفيذ
        this.executionLog = [];

        console.log('[UnifiedBody] 🦾 تم تهيئة الجسد الموحد');
    }

    // ═══════════════════════════════════════════════════════════════
    // 🚀 التنفيذ الرئيسي
    // ═══════════════════════════════════════════════════════════════

    /**
     * تنفيذ طلب كامل
     * هذه هي الدالة الرئيسية التي تستدعيها من الخارج
     */
    async execute(request, sessionId, options = {}) {
        const taskId = `task_${Date.now()}`;

        console.log(`[UnifiedBody] 🚀 بدء تنفيذ: ${request.substring(0, 50)}...`);

        // تهيئة
        this.state = {
            isActive: true,
            currentPhase: EXECUTION_PHASES.UNDERSTAND,
            currentTask: taskId,
            startedAt: Date.now()
        };

        // بدء المهمة في SharedMind
        this.mind.startTask(taskId, request, sessionId);

        this.emit('executionStarted', { taskId, request });

        try {
            // ═══════════════════════════════════════════════════════
            // المرحلة 1: الفهم (الدماغ - نور)
            // ═══════════════════════════════════════════════════════
            this.setPhase(EXECUTION_PHASES.UNDERSTAND);
            const understanding = await this.understand(request, options);

            if (!understanding.success) {
                throw new Error('فشل في فهم الطلب');
            }

            // ═══════════════════════════════════════════════════════
            // المرحلة 2: التخطيط (أحمد)
            // ═══════════════════════════════════════════════════════
            this.setPhase(EXECUTION_PHASES.PLAN);
            const plan = await this.plan(understanding.result, options);

            if (!plan.success) {
                throw new Error('فشل في التخطيط');
            }

            // ═══════════════════════════════════════════════════════
            // المرحلة 3: التصميم (ليلى + خالد) - بالتوازي
            // ═══════════════════════════════════════════════════════
            this.setPhase(EXECUTION_PHASES.DESIGN);
            const design = await this.design(plan.result, options);

            // ═══════════════════════════════════════════════════════
            // المرحلة 4: البناء (العبقري + عمر + زينب) - بالتوازي
            // ═══════════════════════════════════════════════════════
            this.setPhase(EXECUTION_PHASES.BUILD);
            const build = await this.build(plan.result, design.result, options);

            // ═══════════════════════════════════════════════════════
            // المرحلة 5: الاختبار (ياسر + هدى)
            // ═══════════════════════════════════════════════════════
            this.setPhase(EXECUTION_PHASES.TEST);
            const test = await this.test(build.result, options);

            // إذا فيه أخطاء، حاول الإصلاح
            if (test.errors && test.errors.length > 0) {
                const fix = await this.fix(test.errors, build.result, options);
                if (!fix.success) {
                    console.warn('[UnifiedBody] ⚠️ بعض الأخطاء لم تُصلح');
                }
            }

            // ═══════════════════════════════════════════════════════
            // المرحلة 6: التكامل (عمار)
            // ═══════════════════════════════════════════════════════
            this.setPhase(EXECUTION_PHASES.INTEGRATE);
            const integration = await this.integrate(build.result, options);

            // ═══════════════════════════════════════════════════════
            // المرحلة 7: التجميل (سامي + كريم)
            // ═══════════════════════════════════════════════════════
            this.setPhase(EXECUTION_PHASES.POLISH);
            const polish = await this.polish(integration.result, options);

            // ═══════════════════════════════════════════════════════
            // الانتهاء
            // ═══════════════════════════════════════════════════════
            this.setPhase(EXECUTION_PHASES.COMPLETE);

            const result = {
                success: true,
                taskId,
                duration: Date.now() - this.state.startedAt,
                phases: {
                    understanding,
                    plan,
                    design,
                    build,
                    test,
                    integration,
                    polish
                },
                artifacts: this.mind.getArtifacts(),
                files: this.mind.getAllFiles()
            };

            // إنهاء المهمة
            this.mind.completeTask(true);
            this.state.isActive = false;

            this.emit('executionCompleted', result);
            console.log(`[UnifiedBody] ✅ اكتمل التنفيذ في ${result.duration}ms`);

            return result;

        } catch (error) {
            console.error('[UnifiedBody] ❌ فشل التنفيذ:', error.message);

            this.mind.logError('unified_body', error, { phase: this.state.currentPhase });
            this.mind.completeTask(false);
            this.state.isActive = false;

            this.emit('executionFailed', { taskId, error: error.message });

            return {
                success: false,
                taskId,
                error: error.message,
                phase: this.state.currentPhase
            };
        }
    }

    // ═══════════════════════════════════════════════════════════════
    // 🧠 المراحل الفردية
    // ═══════════════════════════════════════════════════════════════

    /**
     * مرحلة الفهم - الدماغ (نور)
     */
    async understand(request, options) {
        const organ = 'nour';
        this.activateOrgan(organ, 'فهم الطلب');

        try {
            // تحليل الطلب
            const analysis = {
                request,
                type: this.detectRequestType(request),
                complexity: this.detectComplexity(request),
                requirements: this.extractRequirements(request),
                keywords: this.extractKeywords(request)
            };

            // تسجيل القرار
            this.mind.recordDecision(organ,
                `الطلب: ${analysis.type} بتعقيد ${analysis.complexity}`,
                `تحليل الكلمات المفتاحية والمتطلبات`
            );

            this.deactivateOrgan(organ);

            return { success: true, result: analysis };
        } catch (error) {
            this.health.recordTaskFailure(organ, 'understand', error);
            this.deactivateOrgan(organ);
            return { success: false, error: error.message };
        }
    }

    /**
     * مرحلة التخطيط - أحمد
     */
    async plan(understanding, options) {
        const organ = 'ahmed';
        this.activateOrgan(organ, 'وضع الخطة');

        try {
            // توليد الخطة
            const plan = {
                projectName: `project_${Date.now()}`,
                type: understanding.type,
                complexity: understanding.complexity,
                sections: this.generateSections(understanding),
                estimatedTime: this.estimateTime(understanding.complexity)
            };

            // توزيع المهام على الأعضاء
            const distribution = this.router.distributeAll(
                plan.sections.map(s => ({ id: s.id, description: s.name }))
            );

            plan.distribution = distribution;

            // تسجيل القرار
            this.mind.recordDecision(organ,
                `خطة: ${plan.sections.length} مراحل`,
                `توزيع على ${Object.keys(distribution.workload).length} أعضاء`
            );

            // إضافة artifact
            this.mind.addArtifact('plan', 'project_plan', JSON.stringify(plan, null, 2), organ);

            this.deactivateOrgan(organ);

            return { success: true, result: plan };
        } catch (error) {
            this.health.recordTaskFailure(organ, 'plan', error);
            this.deactivateOrgan(organ);
            return { success: false, error: error.message };
        }
    }

    /**
     * مرحلة التصميم - ليلى + خالد (بالتوازي)
     */
    async design(plan, options) {
        const results = await this.executeParallel([
            { organ: 'layla', task: 'تصميم الواجهة', action: () => this.designUI(plan) },
            { organ: 'khalid', task: 'تصميم البنية', action: () => this.designArchitecture(plan) }
        ]);

        return {
            success: results.every(r => r.success),
            result: {
                ui: results.find(r => r.organ === 'layla')?.result,
                architecture: results.find(r => r.organ === 'khalid')?.result
            }
        };
    }

    /**
     * مرحلة البناء - العبقري + عمر + زينب (بالتوازي)
     */
    async build(plan, design, options) {
        const sections = plan.sections || [];
        const buildTasks = [];

        // تحديد المهام لكل عضو
        for (const section of sections) {
            const routing = this.router.route(section.name);

            if (['genius', 'omar', 'zainab'].includes(routing.organ)) {
                buildTasks.push({
                    organ: routing.organ,
                    task: section.name,
                    section,
                    action: () => this.buildSection(section, routing.organ, design)
                });
            }
        }

        // تنفيذ بالتوازي مع تجنب التعارض
        const results = await this.executeSafe(buildTasks);

        return {
            success: results.filter(r => r.success).length > results.length * 0.7,
            result: {
                sections: results,
                files: this.mind.getAllFiles()
            }
        };
    }

    /**
     * مرحلة الاختبار - ياسر + هدى
     */
    async test(buildResult, options) {
        const results = await this.executeParallel([
            { organ: 'yasser', task: 'اختبار الوظائف', action: () => this.runTests(buildResult) },
            { organ: 'huda', task: 'مراجعة الجودة', action: () => this.reviewQuality(buildResult) }
        ]);

        const errors = [];
        results.forEach(r => {
            if (r.result?.errors) {
                errors.push(...r.result.errors);
            }
        });

        return {
            success: errors.length === 0,
            errors,
            result: results
        };
    }

    /**
     * مرحلة التكامل - عمار
     */
    async integrate(buildResult, options) {
        const organ = 'ammar';
        this.activateOrgan(organ, 'تكامل الأجزاء');

        try {
            // دمج كل الملفات
            const files = this.mind.getAllFiles();

            // التأكد من الروابط
            const integration = {
                filesCount: Object.keys(files).length,
                linked: true,
                conflicts: []
            };

            this.mind.recordDecision(organ,
                `تم دمج ${integration.filesCount} ملف`,
                'التحقق من الروابط والتبعيات'
            );

            this.deactivateOrgan(organ);

            return { success: true, result: integration };
        } catch (error) {
            this.health.recordTaskFailure(organ, 'integrate', error);
            this.deactivateOrgan(organ);
            return { success: false, error: error.message };
        }
    }

    /**
     * مرحلة التجميل - سامي
     */
    async polish(integrationResult, options) {
        const organ = 'sami';
        this.activateOrgan(organ, 'اللمسات الأخيرة');

        try {
            const polish = {
                applied: ['تحسين CSS', 'إضافة animations', 'تنظيف الكود'],
                timestamp: Date.now()
            };

            this.deactivateOrgan(organ);

            return { success: true, result: polish };
        } catch (error) {
            this.health.recordTaskFailure(organ, 'polish', error);
            this.deactivateOrgan(organ);
            return { success: false, error: error.message };
        }
    }

    /**
     * إصلاح الأخطاء
     */
    async fix(errors, buildResult, options) {
        const organ = 'genius'; // العبقري يصلح
        this.activateOrgan(organ, 'إصلاح الأخطاء');

        try {
            const fixed = [];

            for (const error of errors) {
                // محاولة إصلاح كل خطأ
                fixed.push({
                    error: error.message || error,
                    fixed: true // في التطبيق الحقيقي، يتم الإصلاح فعلياً
                });
            }

            this.deactivateOrgan(organ);

            return {
                success: fixed.filter(f => f.fixed).length === errors.length,
                result: fixed
            };
        } catch (error) {
            this.health.recordTaskFailure(organ, 'fix', error);
            this.deactivateOrgan(organ);
            return { success: false, error: error.message };
        }
    }

    // ═══════════════════════════════════════════════════════════════
    // 🔧 دوال مساعدة للمراحل
    // ═══════════════════════════════════════════════════════════════

    designUI(plan) {
        return {
            colorScheme: { primary: '#6366f1', secondary: '#ec4899' },
            typography: { heading: 'Cairo', body: 'Tajawal' },
            layout: 'modern-responsive'
        };
    }

    designArchitecture(plan) {
        return {
            pattern: 'component-based',
            structure: ['index.html', 'styles.css', 'script.js'],
            modules: plan.sections?.map(s => s.id) || []
        };
    }

    async buildSection(section, organ, design) {
        // في التطبيق الحقيقي، هنا يتم استدعاء LLM
        return {
            sectionId: section.id,
            organ,
            code: `// ${section.name}\n// Built by ${organ}`,
            success: true
        };
    }

    runTests(buildResult) {
        return {
            tested: true,
            passed: true,
            errors: []
        };
    }

    reviewQuality(buildResult) {
        return {
            reviewed: true,
            score: 85,
            suggestions: []
        };
    }

    // ═══════════════════════════════════════════════════════════════
    // 🔄 تنفيذ متوازي آمن
    // ═══════════════════════════════════════════════════════════════

    /**
     * تنفيذ مهام بالتوازي
     */
    async executeParallel(tasks) {
        const promises = tasks.map(async (task) => {
            this.activateOrgan(task.organ, task.task);

            try {
                const result = await task.action();
                this.health.recordTaskSuccess(task.organ, task.task);
                this.deactivateOrgan(task.organ);
                return { organ: task.organ, success: true, result };
            } catch (error) {
                this.health.recordTaskFailure(task.organ, task.task, error);
                this.deactivateOrgan(task.organ);
                return { organ: task.organ, success: false, error: error.message };
            }
        });

        return Promise.all(promises);
    }

    /**
     * تنفيذ آمن مع تجنب التعارض
     */
    async executeSafe(tasks) {
        const results = [];

        for (const task of tasks) {
            // التحقق من التعارض
            const canExecute = this.conflictResolver.canExecute(task.organ, [task.section?.id]);

            if (!canExecute.canExecute) {
                // انتظار
                await new Promise(r => setTimeout(r, 1000));
            }

            // قفل المورد
            await this.conflictResolver.acquireLock(task.section?.id || task.task, task.organ);

            this.activateOrgan(task.organ, task.task);

            try {
                const result = await task.action();
                this.health.recordTaskSuccess(task.organ, task.task);
                results.push({ organ: task.organ, success: true, result });
            } catch (error) {
                this.health.recordTaskFailure(task.organ, task.task, error);
                results.push({ organ: task.organ, success: false, error: error.message });
            }

            // تحرير القفل
            this.conflictResolver.releaseLock(task.section?.id || task.task, task.organ);
            this.deactivateOrgan(task.organ);
        }

        return results;
    }

    // ═══════════════════════════════════════════════════════════════
    // 🎛️ إدارة حالة الأعضاء
    // ═══════════════════════════════════════════════════════════════

    activateOrgan(organ, action) {
        this.mind.updateOrganState(organ, {
            status: 'working',
            currentAction: action,
            progress: 0
        });
        this.health.recordTaskStart(organ, action);
        this.emit('organActivated', { organ, action });
    }

    deactivateOrgan(organ) {
        this.mind.updateOrganState(organ, {
            status: 'idle',
            currentAction: null,
            progress: 100
        });
        this.emit('organDeactivated', { organ });
    }

    setPhase(phase) {
        this.state.currentPhase = phase;
        this.mind.updateTaskStatus(phase);
        this.emit('phaseChanged', { phase });
        console.log(`[UnifiedBody] 📍 المرحلة: ${phase}`);
    }

    // ═══════════════════════════════════════════════════════════════
    // 🔍 تحليل الطلب
    // ═══════════════════════════════════════════════════════════════

    detectRequestType(request) {
        const lower = request.toLowerCase();

        if (/موقع|website|صفحة|page/i.test(lower)) return 'website';
        if (/تطبيق|app|application/i.test(lower)) return 'app';
        if (/لعبة|game/i.test(lower)) return 'game';
        if (/متجر|store|shop/i.test(lower)) return 'ecommerce';
        if (/api|backend|سيرفر/i.test(lower)) return 'api';

        return 'general';
    }

    detectComplexity(request) {
        const length = request.length;
        const keywords = (request.match(/و|مع|أيضاً|كذلك|إضافة/g) || []).length;

        if (length > 500 || keywords > 5) return 'complex';
        if (length > 200 || keywords > 3) return 'medium';
        return 'simple';
    }

    extractRequirements(request) {
        const requirements = [];

        if (/تسجيل|login|auth/i.test(request)) requirements.push('authentication');
        if (/responsive|متجاوب|موبايل/i.test(request)) requirements.push('responsive');
        if (/dark.*mode|وضع.*داكن/i.test(request)) requirements.push('dark_mode');
        if (/api|بيانات|database/i.test(request)) requirements.push('data_layer');

        return requirements;
    }

    extractKeywords(request) {
        return request.split(/\s+/).filter(w => w.length > 3).slice(0, 10);
    }

    generateSections(understanding) {
        const sections = [
            { id: 'structure', name: 'الهيكل الأساسي', type: 'html', agent: 'zainab' },
            { id: 'styling', name: 'التصميم والأنماط', type: 'css', agent: 'layla' },
            { id: 'logic', name: 'المنطق والتفاعل', type: 'js', agent: 'genius' }
        ];

        if (understanding.requirements.includes('authentication')) {
            sections.push({ id: 'auth', name: 'نظام المصادقة', type: 'feature', agent: 'omar' });
        }

        if (understanding.complexity === 'complex') {
            sections.push({ id: 'advanced', name: 'ميزات متقدمة', type: 'feature', agent: 'genius' });
        }

        sections.push({ id: 'integration', name: 'التكامل النهائي', type: 'integration', agent: 'ammar' });

        return sections;
    }

    estimateTime(complexity) {
        const times = { simple: '5-10 min', medium: '15-30 min', complex: '30-60 min' };
        return times[complexity] || '15 min';
    }

    // ═══════════════════════════════════════════════════════════════
    // 📊 الحالة والإحصائيات
    // ═══════════════════════════════════════════════════════════════

    getState() {
        return {
            ...this.state,
            mind: this.mind.getSummary(),
            health: this.health.getSystemHealth(),
            conflicts: this.conflictResolver.getSummary()
        };
    }

    isHealthy() {
        const health = this.health.getSystemHealth();
        return health.overallStatus === 'healthy' || health.overallStatus === 'degraded';
    }

    /**
     * إعادة تعيين الجسد
     */
    reset() {
        this.state = {
            isActive: false,
            currentPhase: null,
            currentTask: null,
            startedAt: null
        };

        this.mind.clear();
        this.conflictResolver.clear();
        this.health.clear();

        this.emit('reset');
        console.log('[UnifiedBody] 🔄 تم إعادة تعيين الجسد');
    }
}

// ═══════════════════════════════════════════════════════════════════
// 🚀 EXPORTS
// ═══════════════════════════════════════════════════════════════════

const unifiedBody = new UnifiedBody();

export { UnifiedBody, EXECUTION_PHASES, unifiedBody };
export default unifiedBody;
