import { log } from '../utils/logging.js';
import { chatWithModelStream } from '../core/llm.js';
import { MODELS } from '../config/models.config.js';
import { artifactsManager } from './artifacts.manager.js';
import path from 'path';

/**
 * 🧠 نظام التفكير المرئي - يُظهر تفكير الوكلاء للمستخدم
 */
class RealThinkingSystem {
    constructor() {
        this.activeThoughts = new Map();
    }

    /**
     * 🧠 تفكير حقيقي مرئي - مرحلة التحليل
     */
    async analyzeWithVisibleThinking(request, streamToUser) {
        log('[RealThinking] 🧠 بدء التحليل المرئي...');
        streamToUser('\n🧠 **Nour (Brain):** Analyzing your request...\n');

        const analysisPrompt = `You are Nour, the mastermind of the development team.
The user is requesting: "${request}"

Analyze the request deeply:
1. Core idea and objectives
2. Technical components and architecture
3. Potential challenges and risks
4. Execution strategy

Write a detailed, comprehensive, and accurate analysis in English.`;

        let fullThought = '';
        try {
            await chatWithModelStream(
                MODELS.REASONING,
                [{ role: 'user', content: analysisPrompt }],
                (chunk) => {
                    fullThought += chunk;
                    // لا نبث النص الكامل للشات، بل نبث "مؤشر تفكير" فقط
                    // if (Math.random() > 0.9) streamToUser('.');
                }
            );
            streamToUser(' ✅\n');
            return { success: true, analysis: fullThought };
        } catch (error) {
            log(`[RealThinking] ❌ خطأ: ${error.message}`);
            return { success: false, error: error.message };
        }
    }

    /**
     * 📋 تخطيط مرئي - الوكلاء يتشاورون
     */
    async planWithAgentConsultation(request, analysis, streamToUser) {
        log('[RealThinking] 📋 بدء التخطيط التشاوري...');
        streamToUser('\n📋 **Ahmed (Project Manager):** Formulating project plan...\n');

        const planPrompt = `You are Ahmed, the Project Manager.
Nour's analysis:
${analysis}

You are required to:
1. Develop a comprehensive, highly detailed execution plan in English.
2. Distribute tasks precisely across the team members.
3. Write a breakdown of each file to be created, including its intended purpose and outline.

Write a complete, professional, and detailed plan in English.`;

        let fullPlan = '';
        try {
            await chatWithModelStream(
                MODELS.BRAIN,
                [{ role: 'user', content: planPrompt }],
                (chunk) => {
                    fullPlan += chunk;
                    // if (Math.random() > 0.9) streamToUser('.');
                }
            );
            streamToUser(' ✅\n');
            return { success: true, plan: fullPlan };
        } catch (error) {
            log(`[RealThinking] ❌ خطأ: ${error.message}`);
            return { success: false, error: error.message };
        }
    }

    /**
     * 💻 بناء الكود مع تفكير مرئي
     */
    async buildWithProgress(request, plan, streamToUser) {
        log('[RealThinking] 💻 بدء البناء...');
        streamToUser('\n💻 **Genius:** Project plan received. Initiating build...\n');
        streamToUser('   ⚠️ **Note:** Writing full codebase (this may take a few moments)...\n');

        // Quality optimization
        const buildPrompt = `You are Genius, the lead software engineer (Premium 10x Engineer).

Detailed plan (you must execute this literally while demonstrating design creativity):
${plan}

⚠️ Strict Coding Standards:
1. **Design System**: Use CSS Variables, Glassmorphism, Modern Gradients (Mesh Gradients), and Animations (Framer Motion style using vanilla CSS).
2. **Quality**: The code must be completely production-ready. Do not write placeholders or incomplete code.
3. **Logic**: Ensure every button works, inputs respond, and all animations are 60fps.
4. **Volume**: Do not hesitate to write long CSS files (500+ lines) or complex JS. The client wants a "Wow Factor".
5. **Structure**: Separate CSS into style.css and JS into script.js and link them to index.html correctly.

You are now required to write the full codebase.
Return ONLY valid JSON in this strict format:
{
  "files": [
    { "file": "index.html", "content": "..." },
    { "file": "style.css", "content": "..." },
    { "file": "script.js", "content": "..." }
  ]
}
`;

        let codeBuffer = '';
        let progressShown = 0;

        try {
            await chatWithModelStream(
                MODELS.CODING,
                [{ role: 'user', content: buildPrompt }],
                (chunk) => {
                    codeBuffer += chunk;
                    const currentLength = codeBuffer.length;
                    if (currentLength - progressShown > 1000) {
                        streamToUser(`   ⌨️ Wrote ${Math.round(currentLength / 1024)} KB...\n`);
                        progressShown = currentLength;
                    }
                }
            );

            // استخراج JSON
            const jsonMatch = codeBuffer.match(/\{[\s\S]*"files"[\s\S]*\}/);
            if (jsonMatch) {
                try {
                    const parsed = JSON.parse(jsonMatch[0]);

                    // Quality Check بسيط
                    let totalSize = 0;
                    parsed.files.forEach(f => totalSize += f.content.length);

                    if (totalSize < 2000) {
                        streamToUser('\n⚠️ **Warning:** The generated code size is small, but it has been saved.\n');
                    } else {
                        streamToUser(`\n✅ **Build complete!** (Total size: ${Math.round(totalSize / 1024)} KB)\n`);
                    }

                    return { success: true, code: parsed };
                } catch (e) {
                    return { success: false, error: 'JSON parse failed' };
                }
            }
            return { success: false, error: 'No valid JSON found' };

        } catch (error) {
            log(`[RealThinking] ❌ خطأ: ${error.message}`);
            return { success: false, error: error.message };
        }
    }

    /**
     * 🚀 تنفيذ كامل مع تفكير مرئي + Artifacts
     */
    async executeWithVisibleThinking(request, streamToUser, customProjectPath = null) {
        console.log('[RealThinking] 🚀 بدء التنفيذ الكامل...');

        // تحديد مسار المشروع
        const projectId = `project-${Date.now()}`;
        const projectPath = customProjectPath || path.join(process.cwd(), 'server', 'outputs', projectId);

        // سأقوم بتمرير المسار لاحقاً للحفظ
        // ...

        try {
            // streamToUser('═══════════════════════════════════════════════════════\n');
            streamToUser('🧠 **Initiating deep thinking...**\n');
            // streamToUser('═══════════════════════════════════════════════════════\n');
        } catch (e) { console.error(e); }

        // 1. التحليل
        const analysisResult = await this.analyzeWithVisibleThinking(request, streamToUser);
        if (!analysisResult.success) return { success: false, error: analysisResult.error };

        // 2. التخطيط
        const planResult = await this.planWithAgentConsultation(request, analysisResult.analysis, streamToUser);
        if (!planResult.success) return { success: false, error: planResult.error };

        // 3. إنشاء الـ Artifacts
        streamToUser('\n📂 **Documenting plan and tasks...**\n');

        // لا يمكننا الحفظ هنا لأن الفولدر لم يُنشأ بعد، سنمرر المعلومات للخطوة التالية
        // أو ننتظر حتى بعد البناء؟
        // الأفضل أن ننشئ الفولدر الآن
        const fs = await import('fs');
        await fs.promises.mkdir(projectPath, { recursive: true });

        const planFile = await artifactsManager.createImplementationPlan(projectPath, analysisResult.analysis, planResult.plan);
        const taskFile = await artifactsManager.createTaskFile(projectPath, planResult.plan);

        if (planFile) streamToUser(`   📄 **Implementation Plan:** [${planFile}](${projectId}/${planFile})\n`);
        if (taskFile) streamToUser(`   📋 **Tasks Checklist:** [${taskFile}](${projectId}/${taskFile})\n`);

        // 4. البناء
        // streamToUser('═══════════════════════════════════════════════════════\n');
        streamToUser('🏗️ **Initiating build phase...**\n');
        // streamToUser('═══════════════════════════════════════════════════════\n');

        const buildResult = await this.buildWithProgress(request, planResult.plan, streamToUser);

        if (buildResult.success) {
            // إضافة مراجعة
            await artifactsManager.createWalkthrough(projectPath, buildResult.code.files);

            return {
                success: true,
                projectPath: projectPath, // نرجع المسار ليستخدمه server.js
                code: buildResult.code
            };
        }

        return { success: false, error: buildResult.error };
    }
}

const realThinking = new RealThinkingSystem();
export { realThinking, RealThinkingSystem };
export default realThinking;
