// server/systems/agent-advice.system.js
// ═══════════════════════════════════════════════════════════════════
// 💡 AGENT ADVICE SYSTEM v1.0
// ═══════════════════════════════════════════════════════════════════

import { agentRegistry } from '../agents/AgentRegistry.js';
import { chatWithModel } from '../core/llm.js';
import { log } from '../utils/logging.js';

class AgentAdviceSystem {
    constructor() {
        this.consultations = [];
    }

    /**
     * طلب نصيحة عاجلة
     * @param {string} askerId - من يطلب النصيحة
     * @param {string} question - السؤال
     * @param {string} expertId - الخبير المطلوب (اختياري)
     */
    async askForAdvice(askerId, question, expertId = null) {
        // إذا لم يحدد خبير، ابحث عن الأفضل
        if (!expertId) {
            expertId = this.findExpertForTopic(question, askerId);
        }

        const asker = agentRegistry.getAgent(askerId);
        const expert = agentRegistry.getAgent(expertId);

        log(`[Advice] 💡 ${asker.name} asks ${expert.name}: "${question.substring(0, 40)}..."`);

        const messages = [
            {
                role: 'system',
                content: `${expert.systemPrompt}

زميلك ${asker.name} يطلب نصيحة في تخصصك.
قدم إجابة مختصرة، مباشرة، وعملية. لا داعي للمقدمات الطويلة.
`
            },
            {
                role: 'user',
                content: `زميلي ${expert.name}، أحتاج مشورتك:\n${question}`
            }
        ];

        // حالة الخبير
        agentRegistry.startThinking(expertId, `يجيب على استشارة لـ ${asker.name}`);

        const response = await chatWithModel(expert.model, messages, {
            temperature: 0.5,
            timeout: 45000
        });

        agentRegistry.setIdle(expertId);

        const consultation = {
            id: `adv_${Date.now()}`,
            askerId,
            expertId,
            question,
            advice: response,
            timestamp: Date.now()
        };

        this.consultations.push(consultation);

        return consultation;
    }

    /**
     * العثور على خبير للموضوع
     */
    findExpertForTopic(topic, excludeId) {
        const topicLower = topic.toLowerCase();

        // استبعاد السائل من النتائج
        const candidates = agentRegistry.getAllAgents()
            .filter(a => a.id !== excludeId);

        let bestAgent = 'nour'; // المدير كخيار أخير
        let bestScore = 0;

        candidates.forEach(agent => {
            let score = 0;

            // بحث في التخصصات
            agent.specialties.forEach(spec => {
                if (topicLower.includes(spec)) score += 30;
            });

            // بحث في الدور
            if (topicLower.includes(agent.role.toLowerCase())) score += 20;

            if (score > bestScore) {
                bestScore = score;
                bestAgent = agent.id;
            }
        });

        return bestAgent;
    }
}

export const adviceSystem = new AgentAdviceSystem();
export default adviceSystem;
