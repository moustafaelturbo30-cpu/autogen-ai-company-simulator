/**
 * 🔌 Systems Integration - تكامل الأنظمة
 * ═══════════════════════════════════════════════════════════════════
 * 
 * يربط كل الأنظمة الجديدة (SharedMind, TaskRouter, etc.) بالنظام الموجود.
 * يوفر واجهة موحدة للاستخدام في المشروع.
 */

import sharedMind from './shared-mind.system.js';
import taskRouter, { ORGAN_DEFINITIONS } from './task-router.system.js';
import conflictResolver from './conflict-resolver.system.js';
import healthMonitor from './health-monitor.system.js';
import unifiedBody from './unified-body.system.js';
import intentRouter from './intent-router.system.js';

// ═══════════════════════════════════════════════════════════════════
// 🔌 SYSTEMS INTEGRATION CLASS
// ═══════════════════════════════════════════════════════════════════

class SystemsIntegration {
    constructor() {
        this.sharedMind = sharedMind;
        this.taskRouter = taskRouter;
        this.conflictResolver = conflictResolver;
        this.healthMonitor = healthMonitor;
        this.unifiedBody = unifiedBody;
        this.intentRouter = intentRouter;

        this.initialized = false;

        console.log('[SystemsIntegration] 🔌 تم تهيئة نظام التكامل');
    }

    /**
     * تهيئة كل الأنظمة
     */
    initialize() {
        if (this.initialized) return;

        console.log('[SystemsIntegration] 🚀 جاري تهيئة الأنظمة...');

        // ربط الأحداث
        this.setupEventHandlers();

        this.initialized = true;
        console.log('[SystemsIntegration] ✅ تم تهيئة كل الأنظمة');
    }

    /**
     * إعداد معالجات الأحداث
     */
    setupEventHandlers() {
        // عند بدء مهمة
        this.sharedMind.on('taskStarted', (task) => {
            console.log(`[Integration] 🎯 بدأت مهمة: ${task.id}`);
        });

        // عند انتهاء مهمة
        this.sharedMind.on('taskCompleted', (task) => {
            console.log(`[Integration] ✅ انتهت مهمة: ${task.id} (${task.status})`);
        });

        // عند حدوث خطأ
        this.sharedMind.on('errorLogged', (error) => {
            console.error(`[Integration] ❌ خطأ: ${error.organ} - ${error.error}`);
            this.healthMonitor.recordTaskFailure(error.organ, error.id, error.error);
        });

        // عند توزيع مهمة
        this.taskRouter.on('taskRouted', (routing) => {
            console.log(`[Integration] 🔀 تم توزيع → ${routing.selectedOrgan}`);
        });
    }

    // ═══════════════════════════════════════════════════════════════
    // 🎯 واجهة كشف النية (Intent Detection)
    // ═══════════════════════════════════════════════════════════════

    /**
     * كشف نية المستخدم
     */
    detectIntent(message) {
        return this.intentRouter.route(message);
    }

    /**
     * هل هذا طلب بناء؟
     */
    isBuildRequest(message) {
        const intent = this.detectIntent(message);
        return intent.intent === 'build';
    }

    /**
     * هل هذا طلب شات؟
     */
    isChatRequest(message) {
        const intent = this.detectIntent(message);
        return intent.intent === 'chat';
    }

    // ═══════════════════════════════════════════════════════════════
    // 🔀 واجهة توزيع المهام
    // ═══════════════════════════════════════════════════════════════

    /**
     * توزيع مهمة على عضو
     */
    routeTask(task) {
        return this.taskRouter.route(task);
    }

    /**
     * الحصول على الأعضاء المتاحين
     */
    getAvailableAgents() {
        return this.sharedMind.getAvailableOrgans();
    }

    /**
     * الحصول على معلومات وكيل
     */
    getAgentInfo(agentKey) {
        return ORGAN_DEFINITIONS[agentKey] || null;
    }

    // ═══════════════════════════════════════════════════════════════
    // 🧠 واجهة الذاكرة المشتركة
    // ═══════════════════════════════════════════════════════════════

    /**
     * بدء مهمة جديدة
     */
    startTask(taskId, request, sessionId) {
        return this.sharedMind.startTask(taskId, request, sessionId);
    }

    /**
     * إنهاء المهمة
     */
    completeTask(success = true) {
        return this.sharedMind.completeTask(success);
    }

    /**
     * تسجيل قرار
     */
    recordDecision(agent, decision, reasoning) {
        return this.sharedMind.recordDecision(agent, decision, reasoning);
    }

    /**
     * إضافة ملف
     */
    addFile(filename, content) {
        return this.sharedMind.addFile(filename, content);
    }

    /**
     * الحصول على كل الملفات
     */
    getAllFiles() {
        return this.sharedMind.getAllFiles();
    }

    // ═══════════════════════════════════════════════════════════════
    // 💓 واجهة صحة النظام
    // ═══════════════════════════════════════════════════════════════

    /**
     * الحصول على صحة النظام
     */
    getSystemHealth() {
        return this.healthMonitor.getSystemHealth();
    }

    /**
     * هل النظام صحي؟
     */
    isHealthy() {
        return this.unifiedBody.isHealthy();
    }

    /**
     * تسجيل نجاح عضو
     */
    recordSuccess(agent, taskId) {
        this.healthMonitor.recordTaskSuccess(agent, taskId);
    }

    /**
     * تسجيل فشل عضو
     */
    recordFailure(agent, taskId, error) {
        this.healthMonitor.recordTaskFailure(agent, taskId, error);
    }

    // ═══════════════════════════════════════════════════════════════
    // 🛡️ واجهة التعارضات
    // ═══════════════════════════════════════════════════════════════

    /**
     * قفل مورد
     */
    async lockResource(resource, agent) {
        return this.conflictResolver.acquireLock(resource, agent);
    }

    /**
     * تحرير مورد
     */
    unlockResource(resource, agent) {
        return this.conflictResolver.releaseLock(resource, agent);
    }

    /**
     * هل المورد مقفول؟
     */
    isLocked(resource) {
        return this.conflictResolver.isLocked(resource);
    }

    // ═══════════════════════════════════════════════════════════════
    // 📊 واجهة الحالة والتقارير
    // ═══════════════════════════════════════════════════════════════

    /**
     * الحصول على حالة النظام الكاملة
     */
    getFullStatus() {
        return {
            initialized: this.initialized,
            sharedMind: this.sharedMind.getSummary(),
            taskRouter: this.taskRouter.getSummary(),
            conflictResolver: this.conflictResolver.getSummary(),
            healthMonitor: this.healthMonitor.getSystemHealth(),
            unifiedBody: this.unifiedBody.getState()
        };
    }

    /**
     * إعادة تعيين كل شيء
     */
    reset() {
        this.sharedMind.clear();
        this.conflictResolver.clear();
        this.healthMonitor.clear();
        this.unifiedBody.reset();

        console.log('[SystemsIntegration] 🔄 تم إعادة تعيين كل الأنظمة');
    }
}

// ═══════════════════════════════════════════════════════════════════
// 🚀 EXPORTS
// ═══════════════════════════════════════════════════════════════════

const systems = new SystemsIntegration();
systems.initialize();

export { SystemsIntegration, systems };
export default systems;
