/**
 * 📚 Knowledge Index (KI) - فهرس المعرفة
 *
 * يخزن ملخصات المحادثات والقرارات المهمة والتجارب السابقة.
 * يمكّن الوكلاء من التعلم من الماضي وتقديم إجابات أفضل.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ═══════════════════════════════════════════════════════════════════
// 📚 KNOWLEDGE INDEX
// ═══════════════════════════════════════════════════════════════════

class KnowledgeIndex {
    constructor() {
        // 🔥 FIX: Use AppData if available (Production), else use local path (Dev)
        const rootDir = process.env.USER_DATA_PATH
            ? path.join(process.env.USER_DATA_PATH, 'server-data') // Create a subfolder in AppData
            : path.join(__dirname, '../data');

        this.dataDir = path.join(rootDir, 'knowledge');
        this.indexPath = path.join(this.dataDir, 'index.json');
        this.conversationsDir = path.join(this.dataDir, 'conversations');

        console.log(`[KnowledgeIndex] Storage Path: ${this.dataDir}`);

        // التأكد من وجود المجلدات
        this.ensureDirectories();

        // تحميل الفهرس
        this.index = this.loadIndex();
    }

    ensureDirectories() {
        if (!fs.existsSync(this.dataDir)) {
            fs.mkdirSync(this.dataDir, { recursive: true });
        }
        if (!fs.existsSync(this.conversationsDir)) {
            fs.mkdirSync(this.conversationsDir, { recursive: true });
        }
    }

    loadIndex() {
        try {
            if (fs.existsSync(this.indexPath)) {
                return JSON.parse(fs.readFileSync(this.indexPath, 'utf8'));
            }
        } catch (err) {
            console.error('[KnowledgeIndex] Failed to load index:', err.message);
        }
        return {
            conversations: [],
            keywords: {},
            agents: {},
            patterns: [],
            lastUpdated: null
        };
    }

    async saveIndex() {
        try {
            this.index.lastUpdated = Date.now();
            await fs.promises.writeFile(this.indexPath, JSON.stringify(this.index, null, 2), 'utf8');
        } catch (err) {
            console.error('[KnowledgeIndex] Failed to save index:', err.message);
        }
    }

    /**
     * 📝 تلخيص محادثة وحفظها
     */
    async summarizeConversation(sessionId, messages, metadata = {}) {
        // استخراج المعلومات المهمة
        const summary = {
            id: `conv_${Date.now()}`,
            sessionId,
            title: this.extractTitle(messages),
            summary: this.generateSummary(messages),
            keywords: this.extractKeywords(messages),
            agents: this.extractAgents(messages),
            messageCount: messages.length,
            artifacts: metadata.artifacts || [],
            keyDecisions: this.extractDecisions(messages),
            createdAt: new Date().toISOString(),
            metadata
        };

        // حفظ الملخص
        const filePath = path.join(this.conversationsDir, `${summary.id}.json`);
        await fs.promises.writeFile(filePath, JSON.stringify(summary, null, 2), 'utf8');

        // تحديث الفهرس
        this.index.conversations.push({
            id: summary.id,
            sessionId,
            title: summary.title,
            keywords: summary.keywords,
            agents: summary.agents,
            createdAt: summary.createdAt
        });

        // تحديث فهرس الكلمات المفتاحية
        for (const keyword of summary.keywords) {
            if (!this.index.keywords[keyword]) {
                this.index.keywords[keyword] = [];
            }
            this.index.keywords[keyword].push(summary.id);
        }

        // تحديث فهرس الوكلاء
        for (const agent of summary.agents) {
            if (!this.index.agents[agent]) {
                this.index.agents[agent] = [];
            }
            this.index.agents[agent].push(summary.id);
        }

        await this.saveIndex();
        await this.pruneOldConversations();

        return summary;
    }

    async pruneOldConversations() {
        const MAX_CONVS = 100;
        if (this.index.conversations.length <= MAX_CONVS) return;

        // Sort by date ascending (oldest first)
        this.index.conversations.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
        
        const toRemove = this.index.conversations.length - MAX_CONVS;
        const removed = this.index.conversations.splice(0, toRemove);

        for (const conv of removed) {
            try {
                const filePath = path.join(this.conversationsDir, `${conv.id}.json`);
                await fs.promises.unlink(filePath);
            } catch (e) {
                if (e.code !== 'ENOENT') {
                    console.warn('[KnowledgeIndex] Failed to delete pruned conversation file:', e.message);
                }
            }
        }

        this.rebuildIndexMappings();
        await this.saveIndex();
        console.log(`[KnowledgeIndex] 🧹 Pruned ${toRemove} old conversations`);
    }

    rebuildIndexMappings() {
        this.index.keywords = {};
        this.index.agents = {};

        for (const conv of this.index.conversations) {
            for (const keyword of conv.keywords || []) {
                if (!this.index.keywords[keyword]) this.index.keywords[keyword] = [];
                this.index.keywords[keyword].push(conv.id);
            }
            for (const agent of conv.agents || []) {
                if (!this.index.agents[agent]) this.index.agents[agent] = [];
                this.index.agents[agent].push(conv.id);
            }
        }
    }

    /**
     * 🔍 استخراج عنوان من المحادثة
     */
    extractTitle(messages) {
        // أول رسالة من المستخدم
        const firstUserMsg = messages.find(m => m.role === 'user');
        if (firstUserMsg) {
            const content = firstUserMsg.content || '';
            // أول 50 حرف
            return content.substring(0, 50) + (content.length > 50 ? '...' : '');
        }
        return 'محادثة بدون عنوان';
    }

    /**
     * 📝 توليد ملخص ذكي
     */
    generateSummary(messages) {
        const points = [];

        for (const msg of messages) {
            if (msg.role === 'user') {
                // طلبات المستخدم
                const content = msg.content || '';
                if (content.includes('بناء') || content.includes('build')) {
                    points.push(`طلب بناء: ${content.substring(0, 30)}...`);
                }
                if (content.includes('أصلح') || content.includes('fix')) {
                    points.push(`طلب إصلاح: ${content.substring(0, 30)}...`);
                }
            }
            if (msg.role === 'assistant') {
                // إنجازات الوكلاء
                const content = msg.content || '';
                if (content.includes('✅') || content.includes('تم')) {
                    const match = content.match(/تم\s+([^.!]+)/);
                    if (match) points.push(match[0]);
                }
            }
        }

        return points.slice(0, 5).join(' | ') || 'محادثة عامة';
    }

    /**
     * 🔑 استخراج الكلمات المفتاحية
     */
    extractKeywords(messages) {
        const keywords = new Set();
        const technicalTerms = [
            'html', 'css', 'javascript', 'react', 'vue', 'node',
            'موقع', 'تطبيق', 'لوحة', 'dashboard', 'api',
            'قاعدة بيانات', 'database', 'تصميم', 'design',
            'واجهة', 'frontend', 'backend', 'auth', 'login'
        ];

        for (const msg of messages) {
            const content = (msg.content || '').toLowerCase();
            for (const term of technicalTerms) {
                if (content.includes(term)) {
                    keywords.add(term);
                }
            }
        }

        return [...keywords];
    }

    /**
     * 🤖 استخراج الوكلاء المشاركين
     */
    extractAgents(messages) {
        const agents = new Set();
        const agentNames = ['العبقري', 'ليلى', 'عمر', 'زينب', 'أحمد', 'كريم', 'genius', 'layla', 'omar'];

        for (const msg of messages) {
            const content = msg.content || '';
            for (const name of agentNames) {
                if (content.includes(name)) {
                    agents.add(name);
                }
            }
            // أو من الـ metadata
            if (msg.agent) {
                agents.add(msg.agent);
            }
        }

        return [...agents];
    }

    /**
     * 🎯 استخراج القرارات المهمة
     */
    extractDecisions(messages) {
        const decisions = [];

        for (const msg of messages) {
            const content = msg.content || '';

            // البحث عن أنماط القرارات
            const patterns = [
                /قررت?\s+([^.!]+)/g,
                /سنستخدم\s+([^.!]+)/g,
                /أفضل طريقة[:\s]+([^.!]+)/g,
                /الحل[:\s]+([^.!]+)/g
            ];

            for (const pattern of patterns) {
                let match;
                while ((match = pattern.exec(content)) !== null) {
                    decisions.push(match[1].substring(0, 50));
                }
            }
        }

        return [...new Set(decisions)].slice(0, 10);
    }

    /**
     * 🔍 البحث في المعرفة (TF-IDF Scored Matcher)
     */
    async searchKnowledge(query) {
        if (!query) return [];
        const queryTerms = query.toLowerCase().split(/\s+/).filter(t => t.length > 2);
        if (queryTerms.length === 0) return [];

        const scores = new Map(); // convId -> score
        const totalDocs = this.index.conversations.length || 1;

        for (const term of queryTerms) {
            const matches = this.index.keywords[term] || [];
            const docFreq = matches.length;
            if (docFreq === 0) continue;
            // Calculate IDF
            const idf = Math.log(totalDocs / docFreq) + 1;

            for (const id of matches) {
                const tf = 1;
                const score = tf * idf;
                scores.set(id, (scores.get(id) || 0) + score);
            }

            // Boost if term matches the title
            for (const conv of this.index.conversations) {
                if (conv.title.toLowerCase().includes(term)) {
                    scores.set(conv.id, (scores.get(conv.id) || 0) + 3 * idf);
                }
            }
        }

        // Sort by score descending
        const sortedIds = [...scores.entries()]
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5)
            .map(([id]) => id);

        const results = [];
        for (const id of sortedIds) {
            try {
                const filePath = path.join(this.conversationsDir, `${id}.json`);
                const data = await fs.promises.readFile(filePath, 'utf8');
                const conv = JSON.parse(data);
                results.push({
                    id: conv.id,
                    title: conv.title,
                    summary: conv.summary,
                    keyDecisions: conv.keyDecisions || [],
                    relevance: Math.round(scores.get(id) * 100) / 100,
                    createdAt: conv.createdAt
                });
            } catch (err) {
                if (err.code !== 'ENOENT') {
                    console.error(`[KnowledgeIndex] Failed to load ${id}:`, err.message);
                }
            }
        }

        return results;
    }

    /**
     * 📊 الحصول على Context ذو صلة بالطلب الحالي
     */
    async getRelevantContext(sessionId, currentRequest) {
        const similar = await this.searchKnowledge(currentRequest);

        if (similar.length === 0) {
            return null;
        }

        return {
            relatedConversations: similar.slice(0, 3),
            suggestedApproaches: similar.flatMap(s => s.keyDecisions || []).slice(0, 5),
            experiencedAgents: [...new Set(similar.flatMap(s =>
                this.index.conversations.find(c => c.id === s.id)?.agents || []
            ))]
        };
    }

    /**
     * 📊 إحصائيات المعرفة
     */
    getStats() {
        return {
            totalConversations: this.index.conversations.length,
            totalKeywords: Object.keys(this.index.keywords).length,
            totalAgents: Object.keys(this.index.agents).length,
            topKeywords: Object.entries(this.index.keywords)
                .sort((a, b) => b[1].length - a[1].length)
                .slice(0, 10)
                .map(([k, v]) => ({ keyword: k, count: v.length })),
            lastUpdated: this.index.lastUpdated
        };
    }

    /**
     * 🧠 الحصول على "حكمة" من تجربة سابقة
     */
    async getWisdom(topic) {
        const related = await this.searchKnowledge(topic);

        if (related.length === 0) {
            return null;
        }

        const wisdom = {
            topic,
            fromExperiences: related.length,
            insights: related.slice(0, 3).map(r => ({
                title: r.title,
                lesson: r.summary
            }))
        };

        return wisdom;
    }

    /**
     * 🧠 Phase F1: Auto-generate memories from conversation
     * Windsurf-style — automatically extracts key info and saves to agent memory
     */
    async generateMemories(sessionId, messages, agentKey = 'genius', projectId = null) {
        try {
            const { agentMemory } = await import('./agent-memory.js');

            // Extract different types of key information
            const userMessages = messages.filter(m => m.role === 'user').map(m => m.content).join('\n');
            const assistantMessages = messages.filter(m => m.role === 'assistant').map(m => m.content).join('\n');

            // 1. Extract file paths mentioned
            const filePatterns = /(?:['"`])([a-zA-Z0-9_\-./]+\.[a-zA-Z]{1,5})(?:['"`])/g;
            const mentionedFiles = new Set();
            let match;
            while ((match = filePatterns.exec(userMessages + assistantMessages)) !== null) {
                if (match[1].length < 80) { mentionedFiles.add(match[1]); }
            }

            // 2. Extract technical decisions (patterns)
            const decisionPatterns = [
                /(?:decided|chose|using|switched to|migrated to|upgraded to)\s+([^.!,\n]{5,60})/gi,
                /(?:قررت|اخترت|نستخدم|سنستخدم)\s+([^.!,\n]{5,60})/g,
                /(?:best approach|الحل الأفضل|أفضل طريقة)[:\s]+([^.!,\n]{5,60})/gi
            ];
            const decisions = [];
            for (const pattern of decisionPatterns) {
                while ((match = pattern.exec(assistantMessages)) !== null) {
                    decisions.push(match[1].trim());
                }
            }

            // 3. Extract bugs/errors mentioned
            const errorPatterns = [
                /(?:error|bug|issue|problem|crash|fail)[:\s]+([^.!,\n]{5,80})/gi,
                /(?:خطأ|مشكلة|عطل|فشل)[:\s]+([^.!,\n]{5,80})/g
            ];
            const bugs = [];
            for (const pattern of errorPatterns) {
                while ((match = pattern.exec(userMessages + assistantMessages)) !== null) {
                    bugs.push(match[1].trim());
                }
            }

            // 4. Extract user preferences
            const prefPatterns = [
                /(?:i prefer|i like|i want|always use)\s+([^.!,\n]{5,50})/gi,
                /(?:أفضل|أحب|عايز|استخدم دايماً)\s+([^.!,\n]{5,50})/g
            ];
            const preferences = [];
            for (const pattern of prefPatterns) {
                while ((match = pattern.exec(userMessages)) !== null) {
                    preferences.push(match[1].trim());
                }
            }

            // Save to agent memory
            let savedCount = 0;

            for (const decision of decisions.slice(0, 3)) {
                agentMemory.remember(agentKey, `decision_${Date.now()}_${savedCount}`, decision, 'high', 'decisions', projectId);
                savedCount++;
            }

            for (const bug of bugs.slice(0, 3)) {
                agentMemory.remember(agentKey, `bug_${Date.now()}_${savedCount}`, bug, 'medium', 'bugs', projectId);
                savedCount++;
            }

            for (const pref of preferences.slice(0, 2)) {
                agentMemory.remember(agentKey, `pref_${Date.now()}_${savedCount}`, pref, 'high', 'preferences', projectId);
                savedCount++;
            }

            if (mentionedFiles.size > 0) {
                agentMemory.remember(agentKey, `files_${sessionId}`,
                    `Files discussed: ${[...mentionedFiles].slice(0, 10).join(', ')}`, 'low', 'context', projectId);
                savedCount++;
            }

            // Save summary of the conversation itself
            const title = this.extractTitle(messages);
            agentMemory.remember(agentKey, `conv_${sessionId}`,
                `Conversation: ${title} (${messages.length} msgs)`,
                messages.length > 10 ? 'high' : 'medium', 'context', projectId);
            savedCount++;

            // Persist
            const memoryKey = agentMemory._makeKey(agentKey, projectId);
            await agentMemory.saveAgent(memoryKey);

            console.log(`[KnowledgeIndex] 🧠 Generated ${savedCount} isolated memories for ${agentKey} under project ${projectId || 'global'}`);
            return savedCount;
        } catch (e) {
            console.warn(`[KnowledgeIndex] ⚠️ Memory generation failed: ${e.message}`);
            return 0;
        }
    }
}

// ═══════════════════════════════════════════════════════════════════
// 🚀 EXPORTS
// ═══════════════════════════════════════════════════════════════════

export const knowledgeIndex = new KnowledgeIndex();
export { KnowledgeIndex };
