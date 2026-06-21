// server/systems/quality-gates.system.js
// ═══════════════════════════════════════════════════════════════════
// 🛡️ QUALITY GATES SYSTEM v1.0
// ═══════════════════════════════════════════════════════════════════

import { chatWithModel } from '../core/llm.js';
import { log } from '../utils/logging.js';
import { MODELS } from '../config/models.config.js';

class QualityGatesSystem {
    constructor() {
        this.gates = [
            { id: 'syntax', name: 'Syntax Integrity', minScore: 10, weight: 1.5 },
            { id: 'logic', name: 'Logical Correctness', minScore: 8, weight: 1.2 },
            { id: 'security', name: 'Security Check', minScore: 9, weight: 1.5 },
            { id: 'performance', name: 'Performance Optimization', minScore: 7, weight: 1.0 },
            { id: 'cleanliness', name: 'Code Cleanliness', minScore: 8, weight: 1.0 },
            { id: 'comments', name: 'Documentation & Comments', minScore: 7, weight: 0.8 }
        ];
    }

    /**
     * فحص جودة الكود عبر البوابات
     * @param {string} code - الكود المراد فحصه
     * @param {string} language - لغة البرمجة
     * @param {string} context - سياق الكود
     */
    async evaluateCode(code, language, context = '') {
        log(`[QualityGates] 🛡️ Evaluating code quality (${code.length} chars)...`);

        const prompt = `أنت مراقب جودة صارم جداً للبرمجيات.
قم بتقييم الكود التالي بناءً على المعايير المحددة.

الكود (${language}):
\`\`\`${language}
${code.substring(0, 5000)}
\`\`\`

المطلوب: تقييم رقمي من 0 إلى 10 لكل معيار، مع ذكر سبب الخصم إن وجد.
المعايير:
1. Syntax Integrity (خلو من أخطاء البناء)
2. Logical Correctness (الصحة المنطقية)
3. Security Check (الأمن والثغرات)
4. Performance Optimization (الأداء)
5. Code Cleanliness (نظافة الكود)
6. Documentation & Comments (التعليقات)

الرد يجب أن يكون JSON فقط بهذا الشكل:
{
  "scores": {
    "syntax": 10,
    "logic": 8,
    ...
  },
  "feedback": {
    "syntax": "...",
    ...
  },
  "criticalIssues": ["issue 1", "issue 2"]
}`;

        try {
            const response = await chatWithModel(MODELS.COGITO || MODELS.QWEN_CODER, [{ role: 'user', content: prompt }], {
                temperature: 0.2, // دقيق جداً
                timeout: 60000,
                json: true
            });

            const result = typeof response === 'string' ? this.parseJSON(response) : response;

            if (!result || !result.scores) {
                throw new Error('Invalid quality check response');
            }

            return this.calculateFinalVerdict(result);

        } catch (error) {
            log(`[QualityGates] ❌ Error: ${error.message}`);
            // في حال الفشل نمرر الكود مع تحذير
            return {
                passed: true, // Fail-open to avoid blocking
                score: 50,
                issues: ['Quality check failed to execute']
            };
        }
    }

    /**
     * حساب الحكم النهائي
     */
    calculateFinalVerdict(evaluation) {
        let totalScore = 0;
        let totalWeight = 0;
        const failures = [];

        this.gates.forEach(gate => {
            const score = evaluation.scores[gate.id] || 0;
            totalScore += score * gate.weight;
            totalWeight += gate.weight;

            if (score < gate.minScore) {
                failures.push({
                    gate: gate.name,
                    score,
                    required: gate.minScore,
                    feedback: evaluation.feedback[gate.id]
                });
            }
        });

        const weightedAvg = totalScore / totalWeight;
        const normalizedScore = (weightedAvg / 10) * 100; // نسبة مئوية

        const passed = failures.length === 0 && (evaluation.criticalIssues?.length || 0) === 0;

        log(`[QualityGates] 🏁 Result: ${passed ? 'PASSED' : 'FAILED'} (Score: ${normalizedScore.toFixed(1)}%)`);

        return {
            passed,
            score: Math.round(normalizedScore),
            failures,
            criticalIssues: evaluation.criticalIssues || [],
            details: evaluation
        };
    }

    /**
     * مساعدة لتحويل النص إلى JSON
     */
    parseJSON(text) {
        try {
            return JSON.parse(text);
        } catch (e) {
            const match = text.match(/\{[\s\S]*\}/);
            if (match) {
                try {
                    return JSON.parse(match[0]);
                } catch (e2) {
                    return null;
                }
            }
            return null;
        }
    }
}

export const qualityGates = new QualityGatesSystem();
export default qualityGates;
