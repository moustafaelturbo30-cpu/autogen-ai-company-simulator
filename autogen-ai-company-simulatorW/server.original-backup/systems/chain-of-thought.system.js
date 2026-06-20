// server/systems/chain-of-thought.system.js
// ═══════════════════════════════════════════════════════════════════
// 🧠 CHAIN OF THOUGHT SYSTEM v1.0
// ═══════════════════════════════════════════════════════════════════

import { chatWithModel } from '../core/llm.js';
import { log } from '../utils/logging.js';

class ChainOfThoughtSystem {
    /**
     * يجعل الوكيل يفكر بالتسلسل لحل مشكلة معقدة
     * @param {Object} agent - الوكيل
     * @param {string} problem - المشكلة
     * @param {Object} context - السياق
     */
    async solveWithReasoning(agent, problem, context = {}) {
        log(`[CoT] 🧠 ${agent.name} starts reasoning regarding: "${problem.substring(0, 50)}..."`);

        const startTime = Date.now();

        // 1. التخطيط للحل
        const plan = await this.generatePlan(agent, problem);

        // 2. تنفيذ الخطوات
        const steps = [];
        let currentContext = { ...context };

        for (const step of plan) {
            log(`[CoT] 👉 Step: ${step}`);
            const result = await this.executeStep(agent, step, problem, currentContext);
            steps.push({ step, result });

            // تحديث السياق بالنتيجة
            currentContext.previousStepResult = result;
        }

        // 3. الاستنتاج النهائي
        const conclusion = await this.synthesizeConclusion(agent, problem, steps);

        const duration = Date.now() - startTime;
        log(`[CoT] ✅ Finished in ${duration}ms`);

        return {
            plan,
            steps,
            conclusion,
            duration
        };
    }

    /**
     * توليد خطة الحل
     */
    async generatePlan(agent, problem) {
        const prompt = `${agent.systemPrompt}

المشكلة: "${problem}"

مطلوب:
قسم هذه المشكلة إلى 3-5 خطوات منطقية متسلسلة للوصول للحل النهائي.
فقط اذكر الخطوات كقائمة مرقمة.`;

        const response = await chatWithModel(agent.model, [{ role: 'user', content: prompt }], {
            temperature: 0.5,
            timeout: 30000
        });

        // استخراج الخطوات
        return response.split('\n')
            .filter(line => /^\d+\./.test(line.trim()))
            .map(line => line.replace(/^\d+\.\s*/, '').trim());
    }

    /**
     * تنفيذ خطوة واحدة
     */
    async executeStep(agent, step, originalProblem, context) {
        const prompt = `نحن نحل المشكلة: "${originalProblem}"

الخطوة الحالية: "${step}"

السياق السابق:
${JSON.stringify(context.previousStepResult ? { previousResult: context.previousStepResult } : {})}

نفذ هذه الخطوة بدقة وقدم النتيجة فقط.`;

        const response = await chatWithModel(agent.model, [{ role: 'user', content: prompt }], {
            temperature: 0.5,
            timeout: 60000
        });

        return response;
    }

    /**
     * تجميع الاستنتاج النهائي
     */
    async synthesizeConclusion(agent, problem, steps) {
        const stepsSummary = steps.map((s, i) => `الخطوة ${i + 1}: ${s.step}\nالنتيجة: ${s.result}`).join('\n\n');

        const prompt = `المشكلة: "${problem}"

لقد قمنا بالخطوات التالية:
${stepsSummary}

بناءً على ما سبق، قدم الحل النهائي الشامل والمفصل.`;

        const response = await chatWithModel(agent.model, [{ role: 'user', content: prompt }], {
            temperature: 0.7,
            timeout: 60000
        });

        return response;
    }
}

export const chainOfThought = new ChainOfThoughtSystem();
export default chainOfThought;
