// server/services/copilotService.js
// ═══════════════════════════════════════════════════════════════════
// 🤖 COPILOT SERVICE v2.0 - Orchestrator of Intelligence
// ═══════════════════════════════════════════════════════════════════

import { agentRegistry } from '../agents/AgentRegistry.js';
import { chatWithModel } from '../core/llm.js';
import { log } from '../utils/logging.js';
import { MODELS } from '../config/models.config.js';

// استيراد الأنظمة الذكية
import discussionSystem from '../systems/agent-discussion.system.js';
import peerReviewSystem from '../systems/peer-review.system.js';
import adviceSystem from '../systems/agent-advice.system.js';
import chainOfThought from '../systems/chain-of-thought.system.js';
import qualityGates from '../systems/quality-gates.system.js';
import autoEnhance from '../systems/auto-enhance.system.js';
import { MistakeLearningEngine } from '../systems/intelligence.system.js';

const mistakeLearning = new MistakeLearningEngine();

class CopilotService {
    constructor() {
        this.context = [];
        this.conversationHistory = new Map();
        this.maxContextLength = 10;
        this.activeOrchestrations = new Map();
    }

    /**
     * معالجة طلب من المستخدم بذكاء فائق
     */
    async processRequest(message, codeContext, language, sessionId = 'default') {
        const startTime = Date.now();
        log(`[Copilot] 🚀 New Request: ${message.substring(0, 50)}...`);

        try {
            // 1. تحليل التعقيد وتحديد الوكيل
            const complexity = this.analyzeComplexity(message, codeContext);
            const bestAgentId = this.selectAgentForTask(message, language);
            const agent = agentRegistry.getAgent(bestAgentId);

            if (!agent) throw new Error('No suitable agent found');

            // ⚠️ التحقق من أخطاء سابقة
            const warnings = mistakeLearning.checkPotentialMistakes(bestAgentId, message);
            if (warnings.length > 0) {
                log(`[Copilot] ⚠️ Warnings for ${agent.name}: ${warnings.length}`);
            }

            let finalResponse = '';
            let processDetails = [];

            // 🔀 مسار التنفيذ بناءً على التعقيد
            if (complexity === 'high') {
                // مسار التفكير العميق والمناقشة
                processDetails.push('Started Chain of Thought');
                const thinkingResult = await chainOfThought.solveWithReasoning(agent, message, {});

                // إذا كانت المشكلة تحتاج وجهات نظر متعددة
                if (this.needsDiscussion(message)) {
                    processDetails.push('Initiated Agent Discussion');
                    await discussionSystem.startDiscussion(message, thinkingResult.conclusion, [bestAgentId]);
                }

                finalResponse = thinkingResult.conclusion;

            } else {
                // المسار السريع
                agentRegistry.startWorking(bestAgentId, message);

                // استدعاء النموذج
                const messages = this.buildMessages(message, codeContext, language, agent, sessionId, warnings);
                finalResponse = await chatWithModel(agent.model, messages, { temperature: 0.7 });

                agentRegistry.completeTask(bestAgentId);
            }

            // 🛠️ معالجة الكود (إذا وجد)
            if (language && (finalResponse.includes('```') || language !== 'text')) {
                const extractedCode = this.extractCode(finalResponse, language);

                if (extractedCode) {
                    processDetails.push('Validating Code Quality');
                    const qualityCheck = await qualityGates.evaluateCode(extractedCode, language);

                    if (!qualityCheck.passed) {
                        log(`[Copilot] ⚠️ Code failed quality gates. Enhancing...`);

                        // محاولة التحسين التلقائي
                        const enhancedCode = await autoEnhance.enhanceCode(extractedCode, language, [
                            'error-handling', 'comments', 'formatting'
                        ]);

                        // استبدال الكود في الرد
                        finalResponse = finalResponse.replace(extractedCode, enhancedCode);

                        // إضافة ملاحظات الجودة
                        finalResponse += `\n\n> [!NOTE] Quality Check\n> تم تحسين الكود تلقائياً لرفع الجودة (Score improved from ${qualityCheck.score}%).`;
                    }
                }
            }

            // حفظ في التاريخ
            this.saveToHistory(sessionId, message, finalResponse);

            const duration = Date.now() - startTime;

            // 🧠 تعلم من التجربة (افتراض النجاح مبدئياً)
            // يمكن لاحقاً إضافة آلية للتغذية الراجعة من المستخدم لتأكيد النجاح

            return {
                success: true,
                response: finalResponse,
                agent: {
                    id: bestAgentId,
                    name: agent.name,
                    avatar: agent.avatar
                },
                process: processDetails,
                duration
            };

        } catch (error) {
            log(`[Copilot] ❌ Error: ${error.message}`);

            // تسجيل الخطأ للتعلم المستقبلي
            await mistakeLearning.learnFromMistake('system', { message }, error.message, 'System Error');

            return {
                success: false,
                error: error.message,
                response: `### ❌ System Error\n${error.message}`
            };
        }
    }

    /**
     * 👻 Ghost Writing: إكمال الكود السريع (Inline Completion)
     */
    async completeCode(codeContext, language, cursorLine, options = {}) {
        try {
            // Support both old (codeContext) and new (prefix/suffix) format
            const prefix = options.prefix || codeContext || '';
            const suffix = options.suffix || '';
            const linePrefix = options.linePrefix || '';
            const filePath = options.filePath || '';

            // Don't complete on empty or very short prefixes
            if (prefix.trim().length < 3) {
                return { success: true, completion: '' };
            }

            // Use fast model for completions
            const model = MODELS.FLASH || MODELS.DEFAULT;

            const messages = [
                {
                    role: 'system',
                    content: `You are an AI code completion engine (like GitHub Copilot).
Your task is to predict the next few tokens/lines the developer is about to type.

Rules:
- Language: ${language || 'auto-detect'}
- Output ONLY the completion text (the part that comes AFTER the cursor).
- Do NOT repeat any existing code.
- Do NOT add markdown formatting (no backticks, no \`\`\`).
- Do NOT add explanations or comments.
- Keep completions SHORT (1-3 lines max).
- If the line is partially typed, complete the current line first.
- Match the existing code style (indentation, naming, etc).
- If no meaningful completion is possible, return empty string.
- NEVER start with a newline character.`
                },
                {
                    role: 'user',
                    content: `<|fim_prefix|>${prefix}<|fim_suffix|>${suffix}<|fim_middle|>`
                }
            ];

            const completion = await chatWithModel(model, messages, {
                temperature: 0.15, // Very low for precision
                max_tokens: 80,   // Short completion
                stop: ['\n\n', '```', '<|fim', '\n\n\n']
            });

            // Clean up the completion
            let cleaned = (completion || '').trim();

            // Remove any markdown artifacts
            cleaned = cleaned.replace(/^```[\w]*\n?/, '').replace(/\n?```$/, '');

            // Don't return completions that are too long or look like explanations
            if (cleaned.length > 500 || cleaned.includes('Here is') || cleaned.includes('This code')) {
                return { success: true, completion: '' };
            }

            return {
                success: true,
                completion: cleaned
            };

        } catch (error) {
            log(`[Copilot] ❌ Ghost Writing Error: ${error.message}`);
            return { success: false, completion: '' };
        }
    }

    /**
     * تحليل تعقيد المهمة
     */
    analyzeComplexity(message, code) {
        let score = 0;
        if (message.length > 200) score += 2;
        if (code && code.length > 500) score += 2;
        if (message.includes('architecture') || message.includes('design pattern')) score += 3;
        if (message.includes('fix') && message.includes('bug')) score += 1; // Debugging usually implies checking logic

        return score >= 4 ? 'high' : 'low';
    }

    /**
     * هل تحتاج مناقشة؟
     */
    needsDiscussion(message) {
        const keywords = ['discuss', 'opinion', 'pros and cons', 'compare', 'مناقشة', 'رأي'];
        return keywords.some(k => message.toLowerCase().includes(k));
    }

    /**
     * اختيار أفضل وكيل للمهمة
     */
    selectAgentForTask(message, language) {
        const lowerMessage = message.toLowerCase();

        // تحليل نوع الطلب
        if (lowerMessage.includes('fix') || lowerMessage.includes('bug') || lowerMessage.includes('error') || lowerMessage.includes('أصلح') || lowerMessage.includes('خطأ')) {
            return agentRegistry.findBestAgentForTask('coding', ['debugging', 'testing']) || 'genius';
        }

        if (lowerMessage.includes('design') || lowerMessage.includes('ui') || lowerMessage.includes('تصميم') || lowerMessage.includes('شكل')) {
            return agentRegistry.findBestAgentForTask('design', ['ui_design', 'ux']) || 'layla';
        }

        if (lowerMessage.includes('test') || lowerMessage.includes('اختبار') || lowerMessage.includes('check')) {
            return agentRegistry.findBestAgentForTask('testing', ['testing', 'qa']) || 'yasser';
        }

        if (lowerMessage.includes('api') || lowerMessage.includes('backend') || lowerMessage.includes('server')) {
            return agentRegistry.findBestAgentForTask('coding', ['backend', 'api']) || 'omar';
        }

        if (lowerMessage.includes('explain') || lowerMessage.includes('اشرح') || lowerMessage.includes('what')) {
            return 'genius'; // المساعد السريع للشرح
        }

        if (lowerMessage.includes('review') || lowerMessage.includes('راجع')) {
            return agentRegistry.findBestAgentForTask('review', ['code_review']) || 'huda';
        }

        if (lowerMessage.includes('plan') || lowerMessage.includes('خطط') || lowerMessage.includes('structure')) {
            return agentRegistry.findBestAgentForTask('planning', ['architecture']) || 'khalid';
        }

        // الافتراضي: العبقري للبرمجة العامة
        return 'genius';
    }

    /**
     * بناء الرسائل للنموذج
     */
    buildMessages(userMessage, codeContext, language, agent, sessionId, warnings = []) {
        const messages = [];

        // رسالة النظام
        let systemContent = agent.systemPrompt;
        if (warnings.length > 0) {
            systemContent += `\n\n⚠️ **WARNINGS:**\n${warnings.join('\n')}`;
        }

        messages.push({
            role: 'system',
            content: `${systemContent}

📝 **معلومات إضافية:**
- لغة البرمجة: ${language}
- طول الكود الحالي: ${codeContext?.length || 0} حرف

🎯 **تعليمات الإخراج:**
- قدم إجابات مباشرة وعملية
- استخدم أمثلة كود واضحة
- اشرح التغييرات بإيجاز
- تأكد من أن الكود يعمل`
        });

        // تاريخ المحادثة
        const history = this.conversationHistory.get(sessionId) || [];
        const recentHistory = history.slice(-this.maxContextLength);
        recentHistory.forEach(entry => {
            messages.push({ role: 'user', content: entry.user });
            messages.push({ role: 'assistant', content: entry.assistant });
        });

        // رسالة المستخدم الحالية
        let userContent = userMessage;
        if (codeContext && codeContext.length > 0) {
            userContent += `\n\n📄 **الكود الحالي:**\n\`\`\`${language}\n${codeContext.substring(0, 5000)}\n\`\`\``;
        }
        messages.push({ role: 'user', content: userContent });

        return messages;
    }

    /**
     * استخراج الكود
     */
    extractCode(response, language) {
        const regex = new RegExp(`\`\`\`${language}?([\\s\\S]*?)\`\`\``, 'i');
        const match = response.match(regex);
        return match && match[1] ? match[1].trim() : null;
    }

    /**
     * حفظ في تاريخ المحادثة
     */
    saveToHistory(sessionId, userMessage, assistantResponse) {
        if (!this.conversationHistory.has(sessionId)) {
            this.conversationHistory.set(sessionId, []);
        }

        const history = this.conversationHistory.get(sessionId);
        history.push({
            user: userMessage,
            assistant: assistantResponse,
            timestamp: Date.now()
        });

        if (history.length > 20) history.shift();
    }

    getStatus() {
        return {
            active: true,
            sessions: this.conversationHistory.size,
            agents: agentRegistry.getStats(),
            learning: {
                mistakes: mistakeLearning.mistakes.length,
                patterns: mistakeLearning.patterns.length
            }
        };
    }
}

export const copilotService = new CopilotService();
export default copilotService;
