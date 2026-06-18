// server/systems/peer-review.system.js
// ═══════════════════════════════════════════════════════════════════
// 🧐 PEER REVIEW SYSTEM v1.0
// ═══════════════════════════════════════════════════════════════════

import { agentRegistry } from '../agents/AgentRegistry.js';
import { chatWithModel } from '../core/llm.js';
import { log } from '../utils/logging.js';

class PeerReviewSystem {
    constructor() {
        this.reviews = [];
    }

    /**
     * طلب مراجعة من وكيل آخر
     * @param {string} authorId - وكيل قام بالعمل
     * @param {string} reviewerId - وكيل سيراجع (اختياري)
     * @param {string} content - المحتوى المراد مراجعته (كود، تصميم، خطة)
     * @param {string} type - نوع المحتوى (code, design, plan)
     */
    async requestReview(authorId, content, type = 'code', reviewerId = null) {
        // إذا لم يحدد مراجع، اختر الأنسب
        if (!reviewerId) {
            reviewerId = this.selectReviewer(authorId, type);
        }

        const reviewer = agentRegistry.getAgent(reviewerId);
        const author = agentRegistry.getAgent(authorId);

        log(`[Review] 🧐 Request: ${author.name} -> ${reviewer.name} (${type})`);

        // تجهيز المطالبة (Prompt)
        const systemPrompt = `${reviewer.systemPrompt}

مهمتك الآن هي مراجعة ${type === 'code' ? 'كود برتاجي' : type === 'design' ? 'تصميم' : 'خطة'} قام بها زميلك ${author.name}.

📝 **معايير المراجعة:**
1. **الجودة:** هل العمل يتبع أفضل الممارسات؟
2. **الأخطاء:** هل توجد أخطاء واضحة أو محتملة؟
3. **التحسين:** كيف يمكن جعل هذا العمل أفضل؟
4. **الأمان:** (للكود) هل هناك ثغرات؟
5. **الأداء:** هل الحل فعال؟

💡 **المطلوب:**
قدم تقريراً بناءً يتضمن:
- تقييم عام (من 10)
- نقاط القوة
- نقاط الضعف والمشاكل
- اقتراحات محددة للتحسين (مع أمثلة كود إذا لزم الأمر)`;

        const messages = [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: `المحتوى للمراجعة:\n\n${content}` }
        ];

        // حالة الوكيل
        agentRegistry.startThinking(reviewerId, `يراجع عمل ${author.name}`);

        // استدعاء النموذج
        const response = await chatWithModel(reviewer.model, messages, {
            temperature: 0.3, // منخفض للدقة
            timeout: 90000
        });

        agentRegistry.setIdle(reviewerId);

        // تحليل النتيجة (بسيط)
        const scoreMatch = response.match(/(\d+)\/10/);
        const score = scoreMatch ? parseInt(scoreMatch[1]) : null;

        const reviewResult = {
            id: `rev_${Date.now()}`,
            authorId,
            reviewerId,
            type,
            contentSlice: content.substring(0, 100) + '...',
            feedback: response,
            score,
            timestamp: Date.now()
        };

        this.reviews.push(reviewResult);
        log(`[Review] ✅ Completed: Score ${score}/10`);

        return reviewResult;
    }

    /**
     * اختيار مراجع مناسب
     */
    selectReviewer(authorId, type) {
        // هدى هي المراجعة الافتراضية للكود
        if (type === 'code' && authorId !== 'huda') return 'huda';

        // إذا الكاتب هو هدى، يراجعها العبقري
        if (authorId === 'huda') return 'genius';

        // للتصميم، سامي يراجع ليلى والعكس
        if (type === 'design') {
            return authorId === 'layla' ? 'sami' : 'layla';
        }

        // للتخطيط، نور تراجع أحمد والعكس
        if (type === 'plan') {
            return authorId === 'ahmed' ? 'nour' : 'ahmed';
        }

        // الافتراضي
        return 'huda';
    }
}

export const peerReviewSystem = new PeerReviewSystem();
export default peerReviewSystem;
