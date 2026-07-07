/**
 * 🧠 SharedMind System - العقل المشترك
 * ═══════════════════════════════════════════════════════════════════
 * 
 * الذاكرة الموحدة التي يقرأ منها ويكتب فيها كل الـ 12 وكيل.
 * يجعل كل الأعضاء على دراية بما يحدث في الجسد الواحد.
 * 
 * المكونات:
 * 1. CurrentTask - المهمة الحالية المشتركة
 * 2. SharedContext - السياق المشترك (الملفات، الإعدادات، إلخ)
 * 3. Decisions - القرارات المتخذة
 * 4. Artifacts - الملفات المُنتجة
 * 5. ErrorLog - سجل الأخطاء
 * 6. AgentStates - حالة كل عضو
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { EventEmitter } from 'events';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ═══════════════════════════════════════════════════════════════════
// 🧠 SHARED MIND CLASS
// ═══════════════════════════════════════════════════════════════════

class SharedMind extends EventEmitter {
    constructor() {
        super();

        // 📂 مسار حفظ الذاكرة
        // 📂 مسار حفظ الذاكرة
        // 🔥 FIX: Use AppData if available
        const rootDir = process.env.USER_DATA_PATH
            ? path.join(process.env.USER_DATA_PATH, 'server-data')
            : path.join(__dirname, '../data');

        this.dataDir = path.join(rootDir, 'shared-mind');
        this.ensureDataDir();

        // 🎯 المهمة الحالية
        this.currentTask = {
            id: null,
            request: '',
            status: 'idle', // idle, planning, executing, verifying, completed, failed
            startedAt: null,
            assignedOrgans: [],
            progress: 0
        };

        // 📚 السياق المشترك
        this.sharedContext = {
            sessionId: null,
            projectType: null,
            projectPath: null,
            files: new Map(),         // الملفات الحالية
            technologies: [],          // التقنيات المستخدمة
            requirements: [],          // المتطلبات
            userPreferences: {}        // تفضيلات المستخدم
        };

        // 📝 القرارات المتخذة
        this.decisions = [];

        // 📦 الملفات المُنتجة (Artifacts)
        this.artifacts = [];

        // ❌ سجل الأخطاء
        this.errorLog = [];

        // 👥 حالة كل عضو
        this.organStates = new Map();
        this.initOrganStates();

        // 💬 قناة التواصل بين الأعضاء
        this.messageQueue = [];

        // 🔒 القفل للتزامن
        this.locks = new Map();

        console.log('[SharedMind] 🧠 تم تهيئة العقل المشترك');
    }

    // ═══════════════════════════════════════════════════════════════
    // 🔧 التهيئة
    // ═══════════════════════════════════════════════════════════════

    ensureDataDir() {
        if (!fs.existsSync(this.dataDir)) {
            fs.mkdirSync(this.dataDir, { recursive: true });
        }
    }

    initOrganStates() {
        const organs = [
            'nour',     // الدماغ
            'ahmed',    // التخطيط
            'layla',    // العيون
            'khalid',   // الهيكل
            'genius',   // اليد اليمنى
            'omar',     // اليد اليسرى
            'zainab',   // الأصابع
            'yasser',   // المناعة
            'huda',     // الحواس
            'ammar',    // الأوعية
            'genius',    // الطاقة
            'sami'      // الجلد
        ];

        organs.forEach(organ => {
            this.organStates.set(organ, {
                status: 'idle',        // idle, working, waiting, error
                currentAction: null,
                progress: 0,
                lastActive: null,
                errors: 0,
                successCount: 0
            });
        });
    }

    // ═══════════════════════════════════════════════════════════════
    // 🎯 إدارة المهمة الحالية
    // ═══════════════════════════════════════════════════════════════

    /**
     * بدء مهمة جديدة
     */
    startTask(taskId, request, sessionId) {
        this.currentTask = {
            id: taskId,
            request,
            status: 'planning',
            startedAt: Date.now(),
            assignedOrgans: [],
            progress: 0
        };

        this.sharedContext.sessionId = sessionId;

        // إخطار كل الأعضاء
        this.emit('taskStarted', this.currentTask);

        console.log(`[SharedMind] 🎯 بدء مهمة جديدة: ${taskId}`);
        return this.currentTask;
    }

    /**
     * تحديث حالة المهمة
     */
    updateTaskStatus(status, progress = null) {
        this.currentTask.status = status;
        if (progress !== null) {
            this.currentTask.progress = progress;
        }

        this.emit('taskUpdated', this.currentTask);
        return this.currentTask;
    }

    /**
     * إنهاء المهمة
     */
    completeTask(success = true) {
        this.currentTask.status = success ? 'completed' : 'failed';
        this.currentTask.completedAt = Date.now();
        this.currentTask.duration = this.currentTask.completedAt - this.currentTask.startedAt;

        // حفظ المهمة في السجل
        this.saveTaskToHistory(this.currentTask);

        this.emit('taskCompleted', this.currentTask);

        console.log(`[SharedMind] ✅ انتهت المهمة: ${this.currentTask.id} (${success ? 'نجاح' : 'فشل'})`);
        return this.currentTask;
    }

    /**
     * الحصول على المهمة الحالية
     */
    getCurrentTask() {
        return { ...this.currentTask };
    }

    // ═══════════════════════════════════════════════════════════════
    // 📚 إدارة السياق المشترك
    // ═══════════════════════════════════════════════════════════════

    /**
     * تعيين السياق
     */
    setContext(key, value) {
        this.sharedContext[key] = value;
        this.emit('contextUpdated', { key, value });
    }

    /**
     * الحصول على السياق
     */
    getContext(key = null) {
        if (key) {
            return this.sharedContext[key];
        }
        return { ...this.sharedContext };
    }

    /**
     * إضافة ملف للسياق
     */
    addFile(filename, content) {
        this.sharedContext.files.set(filename, {
            content,
            addedAt: Date.now(),
            modifiedAt: Date.now()
        });
        this.emit('fileAdded', { filename, size: content.length });
    }

    /**
     * تحديث ملف
     */
    updateFile(filename, content) {
        if (this.sharedContext.files.has(filename)) {
            const file = this.sharedContext.files.get(filename);
            file.content = content;
            file.modifiedAt = Date.now();
            this.emit('fileUpdated', { filename, size: content.length });
        } else {
            this.addFile(filename, content);
        }
    }

    /**
     * الحصول على ملف
     */
    getFile(filename) {
        const file = this.sharedContext.files.get(filename);
        return file ? file.content : null;
    }

    /**
     * الحصول على كل الملفات
     */
    getAllFiles() {
        const files = {};
        this.sharedContext.files.forEach((data, filename) => {
            files[filename] = data.content;
        });
        return files;
    }

    // ═══════════════════════════════════════════════════════════════
    // 📝 إدارة القرارات
    // ═══════════════════════════════════════════════════════════════

    /**
     * تسجيل قرار
     */
    recordDecision(organ, decision, reasoning) {
        const entry = {
            id: `decision_${Date.now()}`,
            organ,
            decision,
            reasoning,
            timestamp: Date.now()
        };

        this.decisions.push(entry);
        this.emit('decisionMade', entry);

        console.log(`[SharedMind] 📝 قرار من ${organ}: ${decision.substring(0, 50)}...`);
        return entry;
    }

    /**
     * الحصول على القرارات
     */
    getDecisions(organ = null) {
        if (organ) {
            return this.decisions.filter(d => d.organ === organ);
        }
        return [...this.decisions];
    }

    /**
     * الحصول على آخر قرار
     */
    getLastDecision() {
        return this.decisions[this.decisions.length - 1] || null;
    }

    // ═══════════════════════════════════════════════════════════════
    // 📦 إدارة الـ Artifacts
    // ═══════════════════════════════════════════════════════════════

    /**
     * إضافة artifact
     */
    addArtifact(type, name, content, organ) {
        const artifact = {
            id: `artifact_${Date.now()}`,
            type,      // 'code', 'plan', 'test', 'documentation'
            name,
            content,
            createdBy: organ,
            createdAt: Date.now()
        };

        this.artifacts.push(artifact);
        this.emit('artifactCreated', artifact);

        console.log(`[SharedMind] 📦 Artifact جديد: ${name} (by ${organ})`);
        return artifact;
    }

    /**
     * الحصول على الـ artifacts
     */
    getArtifacts(type = null) {
        if (type) {
            return this.artifacts.filter(a => a.type === type);
        }
        return [...this.artifacts];
    }

    // ═══════════════════════════════════════════════════════════════
    // ❌ إدارة الأخطاء
    // ═══════════════════════════════════════════════════════════════

    /**
     * تسجيل خطأ
     */
    logError(organ, error, context = {}) {
        const entry = {
            id: `error_${Date.now()}`,
            organ,
            error: error.message || error,
            stack: error.stack || null,
            context,
            timestamp: Date.now(),
            resolved: false
        };

        this.errorLog.push(entry);

        // تحديث حالة العضو
        const organState = this.organStates.get(organ);
        if (organState) {
            organState.errors++;
            organState.status = 'error';
        }

        this.emit('errorLogged', entry);

        console.error(`[SharedMind] ❌ خطأ من ${organ}: ${entry.error}`);
        return entry;
    }

    /**
     * حل خطأ
     */
    resolveError(errorId) {
        const error = this.errorLog.find(e => e.id === errorId);
        if (error) {
            error.resolved = true;
            error.resolvedAt = Date.now();
            this.emit('errorResolved', error);
        }
        return error;
    }

    /**
     * الحصول على الأخطاء غير المحلولة
     */
    getUnresolvedErrors() {
        return this.errorLog.filter(e => !e.resolved);
    }

    // ═══════════════════════════════════════════════════════════════
    // 👥 إدارة حالة الأعضاء
    // ═══════════════════════════════════════════════════════════════

    /**
     * تحديث حالة عضو
     */
    updateOrganState(organ, updates) {
        const state = this.organStates.get(organ);
        if (state) {
            Object.assign(state, updates, { lastActive: Date.now() });
            this.emit('organStateUpdated', { organ, state });
        }
        return state;
    }

    /**
     * الحصول على حالة عضو
     */
    getOrganState(organ) {
        return this.organStates.get(organ) || null;
    }

    /**
     * الحصول على كل حالات الأعضاء
     */
    getAllOrganStates() {
        const states = {};
        this.organStates.forEach((state, organ) => {
            states[organ] = { ...state };
        });
        return states;
    }

    /**
     * الحصول على الأعضاء المتاحين
     */
    getAvailableOrgans() {
        const available = [];
        this.organStates.forEach((state, organ) => {
            if (state.status === 'idle') {
                available.push(organ);
            }
        });
        return available;
    }

    /**
     * الحصول على الأعضاء المشغولين
     */
    getBusyOrgans() {
        const busy = [];
        this.organStates.forEach((state, organ) => {
            if (state.status === 'working') {
                busy.push({ organ, action: state.currentAction });
            }
        });
        return busy;
    }

    // ═══════════════════════════════════════════════════════════════
    // 💬 التواصل بين الأعضاء
    // ═══════════════════════════════════════════════════════════════

    /**
     * إرسال رسالة بين الأعضاء
     */
    sendMessage(from, to, message, priority = 'normal') {
        const msg = {
            id: `msg_${Date.now()}`,
            from,
            to,
            message,
            priority,   // 'low', 'normal', 'high', 'urgent'
            timestamp: Date.now(),
            read: false
        };

        this.messageQueue.push(msg);
        this.emit('messageSent', msg);

        return msg;
    }

    /**
     * الحصول على رسائل عضو
     */
    getMessages(organ, unreadOnly = false) {
        let messages = this.messageQueue.filter(m => m.to === organ || m.to === 'all');
        if (unreadOnly) {
            messages = messages.filter(m => !m.read);
        }
        return messages;
    }

    /**
     * تحديد رسالة كمقروءة
     */
    markMessageRead(messageId) {
        const msg = this.messageQueue.find(m => m.id === messageId);
        if (msg) {
            msg.read = true;
        }
        return msg;
    }

    /**
     * بث رسالة لكل الأعضاء
     */
    broadcast(from, message, priority = 'normal') {
        return this.sendMessage(from, 'all', message, priority);
    }

    // ═══════════════════════════════════════════════════════════════
    // 🔒 نظام القفل (للتزامن)
    // ═══════════════════════════════════════════════════════════════

    /**
     * قفل مورد
     */
    acquireLock(resource, organ) {
        if (this.locks.has(resource)) {
            const lock = this.locks.get(resource);
            if (lock.organ !== organ) {
                return false; // مقفول بواسطة عضو آخر
            }
        }

        this.locks.set(resource, {
            organ,
            acquiredAt: Date.now()
        });

        return true;
    }

    /**
     * تحرير قفل
     */
    releaseLock(resource, organ) {
        const lock = this.locks.get(resource);
        if (lock && lock.organ === organ) {
            this.locks.delete(resource);
            return true;
        }
        return false;
    }

    /**
     * التحقق من قفل
     */
    isLocked(resource) {
        return this.locks.has(resource);
    }

    /**
     * الحصول على مالك القفل
     */
    getLockOwner(resource) {
        const lock = this.locks.get(resource);
        return lock ? lock.organ : null;
    }

    // ═══════════════════════════════════════════════════════════════
    // 💾 الحفظ والاستعادة
    // ═══════════════════════════════════════════════════════════════

    /**
     * حفظ المهمة في السجل
     */
    saveTaskToHistory(task) {
        const historyFile = path.join(this.dataDir, 'task_history.json');
        let history = [];

        try {
            if (fs.existsSync(historyFile)) {
                history = JSON.parse(fs.readFileSync(historyFile, 'utf8'));
            }
        } catch (e) {
            console.warn('[SharedMind] ⚠️ فشل قراءة سجل المهام');
        }

        history.push({
            ...task,
            decisions: this.decisions.length,
            artifacts: this.artifacts.length,
            errors: this.errorLog.length
        });

        // الاحتفاظ بآخر 100 مهمة
        if (history.length > 100) {
            history = history.slice(-100);
        }

        try {
            fs.writeFileSync(historyFile, JSON.stringify(history, null, 2), 'utf8');
        } catch (e) {
            console.warn('[SharedMind] ⚠️ فشل حفظ سجل المهام');
        }
    }

    /**
     * مسح الذاكرة (لمهمة جديدة)
     */
    clear() {
        this.currentTask = {
            id: null,
            request: '',
            status: 'idle',
            startedAt: null,
            assignedOrgans: [],
            progress: 0
        };

        this.sharedContext.files.clear();
        this.decisions = [];
        this.artifacts = [];
        this.errorLog = [];
        this.messageQueue = [];
        this.locks.clear();

        // إعادة تهيئة حالة الأعضاء
        this.initOrganStates();

        this.emit('memoryCleared');
        console.log('[SharedMind] 🧹 تم مسح الذاكرة');
    }

    /**
     * الحصول على ملخص الحالة
     */
    getSummary() {
        const busyOrgans = this.getBusyOrgans();
        const availableOrgans = this.getAvailableOrgans();
        const unresolvedErrors = this.getUnresolvedErrors();

        return {
            task: {
                id: this.currentTask.id,
                status: this.currentTask.status,
                progress: this.currentTask.progress
            },
            organs: {
                total: 12,
                busy: busyOrgans.length,
                available: availableOrgans.length,
                busyList: busyOrgans.map(o => o.organ)
            },
            memory: {
                files: this.sharedContext.files.size,
                decisions: this.decisions.length,
                artifacts: this.artifacts.length,
                errors: unresolvedErrors.length,
                messages: this.messageQueue.length
            },
            locks: this.locks.size
        };
    }
}

// ═══════════════════════════════════════════════════════════════════
// 🚀 EXPORTS
// ═══════════════════════════════════════════════════════════════════

// إنشاء instance واحد عالمي
const sharedMind = new SharedMind();

export { SharedMind, sharedMind };
export default sharedMind;
