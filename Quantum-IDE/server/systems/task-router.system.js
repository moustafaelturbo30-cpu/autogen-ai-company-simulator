/**
 * 🔀 TaskRouter System - الموزع الذكي
 * ═══════════════════════════════════════════════════════════════════
 * 
 * يوزع المهام على العضو المناسب في الجسد الواحد.
 * كل عضو له تخصص، والموزع يعرف من الأفضل لكل مهمة.
 * 
 * الأعضاء وأدوارهم:
 * - نور (الدماغ): القرارات الاستراتيجية، الفهم العميق
 * - أحمد (التخطيط): وضع الخطط، تقسيم المهام
 * - ليلى (العيون): التصميم، UI/UX، الجماليات
 * - خالد (الهيكل): البنية المعمارية، التصميم التقني
 * - العبقري (اليد اليمنى): البرمجة المعقدة، الخوارزميات
 * - عمر (اليد اليسرى): Backend، APIs، قواعد البيانات
 * - زينب (الأصابع): Frontend، React، HTML/CSS
 * - ياسر (المناعة): الاختبار، اكتشاف الأخطاء
 * - هدى (الحواس): مراجعة الجودة، المعايير
 * - عمار (الأوعية): التكامل، ربط الأجزاء
 * - كريم (الطاقة): المساعدة السريعة، التوثيق
 * - سامي (الجلد): التجميل النهائي، Polish
 */

import { EventEmitter } from 'events';
import sharedMind from './shared-mind.system.js';

// ═══════════════════════════════════════════════════════════════════
// 🎯 تعريف الأعضاء وتخصصاتهم
// ═══════════════════════════════════════════════════════════════════

const ORGAN_DEFINITIONS = {
    nour: {
        name: 'نور',
        role: 'brain',
        emoji: '🧠',
        specialties: ['decision_making', 'understanding', 'strategy', 'analysis', 'coordination'],
        canHandle: ['understand', 'decide', 'analyze', 'coordinate', 'review_final'],
        priority: 1,  // الأولوية في اتخاذ القرارات
        model: 'DEEPSEEK_V3_2'
    },
    ahmed: {
        name: 'أحمد',
        role: 'planner',
        emoji: '📋',
        specialties: ['planning', 'task_breakdown', 'scheduling', 'requirements'],
        canHandle: ['plan', 'breakdown', 'schedule', 'define_requirements'],
        priority: 2,
        model: 'DEEPSEEK_V3_2'
    },
    layla: {
        name: 'ليلى',
        role: 'eyes',
        emoji: '👁️',
        specialties: ['ui_design', 'ux', 'colors', 'typography', 'visual'],
        canHandle: ['design', 'style', 'colors', 'layout', 'responsive', 'animations'],
        priority: 3,
        model: 'QWEN_VL'
    },
    khalid: {
        name: 'خالد',
        role: 'architect',
        emoji: '🏗️',
        specialties: ['architecture', 'system_design', 'patterns', 'scalability'],
        canHandle: ['architect', 'structure', 'database_design', 'api_design'],
        priority: 2,
        model: 'DEEPSEEK_V3_2'
    },
    genius: {
        name: 'العبقري',
        role: 'right_hand',
        emoji: '💪',
        specialties: ['complex_logic', 'algorithms', 'optimization', 'problem_solving'],
        canHandle: ['code_complex', 'algorithm', 'optimize', 'debug_hard', 'refactor'],
        priority: 3,
        model: 'QWEN_CODER'
    },
    omar: {
        name: 'عمر',
        role: 'left_hand',
        emoji: '🔧',
        specialties: ['backend', 'api', 'database', 'security', 'server'],
        canHandle: ['backend', 'api', 'database', 'authentication', 'server_logic'],
        priority: 3,
        model: 'QWEN_CODER'
    },
    zainab: {
        name: 'زينب',
        role: 'fingers',
        emoji: '🌐',
        specialties: ['frontend', 'react', 'html', 'css', 'javascript'],
        canHandle: ['frontend', 'html', 'css', 'react', 'components', 'responsive'],
        priority: 3,
        model: 'QWEN_CODER'
    },
    yasser: {
        name: 'ياسر',
        role: 'immune',
        emoji: '🧪',
        specialties: ['testing', 'qa', 'debugging', 'edge_cases'],
        canHandle: ['test', 'debug', 'find_bugs', 'edge_cases', 'validation'],
        priority: 4,
        model: 'COGITO'
    },
    huda: {
        name: 'هدى',
        role: 'senses',
        emoji: '🔍',
        specialties: ['code_review', 'quality', 'standards', 'best_practices'],
        canHandle: ['review', 'check_quality', 'enforce_standards', 'suggest_improvements'],
        priority: 4,
        model: 'COGITO'
    },
    ammar: {
        name: 'عمار',
        role: 'vessels',
        emoji: '🔗',
        specialties: ['integration', 'merging', 'conflict_resolution', 'deployment'],
        canHandle: ['integrate', 'merge', 'resolve_conflicts', 'connect', 'deploy'],
        priority: 5,
        model: 'DEEPSEEK_V3_2'
    },
    karim: {
        name: 'كريم',
        role: 'energy',
        emoji: '⚡',
        specialties: ['quick_tasks', 'documentation', 'assistance', 'utilities'],
        canHandle: ['quick_fix', 'document', 'assist', 'utility', 'explain'],
        priority: 6,
        model: 'MISTRAL_LARGE'
    },
    sami: {
        name: 'سامي',
        role: 'skin',
        emoji: '🖼️',
        specialties: ['visual_polish', 'final_touches', 'aesthetics', 'icons'],
        canHandle: ['polish', 'beautify', 'icons', 'final_touch', 'visual_enhance'],
        priority: 6,
        model: 'QWEN_VL'
    }
};

// ═══════════════════════════════════════════════════════════════════
// 📋 أنواع المهام وتصنيفها
// ═══════════════════════════════════════════════════════════════════

const TASK_TYPES = {
    // التخطيط والفهم
    planning: {
        keywords: ['خطة', 'خطط', 'plan', 'تخطيط', 'تحليل', 'analyze', 'فهم', 'understand'],
        organs: ['ahmed', 'nour'],
        priority: 1
    },

    // البنية والهيكلة
    architecture: {
        keywords: ['بنية', 'هيكل', 'architecture', 'structure', 'تصميم نظام', 'database'],
        organs: ['khalid'],
        priority: 1
    },

    // التصميم البصري
    design: {
        keywords: ['تصميم', 'design', 'ui', 'ux', 'ألوان', 'colors', 'جمال', 'واجهة'],
        organs: ['layla', 'sami'],
        priority: 2
    },

    // Frontend
    frontend: {
        keywords: ['html', 'css', 'frontend', 'react', 'واجهة', 'صفحة', 'component'],
        organs: ['zainab', 'layla'],
        priority: 3
    },

    // Backend
    backend: {
        keywords: ['backend', 'api', 'server', 'database', 'قاعدة بيانات', 'سيرفر'],
        organs: ['omar'],
        priority: 3
    },

    // برمجة معقدة
    complex_coding: {
        keywords: ['خوارزمية', 'algorithm', 'معقد', 'complex', 'logic', 'منطق'],
        organs: ['genius'],
        priority: 3
    },

    // اختبار
    testing: {
        keywords: ['اختبار', 'test', 'فحص', 'debug', 'خطأ', 'error', 'bug'],
        organs: ['yasser'],
        priority: 4
    },

    // مراجعة
    review: {
        keywords: ['مراجعة', 'review', 'جودة', 'quality', 'تحسين', 'improve'],
        organs: ['huda'],
        priority: 4
    },

    // تكامل
    integration: {
        keywords: ['تكامل', 'integrate', 'دمج', 'merge', 'ربط', 'connect'],
        organs: ['ammar'],
        priority: 5
    },

    // مهام سريعة
    quick: {
        keywords: ['سريع', 'quick', 'بسيط', 'simple', 'صغير', 'small'],
        organs: ['genius'],
        priority: 6
    },

    // تجميل نهائي
    polish: {
        keywords: ['تجميل', 'polish', 'نهائي', 'final', 'لمسة', 'touch'],
        organs: ['sami'],
        priority: 6
    }
};

// ═══════════════════════════════════════════════════════════════════
// 🔀 TASK ROUTER CLASS
// ═══════════════════════════════════════════════════════════════════

class TaskRouter extends EventEmitter {
    constructor() {
        super();
        this.organs = ORGAN_DEFINITIONS;
        this.taskTypes = TASK_TYPES;
        this.routingHistory = [];

        console.log('[TaskRouter] 🔀 تم تهيئة الموزع الذكي');
    }

    // ═══════════════════════════════════════════════════════════════
    // 🎯 توزيع المهام
    // ═══════════════════════════════════════════════════════════════

    /**
     * توزيع مهمة واحدة على العضو المناسب
     */
    route(task, context = {}) {
        const taskText = typeof task === 'string' ? task : task.description || '';

        // تحليل المهمة
        const analysis = this.analyzeTask(taskText, context);

        // اختيار أفضل عضو
        const bestOrgan = this.selectBestOrgan(analysis);

        // تسجيل التوزيع
        const routing = {
            id: `route_${Date.now()}`,
            task: taskText.substring(0, 100),
            analysis,
            selectedOrgan: bestOrgan,
            alternatives: analysis.candidates.slice(1, 3),
            timestamp: Date.now()
        };

        this.routingHistory.push(routing);
        this.emit('taskRouted', routing);

        // تحديث SharedMind
        sharedMind.updateOrganState(bestOrgan, {
            status: 'assigned',
            currentAction: taskText.substring(0, 50)
        });

        console.log(`[TaskRouter] 🔀 المهمة → ${this.organs[bestOrgan].emoji} ${this.organs[bestOrgan].name}`);

        return {
            organ: bestOrgan,
            organInfo: this.organs[bestOrgan],
            confidence: analysis.confidence,
            reasoning: analysis.reasoning
        };
    }

    /**
     * توزيع مجموعة مهام (خطة كاملة)
     */
    distributeAll(tasks) {
        const distribution = [];
        const organWorkload = new Map();

        // تهيئة الأحمال
        Object.keys(this.organs).forEach(o => organWorkload.set(o, 0));

        for (const task of tasks) {
            // تحليل مع مراعاة الحمل الحالي
            const result = this.route(task, { workload: organWorkload });

            // تحديث الحمل
            const currentLoad = organWorkload.get(result.organ) || 0;
            organWorkload.set(result.organ, currentLoad + 1);

            distribution.push({
                task,
                ...result
            });
        }

        // إحصائيات التوزيع
        const stats = this.calculateDistributionStats(distribution, organWorkload);

        return {
            distribution,
            stats,
            workload: Object.fromEntries(organWorkload)
        };
    }

    // ═══════════════════════════════════════════════════════════════
    // 🔍 تحليل المهمة
    // ═══════════════════════════════════════════════════════════════

    /**
     * تحليل المهمة لتحديد نوعها
     */
    analyzeTask(taskText, context = {}) {
        const lower = taskText.toLowerCase();
        const scores = {};
        const matches = [];

        // فحص كل نوع مهمة
        for (const [type, config] of Object.entries(this.taskTypes)) {
            let score = 0;
            const matchedKeywords = [];

            for (const keyword of config.keywords) {
                if (lower.includes(keyword.toLowerCase())) {
                    score += 10;
                    matchedKeywords.push(keyword);
                }
            }

            if (score > 0) {
                scores[type] = score;
                matches.push({ type, score, keywords: matchedKeywords });
            }
        }

        // ترتيب حسب النتيجة
        matches.sort((a, b) => b.score - a.score);

        // تحديد النوع الرئيسي
        const primaryType = matches[0]?.type || 'quick';

        // جمع المرشحين
        const candidates = this.getCandidates(primaryType, matches, context);

        // حساب الثقة
        const confidence = this.calculateConfidence(matches);

        return {
            primaryType,
            allTypes: matches.map(m => m.type),
            scores,
            candidates,
            confidence,
            reasoning: this.generateReasoning(taskText, primaryType, candidates[0])
        };
    }

    /**
     * الحصول على المرشحين لتنفيذ المهمة
     */
    getCandidates(primaryType, matches, context = {}) {
        const candidates = [];
        const typeConfig = this.taskTypes[primaryType];

        if (!typeConfig) {
            // افتراضي: كريم للمهام غير المصنفة
            return ['genius'];
        }

        // الأعضاء الأساسيون للنوع
        for (const organ of typeConfig.organs) {
            const organState = sharedMind.getOrganState(organ);
            const workload = context.workload?.get(organ) || 0;

            candidates.push({
                organ,
                score: 100 - workload * 10,
                reason: `متخصص في ${primaryType}`,
                available: organState?.status === 'idle'
            });
        }

        // إضافة بدائل من الأنواع الثانوية
        for (const match of matches.slice(1)) {
            const altConfig = this.taskTypes[match.type];
            if (altConfig) {
                for (const organ of altConfig.organs) {
                    if (!candidates.find(c => c.organ === organ)) {
                        candidates.push({
                            organ,
                            score: match.score,
                            reason: `يمكنه التعامل مع ${match.type}`,
                            available: sharedMind.getOrganState(organ)?.status === 'idle'
                        });
                    }
                }
            }
        }

        // ترتيب: المتاحون أولاً، ثم حسب النتيجة
        candidates.sort((a, b) => {
            if (a.available !== b.available) return b.available - a.available;
            return b.score - a.score;
        });

        return candidates.map(c => c.organ);
    }

    /**
     * اختيار أفضل عضو
     */
    selectBestOrgan(analysis) {
        // التحقق من توفر المرشح الأول
        for (const organ of analysis.candidates) {
            const state = sharedMind.getOrganState(organ);
            if (state && state.status === 'idle') {
                return organ;
            }
        }

        // إذا كل المتخصصين مشغولين، أعد الأول
        return analysis.candidates[0] || 'genius';
    }

    /**
     * حساب الثقة في التصنيف
     */
    calculateConfidence(matches) {
        if (matches.length === 0) return 0.3;
        if (matches.length === 1) return 0.9;

        const top = matches[0].score;
        const second = matches[1]?.score || 0;

        // الفرق الكبير = ثقة عالية
        const gap = (top - second) / top;
        return Math.min(0.5 + gap * 0.5, 0.95);
    }

    /**
     * توليد تبرير التوزيع
     */
    generateReasoning(task, type, organ) {
        const organInfo = this.organs[organ];
        if (!organInfo) return 'تم اختيار الوكيل الافتراضي';

        return `المهمة تتعلق بـ "${type}". ${organInfo.emoji} ${organInfo.name} متخصص في ${organInfo.specialties.slice(0, 2).join(' و ')}.`;
    }

    // ═══════════════════════════════════════════════════════════════
    // 📊 الإحصائيات
    // ═══════════════════════════════════════════════════════════════

    /**
     * حساب إحصائيات التوزيع
     */
    calculateDistributionStats(distribution, workload) {
        const organCounts = {};
        let totalConfidence = 0;

        distribution.forEach(d => {
            organCounts[d.organ] = (organCounts[d.organ] || 0) + 1;
            totalConfidence += d.confidence;
        });

        const maxLoad = Math.max(...workload.values());
        const minLoad = Math.min(...workload.values());

        return {
            totalTasks: distribution.length,
            avgConfidence: totalConfidence / distribution.length,
            balance: 1 - (maxLoad - minLoad) / maxLoad, // 1 = متوازن تماماً
            organCounts,
            mostBusy: [...workload.entries()].find(([_, v]) => v === maxLoad)?.[0],
            leastBusy: [...workload.entries()].find(([_, v]) => v === minLoad)?.[0]
        };
    }

    // ═══════════════════════════════════════════════════════════════
    // 🔧 أدوات مساعدة
    // ═══════════════════════════════════════════════════════════════

    /**
     * الحصول على معلومات عضو
     */
    getOrganInfo(organ) {
        return this.organs[organ] || null;
    }

    /**
     * الحصول على كل الأعضاء
     */
    getAllOrgans() {
        return { ...this.organs };
    }

    /**
     * الحصول على الأعضاء حسب الدور
     */
    getOrgansByRole(role) {
        return Object.entries(this.organs)
            .filter(([_, info]) => info.role === role)
            .map(([key, _]) => key);
    }

    /**
     * الحصول على أعضاء يمكنهم تنفيذ مهمة معينة
     */
    getOrgansFor(taskType) {
        const typeConfig = this.taskTypes[taskType];
        if (!typeConfig) return [];
        return typeConfig.organs;
    }

    /**
     * الحصول على سجل التوزيع
     */
    getRoutingHistory(limit = 50) {
        return this.routingHistory.slice(-limit);
    }

    /**
     * التسلسل الهرمي للتنفيذ (من يعمل قبل من)
     */
    getExecutionOrder() {
        return [
            { phase: 1, organs: ['nour', 'ahmed'], name: 'الفهم والتخطيط' },
            { phase: 2, organs: ['khalid', 'layla'], name: 'الهيكلة والتصميم' },
            { phase: 3, organs: ['genius', 'omar', 'zainab'], name: 'البناء' },
            { phase: 4, organs: ['yasser', 'huda'], name: 'الفحص والمراجعة' },
            { phase: 5, organs: ['ammar'], name: 'التكامل' },
            { phase: 6, organs: ['sami', 'genius'], name: 'اللمسات الأخيرة' }
        ];
    }

    /**
     * الحصول على ملخص الموزع
     */
    getSummary() {
        return {
            totalOrgans: Object.keys(this.organs).length,
            taskTypes: Object.keys(this.taskTypes).length,
            routingHistory: this.routingHistory.length,
            executionOrder: this.getExecutionOrder()
        };
    }
}

// ═══════════════════════════════════════════════════════════════════
// 🚀 EXPORTS
// ═══════════════════════════════════════════════════════════════════

const taskRouter = new TaskRouter();

export { TaskRouter, ORGAN_DEFINITIONS, TASK_TYPES, taskRouter };
export default taskRouter;
