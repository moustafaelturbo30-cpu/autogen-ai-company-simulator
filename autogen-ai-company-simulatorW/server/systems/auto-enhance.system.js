// server/systems/auto-enhance.system.js
// ═══════════════════════════════════════════════════════════════════
// 🎨 AUTO-ENHANCE SYSTEM v1.0
// ═══════════════════════════════════════════════════════════════════

import { chatWithModel } from '../core/llm.js';
import { log } from '../utils/logging.js';
import { MODELS } from '../config/models.config.js';

class AutoEnhanceSystem {
    /**
     * تحسين الكود تلقائياً
     * @param {string} code - الكود الأصلي
     * @param {string} language - لغة البرمجة
     * @param {string[]} enhancements - قائمة التحسينات المطلوبة
     */
    async enhanceCode(code, language, enhancements = ['comments', 'formatting', 'error-handling']) {
        log(`[AutoEnhance] 🎨 Enhancing code (${enhancements.join(', ')})...`);

        const prompt = `أنت خبير في تحسين الكود (Code Polisher).
مهمتك هي تحسين الكود التالي دون تغيير منطقه أو وظيفته الأساسية.

التحسينات المطلوبة:
${enhancements.map(e => `- ${this.getDescription(e)}`).join('\n')}

الكود الأصلي (${language}):
\`\`\`${language}
${code}
\`\`\`

المطلوب: أعد كتابة الكود المحسن بالكامل فقط داخل Block Code.`;

        const response = await chatWithModel(MODELS.QWEN_CODER, [{ role: 'user', content: prompt }], {
            temperature: 0.1, // دقة عالية
            timeout: 60000
        });

        // استخراج الكود من الرد
        const cleanCode = this.extractCode(response, language);

        log(`[AutoEnhance] ✅ Code enhanced successfully`);
        return cleanCode;
    }

    /**
     * الحصول على وصف التحسين
     */
    getDescription(type) {
        const descriptions = {
            'comments': 'أضف تعليقات JSDoc/DocStrings للوظائف والكلاسات المهمة.',
            'formatting': 'حسن التنسيق والمسافات (Indentation).',
            'error-handling': 'أضف كتل try-catch حيثما يلزم لمعالجة الأخطاء.',
            'naming': 'حسن تسمية المتغيرات لتكون أكثر وضوحاً.',
            'modernize': 'استخدم صيغ حديثة (ES6+, Python 3.9+).',
            'security': 'عالج أي ثغرات أمنية واضحة.'
        };
        return descriptions[type] || type;
    }

    /**
     * استخراج الكود من رد النموذج
     */
    extractCode(response, language) {
        // البحث عن Block Code
        const regex = new RegExp(`\`\`\`${language}?([\\s\\S]*?)\`\`\``, 'i');
        const match = response.match(regex);

        if (match && match[1]) {
            return match[1].trim();
        }

        // إذا لم يوجد Block، قد يكون الرد هو الكود نفسه
        if (!response.includes('```')) {
            return response.trim();
        }

        return response; // إرجاع الرد كما هو كحل أخير
    }
}

export const autoEnhance = new AutoEnhanceSystem();
export default autoEnhance;
