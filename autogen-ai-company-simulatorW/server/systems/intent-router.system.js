/**
 * 🎯 IntentRouter System v3.0 - نظام توجيه النية الذكي
 * ═══════════════════════════════════════════════════════════════════
 * 
 * v3.0: نظام واعي - 7 أنواع نية بدل 3
 * الوكيل يتصرف مختلف تماماً حسب نية المستخدم الحقيقية.
 */

import { EventEmitter } from 'events';
import { chatWithModel } from '../core/llm.js';
import { MODELS } from '../config/models.config.js';

// ═══════════════════════════════════════════════════════════════════
// 🎯 أنواع النوايا (7 أنواع)
// ═══════════════════════════════════════════════════════════════════

const INTENT_TYPES = {
    CHAT: 'chat',           // محادثة عادية، تحية، سؤال بسيط
    TEACH: 'teach',         // طلب تعليم/تعلم (خطوة بخطوة)
    EXPLAIN: 'explain',     // شرح مفهوم أو تقنية
    BUILD: 'build',         // بناء مشروع كامل (ملفات ومجلدات)
    MODIFY: 'modify',       // تعديل مشروع موجود
    DEBUG: 'debug',         // إصلاح خطأ أو مشكلة
    SEARCH: 'search',       // بحث عن معلومة محددة
    // 🆕 أنواع جديدة لتفعيل كل الوكلاء
    DESIGN: 'design',       // تصميم UI/UX → ليلى
    PLAN: 'plan',           // تخطيط مشروع → أحمد
    API: 'api',             // backend/API → عمر
    FRONTEND: 'frontend',   // frontend/React → زينب
    TEST: 'test',           // اختبار → ياسر
    REVIEW: 'review',       // مراجعة كود → هدى
    SECURITY: 'security'    // أمان → عمر
};

// ═══════════════════════════════════════════════════════════════════
// ⚡ Fast Path Rules (قواعد قاطعة بدون LLM)
// ═══════════════════════════════════════════════════════════════════

const FAST_RULES = [
    // 🗣️ CHAT - تحيات ومحادثات بسيطة (موسعة — عشان ما نقرأش ملفات عالفاضي)
    { pattern: /^(مرحبا|اهلا|أهلا|السلام|صباح|مساء|hi|hello|hey|سلام|هلا|يا هلا|اهلين|مرحب)[^\n]{0,10}$/i, intent: 'chat', confidence: 100 },
    { pattern: /^(شكرا|شكراً|thanks|thank you|مشكور|تسلم|يعطيك العافية|الله يعطيك|ممنون)[^\n]{0,10}$/i, intent: 'chat', confidence: 100 },
    { pattern: /^(من أنت|من انت|who are you|عامل ايه|ازيك|كيفك|كيف حالك|شلونك|وش أخبارك)[^\n]{0,5}$/i, intent: 'chat', confidence: 100 },
    { pattern: /^(تمام|اوكي|ok|okay|حسنا|ماشي|طيب|يب|yep|yup|sure|أكيد|اكيد|نعم|لا|ايوه|اه|آه|لأ)[^\n]{0,5}$/i, intent: 'chat', confidence: 100 },
    { pattern: /^(كمل|استمر|continue|go on|وبعدين|وبعد|ثم|يلا|يالله|هيا|خلاص|تم|done)[^\n]{0,5}$/i, intent: 'chat', confidence: 100 },
    { pattern: /^(هههه|ههه|😂|😅|🤣|lol|haha|nice|cool|عظيم|حلو|جميل|رائع|ممتاز|excellent|great|awesome|amazing)[^\n]{0,5}$/i, intent: 'chat', confidence: 100 },
    { pattern: /^(مع السلامة|باي|bye|goodbye|see you|يلا سلام|مع السلامه)[^\n]{0,5}$/i, intent: 'chat', confidence: 100 },
    // أي رسالة أقل من 8 حروف بدون كلمات تقنية = chat
    { pattern: /^[^a-zA-Z]{1,8}$/i, intent: 'chat', confidence: 90 },

    // 🎓 TEACH - طلبات تعليم واضحة
    { pattern: /(?:علمني|عايز اتعلم|ابي اتعلم|teach me|learn|تعليم)\s/i, intent: 'teach', confidence: 95 },
    { pattern: /(?:دورة|كورس|درس|tutorial|course)\s/i, intent: 'teach', confidence: 90 },
    { pattern: /(?:ابدا|ابدأ|بداية|beginner|basics|اساسيات|أساسيات)/i, intent: 'teach', confidence: 85 },
    { pattern: /(?:خطوة بخطوة|step by step)/i, intent: 'teach', confidence: 90 },

    // 📖 EXPLAIN - شرح مفاهيم
    { pattern: /(?:اشرح|اشرحلي|شرح|explain)\s/i, intent: 'explain', confidence: 95 },
    { pattern: /(?:ايه هو|ايه هي|ما هو|ما هي|what is|what are)\s/i, intent: 'explain', confidence: 90 },
    { pattern: /(?:ايه الفرق|الفرق بين|difference between|قارن بين)\s/i, intent: 'explain', confidence: 95 },
    { pattern: /(?:ازاي|كيف|how does|how do|how to)\s.{0,20}(?:يعمل|يشتغل|بيشتغل|work|تعمل)/i, intent: 'explain', confidence: 90 },
    { pattern: /(?:يعني ايه|meaning of|ما معنى)\s/i, intent: 'explain', confidence: 95 },

    // 📝 MODIFY - عمليات ملفات بسيطة (لازم تيجي قبل BUILD عشان ما تتصنفش غلط)
    { pattern: /(?:اعمل|اعملي|انشئ|انشئلي|create|make|write)\s.{0,15}(?:ملف|file)/i, intent: 'modify', confidence: 95 },
    { pattern: /(?:اكتب|اكتبلي|write)\s.{0,20}(?:كود|code|سكريبت|script|hello)/i, intent: 'modify', confidence: 95 },

    // 🏗️ BUILD - بناء مشروع كامل (لازم يكون فيه كلمة مشروع/موقع/تطبيق/لعبة)
    { pattern: /(?:ابني|ابنيلي|صمم|صمملي|سوي|سويلي|اعمل|اعملي|build|create|make)\s.{0,30}(?:مشروع|موقع|تطبيق|لعبة|نظام|صفحة|site|app|game|website|dashboard|project)/i, intent: 'build', confidence: 95 },

    // 🔧 MODIFY - تعديل
    { pattern: /(?:عدل|غير|بدل|change|modify|update|fix)\s.{0,20}(?:الكود|اللون|الزر|الخط|file|code)/i, intent: 'modify', confidence: 85 },

    // 🐛 DEBUG - إصلاح أخطاء
    { pattern: /(?:error|خطأ|مش شغال|مش بيشتغل|بيقع|crash|bug|broken|فيه مشكلة|مشكله)/i, intent: 'debug', confidence: 90 },

    // 🔍 SEARCH - بحث
    { pattern: /(?:ابحث|دور|search|بحث)\s/i, intent: 'search', confidence: 90 },
    { pattern: /(?:اخر اخبار|آخر أخبار|latest news|ايه الجديد)/i, intent: 'search', confidence: 90 },

    // 🎨 DESIGN - تصميم UI/UX → ليلى
    { pattern: /(?:صمم|صمملي|design)\s.{0,20}(?:واجه|شكل|لون|ui|ux|page|صفح|button|زر|layout)/i, intent: 'design', confidence: 90 },
    { pattern: /(?:ألوان|الوان|colors|palette|ثيم|theme|dark mode|light mode)/i, intent: 'design', confidence: 85 },
    { pattern: /(?:css|style|تنسيق|glassmorphism|animation|حركة|hover)/i, intent: 'design', confidence: 85 },

    // 📋 PLAN - تخطيط → أحمد
    { pattern: /(?:خطط|خطة|plan|roadmap|خريطة طريق|مراحل|phases)\s/i, intent: 'plan', confidence: 90 },
    { pattern: /(?:نظم|رتب|organize|قسم|divide|وزع|distribute)\s.{0,20}(?:المشروع|العمل|المهام|project|tasks)/i, intent: 'plan', confidence: 85 },

    // 🔧 API/BACKEND - backend → عمر
    { pattern: /(?:api|endpoint|route|server|backend|قاعدة بيانات|database|mongodb|sql)/i, intent: 'api', confidence: 85 },
    { pattern: /(?:authentication|auth|login|jwt|token|session|تسجيل دخول|مصادقة)/i, intent: 'api', confidence: 85 },

    // 🌐 FRONTEND - frontend → زينب
    { pattern: /(?:component|مكون|react|useState|useEffect|hook|jsx|tsx)\s/i, intent: 'frontend', confidence: 85 },
    { pattern: /(?:responsive|متجاوب|mobile|grid|flexbox|layout)/i, intent: 'frontend', confidence: 80 },

    // 🧪 TEST - اختبار → ياسر
    { pattern: /(?:اختبر|اختبار|test|jest|spec|unit test|integration test)/i, intent: 'test', confidence: 90 },
    { pattern: /(?:coverage|تغطية|e2e|end.to.end|cypress|playwright)/i, intent: 'test', confidence: 85 },

    // 📝 REVIEW - مراجعة → هدى
    { pattern: /(?:راجع|مراجعة|review|code review|check|فحص)\s.{0,15}(?:الكود|code|ملف|file)/i, intent: 'review', confidence: 90 },
    { pattern: /(?:best practice|clean code|refactor|تحسين الكود|تنظيف)/i, intent: 'review', confidence: 85 },

    // 🔒 SECURITY - أمان → عمر
    { pattern: /(?:أمان|أمن|security|vulnerability|ثغر|xss|csrf|injection|حماية)/i, intent: 'security', confidence: 90 },
];

// ═══════════════════════════════════════════════════════════════════
// 🧠 LLM Analyzer Prompt (للحالات الرمادية)
// ═══════════════════════════════════════════════════════════════════

const ANALYZER_PROMPT = `أنت محلل نوايا فائق الذكاء. مهمتك: حدد ما يريده المستخدم بكلمة واحدة فقط.

المستخدم يتحدث مع مساعد ذكي أمامه محرر كود وشات. المساعد يقدر يعلم ويشرح ويبني مشاريع ويبحث.

الأنواع:
- CHAT = محادثة عادية، تحية، سؤال بسيط، طلب كود قصير في الشات
- TEACH = يريد تعلم شيء جديد (خطوة بخطوة، مثل "علمني HTML")
- EXPLAIN = يريد شرح مفهوم أو فكرة (مثل "ايه الفرق بين let وvar")
- BUILD = يريد مشروع كامل بملفات (مثل "ابنيلي موقع شخصي")
- MODIFY = يريد تعديل كود موجود بالفعل (مثل "غير اللون للأحمر")
- DEBUG = يريد حل مشكلة أو خطأ (مثل "الكود ده بيدي error")
- SEARCH = يريد بحث عن معلومة من الإنترنت (مثل "ابحث عن أحدث إصدار")
- DESIGN = يريد تصميم واجهة أو ألوان أو CSS (مثل "صمملي صفحة login")
- PLAN = يريد تخطيط أو تنظيم مشروع (مثل "خططلي المشروع ده")
- API = يريد شغل backend أو API أو قاعدة بيانات (مثل "اعملي endpoint لـ login")
- FRONTEND = يريد شغل React أو components (مثل "اعملي component للـ sidebar")
- TEST = يريد اختبار كود (مثل "اختبرلي الدالة دي")
- REVIEW = يريد مراجعة كود (مثل "راجعلي الكود ده")
- SECURITY = يريد فحص أمني (مثل "فيه ثغرة في الـ API")

⚠️ قواعد هامة:
- "اكتبلي كود يجمع رقمين" → CHAT (كود بسيط في الشات)
- "اعمل ملف واكتب فيه hello world" → MODIFY (ملف واحد بسيط، مش مشروع!)
- "اعمل ملف جديد" → MODIFY (إنشاء ملف واحد)
- "علمني JavaScript" → TEACH (ليس BUILD!)
- "ايه هو React؟" → EXPLAIN (ليس BUILD!)
- "ابنيلي لعبة" → BUILD (مشروع كامل بملفات متعددة)
- "ابنيلي موقع شخصي" → BUILD (مشروع كامل)
- "كيف اتعلم Python" → TEACH
- "فيه error في السطر 5" → DEBUG
- BUILD يعني مشروع كامل بملفات ومجلدات كتير — مش ملف واحد!

الرسالة:
"{MESSAGE}"

رد بكلمة واحدة فقط: CHAT أو TEACH أو EXPLAIN أو BUILD أو MODIFY أو DEBUG أو SEARCH.`;

// ═══════════════════════════════════════════════════════════════════
// 🎯 INTENT ROUTER CLASS
// ═══════════════════════════════════════════════════════════════════

class IntentRouter extends EventEmitter {
    constructor() {
        super();
        this.lastIntent = null;
        console.log('[IntentRouter] 🧠 v3.0 - نظام النية الذكي (7 أنواع)');
    }

    /**
     * تحديد النية - هجين (قواعد سريعة + LLM احتياطي)
     */
    async route(message, context = {}) {
        if (!message || typeof message !== 'string') {
            return this.createResult(INTENT_TYPES.CHAT, 0, 'رسالة فارغة');
        }

        const msg = message.trim();

        // 1. ⚡ Fast Path — قواعد قاطعة (بدون LLM = فوري)
        for (const rule of FAST_RULES) {
            if (rule.pattern.test(msg)) {
                console.log(`[IntentRouter] ⚡ Fast: "${msg.substring(0, 40)}" → ${rule.intent} (${rule.confidence}%)`);
                const result = this.createResult(rule.intent, rule.confidence, `قاعدة سريعة`);
                this.lastIntent = result;
                this.emit('intentDetected', result);
                return result;
            }
        }

        // 2. 🧠 Fallback Path — keyword-based fallback (no LLM = saves API quota!)
        console.log(`[IntentRouter] 🔄 Fallback: "${msg.substring(0, 40)}" → keyword analysis`);
        const result = this.fallbackRoute(msg);
        this.lastIntent = result;
        this.emit('intentDetected', result);
        return result;
    }

    /**
     * المسار التقليدي (احتياطي فقط)
     */
    fallbackRoute(message) {
        const lower = message.toLowerCase();

        // Simple keyword checks
        if (/(علمني|اتعلم|teach|learn|كورس|درس)/i.test(lower)) {
            return this.createResult(INTENT_TYPES.TEACH, 75, 'Fallback: keyword match');
        }
        if (/(اشرح|شرح|explain|ايه هو|ما هو)/i.test(lower)) {
            return this.createResult(INTENT_TYPES.EXPLAIN, 75, 'Fallback: keyword match');
        }
        if (/(ابني|صمم|build|create|make)/i.test(lower) && /(موقع|تطبيق|لعبة|app|site|game)/i.test(lower)) {
            return this.createResult(INTENT_TYPES.BUILD, 80, 'Fallback: keyword match');
        }
        if (/(error|خطأ|مش شغال|bug|crash)/i.test(lower)) {
            return this.createResult(INTENT_TYPES.DEBUG, 75, 'Fallback: keyword match');
        }
        if (/(ابحث|دور|search)/i.test(lower)) {
            return this.createResult(INTENT_TYPES.SEARCH, 75, 'Fallback: keyword match');
        }

        return this.createResult(INTENT_TYPES.CHAT, 70, 'Fallback: default');
    }

    createResult(intent, confidence, reasoning, details = {}) {
        return {
            intent,
            confidence,
            reasoning,
            details,
            timestamp: Date.now(),
            isBuild: () => intent === INTENT_TYPES.BUILD,
            isChat: () => intent === INTENT_TYPES.CHAT,
            isTeach: () => intent === INTENT_TYPES.TEACH,
            isExplain: () => intent === INTENT_TYPES.EXPLAIN,
            isDebug: () => intent === INTENT_TYPES.DEBUG,
            isSearch: () => intent === INTENT_TYPES.SEARCH,
            isModify: () => intent === INTENT_TYPES.MODIFY
        };
    }
}

// ═══════════════════════════════════════════════════════════════════
// 👤 HELPER FUNCTIONS
// ═══════════════════════════════════════════════════════════════════

export function extractPersonalInfo(message) {
    const info = {};
    const nameMatch = message.match(/(?:name is|called|I am|أنا) ([a-zA-Z\u0600-\u06FF]+)/i);
    if (nameMatch) info.name = nameMatch[1];
    return info;
}

const intentRouter = new IntentRouter();
export { IntentRouter, INTENT_TYPES, intentRouter };
export default intentRouter;
