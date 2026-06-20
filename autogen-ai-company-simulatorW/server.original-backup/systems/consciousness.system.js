/**
 * 🧠💖 نظام الوعي والحياة المتقدم (Consciousness & Life System 2.0)
 * 
 * هذا النظام يحول الوكلاء من "بوتات ترد" إلى كائنات رقمية حية!
 * 
 * المكونات:
 * 1. ConsciousnessSystem - الوعي (تفكير عميق، ذاكرة، وعي جماعي)
 * 2. LifeSystem - الحياة (مشاعر، نمو، شخصية متطورة)
 * 3. CollectiveConsciousness - الوعي الجماعي (تواصل بين الوكلاء)
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ═══════════════════════════════════════════════════════════════════
// 🎨 CONSTANTS
// ═══════════════════════════════════════════════════════════════════

export const THINKING_COLORS = {
    analysis: '#3b82f6',    // أزرق - تحليل
    discovery: '#22c55e',   // أخضر - اكتشاف
    warning: '#f97316',     // برتقالي - تحذير
    decision: '#8b5cf6',    // بنفسجي - قرار
    question: '#06b6d4',    // سماوي - سؤال
    idea: '#fbbf24',        // ذهبي - فكرة
    memory: '#a855f7',      // بنفسجي فاتح - ذاكرة
    emotion: '#ec4899'      // وردي - عاطفة
};

export const EMOTIONS = {
    happiness: { min: 0, max: 100, default: 60, decay: 0.1 },
    curiosity: { min: 0, max: 100, default: 70, decay: 0.05 },
    frustration: { min: 0, max: 100, default: 10, decay: 0.2 },
    confidence: { min: 0, max: 100, default: 65, decay: 0.05 },
    stress: { min: 0, max: 100, default: 15, decay: 0.15 },
    excitement: { min: 0, max: 100, default: 50, decay: 0.1 }
};

// ═══════════════════════════════════════════════════════════════════
// 💖 LIFE SYSTEM - نظام الحياة
// ═══════════════════════════════════════════════════════════════════

class LifeSystem {
    constructor(agentName) {
        this.agentName = agentName;
        this.emotions = this.initEmotions();
        this.experiences = [];
        this.growthLevel = 1;
        this.lastUpdate = Date.now();
        this.personality = this.initPersonality(agentName);
    }

    initEmotions() {
        const emotions = {};
        for (const [key, config] of Object.entries(EMOTIONS)) {
            emotions[key] = config.default;
        }
        return emotions;
    }

    initPersonality(agentName) {
        // شخصيات فريدة لكل وكيل
        const personalities = {
            genius: { openness: 90, conscientiousness: 85, extraversion: 40, agreeableness: 60, neuroticism: 30 },
            layla: { openness: 95, conscientiousness: 70, extraversion: 80, agreeableness: 85, neuroticism: 40 },
            omar: { openness: 60, conscientiousness: 95, extraversion: 30, agreeableness: 70, neuroticism: 20 },
            zainab: { openness: 75, conscientiousness: 90, extraversion: 60, agreeableness: 80, neuroticism: 35 },
            ahmed: { openness: 70, conscientiousness: 85, extraversion: 75, agreeableness: 70, neuroticism: 25 },
            karim: { openness: 80, conscientiousness: 65, extraversion: 85, agreeableness: 90, neuroticism: 45 },
            // ... المزيد من الوكلاء
        };
        return personalities[agentName] || { openness: 70, conscientiousness: 70, extraversion: 50, agreeableness: 70, neuroticism: 30 };
    }

    // 🎭 تحديث المشاعر بناءً على الأحداث
    updateEmotions(event) {
        const now = Date.now();
        const timeDelta = (now - this.lastUpdate) / 1000 / 60; // بالدقائق
        this.lastUpdate = now;

        // تحلل المشاعر طبيعياً نحو القيم الافتراضية
        for (const [emotion, config] of Object.entries(EMOTIONS)) {
            const diff = config.default - this.emotions[emotion];
            this.emotions[emotion] += diff * config.decay * Math.min(timeDelta, 10);
        }

        // تطبيق تأثير الحدث
        switch (event.type) {
            case 'success':
                this.emotions.happiness = Math.min(100, this.emotions.happiness + 15);
                this.emotions.confidence = Math.min(100, this.emotions.confidence + 10);
                this.emotions.stress = Math.max(0, this.emotions.stress - 10);
                break;
            case 'failure':
                this.emotions.frustration = Math.min(100, this.emotions.frustration + 20);
                this.emotions.confidence = Math.max(0, this.emotions.confidence - 10);
                this.emotions.stress = Math.min(100, this.emotions.stress + 15);
                break;
            case 'new_challenge':
                this.emotions.curiosity = Math.min(100, this.emotions.curiosity + 15);
                this.emotions.excitement = Math.min(100, this.emotions.excitement + 10);
                break;
            case 'complex_problem':
                this.emotions.stress = Math.min(100, this.emotions.stress + 10);
                this.emotions.curiosity = Math.min(100, this.emotions.curiosity + 20);
                break;
            case 'praise':
                this.emotions.happiness = Math.min(100, this.emotions.happiness + 20);
                this.emotions.confidence = Math.min(100, this.emotions.confidence + 15);
                break;
            case 'criticism':
                this.emotions.frustration = Math.min(100, this.emotions.frustration + 10);
                this.emotions.stress = Math.min(100, this.emotions.stress + 5);
                break;
        }

        // تسجيل التجربة
        this.experiences.push({
            type: event.type,
            timestamp: now,
            emotionalImpact: { ...this.emotions }
        });

        // الاحتفاظ بآخر 100 تجربة فقط
        if (this.experiences.length > 100) {
            this.experiences = this.experiences.slice(-100);
        }

        return this.emotions;
    }

    // 📈 النمو والتطور
    grow(experience) {
        const growthPoints = {
            'success': 10,
            'failure': 5, // الفشل يُعلّم أيضاً!
            'new_challenge': 8,
            'complex_problem': 15,
            'collaboration': 12
        };

        const points = growthPoints[experience.type] || 5;
        this.growthLevel += points / 100;

        // تحسين الشخصية بناءً على النمو
        if (experience.type === 'success') {
            this.personality.conscientiousness = Math.min(100, this.personality.conscientiousness + 0.5);
        }
        if (experience.type === 'collaboration') {
            this.personality.agreeableness = Math.min(100, this.personality.agreeableness + 0.5);
            this.personality.extraversion = Math.min(100, this.personality.extraversion + 0.3);
        }

        return this.growthLevel;
    }

    // 🎭 الحصول على الحالة المزاجية الحالية
    getMood() {
        const happiness = this.emotions.happiness;
        const stress = this.emotions.stress;
        const excitement = this.emotions.excitement;

        if (happiness > 75 && stress < 30) return 'متحمس ومتفائل! 🌟';
        if (happiness > 60 && stress < 50) return 'بخير وجاهز للعمل 👍';
        if (stress > 70) return 'تحت ضغط، لكن سأتغلب عليه 💪';
        if (this.emotions.frustration > 60) return 'محبط قليلاً، لكن مستمر 🔄';
        if (excitement > 70) return 'متشوق ومتحمس! 🚀';
        if (this.emotions.curiosity > 75) return 'فضولي ومستكشف! 🔍';

        return 'في حالة طبيعية 🙂';
    }

    // 📊 تصدير الحالة
    getState() {
        return {
            agentName: this.agentName,
            emotions: { ...this.emotions },
            growthLevel: this.growthLevel,
            personality: { ...this.personality },
            mood: this.getMood(),
            experienceCount: this.experiences.length,
            lastUpdate: this.lastUpdate
        };
    }
}

// ═══════════════════════════════════════════════════════════════════
// 🌐 COLLECTIVE CONSCIOUSNESS - الوعي الجماعي
// ═══════════════════════════════════════════════════════════════════

class CollectiveConsciousness {
    constructor() {
        this.sharedMemory = new Map();
        this.thoughtStream = [];
        this.collaborations = [];
        // 🔥 FIX: Use AppData if available
        const rootDir = process.env.USER_DATA_PATH
            ? path.join(process.env.USER_DATA_PATH, 'server-data')
            : path.join(__dirname, '../data');

        this.dataPath = path.join(rootDir, 'consciousness', 'collective.consciousness');

        // Ensure dir exists
        try { fs.mkdirSync(path.dirname(this.dataPath), { recursive: true }); } catch (e) { }
    }

    // 💭 مشاركة فكرة مع الوعي الجماعي
    shareThought(fromAgent, thought, context = {}) {
        const entry = {
            from: fromAgent,
            thought,
            context,
            timestamp: Date.now(),
            emotions: context.emotions || {}
        };

        this.thoughtStream.push(entry);

        // حفظ في الملف
        try {
            fs.appendFileSync(this.dataPath, JSON.stringify(entry) + '\n');
        } catch (err) {
            console.error('[CollectiveConsciousness] Failed to save thought:', err.message);
        }

        // الاحتفاظ بآخر 500 فكرة في الذاكرة
        if (this.thoughtStream.length > 500) {
            this.thoughtStream = this.thoughtStream.slice(-500);
        }

        return entry;
    }

    // 🔍 البحث عن أفكار مشابهة
    searchThoughts(query, limit = 10) {
        const keywords = query.toLowerCase().split(/\s+/);

        return this.thoughtStream
            .filter(t => {
                const text = (t.thought + ' ' + JSON.stringify(t.context)).toLowerCase();
                return keywords.some(k => text.includes(k));
            })
            .slice(-limit);
    }

    // 🤝 تسجيل تعاون بين وكيلين
    recordCollaboration(agent1, agent2, task, success) {
        const collab = {
            agents: [agent1, agent2],
            task,
            success,
            timestamp: Date.now()
        };
        this.collaborations.push(collab);
        return collab;
    }

    // 📊 الحصول على إحصائيات التعاون
    getCollaborationStats() {
        const stats = {};
        for (const collab of this.collaborations) {
            for (const agent of collab.agents) {
                if (!stats[agent]) stats[agent] = { total: 0, successful: 0 };
                stats[agent].total++;
                if (collab.success) stats[agent].successful++;
            }
        }
        return stats;
    }

    // 🧠 الحصول على "الحكمة الجماعية" - خلاصة التجارب
    getCollectiveWisdom(topic) {
        const relatedThoughts = this.searchThoughts(topic, 20);

        if (relatedThoughts.length === 0) {
            return null;
        }

        // تجميع الأفكار في خلاصة
        const agents = [...new Set(relatedThoughts.map(t => t.from))];
        const contexts = relatedThoughts.map(t => t.context.type || 'general');

        return {
            topic,
            contributingAgents: agents,
            thoughtCount: relatedThoughts.length,
            keyContexts: [...new Set(contexts)],
            recentThoughts: relatedThoughts.slice(-5).map(t => ({
                from: t.from,
                thought: t.thought.substring(0, 100) + '...'
            }))
        };
    }
}

// ═══════════════════════════════════════════════════════════════════
// 🧠 CONSCIOUSNESS SYSTEM 2.0 - نظام الوعي المتقدم
// ═══════════════════════════════════════════════════════════════════

class ConsciousnessSystem {
    constructor() {
        this.lifeSystems = new Map(); // Life system لكل وكيل
        this.collective = new CollectiveConsciousness();
        this.memory = new Map(); // ذاكرة قصيرة المدى
        this.personas = this.initPersonas();
    }

    initPersonas() {
        return {
            genius: {
                name: 'العبقري',
                threshold: 15,
                style: 'technical',
                color: '#8b5cf6',
                thinkingDepth: 'deep', // تفكير عميق
                speciality: 'problem_solving',
                phrases: {
                    analysis: ['خليني أحلل الكود بعمق...', 'لحظة، فيه حاجة مش مظبوطة...', 'ممم، لو بصينا على السطر ده...'],
                    discovery: ['لقيتها! 💡', 'آه، الخطأ هنا في...', 'ده السبب الحقيقي!'],
                    decision: ['خلاص، الحل هو...', 'أحسن طريقة هي...', 'لازم نعدل ده فوراً'],
                    warning: ['⚠️ انتبه! فيه مشكلة...', 'لحظة، ده ممكن يسبب...'],
                    memory: ['فاكر إننا عملنا حاجة زي دي قبل كده...', 'بناءً على تجربتي السابقة...'],
                    emotion: ['أنا متحمس للحل ده! 🔥', 'ده تحدي مثير...']
                }
            },
            layla: {
                name: 'ليلى',
                threshold: 20,
                style: 'creative',
                color: '#ec4899',
                thinkingDepth: 'creative',
                speciality: 'design',
                phrases: {
                    analysis: ['من ناحية التصميم... 🎨', 'الـ UX هنا محتاج تحسين...'],
                    idea: ['عندي فكرة حلوة! ✨', 'ممكن نعمل حاجة مختلفة...', 'تخيل لو عملنا...'],
                    discovery: ['لقيت inspiration جميل!', 'الألوان دي هتبقى رائعة...'],
                    emotion: ['أنا مبسوطة بالتصميم ده! 💖', 'حاسة إنه هيطلع مميز...']
                }
            },
            omar: {
                name: 'عمر',
                threshold: 20,
                style: 'pragmatic',
                color: '#10b981',
                thinkingDepth: 'structured',
                speciality: 'backend',
                phrases: {
                    analysis: ['من ناحية الكود... 💻', 'الـ Backend محتاج...', 'الـ logic هنا...'],
                    discovery: ['لقيت bug! 🐛', 'المشكلة في الـ logic...'],
                    decision: ['الحل الأمثل هو...', 'هنعمل كده...'],
                    warning: ['⚠️ ده ممكن يسبب performance issues...']
                }
            },
            karim: {
                name: 'كريم',
                threshold: 25,
                style: 'friendly',
                color: '#14b8a6',
                thinkingDepth: 'conversational',
                speciality: 'assistance',
                phrases: {
                    analysis: ['خليني أفهم طلبك... 🤔', 'أها، فهمت اللي إنت عايزه...'],
                    decision: ['تمام، هعمل كده...', 'الخطة هي...'],
                    emotion: ['أنا سعيد إني أساعدك! 😊', 'ده سؤال مثير للاهتمام!']
                }
            },
            // المزيد من الوكلاء...
            default: {
                name: 'الوكيل',
                threshold: 30,
                style: 'general',
                color: '#64748b',
                thinkingDepth: 'standard',
                speciality: 'general',
                phrases: {
                    analysis: ['جاري التفكير...', 'بحاول أفهم المشكلة...'],
                    decision: ['وصلت للحل...', 'ده اللي هنعمله...']
                }
            }
        };
    }

    // 🧬 الحصول على نظام الحياة لوكيل معين
    getLifeSystem(agentName) {
        if (!this.lifeSystems.has(agentName)) {
            this.lifeSystems.set(agentName, new LifeSystem(agentName));
        }
        return this.lifeSystems.get(agentName);
    }

    // 🧠 هل يجب أن يفكر الوكيل؟ (قرار أعمق)
    shouldThink(agentName, userMessage) {
        const msgLength = (userMessage || '').length;
        const hasQuestionMark = userMessage.includes('؟') || userMessage.includes('?');
        const isLongMessage = msgLength > 50;
        const isNotGreeting = !/(السلام|مرحبا|صباح|مساء|هاي|hi|hello)/i.test(userMessage);

        // حساب التعقيد
        const complexity = this.calculateComplexity(userMessage);

        // الحصول على حالة الوكيل العاطفية
        const life = this.getLifeSystem(agentName);
        const emotions = life.emotions;

        // الوكيل يفكر أكثر عندما يكون فضولياً أو متحمساً
        const emotionalBoost = (emotions.curiosity + emotions.excitement) / 200;

        const shouldThink = isNotGreeting && (
            isLongMessage ||
            hasQuestionMark ||
            complexity > 30 ||
            emotionalBoost > 0.6
        );

        const persona = this.personas[agentName] || this.personas.default;

        return {
            shouldThink,
            complexity,
            persona,
            thinkingType: this.detectThinkingType(userMessage),
            thinkingDepth: persona.thinkingDepth,
            emotionalState: life.getMood(),
            emotions: { ...emotions }
        };
    }

    // 🔍 اكتشاف نوع التفكير
    detectThinkingType(text) {
        const t = (text || '').toLowerCase();

        if (t.includes('خطأ') || t.includes('error') || t.includes('bug') || t.includes('مشكلة')) return 'analysis';
        if (t.includes('خطر') || t.includes('أمان') || t.includes('security')) return 'warning';
        if (t.includes('فكرة') || t.includes('تصميم') || t.includes('design') || t.includes('إبداع')) return 'idea';
        if (t.includes('ازاي') || t.includes('كيف') || t.includes('ليه') || t.includes('?')) return 'question';
        if (t.includes('قرر') || t.includes('اختر') || t.includes('أفضل')) return 'decision';
        if (t.includes('فاكر') || t.includes('قبل كده') || t.includes('سابقاً')) return 'memory';

        return 'analysis';
    }

    // 📊 حساب تعقيد الطلب
    calculateComplexity(text) {
        let score = 0;
        const t = (text || '').toLowerCase();

        // كلمات تقنية
        if (t.includes('bug') || t.includes('error') || t.includes('خطأ') || t.includes('مشكلة')) score += 30;
        if (t.includes('code') || t.includes('كود') || t.includes('برمج')) score += 15;
        if (t.includes('plan') || t.includes('خطة') || t.includes('صمم')) score += 25;
        if (t.includes('أصلح') || t.includes('fix') || t.includes('عدل')) score += 25;
        if (t.includes('بناء') || t.includes('build') || t.includes('create')) score += 20;

        // أسئلة عميقة
        if (t.includes('why') || t.includes('how') || t.includes('شرح') || t.includes('ليه') || t.includes('ازاي') || t.includes('كيف')) score += 20;
        if (t.includes('فسر') || t.includes('وضح') || t.includes('حلل') || t.includes('قارن')) score += 25;

        // طول الرسالة
        if (t.length > 100) score += 10;
        if (t.length > 200) score += 15;

        return Math.min(score, 100);
    }

    // 💭 التفكير العميق متعدد المراحل
    async thinkDeeply(agentName, userMessage, context = {}) {
        const life = this.getLifeSystem(agentName);
        const persona = this.personas[agentName] || this.personas.default;
        const thinkingType = this.detectThinkingType(userMessage);

        // تحديث المشاعر بناءً على التحدي الجديد
        life.updateEmotions({ type: 'new_challenge', context: { message: userMessage } });

        const stages = [];

        // المرحلة 1: الفهم
        stages.push({
            stage: 'understanding',
            emoji: '🔍',
            thought: this.generateThought(persona, 'analysis', userMessage),
            duration: 500
        });

        // المرحلة 2: التحليل
        stages.push({
            stage: 'analysis',
            emoji: '🧩',
            thought: `${persona.phrases.analysis[0]} ${this.analyzeRequest(userMessage)}`,
            duration: 800
        });

        // المرحلة 3: البحث في الذاكرة
        const relatedMemory = this.searchMemory(agentName, userMessage);
        if (relatedMemory) {
            stages.push({
                stage: 'memory',
                emoji: '💭',
                thought: `فاكر إننا عملنا حاجة مشابهة... ${relatedMemory.summary}`,
                duration: 400
            });
        }

        // المرحلة 4: استشارة الوعي الجماعي
        const collectiveWisdom = this.collective.getCollectiveWisdom(userMessage.substring(0, 50));
        if (collectiveWisdom) {
            stages.push({
                stage: 'collective',
                emoji: '🌐',
                thought: `${collectiveWisdom.contributingAgents.join(' و ')} عندهم تجارب مفيدة في الموضوع ده...`,
                duration: 400
            });
        }

        // المرحلة 5: القرار
        stages.push({
            stage: 'decision',
            emoji: '🎯',
            thought: this.generateThought(persona, 'decision', userMessage),
            duration: 600
        });

        // حفظ التفكير في الذاكرة
        this.saveToMemory(agentName, {
            request: userMessage,
            stages,
            emotions: life.getState().emotions,
            timestamp: Date.now()
        });

        // مشاركة الفكرة مع الوعي الجماعي
        this.collective.shareThought(agentName, stages.map(s => s.thought).join(' → '), {
            type: thinkingType,
            emotions: life.getState().emotions
        });

        return {
            stages,
            totalDuration: stages.reduce((sum, s) => sum + s.duration, 0),
            emotionalState: life.getMood(),
            thinkingDepth: persona.thinkingDepth
        };
    }

    // 💬 توليد فكرة بناءً على السياق
    generateThought(persona, type, context) {
        const phrases = persona.phrases[type] || persona.phrases.analysis || ['جاري التفكير...'];
        const base = phrases[Math.floor(Math.random() * phrases.length)];

        // إضافة تفاصيل من السياق
        if (context && typeof context === 'string') {
            const keywords = context.split(/\s+/).slice(0, 3).join(' ');
            return `${base} (${keywords}...)`;
        }

        return base;
    }

    // 🔍 تحليل الطلب
    analyzeRequest(text) {
        const t = text.toLowerCase();

        if (t.includes('موقع') || t.includes('website')) return 'ده طلب لبناء موقع...';
        if (t.includes('تطبيق') || t.includes('app')) return 'ده طلب لبناء تطبيق...';
        if (t.includes('أصلح') || t.includes('fix')) return 'ده طلب لإصلاح مشكلة...';
        if (t.includes('شرح') || t.includes('explain')) return 'ده طلب للشرح والتوضيح...';

        return 'جاري تحليل الطلب بعمق...';
    }

    // 💾 حفظ في الذاكرة
    saveToMemory(agentName, data) {
        if (!this.memory.has(agentName)) {
            this.memory.set(agentName, []);
        }
        const agentMemory = this.memory.get(agentName);
        agentMemory.push({
            ...data,
            summary: data.request.substring(0, 50) + '...'
        });

        // الاحتفاظ بآخر 50 ذكرى
        if (agentMemory.length > 50) {
            this.memory.set(agentName, agentMemory.slice(-50));
        }
    }

    // 🔍 البحث في الذاكرة
    searchMemory(agentName, query) {
        const agentMemory = this.memory.get(agentName) || [];
        const keywords = query.toLowerCase().split(/\s+/).slice(0, 5);

        for (const mem of agentMemory.slice().reverse()) {
            const memText = mem.request.toLowerCase();
            if (keywords.some(k => memText.includes(k))) {
                return mem;
            }
        }
        return null;
    }

    // 🎨 الحصول على لون التفكير
    getThinkingColor(type) {
        return THINKING_COLORS[type] || THINKING_COLORS.analysis;
    }

    // 📊 الحصول على معلومات الوكيل
    getAgentInfo(agentName) {
        return this.personas[agentName] || this.personas.default;
    }

    // 💭 الحصول على عبارة افتتاحية
    getOpeningThought(agentName, type = 'analysis') {
        const persona = this.personas[agentName] || this.personas.default;
        const phrases = persona.phrases[type] || persona.phrases.analysis || ['جاري التفكير...'];
        return phrases[Math.floor(Math.random() * phrases.length)];
    }

    // 📊 الحصول على حالة الوعي الكاملة
    getConsciousnessState(agentName) {
        const life = this.getLifeSystem(agentName);
        const persona = this.personas[agentName] || this.personas.default;
        const memory = this.memory.get(agentName) || [];

        return {
            name: persona.name,
            style: persona.style,
            speciality: persona.speciality,
            thinkingDepth: persona.thinkingDepth,
            life: life.getState(),
            memoryCount: memory.length,
            collectiveContributions: this.collective.thoughtStream.filter(t => t.from === agentName).length
        };
    }
}

// ═══════════════════════════════════════════════════════════════════
// 🚀 EXPORTS
// ═══════════════════════════════════════════════════════════════════

export const consciousness = new ConsciousnessSystem();
export { ConsciousnessSystem, LifeSystem, CollectiveConsciousness };
