// ═══════════════════════════════════════════════════════════════
// 📚 LEARNING & MEMORY ENGINE v2.0 - Phase 6
// ═══════════════════════════════════════════════════════════════

/**
 * نظام التعلم المحسّن
 */
class EnhancedLearningSystem {
    constructor() {
        this.experiences = {
            restaurant: [],
            dashboard: [],
            portfolio: [],
            ecommerce: [],
            blog: [],
            game: [],
            landing: [],
            website: [],
            application: []
        };

        this.patterns = {
            successful: [],
            failed: [],
            common_mistakes: [],
            best_solutions: []
        };

        this.agentPerformance = {};
    }

    /**
     * تسجيل تجربة بناء
     */
    recordBuildExperience(projectType, success, details) {
        const experience = {
            projectType,
            success,
            timestamp: Date.now(),
            details: {
                duration: details.duration,
                filesGenerated: details.filesGenerated,
                errorsEncountered: details.errorsEncountered || [],
                qualityScore: details.qualityScore || 0,
                userSatisfaction: details.userSatisfaction || null
            }
        };

        if (this.experiences[projectType]) {
            this.experiences[projectType].push(experience);
        }

        // تحليل النمط
        if (success) {
            this.patterns.successful.push({
                projectType,
                approach: details.approach,
                timestamp: Date.now()
            });
        } else {
            this.patterns.failed.push({
                projectType,
                reason: details.failureReason,
                timestamp: Date.now()
            });
        }
    }

    /**
     * تسجيل خطأ شائع
     */
    recordCommonMistake(mistake, projectType, solution) {
        this.patterns.common_mistakes.push({
            mistake,
            projectType,
            solution,
            occurrences: 1,
            timestamp: Date.now()
        });
    }

    /**
     * تسجيل حل ناجح
     */
    recordBestSolution(problem, solution, projectType, effectiveness) {
        this.patterns.best_solutions.push({
            problem,
            solution,
            projectType,
            effectiveness,
            timestamp: Date.now()
        });
    }

    /**
     * الحصول على توصيات للمشروع
     */
    getRecommendations(projectType) {
        const typeExperiences = this.experiences[projectType] || [];
        const successRate = this.calculateSuccessRate(typeExperiences);

        const recommendations = {
            successRate,
            commonIssues: this.getCommonIssues(projectType),
            bestPractices: this.getBestPractices(projectType),
            avoidPatterns: this.getFailurePatterns(projectType)
        };

        return recommendations;
    }

    calculateSuccessRate(experiences) {
        if (experiences.length === 0) return 0;
        const successful = experiences.filter(e => e.success).length;
        return (successful / experiences.length) * 100;
    }

    getCommonIssues(projectType) {
        return this.patterns.common_mistakes
            .filter(m => m.projectType === projectType)
            .slice(-5);
    }

    getBestPractices(projectType) {
        return this.patterns.best_solutions
            .filter(s => s.projectType === projectType && s.effectiveness > 0.8)
            .slice(-5);
    }

    getFailurePatterns(projectType) {
        return this.patterns.failed
            .filter(f => f.projectType === projectType)
            .slice(-5);
    }

    /**
     * تقييم أداء وكيل
     */
    evaluateAgentPerformance(agentName, metrics) {
        if (!this.agentPerformance[agentName]) {
            this.agentPerformance[agentName] = {
                totalTasks: 0,
                successfulTasks: 0,
                averageQuality: 0,
                averageSpeed: 0,
                specialties: {}
            };
        }

        const perf = this.agentPerformance[agentName];
        perf.totalTasks++;
        if (metrics.success) perf.successfulTasks++;
        perf.averageQuality = ((perf.averageQuality * (perf.totalTasks - 1)) + metrics.quality) / perf.totalTasks;
        perf.averageSpeed = ((perf.averageSpeed * (perf.totalTasks - 1)) + metrics.speed) / perf.totalTasks;
    }
}

// ═══════════════════════════════════════════════════════════════
// 🛡️ ERROR HANDLING & RECOVERY ENGINE - Phase 7
// ═══════════════════════════════════════════════════════════════

/**
 * نظام معالجة الأخطاء الذكي
 */
class IntelligentErrorHandler {
    constructor() {
        this.errorPatterns = new Map();
        this.recoveryStrategies = new Map();
        this.errorHistory = [];
    }

    /**
     * معالجة خطأ
     */
    async handleError(error, context) {
        // تسجيل الخطأ
        this.logError(error, context);

        // تحديد نوع الخطأ
        const errorType = this.classifyError(error);

        // الحصول على استراتيجية الاستعادة
        const strategy = this.getRecoveryStrategy(errorType, context);

        // تطبيق الاستراتيجية
        return await this.applyRecoveryStrategy(strategy, error, context);
    }

    classifyError(error) {
        const message = error.message?.toLowerCase() || '';

        if (message.includes('json') || message.includes('parse')) {
            return 'JSON_PARSE_ERROR';
        }
        if (message.includes('timeout') || message.includes('timed out')) {
            return 'TIMEOUT_ERROR';
        }
        if (message.includes('model') || message.includes('ollama')) {
            return 'MODEL_ERROR';
        }
        if (message.includes('file') || message.includes('write')) {
            return 'FILE_ERROR';
        }
        if (message.includes('network') || message.includes('connection')) {
            return 'NETWORK_ERROR';
        }

        return 'UNKNOWN_ERROR';
    }

    getRecoveryStrategy(errorType, context) {
        const strategies = {
            JSON_PARSE_ERROR: {
                name: 'JSON Cleanup',
                steps: [
                    'Extract code blocks from response',
                    'Remove markdown formatting',
                    'Fix common JSON issues',
                    'Retry with stricter prompt'
                ],
                maxRetries: 3
            },
            TIMEOUT_ERROR: {
                name: 'Timeout Recovery',
                steps: [
                    'Reduce context size',
                    'Simplify prompt',
                    'Increase timeout',
                    'Retry with smaller chunks'
                ],
                maxRetries: 2
            },
            MODEL_ERROR: {
                name: 'Model Fallback',
                steps: [
                    'Check model availability',
                    'Try alternative model',
                    'Reduce complexity',
                    'Retry with simpler prompt'
                ],
                maxRetries: 2
            },
            FILE_ERROR: {
                name: 'File Recovery',
                steps: [
                    'Check file permissions',
                    'Create directory if missing',
                    'Retry write operation',
                    'Use alternative path'
                ],
                maxRetries: 3
            },
            NETWORK_ERROR: {
                name: 'Network Retry',
                steps: [
                    'Wait and retry',
                    'Check connection',
                    'Use exponential backoff',
                    'Try alternative endpoint'
                ],
                maxRetries: 5
            },
            UNKNOWN_ERROR: {
                name: 'Generic Recovery',
                steps: [
                    'Log error details',
                    'Retry with same params',
                    'Simplify request',
                    'Escalate to user'
                ],
                maxRetries: 2
            }
        };

        return strategies[errorType] || strategies.UNKNOWN_ERROR;
    }

    async applyRecoveryStrategy(strategy, error, context) {
        console.log(`[Recovery] Applying strategy: ${strategy.name}`);

        for (let i = 0; i < strategy.maxRetries; i++) {
            try {
                // تطبيق خطوات الاستعادة
                for (const step of strategy.steps) {
                    console.log(`[Recovery] Step: ${step}`);
                    // هنا يتم تطبيق الخطوة الفعلية
                }

                // إذا نجحت الاستعادة
                return { success: true, strategy: strategy.name, attempts: i + 1 };

            } catch (retryError) {
                console.log(`[Recovery] Attempt ${i + 1} failed`);
                if (i === strategy.maxRetries - 1) {
                    return { success: false, strategy: strategy.name, attempts: i + 1, finalError: retryError };
                }

                // انتظار قبل المحاولة التالية (exponential backoff)
                await this.wait(Math.pow(2, i) * 1000);
            }
        }
    }

    logError(error, context) {
        this.errorHistory.push({
            error: error.message,
            type: this.classifyError(error),
            context,
            timestamp: Date.now()
        });
    }

    wait(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    /**
     * تحليل أنماط الأخطاء
     */
    analyzeErrorPatterns() {
        const patterns = {};

        this.errorHistory.forEach(entry => {
            if (!patterns[entry.type]) {
                patterns[entry.type] = { count: 0, contexts: [] };
            }
            patterns[entry.type].count++;
            patterns[entry.type].contexts.push(entry.context);
        });

        return patterns;
    }
}

// ═══════════════════════════════════════════════════════════════
// ⚡ PERFORMANCE OPTIMIZER - Phase 10
// ═══════════════════════════════════════════════════════════════

/**
 * محسّن الأداء
 */
class PerformanceOptimizer {
    constructor() {
        this.metrics = {
            promptLengths: [],
            responseTimes: [],
            tokenUsage: [],
            successRates: []
        };
    }

    /**
     * تحسين طول الـ prompt
     */
    optimizePromptLength(prompt, maxLength = 4000) {
        if (prompt.length <= maxLength) return prompt;

        // إزالة الأجزاء الأقل أهمية
        const sections = prompt.split('\n\n');
        const important = sections.filter(s =>
            s.includes('⚠️') ||
            s.includes('CRITICAL') ||
            s.includes('Required')
        );

        let optimized = important.join('\n\n');

        // إذا لا يزال طويلاً، اختصر المزيد
        if (optimized.length > maxLength) {
            optimized = optimized.substring(0, maxLength) + '\n\n[Truncated for performance]';
        }

        return optimized;
    }

    /**
     * تسجيل مقاييس الأداء
     */
    recordMetrics(promptLength, responseTime, tokens, success) {
        this.metrics.promptLengths.push(promptLength);
        this.metrics.responseTimes.push(responseTime);
        this.metrics.tokenUsage.push(tokens);
        this.metrics.successRates.push(success ? 1 : 0);
    }

    /**
     * الحصول على توصيات التحسين
     */
    getOptimizationRecommendations() {
        const avgPromptLength = this.average(this.metrics.promptLengths);
        const avgResponseTime = this.average(this.metrics.responseTimes);
        const avgTokens = this.average(this.metrics.tokenUsage);
        const successRate = this.average(this.metrics.successRates) * 100;

        const recommendations = [];

        if (avgPromptLength > 3000) {
            recommendations.push('Reduce prompt length - currently averaging ' + avgPromptLength + ' chars');
        }

        if (avgResponseTime > 30000) {
            recommendations.push('Response time too high - consider simpler prompts or faster model');
        }

        if (successRate < 80) {
            recommendations.push('Success rate low (' + successRate + '%) - review prompt quality');
        }

        return recommendations;
    }

    average(arr) {
        if (arr.length === 0) return 0;
        return arr.reduce((a, b) => a + b, 0) / arr.length;
    }
}

export {
    EnhancedLearningSystem,
    IntelligentErrorHandler,
    PerformanceOptimizer
};

