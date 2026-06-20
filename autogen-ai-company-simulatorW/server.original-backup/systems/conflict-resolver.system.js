/**
 * 🛡️ ConflictResolver System - نظام حل التعارضات
 * ═══════════════════════════════════════════════════════════════════
 * 
 * يمنع تصادم الأعضاء عند العمل على نفس الموارد.
 * يضمن أن عضو واحد فقط يعمل على ملف في نفس الوقت.
 * 
 * المشاكل التي يحلها:
 * 1. عضوان يعدلان نفس الملف → تعارض
 * 2. عضو ينتظر نتيجة عضو آخر → تسلسل
 * 3. دورة انتظار (A ينتظر B و B ينتظر A) → Deadlock
 * 
 * الحلول:
 * 1. File Locking - قفل الملفات
 * 2. Task Dependencies - تبعيات المهام
 * 3. Deadlock Detection - اكتشاف الجمود
 * 4. Priority Queue - أولوية التنفيذ
 */

import { EventEmitter } from 'events';
import sharedMind from './shared-mind.system.js';

// ═══════════════════════════════════════════════════════════════════
// 🔒 أنواع الأقفال
// ═══════════════════════════════════════════════════════════════════

const LOCK_TYPES = {
    READ: 'read',       // قفل قراءة (متعدد)
    WRITE: 'write',     // قفل كتابة (حصري)
    EXCLUSIVE: 'exclusive' // قفل حصري كامل
};

// ═══════════════════════════════════════════════════════════════════
// 🛡️ CONFLICT RESOLVER CLASS
// ═══════════════════════════════════════════════════════════════════

class ConflictResolver extends EventEmitter {
    constructor() {
        super();

        // 🔒 الأقفال الحالية
        this.locks = new Map();

        // ⏳ قائمة الانتظار
        this.waitQueue = new Map();

        // 📋 تبعيات المهام
        this.dependencies = new Map();

        // 📊 سجل التعارضات
        this.conflictLog = [];

        // ⚙️ الإعدادات
        this.config = {
            maxWaitTime: 30000,      // أقصى وقت انتظار (30 ثانية)
            deadlockCheckInterval: 5000, // فحص الجمود كل 5 ثواني
            maxRetries: 3            // أقصى محاولات
        };

        console.log('[ConflictResolver] 🛡️ تم تهيئة نظام حل التعارضات');
    }

    // ═══════════════════════════════════════════════════════════════
    // 🔒 إدارة الأقفال
    // ═══════════════════════════════════════════════════════════════

    /**
     * طلب قفل على مورد
     * @param {string} resource - المورد (ملف، مكون، إلخ)
     * @param {string} organ - العضو الطالب
     * @param {string} lockType - نوع القفل
     * @returns {Promise<boolean>} - نجاح أم فشل
     */
    async acquireLock(resource, organ, lockType = LOCK_TYPES.WRITE) {
        const lockKey = this.getLockKey(resource);

        // التحقق من وجود قفل حالي
        if (this.locks.has(lockKey)) {
            const existingLock = this.locks.get(lockKey);

            // نفس العضو؟ ترقية القفل
            if (existingLock.organ === organ) {
                existingLock.type = lockType;
                existingLock.updatedAt = Date.now();
                return true;
            }

            // قفل قراءة وطلب قراءة؟ مسموح
            if (existingLock.type === LOCK_TYPES.READ && lockType === LOCK_TYPES.READ) {
                existingLock.readers.push(organ);
                return true;
            }

            // تعارض! يجب الانتظار
            return await this.waitForLock(resource, organ, lockType);
        }

        // لا يوجد قفل، أنشئ واحداً
        this.locks.set(lockKey, {
            resource,
            organ,
            type: lockType,
            readers: lockType === LOCK_TYPES.READ ? [organ] : [],
            createdAt: Date.now(),
            updatedAt: Date.now()
        });

        this.emit('lockAcquired', { resource, organ, lockType });
        console.log(`[ConflictResolver] 🔒 ${organ} قفل ${resource}`);

        return true;
    }

    /**
     * انتظار قفل
     */
    async waitForLock(resource, organ, lockType) {
        const lockKey = this.getLockKey(resource);
        const waitId = `wait_${Date.now()}_${organ}`;

        // تسجيل الانتظار
        if (!this.waitQueue.has(lockKey)) {
            this.waitQueue.set(lockKey, []);
        }

        const waitEntry = {
            id: waitId,
            organ,
            lockType,
            startedAt: Date.now()
        };

        this.waitQueue.get(lockKey).push(waitEntry);

        this.emit('waiting', { resource, organ, lockType });
        console.log(`[ConflictResolver] ⏳ ${organ} ينتظر ${resource}...`);

        // الانتظار مع timeout
        return new Promise((resolve) => {
            const checkInterval = setInterval(() => {
                // تحقق من انتهاء القفل
                if (!this.locks.has(lockKey)) {
                    clearInterval(checkInterval);

                    // إزالة من قائمة الانتظار
                    const queue = this.waitQueue.get(lockKey);
                    const index = queue.findIndex(w => w.id === waitId);
                    if (index !== -1) queue.splice(index, 1);

                    // محاولة الحصول على القفل
                    this.acquireLock(resource, organ, lockType).then(resolve);
                    return;
                }

                // تحقق من timeout
                if (Date.now() - waitEntry.startedAt > this.config.maxWaitTime) {
                    clearInterval(checkInterval);

                    // تسجيل التعارض
                    this.logConflict(resource, organ, 'timeout');

                    resolve(false);
                }
            }, 500);
        });
    }

    /**
     * تحرير قفل
     */
    releaseLock(resource, organ) {
        const lockKey = this.getLockKey(resource);
        const lock = this.locks.get(lockKey);

        if (!lock) return false;

        // التحقق من الملكية
        if (lock.organ !== organ && !lock.readers.includes(organ)) {
            console.warn(`[ConflictResolver] ⚠️ ${organ} حاول تحرير قفل ليس له!`);
            return false;
        }

        // قفل قراءة متعدد
        if (lock.type === LOCK_TYPES.READ && lock.readers.length > 1) {
            const index = lock.readers.indexOf(organ);
            if (index !== -1) lock.readers.splice(index, 1);
            return true;
        }

        // حذف القفل
        this.locks.delete(lockKey);

        this.emit('lockReleased', { resource, organ });
        console.log(`[ConflictResolver] 🔓 ${organ} حرر ${resource}`);

        // إخطار المنتظرين
        this.notifyWaiters(lockKey);

        return true;
    }

    /**
     * إخطار المنتظرين
     */
    notifyWaiters(lockKey) {
        const queue = this.waitQueue.get(lockKey);
        if (queue && queue.length > 0) {
            const next = queue[0];
            this.emit('lockAvailable', { resource: next.resource, organ: next.organ });
        }
    }

    /**
     * مفتاح القفل
     */
    getLockKey(resource) {
        return `lock_${resource.replace(/[^a-zA-Z0-9]/g, '_')}`;
    }

    // ═══════════════════════════════════════════════════════════════
    // 📋 إدارة التبعيات
    // ═══════════════════════════════════════════════════════════════

    /**
     * تسجيل تبعية (مهمة تعتمد على أخرى)
     */
    addDependency(taskId, dependsOn) {
        if (!this.dependencies.has(taskId)) {
            this.dependencies.set(taskId, []);
        }

        const deps = this.dependencies.get(taskId);
        if (!deps.includes(dependsOn)) {
            deps.push(dependsOn);
        }

        // التحقق من Deadlock
        if (this.detectCycle(taskId)) {
            console.error(`[ConflictResolver] 🔴 Deadlock detected! ${taskId} → ${dependsOn}`);
            deps.pop(); // إزالة التبعية المسببة للدورة
            return false;
        }

        return true;
    }

    /**
     * إزالة تبعية
     */
    removeDependency(taskId, dependsOn) {
        const deps = this.dependencies.get(taskId);
        if (deps) {
            const index = deps.indexOf(dependsOn);
            if (index !== -1) deps.splice(index, 1);
        }
    }

    /**
     * التحقق من اكتمال التبعيات
     */
    areDependenciesMet(taskId, completedTasks) {
        const deps = this.dependencies.get(taskId) || [];
        return deps.every(dep => completedTasks.includes(dep));
    }

    /**
     * الحصول على المهام الجاهزة للتنفيذ
     */
    getReadyTasks(allTasks, completedTasks) {
        return allTasks.filter(task => {
            const deps = this.dependencies.get(task.id) || [];
            return deps.every(dep => completedTasks.includes(dep));
        });
    }

    // ═══════════════════════════════════════════════════════════════
    // 🔍 اكتشاف الجمود (Deadlock Detection)
    // ═══════════════════════════════════════════════════════════════

    /**
     * اكتشاف دورة في التبعيات
     */
    detectCycle(startTask) {
        const visited = new Set();
        const path = new Set();

        const dfs = (task) => {
            if (path.has(task)) return true; // دورة!
            if (visited.has(task)) return false;

            visited.add(task);
            path.add(task);

            const deps = this.dependencies.get(task) || [];
            for (const dep of deps) {
                if (dfs(dep)) return true;
            }

            path.delete(task);
            return false;
        };

        return dfs(startTask);
    }

    /**
     * اكتشاف Deadlock في الأقفال
     */
    detectLockDeadlock() {
        // بناء رسم بياني للانتظار
        const waitGraph = new Map();

        this.waitQueue.forEach((queue, lockKey) => {
            const lock = this.locks.get(lockKey);
            if (lock) {
                queue.forEach(waiter => {
                    if (!waitGraph.has(waiter.organ)) {
                        waitGraph.set(waiter.organ, []);
                    }
                    waitGraph.get(waiter.organ).push(lock.organ);
                });
            }
        });

        // البحث عن دورات
        const visited = new Set();
        const path = new Set();

        const hasCycle = (organ) => {
            if (path.has(organ)) return true;
            if (visited.has(organ)) return false;

            visited.add(organ);
            path.add(organ);

            const waitsFor = waitGraph.get(organ) || [];
            for (const target of waitsFor) {
                if (hasCycle(target)) return true;
            }

            path.delete(organ);
            return false;
        };

        for (const organ of waitGraph.keys()) {
            if (hasCycle(organ)) {
                return { hasDeadlock: true, involvedOrgan: organ };
            }
        }

        return { hasDeadlock: false };
    }

    /**
     * حل Deadlock
     */
    resolveDeadlock() {
        const deadlock = this.detectLockDeadlock();

        if (!deadlock.hasDeadlock) return false;

        console.warn(`[ConflictResolver] 🔴 Deadlock detected! Resolving...`);

        // إيجاد القفل الأقدم وتحريره
        let oldestLock = null;
        let oldestTime = Infinity;

        this.locks.forEach((lock, key) => {
            if (lock.createdAt < oldestTime) {
                oldestTime = lock.createdAt;
                oldestLock = { key, ...lock };
            }
        });

        if (oldestLock) {
            // تحرير القفل قسراً
            this.locks.delete(oldestLock.key);
            this.logConflict(oldestLock.resource, oldestLock.organ, 'deadlock_forced_release');
            this.emit('deadlockResolved', oldestLock);

            console.log(`[ConflictResolver] ✅ تم حل Deadlock بتحرير ${oldestLock.resource}`);
            return true;
        }

        return false;
    }

    // ═══════════════════════════════════════════════════════════════
    // 🎯 التحقق من التعارضات قبل التنفيذ
    // ═══════════════════════════════════════════════════════════════

    /**
     * التحقق من إمكانية تنفيذ مهمة
     */
    canExecute(organ, resources = []) {
        const conflicts = [];

        for (const resource of resources) {
            const lockKey = this.getLockKey(resource);
            const lock = this.locks.get(lockKey);

            if (lock && lock.organ !== organ) {
                conflicts.push({
                    resource,
                    blockedBy: lock.organ,
                    lockType: lock.type
                });
            }
        }

        return {
            canExecute: conflicts.length === 0,
            conflicts
        };
    }

    /**
     * حجز موارد لمهمة
     */
    async reserveResources(organ, resources, lockType = LOCK_TYPES.WRITE) {
        const acquired = [];

        for (const resource of resources) {
            const success = await this.acquireLock(resource, organ, lockType);
            if (success) {
                acquired.push(resource);
            } else {
                // فشل - تحرير ما تم حجزه
                for (const res of acquired) {
                    this.releaseLock(res, organ);
                }
                return { success: false, failed: resource };
            }
        }

        return { success: true, acquired };
    }

    /**
     * تحرير كل موارد عضو
     */
    releaseAllResources(organ) {
        const released = [];

        this.locks.forEach((lock, key) => {
            if (lock.organ === organ) {
                this.locks.delete(key);
                released.push(lock.resource);
            }
        });

        if (released.length > 0) {
            console.log(`[ConflictResolver] 🔓 ${organ} حرر ${released.length} موارد`);
        }

        return released;
    }

    // ═══════════════════════════════════════════════════════════════
    // 📊 التسجيل والإحصائيات
    // ═══════════════════════════════════════════════════════════════

    /**
     * تسجيل تعارض
     */
    logConflict(resource, organ, type) {
        const entry = {
            id: `conflict_${Date.now()}`,
            resource,
            organ,
            type,
            timestamp: Date.now()
        };

        this.conflictLog.push(entry);
        this.emit('conflictLogged', entry);

        // الاحتفاظ بآخر 100 تعارض
        if (this.conflictLog.length > 100) {
            this.conflictLog = this.conflictLog.slice(-100);
        }
    }

    /**
     * الحصول على الأقفال الحالية
     */
    getCurrentLocks() {
        const locks = [];
        this.locks.forEach((lock, key) => {
            locks.push({ ...lock, key });
        });
        return locks;
    }

    /**
     * الحصول على قائمة الانتظار
     */
    getWaitQueue() {
        const queue = [];
        this.waitQueue.forEach((waiters, lockKey) => {
            waiters.forEach(w => {
                queue.push({ ...w, lockKey });
            });
        });
        return queue;
    }

    /**
     * الحصول على ملخص
     */
    getSummary() {
        return {
            activeLocks: this.locks.size,
            waitingOrgans: this.getWaitQueue().length,
            dependencies: this.dependencies.size,
            conflicts: this.conflictLog.length,
            hasDeadlock: this.detectLockDeadlock().hasDeadlock
        };
    }

    /**
     * مسح كل شيء
     */
    clear() {
        this.locks.clear();
        this.waitQueue.clear();
        this.dependencies.clear();
        this.conflictLog = [];

        this.emit('cleared');
        console.log('[ConflictResolver] 🧹 تم مسح كل الأقفال والتبعيات');
    }
}

// ═══════════════════════════════════════════════════════════════════
// 🚀 EXPORTS
// ═══════════════════════════════════════════════════════════════════

const conflictResolver = new ConflictResolver();

export { ConflictResolver, LOCK_TYPES, conflictResolver };
export default conflictResolver;
