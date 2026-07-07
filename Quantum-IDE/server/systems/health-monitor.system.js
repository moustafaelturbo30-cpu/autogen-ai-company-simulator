/**
 * 💓 HealthMonitor System - مراقب الصحة
 * ═══════════════════════════════════════════════════════════════════
 * 
 * يراقب صحة كل عضو في الجسد الواحد.
 * يكتشف المشاكل ويبدأ عملية التعافي التلقائي.
 * 
 * ما يراقبه:
 * 1. استجابة الأعضاء (Heartbeat)
 * 2. معدل الأخطاء
 * 3. وقت الاستجابة
 * 4. استهلاك الموارد
 * 5. حالة الأقفال
 * 
 * ما يفعله عند المشكلة:
 * 1. تسجيل المشكلة
 * 2. محاولة الإصلاح التلقائي
 * 3. تحويل المهام للأعضاء السليمين
 * 4. إخطار النظام
 */

import { EventEmitter } from 'events';
import sharedMind from './shared-mind.system.js';
import conflictResolver from './conflict-resolver.system.js';

// ═══════════════════════════════════════════════════════════════════
// 🩺 حالات الصحة
// ═══════════════════════════════════════════════════════════════════

const HEALTH_STATUS = {
    HEALTHY: 'healthy',         // سليم 💚
    DEGRADED: 'degraded',       // متدهور 💛
    UNHEALTHY: 'unhealthy',     // غير سليم 🟠
    CRITICAL: 'critical',       // حرج 🔴
    DEAD: 'dead'                // ميت ⚫
};

const HEALTH_THRESHOLDS = {
    errorRate: {
        healthy: 0.05,      // أقل من 5% أخطاء
        degraded: 0.15,     // أقل من 15%
        unhealthy: 0.30,    // أقل من 30%
        critical: 0.50      // أقل من 50%
    },
    responseTime: {
        healthy: 5000,      // أقل من 5 ثواني
        degraded: 15000,    // أقل من 15 ثانية
        unhealthy: 30000,   // أقل من 30 ثانية
        critical: 60000     // أقل من دقيقة
    },
    missedHeartbeats: {
        healthy: 0,
        degraded: 1,
        unhealthy: 2,
        critical: 3
    }
};

// ═══════════════════════════════════════════════════════════════════
// 💓 HEALTH MONITOR CLASS
// ═══════════════════════════════════════════════════════════════════

class HealthMonitor extends EventEmitter {
    constructor() {
        super();

        // 📊 سجل الصحة لكل عضو
        this.organHealth = new Map();

        // 💓 سجل الـ Heartbeats
        this.heartbeats = new Map();

        // 📈 إحصائيات الأداء
        this.performanceStats = new Map();

        // 🚨 التنبيهات النشطة
        this.activeAlerts = [];

        // ⚙️ الإعدادات
        this.config = {
            heartbeatInterval: 10000,
            healthCheckInterval: 30000,
            maxMissedHeartbeats: 3,
            autoRecovery: true
        };

        // 🕐 المؤقتات
        this.timers = {};

        // Initialize maps now that they exist
        this.initOrganHealth();


        console.log('[HealthMonitor] 💓 تم تهيئة مراقب الصحة');
    }

    // ═══════════════════════════════════════════════════════════════
    // 🔧 التهيئة
    // ═══════════════════════════════════════════════════════════════

    initOrganHealth() {
        const organs = [
            'nour', 'ahmed', 'layla', 'khalid', 'genius', 'omar',
            'zainab', 'yasser', 'huda', 'ammar', 'genius', 'sami'
        ];

        organs.forEach(organ => {
            this.organHealth.set(organ, {
                status: HEALTH_STATUS.HEALTHY,
                lastCheck: Date.now(),
                lastActive: Date.now(),
                errorCount: 0,
                successCount: 0,
                totalTasks: 0,
                avgResponseTime: 0,
                missedHeartbeats: 0,
                recoveryAttempts: 0
            });

            this.performanceStats.set(organ, {
                responseTimes: [],
                errors: [],
                successes: []
            });
        });
    }

    // ═══════════════════════════════════════════════════════════════
    // 💓 Heartbeat System
    // ═══════════════════════════════════════════════════════════════

    /**
     * تسجيل heartbeat من عضو
     */
    recordHeartbeat(organ) {
        const now = Date.now();

        this.heartbeats.set(organ, {
            timestamp: now,
            count: (this.heartbeats.get(organ)?.count || 0) + 1
        });

        // تحديث الصحة
        const health = this.organHealth.get(organ);
        if (health) {
            health.lastActive = now;
            health.missedHeartbeats = 0;

            // تحسين الحالة إذا كانت متدهورة
            if (health.status === HEALTH_STATUS.DEGRADED) {
                health.status = HEALTH_STATUS.HEALTHY;
                this.emit('statusImproved', { organ, newStatus: health.status });
            }
        }
    }

    /**
     * فحص الـ heartbeats
     */
    checkHeartbeats() {
        const now = Date.now();
        const maxAge = this.config.heartbeatInterval * 2;

        this.organHealth.forEach((health, organ) => {
            const lastBeat = this.heartbeats.get(organ);

            if (!lastBeat || (now - lastBeat.timestamp > maxAge)) {
                health.missedHeartbeats++;

                // تحديث الحالة بناءً على الـ heartbeats المفقودة
                this.updateHealthStatus(organ, 'missedHeartbeat');
            }
        });
    }

    // ═══════════════════════════════════════════════════════════════
    // 📊 تسجيل الأداء
    // ═══════════════════════════════════════════════════════════════

    /**
     * تسجيل بدء مهمة
     */
    recordTaskStart(organ, taskId) {
        const health = this.organHealth.get(organ);
        if (health) {
            health.currentTask = taskId;
            health.taskStartTime = Date.now();
            health.totalTasks++;
        }

        this.recordHeartbeat(organ);
    }

    /**
     * تسجيل نجاح مهمة
     */
    recordTaskSuccess(organ, taskId) {
        const health = this.organHealth.get(organ);
        const stats = this.performanceStats.get(organ);

        if (health && stats) {
            const duration = Date.now() - (health.taskStartTime || Date.now());

            health.successCount++;
            health.currentTask = null;
            health.taskStartTime = null;

            // تحديث الإحصائيات
            stats.responseTimes.push(duration);
            stats.successes.push({ taskId, timestamp: Date.now(), duration });

            // حساب متوسط وقت الاستجابة
            const recentTimes = stats.responseTimes.slice(-10);
            health.avgResponseTime = recentTimes.reduce((a, b) => a + b, 0) / recentTimes.length;

            // تحديث الحالة
            this.updateHealthStatus(organ, 'success');
        }

        this.recordHeartbeat(organ);
    }

    /**
     * تسجيل فشل مهمة
     */
    recordTaskFailure(organ, taskId, error) {
        const health = this.organHealth.get(organ);
        const stats = this.performanceStats.get(organ);

        if (health && stats) {
            health.errorCount++;
            health.currentTask = null;
            health.taskStartTime = null;
            health.lastError = error;

            // تسجيل الخطأ
            stats.errors.push({
                taskId,
                error: error?.message || error,
                timestamp: Date.now()
            });

            // تحديث الحالة
            this.updateHealthStatus(organ, 'failure');

            // تسجيل في SharedMind
            sharedMind.logError(organ, error, { taskId });
        }

        this.recordHeartbeat(organ);
    }

    // ═══════════════════════════════════════════════════════════════
    // 🩺 تحديث حالة الصحة
    // ═══════════════════════════════════════════════════════════════

    /**
     * تحديث حالة صحة عضو
     */
    updateHealthStatus(organ, event) {
        const health = this.organHealth.get(organ);
        if (!health) return;

        const oldStatus = health.status;
        let newStatus = oldStatus;

        // حساب معدل الخطأ
        const errorRate = health.totalTasks > 0
            ? health.errorCount / health.totalTasks
            : 0;

        // تحديد الحالة الجديدة
        if (event === 'missedHeartbeat') {
            const missed = health.missedHeartbeats;
            if (missed >= HEALTH_THRESHOLDS.missedHeartbeats.critical) {
                newStatus = HEALTH_STATUS.CRITICAL;
            } else if (missed >= HEALTH_THRESHOLDS.missedHeartbeats.unhealthy) {
                newStatus = HEALTH_STATUS.UNHEALTHY;
            } else if (missed >= HEALTH_THRESHOLDS.missedHeartbeats.degraded) {
                newStatus = HEALTH_STATUS.DEGRADED;
            }
        } else if (event === 'failure') {
            if (errorRate >= HEALTH_THRESHOLDS.errorRate.critical) {
                newStatus = HEALTH_STATUS.CRITICAL;
            } else if (errorRate >= HEALTH_THRESHOLDS.errorRate.unhealthy) {
                newStatus = HEALTH_STATUS.UNHEALTHY;
            } else if (errorRate >= HEALTH_THRESHOLDS.errorRate.degraded) {
                newStatus = HEALTH_STATUS.DEGRADED;
            }
        } else if (event === 'success') {
            // تحسين تدريجي
            if (oldStatus === HEALTH_STATUS.CRITICAL && errorRate < HEALTH_THRESHOLDS.errorRate.critical) {
                newStatus = HEALTH_STATUS.UNHEALTHY;
            } else if (oldStatus === HEALTH_STATUS.UNHEALTHY && errorRate < HEALTH_THRESHOLDS.errorRate.unhealthy) {
                newStatus = HEALTH_STATUS.DEGRADED;
            } else if (oldStatus === HEALTH_STATUS.DEGRADED && errorRate < HEALTH_THRESHOLDS.errorRate.degraded) {
                newStatus = HEALTH_STATUS.HEALTHY;
            }
        }

        // تطبيق التغيير
        if (newStatus !== oldStatus) {
            health.status = newStatus;
            health.lastCheck = Date.now();

            this.emit('statusChanged', { organ, oldStatus, newStatus, errorRate });
            console.log(`[HealthMonitor] ${this.getStatusEmoji(newStatus)} ${organ}: ${oldStatus} → ${newStatus}`);

            // إنشاء تنبيه إذا لزم الأمر
            if (newStatus === HEALTH_STATUS.CRITICAL || newStatus === HEALTH_STATUS.UNHEALTHY) {
                this.createAlert(organ, newStatus, errorRate);
            }

            // محاولة التعافي التلقائي
            if (this.config.autoRecovery && newStatus === HEALTH_STATUS.CRITICAL) {
                this.attemptRecovery(organ);
            }
        }

        return newStatus;
    }

    /**
     * الحصول على emoji الحالة
     */
    getStatusEmoji(status) {
        const emojis = {
            [HEALTH_STATUS.HEALTHY]: '💚',
            [HEALTH_STATUS.DEGRADED]: '💛',
            [HEALTH_STATUS.UNHEALTHY]: '🟠',
            [HEALTH_STATUS.CRITICAL]: '🔴',
            [HEALTH_STATUS.DEAD]: '⚫'
        };
        return emojis[status] || '❓';
    }

    // ═══════════════════════════════════════════════════════════════
    // 🚨 نظام التنبيهات
    // ═══════════════════════════════════════════════════════════════

    /**
     * إنشاء تنبيه
     */
    createAlert(organ, status, details = {}) {
        const alert = {
            id: `alert_${Date.now()}`,
            organ,
            status,
            details,
            createdAt: Date.now(),
            acknowledged: false
        };

        this.activeAlerts.push(alert);
        this.emit('alertCreated', alert);

        console.warn(`[HealthMonitor] 🚨 تنبيه: ${organ} في حالة ${status}!`);

        return alert;
    }

    /**
     * الإقرار بتنبيه
     */
    acknowledgeAlert(alertId) {
        const alert = this.activeAlerts.find(a => a.id === alertId);
        if (alert) {
            alert.acknowledged = true;
            alert.acknowledgedAt = Date.now();
        }
        return alert;
    }

    /**
     * الحصول على التنبيهات النشطة
     */
    getActiveAlerts() {
        return this.activeAlerts.filter(a => !a.acknowledged);
    }

    // ═══════════════════════════════════════════════════════════════
    // 🔄 التعافي التلقائي
    // ═══════════════════════════════════════════════════════════════

    /**
     * محاولة التعافي
     */
    async attemptRecovery(organ) {
        const health = this.organHealth.get(organ);
        if (!health) return false;

        health.recoveryAttempts++;
        console.log(`[HealthMonitor] 🔄 محاولة تعافي ${organ} (المحاولة ${health.recoveryAttempts})`);

        this.emit('recoveryStarted', { organ, attempt: health.recoveryAttempts });

        // 1. تحرير كل الأقفال
        conflictResolver.releaseAllResources(organ);

        // 2. إعادة تعيين حالة العضو في SharedMind
        sharedMind.updateOrganState(organ, {
            status: 'recovering',
            currentAction: null,
            progress: 0
        });

        // 3. مسح سجل الأخطاء الأخير
        health.errorCount = Math.floor(health.errorCount / 2);

        // 4. انتظار قليل
        await new Promise(r => setTimeout(r, 2000));

        // 5. فحص النتيجة
        health.status = HEALTH_STATUS.DEGRADED;
        health.missedHeartbeats = 0;

        sharedMind.updateOrganState(organ, {
            status: 'idle',
            errors: health.errorCount
        });

        this.emit('recoveryCompleted', { organ, success: true });
        console.log(`[HealthMonitor] ✅ تعافى ${organ}`);

        return true;
    }

    /**
     * إعادة تشغيل عضو (كامل)
     */
    async restartOrgan(organ) {
        const health = this.organHealth.get(organ);
        if (!health) return false;

        console.log(`[HealthMonitor] 🔄 إعادة تشغيل ${organ}...`);

        // إعادة تهيئة كاملة
        this.organHealth.set(organ, {
            status: HEALTH_STATUS.HEALTHY,
            lastCheck: Date.now(),
            lastActive: Date.now(),
            errorCount: 0,
            successCount: 0,
            totalTasks: 0,
            avgResponseTime: 0,
            missedHeartbeats: 0,
            recoveryAttempts: 0
        });

        this.performanceStats.set(organ, {
            responseTimes: [],
            errors: [],
            successes: []
        });

        conflictResolver.releaseAllResources(organ);

        sharedMind.updateOrganState(organ, {
            status: 'idle',
            currentAction: null,
            progress: 0,
            errors: 0
        });

        this.emit('organRestarted', { organ });
        console.log(`[HealthMonitor] ✅ تم إعادة تشغيل ${organ}`);

        return true;
    }

    // ═══════════════════════════════════════════════════════════════
    // 📊 التقارير والإحصائيات
    // ═══════════════════════════════════════════════════════════════

    /**
     * الحصول على صحة عضو
     */
    getOrganHealth(organ) {
        return this.organHealth.get(organ);
    }

    /**
     * الحصول على صحة كل الأعضاء
     */
    getAllHealth() {
        const health = {};
        this.organHealth.forEach((h, organ) => {
            health[organ] = { ...h };
        });
        return health;
    }

    /**
     * الحصول على الأعضاء السليمين
     */
    getHealthyOrgans() {
        const healthy = [];
        this.organHealth.forEach((h, organ) => {
            if (h.status === HEALTH_STATUS.HEALTHY || h.status === HEALTH_STATUS.DEGRADED) {
                healthy.push(organ);
            }
        });
        return healthy;
    }

    /**
     * الحصول على الأعضاء المريضين
     */
    getUnhealthyOrgans() {
        const unhealthy = [];
        this.organHealth.forEach((h, organ) => {
            if (h.status === HEALTH_STATUS.UNHEALTHY ||
                h.status === HEALTH_STATUS.CRITICAL ||
                h.status === HEALTH_STATUS.DEAD) {
                unhealthy.push({ organ, status: h.status });
            }
        });
        return unhealthy;
    }

    /**
     * الحصول على ملخص الصحة العامة
     */
    getSystemHealth() {
        let healthy = 0, degraded = 0, unhealthy = 0, critical = 0;

        this.organHealth.forEach(h => {
            switch (h.status) {
                case HEALTH_STATUS.HEALTHY: healthy++; break;
                case HEALTH_STATUS.DEGRADED: degraded++; break;
                case HEALTH_STATUS.UNHEALTHY: unhealthy++; break;
                case HEALTH_STATUS.CRITICAL:
                case HEALTH_STATUS.DEAD: critical++; break;
            }
        });

        const total = this.organHealth.size;
        const healthScore = ((healthy * 100) + (degraded * 70) + (unhealthy * 30)) / total;

        let overallStatus;
        if (critical > 0) overallStatus = HEALTH_STATUS.CRITICAL;
        else if (unhealthy > 2) overallStatus = HEALTH_STATUS.UNHEALTHY;
        else if (degraded > 3) overallStatus = HEALTH_STATUS.DEGRADED;
        else overallStatus = HEALTH_STATUS.HEALTHY;

        return {
            overallStatus,
            healthScore: Math.round(healthScore),
            breakdown: { healthy, degraded, unhealthy, critical },
            totalOrgans: total,
            activeAlerts: this.getActiveAlerts().length
        };
    }

    /**
     * الحصول على تقرير الأداء
     */
    getPerformanceReport() {
        const report = {};

        this.performanceStats.forEach((stats, organ) => {
            const recentErrors = stats.errors.slice(-10);
            const recentSuccesses = stats.successes.slice(-10);
            const recentTimes = stats.responseTimes.slice(-10);

            report[organ] = {
                recentErrorRate: recentErrors.length / (recentErrors.length + recentSuccesses.length) || 0,
                avgResponseTime: recentTimes.length > 0
                    ? Math.round(recentTimes.reduce((a, b) => a + b, 0) / recentTimes.length)
                    : 0,
                lastError: recentErrors[recentErrors.length - 1] || null,
                lastSuccess: recentSuccesses[recentSuccesses.length - 1] || null
            };
        });

        return report;
    }

    /**
     * مسح كل شيء
     */
    clear() {
        this.initOrganHealth();
        this.heartbeats.clear();
        this.activeAlerts = [];

        // إيقاف المؤقتات
        Object.values(this.timers).forEach(timer => clearInterval(timer));
        this.timers = {};

        this.emit('cleared');
        console.log('[HealthMonitor] 🧹 تم مسح كل البيانات');
    }
}

// ═══════════════════════════════════════════════════════════════════
// 🚀 EXPORTS
// ═══════════════════════════════════════════════════════════════════

const healthMonitor = new HealthMonitor();

export { HealthMonitor, HEALTH_STATUS, HEALTH_THRESHOLDS, healthMonitor };
export default healthMonitor;
