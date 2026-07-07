// server/systems/agent-discussion.system.js
// ═══════════════════════════════════════════════════════════════════
// 🗣️ AGENT DISCUSSION SYSTEM v1.0
// ═══════════════════════════════════════════════════════════════════

import { agentRegistry } from '../agents/AgentRegistry.js';
import { chatWithModel } from '../core/llm.js';
import { log } from '../utils/logging.js';

class AgentDiscussionSystem {
    constructor() {
        this.activeDiscussions = new Map();
        this.discussionHistory = [];
    }

    /**
     * بدء مناقشة جديدة
     * @param {string} topic - موضوع المناقشة
     * @param {Object} context - سياق المناقشة
     * @param {string[]} participants - معرفات الوكلاء المشاركين
     * @param {string} goalType - نوع الهدف (consensus, brainstorming, debate)
     */
    async startDiscussion(topic, context = {}, participants = [], goalType = 'consensus') {
        const discussionId = `discuss_${Date.now()}`;

        // إذا لم يتم تحديد مشاركين، اختر الأنسب بناءً على الموضوع
        if (!participants || participants.length === 0) {
            participants = this.suggestParticipants(topic);
        }

        // التأكد من وجود مدير للمناقشة (عادة نور أو أحمد)
        if (!participants.includes('nour') && !participants.includes('ahmed')) {
            participants.unshift('nour');
        }

        const discussion = {
            id: discussionId,
            topic,
            context,
            participants,
            goalType,
            status: 'active',
            turns: [],
            conclusion: null,
            startTime: Date.now()
        };

        this.activeDiscussions.set(discussionId, discussion);
        log(`[Discussion] 🎙️ Started: "${topic}" with [${participants.join(', ')}]`);

        // بدء الجولة الأولى
        await this.runDiscussionRound(discussionId);

        return discussion;
    }

    /**
     * تشغيل جولة مناقشة
     */
    async runDiscussionRound(discussionId) {
        const discussion = this.activeDiscussions.get(discussionId);
        if (!discussion || discussion.status !== 'active') return;

        // الحد الأقصى للجولات لمنع الحلقات اللانهائية
        const MAX_TURNS = discussion.participants.length * 2;

        try {
            // المدير يفتتح النقاش
            const moderator = agentRegistry.getAgent(discussion.participants[0]);
            await this.agentSpeak(discussionId, moderator.id, 'opening');

            // باقي المشاركين يتحدثون
            for (const agentId of discussion.participants) {
                if (agentId === moderator.id) continue;

                // التحقق مما إذا وصلنا لنتيجة
                if (discussion.conclusion || discussion.turns.length >= MAX_TURNS) break;

                await this.agentSpeak(discussionId, agentId, 'contribution');
            }

            // المدير يلخص أو ينهي
            if (!discussion.conclusion) {
                await this.agentSpeak(discussionId, moderator.id, 'closing');
            }

            discussion.status = 'completed';
            discussion.endTime = Date.now();

            // حفظ في التاريخ
            this.discussionHistory.push(discussion);
            this.activeDiscussions.delete(discussionId);

            log(`[Discussion] ✅ Completed: ${discussionId}`);

        } catch (error) {
            log(`[Discussion] ❌ Error: ${error.message}`);
            discussion.status = 'error';
            discussion.error = error.message;
        }
    }

    /**
     * جعل وكيل يتحدث
     */
    async agentSpeak(discussionId, agentId, phase) {
        const discussion = this.activeDiscussions.get(discussionId);
        const agent = agentRegistry.getAgent(agentId);

        // بناء سياق المحادثة السابقة
        const conversationSoFar = discussion.turns.map(t =>
            `${t.agentName} (${t.role}): ${t.content}`
        ).join('\n\n');

        // توجيه الوكيل بناءً على المرحلة
        let instruction = '';
        switch (phase) {
            case 'opening':
                instruction = `أنت تدير هذه المناقشة حول "${discussion.topic}". افتتح النقاش وحدد النقاط الرئيسية التي يجب تغطيتها.`;
                break;
            case 'contribution':
                instruction = `المناقشة جارية حول "${discussion.topic}".
شارك برأيك المهني بناءً على تخصصك (${agent.specialties.join(', ')}).
كن بناءً، وإذا وافقت الزملاء، أضف قيمة جديدة. إذا اختلفت، وضح السبب بأدب.`;
                break;
            case 'closing':
                instruction = `لخص ما تم الاتفاق عليه في هذه المناقشة حول "${discussion.topic}". واستخرج القرار النهائي أو الخطوات التالية.`;
                break;
        }

        const messages = [
            {
                role: 'system',
                content: `${agent.systemPrompt}\n\n${instruction}\n\nالسياق الحالي:\n${JSON.stringify(discussion.context)}`
            },
            {
                role: 'user',
                content: conversationSoFar ? `سجل المناقشة حتى الآن:\n${conversationSoFar}` : `ابدأ المناقشة.`
            }
        ];

        // حالة الوكيل
        agentRegistry.startThinking(agentId, `يناقش: ${discussion.topic}`);

        // استدعاء النموذج
        const response = await chatWithModel(agent.model, messages, {
            temperature: 0.7,
            timeout: 60000
        });

        // تسجيل المشاركة
        const turn = {
            agentId,
            agentName: agent.name,
            role: agent.role,
            content: response,
            timestamp: Date.now(),
            phase
        };

        discussion.turns.push(turn);
        log(`[Discussion] 🗣️ ${agent.name}: ${response.substring(0, 50)}...`);

        // إذا كان هذا تلخيص ختامي، نعتبره النتيجة
        if (phase === 'closing') {
            discussion.conclusion = response;
        }

        agentRegistry.setIdle(agentId);
    }

    /**
     * اقتراح مشاركين بناءً على الموضوع
     */
    suggestParticipants(topic) {
        const participants = new Set(['nour']); // المدير دائماً موجود
        const topicLower = topic.toLowerCase();

        if (topicLower.includes('design') || topicLower.includes('ui') || topicLower.includes('color')) {
            participants.add('layla');
            participants.add('sami');
        }

        if (topicLower.includes('code') || topicLower.includes('backend') || topicLower.includes('api')) {
            participants.add('genius');
            participants.add('omar');
        }

        if (topicLower.includes('frontend') || topicLower.includes('react') || topicLower.includes('css')) {
            participants.add('zainab');
            participants.add('layla');
        }

        if (topicLower.includes('test') || topicLower.includes('bug') || topicLower.includes('quality')) {
            participants.add('yasser');
            participants.add('huda');
        }

        if (topicLower.includes('plan') || topicLower.includes('architecture') || topicLower.includes('structure')) {
            participants.add('ahmed');
            participants.add('khalid');
        }

        return Array.from(participants);
    }
}

// تصدير Singleton
export const discussionSystem = new AgentDiscussionSystem();
export default discussionSystem;
