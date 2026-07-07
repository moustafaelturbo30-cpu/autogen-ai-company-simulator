/**
 * 🗂️ نظام سجل المحادثات الاحترافي (Professional Chat History System)
 * 
 * نظام منظم وبسيط لإدارة جلسات المحادثة وتخزينها
 * @version 2.0
 */

import fs from 'fs';
import fse from 'fs-extra';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 📁 مسار ملف التخزين
// 📁 مسار ملف التخزين
// 🔥 FIX: Use AppData if available
const rootDir = process.env.USER_DATA_PATH
    ? path.join(process.env.USER_DATA_PATH, 'server-data')
    : path.join(__dirname, '..', 'data');

const HISTORY_FILE = path.join(rootDir, 'chat_history.json');

/**
 * 🗂️ كلاس إدارة سجل المحادثات
 */
class ChatHistorySystem {
    constructor() {
        this.data = this.load();
        console.log(`[📜 History] تم تحميل ${Object.keys(this.data.sessions).length} جلسة`);
    }

    /**
     * تحميل البيانات من الملف
     */
    load() {
        try {
            fse.ensureDirSync(path.dirname(HISTORY_FILE));
            if (fs.existsSync(HISTORY_FILE)) {
                return JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf8'));
            }
        } catch (e) {
            console.error('[📜 History] خطأ في التحميل:', e.message);
        }

        // البنية الافتراضية
        return {
            version: '2.0',
            sessions: {},
            created: Date.now()
        };
    }

    /**
     * حفظ البيانات للملف
     */
    save() {
        try {
            this.data.lastSaved = Date.now();
            fse.ensureDirSync(path.dirname(HISTORY_FILE));
            fs.writeFileSync(HISTORY_FILE, JSON.stringify(this.data, null, 2));
        } catch (e) {
            console.error('[📜 History] خطأ في الحفظ:', e.message);
        }
    }

    // ═══════════════════════════════════════════════════════════════
    // 📋 إدارة الجلسات
    // ═══════════════════════════════════════════════════════════════

    /**
     * إنشاء جلسة جديدة
     * @param {string} title - عنوان الجلسة (اختياري)
     * @returns {string} - معرف الجلسة الجديدة
     */
    createSession(title = 'محادثة جديدة') {
        const sessionId = `session_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;

        this.data.sessions[sessionId] = {
            id: sessionId,
            title,
            messages: [],
            createdAt: Date.now(),
            updatedAt: Date.now()
        };

        this.save();
        console.log(`[📜 History] ✅ تم إنشاء جلسة: ${sessionId}`);
        return sessionId;
    }

    /**
     * PHASE 56: إنشاء جلسة بمعرّف محدد — بيخلّي dbCache و chatHistory
     * يتفقوا على نفس الـ sessionId، فميبقاش في محادثات وهمية فاضية.
     * @param {string} sessionId
     * @param {string} title
     * @returns {string} نفس الـ sessionId المُمرَّر
     */
    createSessionWithId(sessionId, title = 'محادثة جديدة') {
        if (!sessionId) {
            return this.createSession(title);
        }
        // Idempotent — لو الجلسة موجودة بالفعل، نحدّث العنوان فقط.
        const existing = this.data.sessions[sessionId];
        if (existing) {
            existing.title = title;
            existing.updatedAt = Date.now();
            this.save();
            return sessionId;
        }
        this.data.sessions[sessionId] = {
            id: sessionId,
            title,
            messages: [],
            createdAt: Date.now(),
            updatedAt: Date.now()
        };
        this.save();
        console.log(`[📜 History] ✅ تم إنشاء جلسة بمعرّف محدد: ${sessionId}`);
        return sessionId;
    }

    /**
     * حذف جلسة
     * @param {string} sessionId
     * @returns {boolean}
     */
    deleteSession(sessionId) {
        if (this.data.sessions[sessionId]) {
            delete this.data.sessions[sessionId];
            this.save();
            console.log(`[📜 History] 🗑️ تم حذف جلسة: ${sessionId}`);
            return true;
        }
        return false;
    }

    /**
     * إعادة تسمية جلسة
     * @param {string} sessionId
     * @param {string} newTitle
     * @returns {boolean}
     */
    renameSession(sessionId, newTitle) {
        if (this.data.sessions[sessionId]) {
            this.data.sessions[sessionId].title = newTitle;
            this.data.sessions[sessionId].updatedAt = Date.now();
            this.save();
            return true;
        }
        return false;
    }

    /**
     * جلب كل الجلسات
     * @returns {Array} قائمة الجلسات مرتبة بالأحدث
     */
    getSessions() {
        return Object.values(this.data.sessions)
            .map(session => ({
                id: session.id,
                title: session.title,
                createdAt: session.createdAt,
                updatedAt: session.updatedAt,
                messagesCount: session.messages.length,
                preview: session.messages.length > 0
                    ? session.messages[session.messages.length - 1].content.substring(0, 50) + '...'
                    : 'لا توجد رسائل'
            }))
            .sort((a, b) => b.updatedAt - a.updatedAt);
    }

    /**
     * جلب جلسة محددة
     * @param {string} sessionId
     * @returns {Object|null}
     */
    getSession(sessionId) {
        return this.data.sessions[sessionId] || null;
    }

    // ═══════════════════════════════════════════════════════════════
    // 💬 إدارة الرسائل
    // ═══════════════════════════════════════════════════════════════

    /**
     * إضافة رسالة لجلسة
     * @param {string} sessionId
     * @param {string} role - 'user' | 'assistant' | 'system'
     * @param {string} content
     * @param {Object} metadata - بيانات إضافية (اختياري)
     * @returns {Object|null} الرسالة المضافة
     */
    addMessage(sessionId, role, content, metadata = {}) {
        const session = this.data.sessions[sessionId];
        if (!session) {
            console.warn(`[📜 History] ⚠️ جلسة غير موجودة: ${sessionId}`);
            return null;
        }

        const message = {
            id: `msg_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
            role,
            content,
            timestamp: Date.now(),
            ...metadata
        };

        session.messages.push(message);
        session.updatedAt = Date.now();

        // تسمية ذكية للجلسة من أول رسالة
        if (session.messages.length === 1 && role === 'user' && session.title === 'محادثة جديدة') {
            session.title = content.substring(0, 30) + (content.length > 30 ? '...' : '');
        }

        this.save();
        return message;
    }

    /**
     * جلب رسائل جلسة
     * @param {string} sessionId
     * @param {number} limit - عدد الرسائل (اختياري)
     * @returns {Array}
     */
    getMessages(sessionId, limit = 100) {
        const session = this.data.sessions[sessionId];
        if (!session) return [];

        return session.messages.slice(-limit);
    }

    /**
     * مسح رسائل جلسة
     * @param {string} sessionId
     * @returns {boolean}
     */
    clearMessages(sessionId) {
        const session = this.data.sessions[sessionId];
        if (!session) return false;

        session.messages = [];
        session.updatedAt = Date.now();
        this.save();
        return true;
    }

    /**
     * حذف رسالة وما بعدها (Revert) — حذف شامل من كل الطبقات
     * @param {string} sessionId
     * @param {string} messageId
     * @returns {boolean}
     */
    revertToMessage(sessionId, messageId) {
        const session = this.data.sessions[sessionId];
        if (!session) return false;

        const msgIndex = session.messages.findIndex(m => m.id === messageId);
        if (msgIndex === -1) return false;

        // 1️⃣ حفظ الـ timestamp بتاع الرسالة اللي هنرجع لها عشان نمسح الذكريات بعدها
        const revertTimestamp = session.messages[msgIndex]?.timestamp || Date.now();

        // 2️⃣ حذف الرسائل من الشات
        session.messages = session.messages.slice(0, msgIndex);
        session.updatedAt = Date.now();
        this.save();

        // 3️⃣ حذف الذكريات اللي اتعملت بعد الرسالة دي من ذاكرة الوكيل
        try {
            import('../core/agent-memory.js').then(({ agentMemory }) => {
                for (const [agentId, memories] of agentMemory.memories) {
                    const before = memories.length;
                    const filtered = memories.filter(m => m.timestamp <= revertTimestamp);
                    if (filtered.length < before) {
                        agentMemory.memories.set(agentId, filtered);
                        agentMemory.saveAgent(agentId);
                        console.log(`[📜 History] 🧹 Purged ${before - filtered.length} memories from ${agentId} (after revert point)`);
                    }
                }
            }).catch(e => {
                console.warn(`[📜 History] ⚠️ Could not purge agent memories: ${e.message}`);
            });
        } catch (e) {
            console.warn(`[📜 History] ⚠️ Memory purge skipped: ${e.message}`);
        }

        // 4️⃣ حذف ملخصات المعرفة المرتبطة بالجلسة من الـ Knowledge Index
        try {
            import('../core/knowledge-index.js').then(({ knowledgeIndex }) => {
                // حذف أي conversation summaries مرتبطة بالـ sessionId
                const beforeCount = knowledgeIndex.index.conversations.length;
                knowledgeIndex.index.conversations = knowledgeIndex.index.conversations.filter(
                    c => c.sessionId !== sessionId
                );
                if (knowledgeIndex.index.conversations.length < beforeCount) {
                    knowledgeIndex.saveIndex();
                    console.log(`[📜 History] 🧹 Purged ${beforeCount - knowledgeIndex.index.conversations.length} knowledge entries for session ${sessionId}`);
                }
            }).catch(e => {
                console.warn(`[📜 History] ⚠️ Could not purge knowledge index: ${e.message}`);
            });
        } catch (e) {
            console.warn(`[📜 History] ⚠️ Knowledge purge skipped: ${e.message}`);
        }

        console.log(`[📜 History] ⏪ Reverted session ${sessionId} to before message ${messageId} — cleaned: messages + agent memories + knowledge index`);
        return true;
    }

    /**
     * تحديث اسم الجلسة ذكياً من المحادثة
     * @param {string} sessionId
     */
    async generateSmartTitle(sessionId) {
        const session = this.data.sessions[sessionId];
        if (!session || session.messages.length < 2) return;

        // أخذ أول رسالتين كعينة
        const sample = session.messages.slice(0, 2)
            .map(m => `${m.role}: ${m.content.substring(0, 100)}`)
            .join('\n');

        // تسمية بسيطة من أول رسالة المستخدم
        const firstUserMsg = session.messages.find(m => m.role === 'user');
        if (firstUserMsg) {
            const title = firstUserMsg.content.substring(0, 40).trim();
            session.title = title + (firstUserMsg.content.length > 40 ? '...' : '');
            this.save();
        }
    }

    // ═══════════════════════════════════════════════════════════════
    // 🔧 أدوات مساعدة
    // ═══════════════════════════════════════════════════════════════

    /**
     * إحصائيات النظام
     */
    getStats() {
        const sessions = Object.values(this.data.sessions);
        const totalMessages = sessions.reduce((sum, s) => sum + s.messages.length, 0);

        return {
            totalSessions: sessions.length,
            totalMessages,
            oldestSession: sessions.length > 0
                ? Math.min(...sessions.map(s => s.createdAt))
                : null,
            newestSession: sessions.length > 0
                ? Math.max(...sessions.map(s => s.createdAt))
                : null
        };
    }

    /**
     * تنظيف الجلسات الفارغة
     */
    cleanup() {
        let deleted = 0;
        for (const sessionId of Object.keys(this.data.sessions)) {
            const session = this.data.sessions[sessionId];
            if (session.messages.length === 0) {
                delete this.data.sessions[sessionId];
                deleted++;
            }
        }
        if (deleted > 0) {
            this.save();
            console.log(`[📜 History] 🧹 تم حذف ${deleted} جلسة فارغة`);
        }
        return deleted;
    }

    /**
     * تصدير جلسة كـ JSON
     * @param {string} sessionId
     */
    exportSession(sessionId) {
        return this.data.sessions[sessionId] || null;
    }

    /**
     * استيراد جلسة
     * @param {Object} sessionData
     */
    importSession(sessionData) {
        if (sessionData && sessionData.id) {
            this.data.sessions[sessionData.id] = sessionData;
            this.save();
            return true;
        }
        return false;
    }
    /**
     * تحديث مسار المشروع للجلسة
     * @param {string} sessionId
     * @param {string} projectPath
     */
    updateSessionProject(sessionId, projectPath) {
        if (this.data.sessions[sessionId]) {
            this.data.sessions[sessionId].projectPath = projectPath;
            this.data.sessions[sessionId].updatedAt = Date.now();
            this.save();
            console.log(`[📜 History] 📂 تم حفظ مسار المشروع للجلسة: ${sessionId}`);
            return true;
        }
        return false;
    }
}

// 🌍 Instance واحد للكل التطبيق
export const chatHistory = new ChatHistorySystem();
export default chatHistory;
