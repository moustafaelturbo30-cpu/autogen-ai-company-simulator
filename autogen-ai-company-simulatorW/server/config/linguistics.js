// server/config/linguistics.js
// ═══════════════════════════════════════════════════════════════════
// 👂 LINGUISTICS ENGINE (المحرك اللغوي)
// ═══════════════════════════════════════════════════════════════════
//
// ⚠️ ملف اللغويات كبير جداً (~680 سطر)
// 📋 تعليمات النسخ الدقيقة:
//
// من server.js انسخ التالي:
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 1. const INTENT_PATTERNS = { ... }     → سطر 18519 إلى 18775
// 2. function advancedLinguisticAnalysis → سطر 18777 إلى 18859
// 3. function advancedSessionAnalysis    → سطر 18861 إلى 18907
// 4. function analyzeConversationTone    → سطر 18909 إلى 18932
// 5. function calculateDetailedIntentScores → سطر 18934 إلى 19196
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
//
// 💡 نصيحة: استخدم Ctrl+G في VS Code للذهاب لسطر محدد
//
// ═══════════════════════════════════════════════════════════════════

// ⬇️⬇️⬇️ الصق هنا (كل الكود من سطر 18519 إلى 19196) ⬇️⬇️⬇️
const INTENT_PATTERNS = {

    // ═══════════════════════════════════════════════════════════════════════════
    // 🚀 START — أنماط بدء مشروع جديد
    // ═══════════════════════════════════════════════════════════════════════════
    start: {
        // 💎 أنماط ماسية (100% بناء مؤكد)
        diamond: [
            // أفعال أمر مباشرة + نوع المشروع
            /^(ابني|أنشئ|اصنع|اعمل|صمم|طور|برمج|كوّد|سوي|سوّي)\s+(لي|لنا|ليا)?\s*(موقع|تطبيق|لعبة|صفحة|نظام|برنامج|مشروع|واجهة|متجر|بورتفوليو|منصة|dashboard|website|app|game|page|system|project|store|portfolio|platform|landing)/i,

            // "أريد/عايز" + نوع المشروع
            /^(أريد|اريد|عايز|ابغى|أبي|أبغي|محتاج|نحتاج|نريد|ودي|ودّي)\s+(موقع|تطبيق|لعبة|صفحة|نظام|برنامج|مشروع|متجر|منصة|بورتفوليو)/i,

            // إنجليزي مباشر
            /^(create|build|make|develop|design|code|generate)\s+(me\s+)?(a|an|the)?\s*(website|webapp|web\s*app|application|app|game|page|system|project|store|portfolio|platform|landing\s*page|dashboard)/i,

            // "I want/need" + project
            /^(i\s+want|i\s+need|i'd\s+like|can\s+you\s+build|can\s+you\s+create|please\s+build|please\s+create)\s+(a|an|the)?\s*(website|app|game|system|project)/i,
        ],

        // 🥇 أنماط ذهبية (90% بناء)
        gold: [
            // نوع المشروع في البداية + وصف
            /^(موقع|تطبيق|لعبة|صفحة|مشروع|متجر|منصة)\s+(ل|عن|لـ|بتاع|حق|خاص\s*بـ?|يعرض|يقدم|فيه|يحتوي)/i,

            // "خلي/سوي لي" + مشروع
            /\b(خلي|خليلي|سوي|سويلي|اعملي|اعمللي)\s+(موقع|تطبيق|لعبة|صفحة|مشروع|متجر)/i,

            // وصف مشروع مفصل (يذكر ميزات)
            /\b(موقع|تطبيق|لعبة|مشروع|متجر)\b[\s\S]{10,}(يحتوي|فيه|يعرض|يشمل|بـ|مع|contains|with|includes|has|featuring)/i,
        ],

        // 🥈 أنماط فضية (70% بناء - تحتاج تأكيد من السياق)
        silver: [
            // أفعال بناء بدون ذكر نوع المشروع صراحة
            /^(ابني|أنشئ|اصنع|اعمل|صمم|برمج)\s+(?!.*[؟?])/i,
            /^(build|create|make|design|develop)\s+(?!.*[?])/i,

            // ذكر تقنيات محددة
            /\b(باستخدام|using|with)\s*(react|vue|angular|html|css|javascript|node|express|tailwind|bootstrap)/i,
        ],

        // 🔧 مؤشرات تقنية (تضيف نقاط)
        techIndicators: [
            { pattern: /\b(html|css|javascript|js|typescript|ts)\b/i, weight: 15 },
            { pattern: /\b(react|vue|angular|svelte|next\.?js|nuxt)\b/i, weight: 20 },
            { pattern: /\b(node\.?js|express|fastify|nest\.?js)\b/i, weight: 20 },
            { pattern: /\b(tailwind|bootstrap|sass|scss|styled)/i, weight: 15 },
            { pattern: /\b(mongodb|mysql|postgresql|firebase|supabase)\b/i, weight: 20 },
            { pattern: /\b(api|rest|graphql|websocket)\b/i, weight: 15 },
            { pattern: /\b(responsive|متجاوب|mobile\s*first)\b/i, weight: 10 },
            { pattern: /\b(dark\s*mode|الوضع\s*الداكن|ثيم|theme)\b/i, weight: 10 },
        ],

        // 🎨 مؤشرات تصميمية (تضيف نقاط)
        designIndicators: [
            { pattern: /\b(header|footer|navbar|nav\s*bar|sidebar|hero|section)\b/i, weight: 15 },
            { pattern: /\b(هيدر|فوتر|قائمة|شريط|قسم|بطاقة|كارد)\b/i, weight: 15 },
            { pattern: /\b(button|زر|أزرار|form|فورم|نموذج|input)\b/i, weight: 10 },
            { pattern: /\b(slider|carousel|gallery|معرض|سلايدر)\b/i, weight: 15 },
            { pattern: /\b(animation|أنيميشن|حركة|تأثير|effect)\b/i, weight: 10 },
            { pattern: /\b(color|لون|ألوان|خلفية|background)\b/i, weight: 5 },
        ],

        // 📝 مؤشرات المحتوى (تضيف نقاط)
        contentIndicators: [
            { pattern: /\b(صفحة\s*(رئيسية|هوم|home|about|contact|خدمات|services))\b/i, weight: 20 },
            { pattern: /\b(قائمة\s*(طعام|منتجات|أسعار|menu|products|pricing))\b/i, weight: 20 },
            { pattern: /\b(سلة|cart|checkout|دفع|payment)\b/i, weight: 25 },
            { pattern: /\b(تسجيل|login|signup|auth|مستخدم|user)\b/i, weight: 20 },
            { pattern: /\b(لوحة\s*تحكم|dashboard|admin|إدارة)\b/i, weight: 25 },
        ],

        // ❌ أنماط تنفي البناء (تخصم نقاط كثيرة)
        negators: [
            { pattern: /^(كيف|ليش|لماذا|ما\s*هو|ما\s*هي|ما\s*معنى|شو\s*يعني|ايش\s*يعني|وش\s*يعني)\b/i, weight: -80 },
            { pattern: /^(what\s*is|what\s*are|what\s*does|how\s*to|how\s*do|how\s*can|why\s*is|why\s*do)\b/i, weight: -80 },
            { pattern: /\b(explain|اشرح|شرح|فسّر|وضّح|علمني|teach\s*me)\b/i, weight: -70 },
            { pattern: /\b(الفرق\s*بين|مقارنة|أفضل|أيهما|difference|compare|better|vs)\b/i, weight: -60 },
            { pattern: /\b(ما\s*رأيك|رأيك|نصيحة|اقتراح|opinion|advice|suggest|recommend)\b/i, weight: -50 },
            { pattern: /\b(هل\s*يمكن|هل\s*أستطيع|هل\s*تقدر|can\s*i|can\s*you|could\s*you|is\s*it\s*possible)\b.*[؟?]$/i, weight: -40 },
            { pattern: /[؟?]$/, weight: -30 }, // ينتهي بعلامة استفهام
        ],
    },

    // ═══════════════════════════════════════════════════════════════════════════
    // 🔧 REVISE — أنماط تعديل مشروع قائم
    // ═══════════════════════════════════════════════════════════════════════════
    revise: {
        // 💎 أنماط ماسية (100% تعديل مؤكد)
        diamond: [
            // أفعال تعديل مباشرة
            /^(عدّل|عدل|غيّر|غير|بدّل|بدل|أصلح|صلّح|صحح|حسّن|حسن|طوّر|طور)\s+(ال|لي\s+ال|في\s+ال)?/i,
            /^(change|modify|update|fix|improve|edit|alter|adjust|tweak)\s+(the|my|this)?/i,

            // أفعال إضافة
            /^(أضف|اضف|ضيف|حط|زيد|ضع)\s+(ال|لي\s+)?/i,
            /^(add|insert|include|put|place)\s+(a|an|the|some)?/i,

            // أفعال حذف
            /^(احذف|امسح|شيل|أزل|ازل|امحي)\s+(ال)?/i,
            /^(remove|delete|hide|get\s*rid\s*of|take\s*out)\s+(the)?/i,

            // أفعال تحجيم
            /^(كبّر|كبر|صغّر|صغر|وسّع|وسع|ضيّق|ضيق)\s+(ال)?/i,
            /^(make\s*(it)?\s*(bigger|smaller|larger|wider|narrower))/i,

            // "خلي/اجعل" + صفة
            /^(خلّي|خليه|خلي|اجعل|اجعله)\s+(ال)?[^؟?]+\s+(أكبر|أصغر|أعرض|أضيق|داكن|فاتح|مخفي|ظاهر)/i,
        ],

        // 🥇 أنماط ذهبية (90% تعديل)
        gold: [
            // تعديلات بصرية محددة
            /\b(غيّر|غير|بدّل|بدل|عدّل|عدل)\s+(ال)?(لون|الخلفية|الخط|الحجم|المكان|الموقع|العرض|الطول|الهامش|الحدود)/i,
            /\b(change|modify|update)\s+(the)?\s*(color|background|font|size|position|width|height|margin|padding|border)/i,

            // الإشارة لعناصر موجودة
            /\b(في|على|بـ|بتاع)\s*(الزر|القائمة|الهيدر|الفوتر|النافبار|الصورة|النص|العنوان|الخلفية|الصفحة)/i,
            /\b(in|on|at)\s*(the)?\s*(button|menu|header|footer|navbar|image|text|title|background|page)/i,
        ],

        // 🥈 أنماط فضية (70% تعديل)
        silver: [
            // إشارات عامة للتعديل
            /\b(أبي|أريد|عايز|محتاج)\s+(أعدل|اعدل|أغير|اغير|أضيف|اضيف)/i,
            /\b(i\s*want\s*to|i\s*need\s*to|i'd\s*like\s*to)\s*(change|modify|add|remove|fix)/i,

            // ذكر عناصر محددة
            /\b(الزر|القائمة|الهيدر|الفوتر|السايدبار|الصورة|الأيقونة|اللوغو|الشعار)\b/i,
            /\b(button|menu|header|footer|sidebar|image|icon|logo)\b/i,
        ],

        // 🎯 مؤشرات العناصر
        elementIndicators: [
            { pattern: /\b(header|هيدر|الهيدر|الرأس)\b/i, weight: 25 },
            { pattern: /\b(footer|فوتر|الفوتر|التذييل)\b/i, weight: 25 },
            { pattern: /\b(navbar|nav|قائمة\s*التنقل|النافبار|القائمة)\b/i, weight: 25 },
            { pattern: /\b(button|زر|الزر|أزرار)\b/i, weight: 20 },
            { pattern: /\b(image|صورة|الصورة|صور)\b/i, weight: 20 },
            { pattern: /\b(text|نص|النص|عنوان|العنوان)\b/i, weight: 15 },
            { pattern: /\b(background|خلفية|الخلفية)\b/i, weight: 20 },
            { pattern: /\b(color|لون|اللون|ألوان)\b/i, weight: 15 },
            { pattern: /\b(font|خط|الخط|فونت)\b/i, weight: 15 },
            { pattern: /\b(size|حجم|الحجم)\b/i, weight: 15 },
        ],

        // 📍 إشارات مرجعية (تشير لشيء موجود)
        referenceIndicators: [
            { pattern: /\b(هذا|هذه|هذي|ذاك|ذيك|ذا|دا|ده|دي)\b/i, weight: 30 },
            { pattern: /\b(this|that|these|those|the\s+current|the\s+existing)\b/i, weight: 30 },
            { pattern: /\b(الحالي|الحالية|الموجود|الموجودة|اللي\s+عندي|اللي\s+عندنا)\b/i, weight: 35 },
            { pattern: /\b(في\s+المشروع|في\s+الموقع|في\s+الصفحة|on\s+the\s+page|in\s+the\s+project)\b/i, weight: 35 },
        ],
    },

    // ═══════════════════════════════════════════════════════════════════════════
    // 💬 CHAT — أنماط المحادثة العادية
    // ═══════════════════════════════════════════════════════════════════════════
    chat: {
        // 👋 تحيات (100% شات)
        greetings: [
            /^(مرحبا|هلا|السلام\s*عليكم|السلام|صباح\s*الخير|مساء\s*الخير|أهلا|اهلا|هاي|هالو|مرحبتين|أهلين|هلو)[\s!.,]*$/i,
            /^(hi+|hello+|hey+|good\s*(morning|evening|afternoon|night)|howdy|yo|sup|hola|bonjour)[\s!.,]*$/i,
            /^(صباحو|مساؤو|صباح\s*النور|مساء\s*النور)[\s!.,]*$/i,
        ],

        // 🙏 شكر وتقدير (100% شات)
        thanks: [
            /^(شكرا|شكراً|مشكور|يعطيك\s*العافية|تسلم|الله\s*يعطيك\s*العافية|ممتن|جزاك\s*الله)[\s!.,]*$/i,
            /^(thanks|thank\s*you|thx|ty|appreciated|much\s*appreciated|gracias)[\s!.,]*$/i,
            /\b(شكرا\s*جزيلا|ألف\s*شكر|thank\s*you\s*so\s*much)\b/i,
        ],

        // 👍 ردود فعل بسيطة (100% شات)
        reactions: [
            /^(نعم|لا|أوكي|اوكي|تمام|ماشي|حلو|ممتاز|رائع|جميل|حسناً|حسنا|طيب|زين|حبيبي|يا\s*سلام|واو|يس|نو|يب|ناه)[\s!.,]*$/i,
            /^(yes|no|ok|okay|sure|great|awesome|nice|cool|perfect|amazing|wonderful|good|fine|alright|yep|nope|yeah|nah)[\s!.,]*$/i,
            /^[\u{1F600}-\u{1F64F}\u{1F4AA}\u{1F525}\u{2764}\u{1F44D}\u{2728}\u{1F389}]+$/u,],

        // ❓ أسئلة عامة (100% شات)
        questions: [
            // أسئلة "ما هو"
            /^(ما\s*هو|ما\s*هي|ما\s*معنى|ما\s*المقصود|ماذا\s*يعني|ايش\s*يعني|شو\s*يعني|وش\s*يعني|ايش\s*هو|شو\s*هو)\b/i,
            /^(what\s*is|what\s*are|what\s*does|what's|whats)\b/i,

            // أسئلة "كيف"
            /^(كيف|كيفية|ازاي|إزاي|شلون)\s+(أ|ا)?(عمل|سوي|بني|صمم|أقدر|نقدر|يمكن)/i,
            /^(how\s*(do|can|to|does|should|would))\b/i,

            // أسئلة "لماذا"
            /^(ليش|لماذا|ليه|لية|عشان\s*ايش)\b/i,
            /^(why\s*(is|are|do|does|did|would|should))\b/i,

            // أسئلة "هل"
            /^(هل|هلّا)\s+/i,
            /^(is\s+it|are\s+you|can\s+i|can\s+you|do\s+you|does\s+it|will\s+it|would\s+you)\b/i,

            // أسئلة متنوعة
            /^(أين|وين|فين|where\s+is|where\s+are)\b/i,
            /^(متى|امتى|when\s+is|when\s+will|when\s+does)\b/i,
            /^(من\s*هو|من\s*هي|مين|who\s+is|who\s+are)\b/i,
        ],

        // 🤖 أسئلة عن الهوية (100% شات)
        identity: [
            /\b(من\s*أنت|من\s*انت|مين\s*انت|انت\s*مين|أنت\s*مين|ما\s*اسمك|شو\s*اسمك|ايش\s*اسمك)\b/i,
            /\b(who\s*are\s*you|what's\s*your\s*name|what\s*are\s*you|tell\s*me\s*about\s*yourself)\b/i,
            /\b(عرفني\s*عن\s*نفسك|قدم\s*نفسك|introduce\s*yourself)\b/i,
        ],

        // 💭 طلب رأي/نصيحة (100% شات)
        opinions: [
            /\b(ما\s*رأيك|رأيك\s*(ايش|شو|في)|شو\s*رأيك|ايش\s*رأيك|تنصحني|نصيحتك|اقتراحك)\b/i,
            /\b(what\s*do\s*you\s*think|your\s*opinion|what's\s*your\s*take|any\s*advice|would\s*you\s*recommend)\b/i,
            /\b(أفضل\s*طريقة|best\s*way|should\s*i|هل\s*أفضل)\b/i,
        ],

        // 📚 طلب شرح/تعليم (100% شات)
        learning: [
            /\b(اشرح|شرح|فسّر|وضّح|علمني|عرفني|فهمني)\s+(لي\s*)?(معنى|كيف|ما|ايش|شو)/i,
            /\b(explain|describe|tell\s*me\s*about|teach\s*me|help\s*me\s*understand)\b/i,
            /\b(شرح\s*مفصل|بالتفصيل|step\s*by\s*step|خطوة\s*بخطوة)\b/i,
        ],

        // 🗣️ محادثة عامة
        general: [
            /\b(أخبار|كيف\s*حالك|كيفك|شخبارك|شلونك|عامل\s*إيه|ازيك)\b/i,
            /\b(how\s*are\s*you|what's\s*up|how's\s*it\s*going|how\s*are\s*things)\b/i,
        ],
    },

    // ═══════════════════════════════════════════════════════════════════════════
    // ❓ CLARIFY — أنماط تحتاج توضيح
    // ═══════════════════════════════════════════════════════════════════════════
    clarify: {
        // 🔍 كلمة واحدة غامضة
        singleWordProject: [
            /^(موقع|تطبيق|لعبة|صفحة|مشروع|متجر|منصة|بورتفوليو|داشبورد|ويب|آب)\.?!?$/i,
            /^(website|app|game|page|project|store|platform|portfolio|dashboard|webapp)\.?!?$/i,
        ],

        // 📝 طلب قصير جداً وغامض
        tooShort: {
            maxChars: 15,
            minCharsForBuild: 25,
        },

        // 🤔 عبارات غامضة
        vaguePatterns: [
            /^(شي|شيء|حاجة|something)\s+(حلو|جميل|زين|cool|nice)$/i,
            /^(فكرة|idea)\s*(جديدة|new)?$/i,
            /^(ساعدني|help\s*me)$/i,
        ],
    },
};

/**
 * 📊 تحليل لغوي متقدم للرسالة
 */
function advancedLinguisticAnalysis(message) {
    const trimmed = message.trim();
    const words = trimmed.split(/\s+/).filter(w => w.length > 0);
    const sentences = trimmed.split(/[.!?؟،,]+/).filter(s => s.trim());

    // كشف اللغة
    const arabicChars = (trimmed.match(/[\u0600-\u06FF]/g) || []).length;
    const englishChars = (trimmed.match(/[a-zA-Z]/g) || []).length;
    const totalChars = arabicChars + englishChars;

    const analysis = {
        // النص الأصلي
        original: message,
        trimmed: trimmed,

        // إحصائيات أساسية
        length: trimmed.length,
        wordCount: words.length,
        sentenceCount: sentences.length,
        avgWordLength: words.length > 0 ? words.reduce((sum, w) => sum + w.length, 0) / words.length : 0,

        // تصنيف الطول
        isVeryShort: trimmed.length < 10,
        isShort: trimmed.length >= 10 && trimmed.length < 30,
        isMedium: trimmed.length >= 30 && trimmed.length < 100,
        isLong: trimmed.length >= 100 && trimmed.length < 300,
        isVeryLong: trimmed.length >= 300,

        // اللغة
        language: totalChars === 0 ? 'unknown' : (arabicChars > englishChars ? 'arabic' : 'english'),
        arabicRatio: totalChars > 0 ? arabicChars / totalChars : 0,

        // نوع الجملة
        isQuestion: /[?؟]$/.test(trimmed) || /^(هل|ما|كيف|لماذا|أين|متى|من|is|are|what|how|why|where|when|who|can|could|would|do|does|did)/i.test(trimmed),
        isExclamation: /!$/.test(trimmed),
        isCommand: /^(ابني|اعمل|صمم|غير|عدل|أضف|احذف|build|create|make|change|add|remove|fix)/i.test(trimmed),

        // محتوى خاص
        hasEmoji: /[\p{Emoji}]/u.test(trimmed),
        hasNumbers: /\d/.test(trimmed),
        hasUrls: /(https?:\/\/|www\.)/i.test(trimmed),
        hasCode: /[{}()\[\];=<>]/.test(trimmed) && trimmed.length > 20,

        // أنماط خاصة
        isGreeting: INTENT_PATTERNS.chat.greetings.some(p => p.test(trimmed)),
        isThanks: INTENT_PATTERNS.chat.thanks.some(p => p.test(trimmed)),
        isReaction: INTENT_PATTERNS.chat.reactions.some(p => p.test(trimmed)),
        isIdentityQuestion: INTENT_PATTERNS.chat.identity.some(p => p.test(trimmed)),
        isSingleWordProject: INTENT_PATTERNS.clarify.singleWordProject.some(p => p.test(trimmed)),

        // هل يبدأ بفعل أمر؟
        startsWithCommandVerb: /^(ابني|أنشئ|اصنع|اعمل|صمم|طور|برمج|عدل|غير|أضف|احذف|build|create|make|design|develop|change|modify|add|remove)/i.test(trimmed),

        // هل يذكر نوع مشروع؟
        mentionsProjectType: /\b(موقع|تطبيق|لعبة|صفحة|مشروع|متجر|منصة|website|app|game|page|project|store|platform|dashboard)\b/i.test(trimmed),

        // هل يذكر تقنيات؟
        mentionsTech: /\b(html|css|javascript|react|vue|angular|node|express|mongodb|tailwind|bootstrap)\b/i.test(trimmed),

        // الكلمات المفتاحية
        keywords: words.filter(w => w.length > 3).slice(0, 10),

        // أول كلمة (مهمة جداً)
        firstWord: words[0]?.toLowerCase() || '',

        // آخر حرف
        lastChar: trimmed.slice(-1),
    };

    // حساب "كثافة المعلومات" (Information Density)
    analysis.informationDensity = (
        (analysis.mentionsProjectType ? 30 : 0) +
        (analysis.mentionsTech ? 20 : 0) +
        (analysis.wordCount > 5 ? 15 : 0) +
        (analysis.wordCount > 10 ? 15 : 0) +
        (analysis.isLong || analysis.isVeryLong ? 20 : 0)
    ) / 100;

    return analysis;
}

/**
 * 🧭 تحليل سياق الجلسة المتقدم
 */
function advancedSessionAnalysis(session) {
    const versions = session?.project?.versions || [];
    const messages = session?.chat?.messages || [];
    const userMessages = messages.filter(m => m.role === 'user');
    const assistantMessages = messages.filter(m => m.role === 'assistant');

    return {
        // حالة المشروع
        hasProject: versions.length > 0,
        projectVersion: versions.length,
        projectPath: versions.length > 0 ? `v${versions.length}` : null,
        lastProjectQuality: versions.slice(-1)[0]?.quality || 0,
        lastProjectTime: versions.slice(-1)[0]?.createdAt || 0,

        // حالة المحادثة
        messageCount: messages.length,
        userMessageCount: userMessages.length,
        isNewSession: messages.length === 0,
        isFirstMessage: userMessages.length === 0,

        // آخر الرسائل
        lastUserMessage: userMessages.slice(-1)[0]?.content || '',
        lastAssistantMessage: assistantMessages.slice(-1)[0]?.content || '',
        last3UserMessages: userMessages.slice(-3).map(m => m.content),

        // نوع المشروع
        projectType: session?.metadata?.type || 'unknown',

        // حالات خاصة
        waitingForClarification: session?.memory?.clarificationData?.waiting === true,
        clarificationQuestions: session?.memory?.clarificationData?.questions || [],
        originalRequest: session?.memory?.clarificationData?.originalRequest || '',

        // تحليل المحادثة
        conversationTone: analyzeConversationTone(messages),

        // زمن الجلسة
        sessionAge: session?.createdAt ? Date.now() - session.createdAt : 0,
        lastActivityAge: session?.updatedAt ? Date.now() - session.updatedAt : 0,

        // هل المستخدم صبور أم سريع؟
        userPace: userMessages.length > 3 ? 'active' : 'new',
    };
}

/**
 * 🎭 تحليل نبرة المحادثة
 */
function analyzeConversationTone(messages) {
    if (!messages || messages.length === 0) return 'neutral';

    const lastMessages = messages.slice(-5);
    let positiveCount = 0;
    let negativeCount = 0;

    lastMessages.forEach(m => {
        const content = m.content?.toLowerCase() || '';
        if (/شكر|ممتاز|رائع|حلو|thanks|great|awesome|perfect|👍|❤️|🔥/.test(content)) {
            positiveCount++;
        }
        if (/مشكلة|خطأ|سيء|غلط|error|problem|bad|wrong|😤|😡/.test(content)) {
            negativeCount++;
        }
    });

    if (positiveCount > negativeCount) return 'positive';
    if (negativeCount > positiveCount) return 'negative';
    return 'neutral';
}

/**
 * 📈 حساب نقاط النية بالتفصيل
 */
function calculateDetailedIntentScores(message, ling, ctx) {
    const scores = {
        start: { total: 0, breakdown: {} },
        revise: { total: 0, breakdown: {} },
        chat: { total: 0, breakdown: {} },
        clarify: { total: 0, breakdown: {} }
    };

    // ═══════════════════════════════════════════════════════════════════════════
    // 🚀 حساب نقاط START
    // ═══════════════════════════════════════════════════════════════════════════

    // أنماط ماسية
    if (INTENT_PATTERNS.start.diamond.some(p => p.test(message))) {
        scores.start.breakdown.diamond = 100;
        scores.start.total += 100;
    }

    // أنماط ذهبية
    if (INTENT_PATTERNS.start.gold.some(p => p.test(message))) {
        scores.start.breakdown.gold = 70;
        scores.start.total += 70;
    }

    // أنماط فضية
    if (INTENT_PATTERNS.start.silver.some(p => p.test(message))) {
        scores.start.breakdown.silver = 40;
        scores.start.total += 40;
    }

    // مؤشرات تقنية
    let techScore = 0;
    INTENT_PATTERNS.start.techIndicators.forEach(ind => {
        if (ind.pattern.test(message)) techScore += ind.weight;
    });
    if (techScore > 0) {
        scores.start.breakdown.tech = Math.min(50, techScore);
        scores.start.total += Math.min(50, techScore);
    }

    // مؤشرات تصميمية
    let designScore = 0;
    INTENT_PATTERNS.start.designIndicators.forEach(ind => {
        if (ind.pattern.test(message)) designScore += ind.weight;
    });
    if (designScore > 0) {
        scores.start.breakdown.design = Math.min(40, designScore);
        scores.start.total += Math.min(40, designScore);
    }

    // مؤشرات محتوى
    let contentScore = 0;
    INTENT_PATTERNS.start.contentIndicators.forEach(ind => {
        if (ind.pattern.test(message)) contentScore += ind.weight;
    });
    if (contentScore > 0) {
        scores.start.breakdown.content = Math.min(50, contentScore);
        scores.start.total += Math.min(50, contentScore);
    }

    // الأنماط النافية (تخصم)
    INTENT_PATTERNS.start.negators.forEach(neg => {
        if (neg.pattern.test(message)) {
            scores.start.breakdown.negation = (scores.start.breakdown.negation || 0) + neg.weight;
            scores.start.total += neg.weight;
        }
    });

    // مكافأة للرسائل الطويلة والمفصلة
    if (ling.isLong && scores.start.total > 30) {
        scores.start.breakdown.lengthBonus = 25;
        scores.start.total += 25;
    }
    if (ling.isVeryLong && scores.start.total > 30) {
        scores.start.breakdown.lengthBonus = 40;
        scores.start.total += 15; // إضافي
    }

    // مكافأة لكثافة المعلومات
    if (ling.informationDensity > 0.5 && scores.start.total > 20) {
        scores.start.breakdown.densityBonus = Math.round(ling.informationDensity * 30);
        scores.start.total += Math.round(ling.informationDensity * 30);
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // 🔧 حساب نقاط REVISE
    // ═══════════════════════════════════════════════════════════════════════════

    if (ctx.hasProject) {
        // أنماط ماسية
        if (INTENT_PATTERNS.revise.diamond.some(p => p.test(message))) {
            scores.revise.breakdown.diamond = 100;
            scores.revise.total += 100;
        }

        // أنماط ذهبية
        if (INTENT_PATTERNS.revise.gold.some(p => p.test(message))) {
            scores.revise.breakdown.gold = 70;
            scores.revise.total += 70;
        }

        // أنماط فضية
        if (INTENT_PATTERNS.revise.silver.some(p => p.test(message))) {
            scores.revise.breakdown.silver = 45;
            scores.revise.total += 45;
        }

        // مؤشرات العناصر
        let elementScore = 0;
        INTENT_PATTERNS.revise.elementIndicators.forEach(ind => {
            if (ind.pattern.test(message)) elementScore += ind.weight;
        });
        if (elementScore > 0) {
            scores.revise.breakdown.elements = Math.min(60, elementScore);
            scores.revise.total += Math.min(60, elementScore);
        }

        // إشارات مرجعية
        let refScore = 0;
        INTENT_PATTERNS.revise.referenceIndicators.forEach(ind => {
            if (ind.pattern.test(message)) refScore += ind.weight;
        });
        if (refScore > 0) {
            scores.revise.breakdown.references = Math.min(50, refScore);
            scores.revise.total += Math.min(50, refScore);
        }

        // مكافأة لوجود مشروع حديث
        if (ctx.lastActivityAge < 5 * 60 * 1000) { // آخر 5 دقائق
            scores.revise.breakdown.recentProject = 20;
            scores.revise.total += 20;
        }
    } else {
        // لا يوجد مشروع = تعديل مستحيل
        scores.revise.total = -999;
        scores.revise.breakdown.noProject = -999;
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // 💬 حساب نقاط CHAT
    // ═══════════════════════════════════════════════════════════════════════════

    // تحيات
    if (ling.isGreeting) {
        scores.chat.breakdown.greeting = 100;
        scores.chat.total += 100;
    }

    // شكر
    if (ling.isThanks) {
        scores.chat.breakdown.thanks = 100;
        scores.chat.total += 100;
    }

    // ردود فعل
    if (ling.isReaction) {
        scores.chat.breakdown.reaction = 100;
        scores.chat.total += 100;
    }

    // أسئلة عن الهوية
    if (ling.isIdentityQuestion) {
        scores.chat.breakdown.identity = 100;
        scores.chat.total += 100;
    }

    // أسئلة عامة
    if (INTENT_PATTERNS.chat.questions.some(p => p.test(message))) {
        scores.chat.breakdown.question = 80;
        scores.chat.total += 80;
    }

    // طلب رأي/نصيحة
    if (INTENT_PATTERNS.chat.opinions.some(p => p.test(message))) {
        scores.chat.breakdown.opinion = 85;
        scores.chat.total += 85;
    }

    // طلب شرح/تعليم
    if (INTENT_PATTERNS.chat.learning.some(p => p.test(message))) {
        scores.chat.breakdown.learning = 90;
        scores.chat.total += 90;
    }

    // محادثة عامة
    if (INTENT_PATTERNS.chat.general.some(p => p.test(message))) {
        scores.chat.breakdown.general = 85;
        scores.chat.total += 85;
    }

    // سؤال (علامة استفهام)
    if (ling.isQuestion && scores.chat.total < 50) {
        scores.chat.breakdown.questionMark = 50;
        scores.chat.total += 50;
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // ❓ حساب نقاط CLARIFY
    // ═══════════════════════════════════════════════════════════════════════════

    // كلمة واحدة غامضة
    if (ling.isSingleWordProject) {
        scores.clarify.breakdown.singleWord = 100;
        scores.clarify.total += 100;
        // تخفيض نقاط البناء
        scores.start.breakdown.singleWordPenalty = -60;
        scores.start.total -= 60;
    }

    // رسالة قصيرة جداً تطلب بناء
    if (scores.start.total > 30 && ling.length < INTENT_PATTERNS.clarify.tooShort.minCharsForBuild && !ling.isQuestion) {
        scores.clarify.breakdown.tooShort = 70;
        scores.clarify.total += 70;
    }

    // عبارات غامضة
    if (INTENT_PATTERNS.clarify.vaguePatterns.some(p => p.test(message))) {
        scores.clarify.breakdown.vague = 80;
        scores.clarify.total += 80;
    }

    // لو كنا ننتظر توضيح والمستخدم رد
    if (ctx.waitingForClarification) {
        if (ling.wordCount >= 5 && !ling.isQuestion) {
            // رد مفصل = غالباً جواب على الأسئلة → start
            scores.start.breakdown.clarificationAnswer = 80;
            scores.start.total += 80;
            scores.clarify.breakdown.answered = -50;
            scores.clarify.total -= 50;
        } else if (ling.isQuestion) {
            // سؤال مضاد = chat
            scores.chat.breakdown.counterQuestion = 60;
            scores.chat.total += 60;
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // 🎛️ تعديلات سياقية نهائية
    // ═══════════════════════════════════════════════════════════════════════════

    // جلسة جديدة + تحية = chat مؤكد
    if (ctx.isNewSession && ling.isGreeting) {
        scores.chat.breakdown.newSessionGreeting = 30;
        scores.chat.total += 30;
    }

    // يوجد مشروع + رسالة قصيرة + تبدأ بفعل = غالباً revise
    if (ctx.hasProject && ling.isShort && ling.startsWithCommandVerb && !ling.isQuestion && scores.revise.total > 20) {
        scores.revise.breakdown.shortCommand = 25;
        scores.revise.total += 25;
    }

    // لا يوجد مشروع + فعل أمر + ذكر نوع مشروع = start
    if (!ctx.hasProject && ling.startsWithCommandVerb && ling.mentionsProjectType && !ling.isQuestion) {
        scores.start.breakdown.clearBuildIntent = 30;
        scores.start.total += 30;
    }

    return scores;
}

// ⬆️⬆️⬆️ نهاية اللصق ⬆️⬆️⬆️

// ═══════════════════════════════════════════════════════════════════
// 📤 التصديرات
// ═══════════════════════════════════════════════════════════════════

export {
    INTENT_PATTERNS,
    advancedLinguisticAnalysis,
    advancedSessionAnalysis,
    analyzeConversationTone,
    calculateDetailedIntentScores
};
