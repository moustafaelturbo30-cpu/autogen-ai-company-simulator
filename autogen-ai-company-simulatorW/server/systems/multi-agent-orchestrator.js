// server/systems/multi-agent-orchestrator.js
// ═══════════════════════════════════════════════════════════════════
// 🎭 MULTI-AGENT ORCHESTRATOR v5.0
// Plan + Task → Editor (md files)
// Code → Editor (code files)
// Chat → Short comments only
// ═══════════════════════════════════════════════════════════════════

import { log } from '../utils/logging.js';
import { chatWithModelStream } from '../core/llm.js';
import { MODELS } from '../config/models.config.js';
import { agentRegistry, AGENT_DEFINITIONS } from '../agents/AgentRegistry.js';
import { resetDiagnosticCounter } from '../utils/agent-gates.js';
import fs from 'fs/promises';
import path from 'path';

export const AgentEventTypes = {
    AGENT_START: 'agent_start',
    AGENT_DONE: 'agent_done',
    THINKING_START: 'thinking_start',
    THINKING_CHUNK: 'thinking_chunk',
    THINKING_END: 'thinking_end',
    PROGRESS_STEP: 'progress_step',
    FILE_STREAM_START: 'file_stream_start',
    FILE_STREAM_CONTENT: 'file_stream_content',
    FILE_STREAM_COMPLETE: 'file_stream_complete',
    BUILD_COMPLETE: 'build_complete',
    BUILD_ERROR: 'build_error',
    PLAN_READY: 'plan_ready',
    // 🆕 Activity Events
    AGENT_ANALYZED: 'agent_analyzed',
    AGENT_SEARCHED: 'agent_searched',
    AGENT_EDITED: 'agent_edited',
    AGENT_CREATED: 'agent_created',
    AGENT_ACTIVITY: 'agent_activity',
    // 🆕 VS Code-Style Diagnostics
    AGENT_DIAGNOSTICS: 'agent_diagnostics',
    // 🌐 Web Search
    AGENT_WEB_SEARCH: 'agent_web_search'
};

export const BuildPhases = {
    PLANNING: 'planning',
    ARCHITECTURE: 'architecture',
    DESIGN: 'design',
    CODING: 'coding',
    INTEGRATION: 'integration',
    REVIEW: 'review',
    TESTING: 'testing',
    APPROVAL: 'approval'
};

function createProjectContext(request) {
    return {
        request,
        masterPlan: null,
        architecture: null,
        designSpecs: null,
        fileAssignments: {},
        completedFiles: [],
        reviewNotes: null,
        testReport: null,
        existingFiles: [], // 🆕 ملفات المستخدم الموجودة
    };
}

// 🆕 تنسيق الملفات بأرقام السطور
function formatFilesWithLineNumbers(files, isEnglish = false) {
    if (!files || files.length === 0) return '';
    const header = isEnglish ? '\n\n📁 Current project files:\n' : '\n\n📁 ملفات المشروع الحالية:\n';
    return header + files.map(f => {
        const lines = (f.content || '').split('\n');
        const numbered = lines.map((line, i) => `${i + 1}: ${line}`).join('\n');
        return `--- ${f.file} (${f.language || 'unknown'}) ---\n${numbered}`;
    }).join('\n\n');
}


// ?????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????
// ??????? PHASE 38 ??? Tool Discipline: view_file tracking + edit gate
// ?????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????????
//
// Tracks the last time each file was successfully read by view_file.
// Editor tools must have a recent view_file result for the target path.
// The gate is enforced at the tool-execution layer, not in the LLM prompt.

const VIEW_FILE_TTL_MS = 5 * 60 * 1000;

class ViewFileTracker {
    constructor() {
        /** @type {Map<string, { timestamp: number, lines: number, contentHash: string }>} */
        this.lastView = new Map();
        /** @type {Set<string>} ??? files created in this orchestrator session */
        this.createdThisSession = new Set();
    }

    recordView(filePath, content) {
        const crypto = require('crypto');
        this.lastView.set(filePath, {
            timestamp: Date.now(),
            lines: (content || '').split('\n').length,
            contentHash: crypto.createHash('md5').update(content || '').digest('hex').slice(0, 12),
        });
    }

    recordCreation(filePath) {
        this.createdThisSession.add(filePath);
    }

    /**
     * Has this file been read recently enough to be edited?
     */
    canEdit(filePath) {
        const v = this.lastView.get(filePath);
        if (!v) {
            return {
                ok: false,
                reason: `No view_file result for "${filePath}" in this session. ` +
                        `Run view_file on the target (or list_dir on parent) before editing.`,
            };
        }
        const age = Date.now() - v.timestamp;
        if (age > VIEW_FILE_TTL_MS) {
            return {
                ok: false,
                reason: `Last view_file for "${filePath}" was ${Math.round(age / 1000)}s ago ` +
                        `(TTL ${VIEW_FILE_TTL_MS / 1000}s). Re-read it before editing.`,
                lastView: v,
            };
        }
        return { ok: true, lastView: v };
    }

    /**
     * Strict-mode gate. Returns null if the edit is allowed, or a refusal message.
     */
    gateFileEdit(toolName, params, context) {
        const EDIT_TOOLS = new Set([
            'write_to_file',
            'replace_file_content',
            'multi_replace_file_content',
            'delete_file',
            'rename_file',
            'copy_file',
        ]);
        if (!EDIT_TOOLS.has(toolName)) return null;

        const filePath = params.path || params.source;
        if (!filePath) return null;

        // Files created in this session are already in the agent's working memory.
        if (toolName !== 'write_to_file' && this.createdThisSession.has(filePath)) {
            return null;
        }

        const check = this.canEdit(filePath);
        if (check.ok) return null;

        // Allow override via context flag (user manually approved a blind edit, etc).
        if (context && context.skipViewFileGate) return null;

        return `???? READ-BEFORE-EDIT GATE (Phase 38): ${check.reason}\n` +
               `   ??? Call <tool_call name="view_file">{ "path": "${filePath}" }</tool_call> first.\n` +
               `   ??? Or call list_dir on the parent directory to confirm the file does not exist yet.\n` +
               `   ??? Then retry the edit.`;
    }
}

class MultiAgentOrchestrator {
    constructor() {
        this.activeBuilds = new Map();
        this.ALLOWED_EXTENSIONS = ['.html', '.css', '.js', '.jsx', '.ts', '.tsx', '.json', '.md', '.txt', '.svg', '.xml'];
        this.viewFileTracker = new ViewFileTracker();  // Phase 38
    }

    // ═══════════════════════════════════════════════════════════════
    // 📢 Helper: تعليق مختصر في الشات
    // ═══════════════════════════════════════════════════════════════
    chatMsg(sendSSE, text, isEnglish = false) {
        if (isEnglish) {
            let translated = text;
            if (text.includes('شايف') && text.includes('ملفات في المشروع')) {
                const count = text.match(/\*\*(\d+)\*\*/)?.[1] || '0';
                translated = `\n📁 Found **${count} files** in the project ← I will work on them\n`;
            } else if (text.includes('الخطة جاهزة')) {
                const count = text.match(/\*\*(\d+)\*\*/)?.[1] || '0';
                translated = `\n✅ **Plan is ready!** ${count} files specified\n\n> 📋 View it in the editor ← \`plan.md\`\n`;
            } else if (text.includes('المهام اتوزعت على الوكلاء')) {
                translated = `📝 Tasks distributed to agents ← \`task.md\`\n`;
            } else if (text.includes('هل الخطة عجبتك')) {
                translated = `\n---\n\n📋 **Do you approve the plan?** Review it in \`plan.md\` and \`task.md\`\n\n> ✅ Type **"start"** or **"yes"** to proceed\n> ❌ Type **"no"** or **"edit"** with your notes\n\n---\n`;
            } else if (text.includes('استعدت التقدم')) {
                const phase = text.match(/\*\*([^*]+)\*\*/)?.[1] || '';
                translated = `\n---\n\n♻️ **Progress restored!**\n\n> Continuing from phase: **${phase}**\n\n---\n`;
            } else if (text.includes('مرحلة كتابة الكود')) {
                translated = `\n---\n\n### 💻 Coding Phase\n`;
            } else if (text.includes('جولة المراجعة')) {
                const roundText = text.match(/جولة المراجعة\s*(\d+\/\d+)/)?.[1] || '';
                translated = `\n---\n\n### 🔄 Review Round ${roundText}\n`;
            } else if (text.includes('الكود نظيف')) {
                translated = `\n✅ **Huda + Yasser:** Code is clean ✨ No bugs or improvements needed\n`;
            } else if (text.includes('لقيت') && text.includes('مشكلة')) {
                const count = text.match(/\*\*(\d+)\*\*/)?.[1] || '0';
                const listStart = text.indexOf('\n', text.indexOf('مشكلة'));
                const list = listStart !== -1 ? text.substring(listStart) : '';
                translated = `\n🔍 **Huda:** Found **${count} issue(s)**${list}`;
            } else if (text.includes('تحسينات:')) {
                const count = text.match(/تحسينات:\s*(\d+)/)?.[1] || text.match(/\*\*(\d+)\*\*/)?.[1] || '0';
                const listStart = text.indexOf('\n', text.indexOf('تحسين'));
                const list = listStart !== -1 ? text.substring(listStart) : '';
                translated = `\n💡 **Improvements:** Found **${count}** improvement(s)${list}`;
            } else if (text.includes('المشروع جاهز')) {
                const filesCount = text.match(/📁 الملفات\s*\|\s*\*\*(\d+)\*\*/)?.[1] || '0';
                const duration = text.match(/⏱️ المدة\s*\|\s*\*\*([^*]+)\*\*/)?.[1] || '0';
                translated = `\n---\n\n### ✅ Project is ready!\n\n| | |\n|---|---|\n| 📁 Files | **${filesCount}** |\n| ⏱️ Duration | **${duration}** |\n\n---\n`;
            } else if (text.includes('فشل:')) {
                const err = text.replace('\n❌ فشل: ', '').replace('\n', '');
                translated = `\n❌ Failed: ${err}\n`;
            }
            sendSSE({ type: 'response_chunk', content: translated });
        } else {
            sendSSE({ type: 'response_chunk', content: text });
        }
    }

    // 📤 Helper: ملف للمحرر
    toEditor(sendSSE, file, content) {
        sendSSE({ type: 'code_ready', files: [{ file, path: file, content }] });
    }

    // ═══════════════════════════════════════════════════════════════
    // 🔬 ACTIVITY TRACKING
    // ═══════════════════════════════════════════════════════════════

    // 📄 Analyzed file with line range
    emitAnalyzed(sendSSE, agentId, file, startLine, endLine) {
        const ext = file.split('.').pop() || '';
        const langMap = { js: 'JS', ts: 'TS', tsx: 'TSX', jsx: 'JSX', css: 'CSS', html: 'HTML', json: 'JSON', md: 'MD' };
        sendSSE({
            type: AgentEventTypes.AGENT_ANALYZED,
            agentId,
            file,
            language: langMap[ext] || ext.toUpperCase(),
            startLine,
            endLine,
            label: `${langMap[ext] || ext.toUpperCase()} ${file}#L${startLine}-${endLine}`
        });
    }

    // 🔍 Search operation with results
    emitSearched(sendSSE, agentId, query, resultsCount) {
        sendSSE({
            type: AgentEventTypes.AGENT_SEARCHED,
            agentId,
            query,
            resultsCount,
            label: `Searched ${query}`
        });
    }

    // ✏️ File edited with diff stats
    emitEdited(sendSSE, agentId, file, linesAdded, linesRemoved, warnings = 0) {
        const ext = file.split('.').pop() || '';
        const langMap = { js: 'JS', ts: 'TS', tsx: 'TSX', jsx: 'JSX', css: 'CSS', html: 'HTML', json: 'JSON', md: 'MD' };
        sendSSE({
            type: AgentEventTypes.AGENT_EDITED,
            agentId,
            file,
            language: langMap[ext] || ext.toUpperCase(),
            linesAdded,
            linesRemoved,
            warnings,
            label: `${langMap[ext] || ext.toUpperCase()} ${file} +${linesAdded} -${linesRemoved}${warnings ? ` ⚠${warnings}` : ''}`
        });
    }

    // 📁 New file created
    emitCreated(sendSSE, agentId, file, linesAdded) {
        const ext = file.split('.').pop() || '';
        const langMap = { js: 'JS', ts: 'TS', tsx: 'TSX', jsx: 'JSX', css: 'CSS', html: 'HTML', json: 'JSON', md: 'MD' };
        sendSSE({
            type: AgentEventTypes.AGENT_CREATED,
            agentId,
            file,
            language: langMap[ext] || ext.toUpperCase(),
            linesAdded,
            linesRemoved: 0,
            label: `${langMap[ext] || ext.toUpperCase()} ${file} +${linesAdded}`
        });
    }

    // 💬 Generic activity message
    emitActivity(sendSSE, agentId, icon, text) {
        sendSSE({
            type: AgentEventTypes.AGENT_ACTIVITY,
            agentId,
            icon,
            text,
            label: `${icon} ${text}`
        });
    }

    // 🆕 VS Code-Style Diagnostics - أخطاء بالسطر في المحرر
    emitDiagnostics(sendSSE, agentId, diagnostics) {
        if (!diagnostics || diagnostics.length === 0) return;
        sendSSE({
            type: AgentEventTypes.AGENT_DIAGNOSTICS,
            agentId,
            diagnostics,
            label: `🏥 ${diagnostics.length} diagnostic(s)`
        });
    }

    // 🌐 Web Search - بحث ذكي على الإنترنت
    emitWebSearch(sendSSE, agentId, query, resultsCount, sources = []) {
        sendSSE({
            type: AgentEventTypes.AGENT_WEB_SEARCH,
            agentId,
            query,
            resultsCount,
            sources,
            label: `🌐 بحث: "${query?.substring(0, 40)}" → ${resultsCount} نتيجة`
        });
    }

    // ═══════════════════════════════════════════════════════════════
    // 💾 CHECKPOINT SYSTEM (Auto-Resume)
    // ═══════════════════════════════════════════════════════════════

    async saveCheckpoint(buildId, ctx, stage) {
        try {
            const checkpointDir = path.join(process.cwd(), 'server', 'data', 'checkpoints');
            await fs.mkdir(checkpointDir, { recursive: true });

            const data = {
                buildId,
                timestamp: Date.now(),
                stage,
                ctx
            };

            await fs.writeFile(
                path.join(checkpointDir, `${buildId}.json`),
                JSON.stringify(data, null, 2)
            );
            log(`[💾 Checkpoint] Saved stage '${stage}' for ${buildId}`);
        } catch (error) {
            log(`[⚠️ Checkpoint Error] Failed to save: ${error.message}`);
        }
    }

    async loadCheckpoint(buildId) {
        try {
            const filePath = path.join(process.cwd(), 'server', 'data', 'checkpoints', `${buildId}.json`);
            const data = await fs.readFile(filePath, 'utf8');
            return JSON.parse(data);
        } catch (error) {
            log(`[⚠️ Checkpoint Error] Failed to load ${buildId}: ${error.message}`);
            return null;
        }
    }

    // ═══════════════════════════════════════════════════════════════
    // 🚀 MAIN PIPELINE
    // ═══════════════════════════════════════════════════════════════

    async executeProject(request, sendSSE, projectPath, projectFiles = [], resumeBuildId = null, sessionSid = null) {
        const buildId = resumeBuildId || `build-${Date.now()}`;
        this._sid = sessionSid || `orchestrator-${buildId}`;
        resetDiagnosticCounter(this._sid);
        const startTime = Date.now();

        let ctx;
        let startPhase = BuildPhases.PLANNING;

        if (resumeBuildId) {
            const saved = await this.loadCheckpoint(resumeBuildId);
            if (saved) {
                ctx = saved.ctx;
                startPhase = saved.stage;
                if (ctx && ctx.isEnglish === undefined) {
                    ctx.isEnglish = !/[\u0600-\u06FF]/.test(request);
                }
                if (ctx && ctx.fileAssignments) {
                    ctx.fileAssignments = this.normalizeFileAssignments(ctx.fileAssignments, projectPath);
                }
            }
        }

        if (!ctx) {
            ctx = createProjectContext(request);
            ctx.isEnglish = !/[\u0600-\u06FF]/.test(request);
            ctx.existingFiles = projectFiles;
        }

        this.activeBuilds.set(buildId, { request, projectPath, startTime });

        try {
            // ═══════ Phase 1: PLAN (أحمد) ═══════
            if (startPhase === BuildPhases.PLANNING) {
                const planResult = await this.runAgent('ahmed', BuildPhases.PLANNING,
                    this.promptMasterPlan(request, ctx.existingFiles), sendSSE, ctx.isEnglish ? 'is writing the plan' : 'يكتب الخطة', ctx.isEnglish);

                ctx.masterPlan = planResult;
                // Extract JSON from plan
                const jsonMatch = planResult.match(/```json\s*([\s\S]*?)\s*```/);
                if (jsonMatch) {
                    try {
                        const parsed = JSON.parse(jsonMatch[1]);
                        ctx.fileAssignments = parsed.files || {};
                    } catch (e) {
                        log(`[Plan Error] Failed to parse JSON assignments: ${e.message}`);
                        ctx.fileAssignments = this.parseFileAssignments(planResult);
                    }
                } else {
                    ctx.fileAssignments = this.parseFileAssignments(planResult);
                }

                // Normalize file assignments: translate Arabic names to English agent IDs and clean paths
                ctx.fileAssignments = this.normalizeFileAssignments(ctx.fileAssignments, projectPath);

                // 📋 الخطة → المحرر كملف md منسق
                sendSSE({ type: 'plan_document', docType: 'plan', title: 'Implementation Plan', content: this.buildPlanDocument(planResult, ctx) });

                // 📋 Task → المحرر كملف md ديناميكي
                sendSSE({ type: 'plan_document', docType: 'task', title: 'Task List', content: this.buildTaskDocument(ctx) });

                // 💾 حفظ بعد التخطيط
                await this.saveCheckpoint(buildId, ctx, BuildPhases.ARCHITECTURE);
                startPhase = BuildPhases.ARCHITECTURE;
            }

            // ═══════ Phase 2: ARCHITECTURE + DESIGN ═══════
            if (startPhase === BuildPhases.ARCHITECTURE || startPhase === BuildPhases.DESIGN) {
                const archResult = await this.runAgent('khalid', BuildPhases.ARCHITECTURE,
                    this.promptArchitecture(ctx), sendSSE, ctx.isEnglish ? 'is designing the architecture' : 'يصمم البنية', ctx.isEnglish);
                ctx.architecture = archResult;

                const [uiDesign, visualDesign] = await Promise.all([
                    this.runAgent('layla', BuildPhases.DESIGN,
                        this.promptUIDesign(ctx), sendSSE, ctx.isEnglish ? 'is designing the UI' : 'تصمم الواجهة', ctx.isEnglish),
                    this.runAgent('sami', BuildPhases.DESIGN,
                        this.promptVisualDesign(ctx), sendSSE, ctx.isEnglish ? 'is choosing colors' : 'يختار الألوان', ctx.isEnglish)
                ]);
                ctx.designSpecs = `${uiDesign}\n\n${visualDesign}`;

                // تحديث Task → الوكلاء في مرحلة التصميم خلصوا
                sendSSE({ type: 'plan_document', docType: 'task', title: 'Task List', content: this.buildTaskDocument(ctx, ['planning', 'architecture', 'design']) });

                // 💾 حفظ بعد التصميم
                await this.saveCheckpoint(buildId, ctx, BuildPhases.CODING);
                startPhase = BuildPhases.CODING;
            }

            // ═══════ Phase 3: CODE ═══════
            if (startPhase === BuildPhases.CODING) {

                const geniusResult = await this.runAgent('genius', BuildPhases.CODING,
                    this.promptCoding(ctx, 'genius'), sendSSE, ctx.isEnglish ? 'is writing the main code' : 'يكتب الكود الرئيسي', ctx.isEnglish);
                this.collectFiles(ctx, geniusResult, 'genius', sendSSE);

                const [omarResult, zainabResult] = await Promise.all([
                    this.runAgent('omar', BuildPhases.CODING,
                        this.promptCoding(ctx, 'omar'), sendSSE, ctx.isEnglish ? 'is writing the Backend' : 'يكتب Backend', ctx.isEnglish),
                    this.runAgent('zainab', BuildPhases.CODING,
                        this.promptCoding(ctx, 'zainab'), sendSSE, ctx.isEnglish ? 'is writing the CSS' : 'تكتب CSS', ctx.isEnglish)
                ]);
                this.collectFiles(ctx, omarResult, 'omar', sendSSE);
                this.collectFiles(ctx, zainabResult, 'zainab', sendSSE);

                // تحديث Task
                sendSSE({ type: 'plan_document', docType: 'task', title: 'Task List', content: this.buildTaskDocument(ctx, ['planning', 'architecture', 'design', 'coding']) });

                // 💾 حفظ بعد الكود
                await this.saveCheckpoint(buildId, ctx, BuildPhases.INTEGRATION);
                startPhase = BuildPhases.INTEGRATION;
            }

            // ═══════ Phase 4: INTEGRATION ═══════
            if (startPhase === BuildPhases.INTEGRATION) {
                const integrationResult = await this.runAgent('ammar', BuildPhases.INTEGRATION,
                    this.promptIntegration(ctx), sendSSE, ctx.isEnglish ? 'is merging the files' : 'يدمج الملفات', ctx.isEnglish);
                this.collectFiles(ctx, integrationResult, 'ammar', sendSSE);

                // 💾 حفظ بعد الدمج
                await this.saveCheckpoint(buildId, ctx, BuildPhases.REVIEW);
                startPhase = BuildPhases.REVIEW;
            }

            // ═══════ Phase 5-7: AUTONOMOUS REVIEW-FIX-ENHANCE LOOP ═══════
            if (startPhase === BuildPhases.REVIEW) {
                await this.reviewFixLoop(ctx, sendSSE, request);
            }

            // ═══════ النتيجة النهائية ═══════
            const duration = (Date.now() - startTime) / 1000;
            const files = ctx.completedFiles.map(f => ({
                file: this.validateFileName(f.file) || f.file,
                content: this.cleanGeneratedCode(f.content)
            }));

            // Task النهائي
            sendSSE({ type: 'plan_document', docType: 'task', title: 'Task List', content: this.buildTaskDocument(ctx, ['planning', 'architecture', 'design', 'coding', 'integration', 'review', 'testing', 'approval']) });

            // ✅ ملفات الكود أُرسلت فعلاً أثناء التنفيذ عبر collectFiles() → toEditor()
            // لا نرسلها مرة ثانية لتجنب تكرار التابات وإعادة تشغيل الـ diff view

            sendSSE({ type: AgentEventTypes.BUILD_COMPLETE, projectPath, files, duration });
            return { success: true, projectPath, files, duration };

        } catch (error) {
            log(`[Orchestrator] ❌ Build failed: ${error.message}`);
            sendSSE({ type: 'response_chunk', content: ctx.isEnglish ? `\n❌ Build failed: ${error.message}\n` : `\n❌ فشل البناء: ${error.message}\n` });
            sendSSE({ type: AgentEventTypes.BUILD_ERROR, error: error.message });
            return { success: false, error: error.message };
        } finally {
            this.activeBuilds.delete(buildId);
        }
    }

    // ═══════════════════════════════════════════════════════════════
    // 📋 بناء ملف Plan.md منسق (للمحرر) - عنوان ديناميكي حسب المشروع
    // ═══════════════════════════════════════════════════════════════

    // 🧠 استخراج عنوان ذكي من طلب المستخدم
    _smartTitle(text) {
        if (!text) return '';
        // شيل كلمات الحشو
        const fillers = /^(قم\s*ب?|عايز|من فضلك|ممكن|لو سمحت|please|can you|i want|build me)\s*/gi;
        let clean = text.replace(fillers, '').trim();
        // خد أول 8 كلمات مفيدة
        const words = clean.split(/\s+/).slice(0, 8);
        let title = words.join(' ');
        // لو أطول من 50 حرف، اقطع عند آخر كلمة كاملة
        if (title.length > 50) {
            title = title.substring(0, 50).replace(/\s+\S*$/, '');
        }
        return title || text.substring(0, 40).trim();
    }

    buildPlanDocument(planText, ctx) {
        if (!planText) {
            return ctx?.isEnglish 
                ? '# Implementation Plan\n\nNo plan has been generated yet.'
                : '# Implementation Plan\n\nلم يتم إنشاء خطة بعد.';
        }

        // استخراج عنوان ديناميكي ذكي من الطلب
        const projectName = this._smartTitle(ctx?.request || '');
        const title = projectName
            ? `# Implementation Plan — ${projectName}`
            : '# Implementation Plan';

        // شيل code blocks من النص (JSON الملفات)
        const cleanText = planText
            .replace(/```json[\s\S]*?```/g, '') // شيل JSON blocks
            .trim();

        // لو النص فيه headers خلاص هو منسق — بس نضيف العنوان
        if (cleanText.startsWith('# ')) {
            // بدل العنوان الأصلي بالعنوان الديناميكي
            return cleanText.replace(/^#\s+.+/, title);
        }

        return title + '\n\n' + cleanText;
    }

    // ═══════════════════════════════════════════════════════════════
    // 📝 بناء ملف Task.md (للمحرر) — ديناميكي 100% حسب المشروع
    // ═══════════════════════════════════════════════════════════════

    buildTaskDocument(ctx, completedPhases = []) {
        const isEnglish = ctx?.isEnglish;
        const projectName = this._smartTitle(ctx?.request || '');
        const title = isEnglish
            ? (projectName ? `# 📋 ${projectName}` : '# 📋 Project Tasks')
            : (projectName ? `# 📋 ${projectName}` : '# 📋 مهام المشروع');

        // ═══ المراحل — checkboxes ديناميكية ═══
        const phases = isEnglish ? [
            { id: 'planning', label: 'Planning', agent: 'Ahmed 📋' },
            { id: 'architecture', label: 'System Architecture', agent: 'Khalid 🏗️' },
            { id: 'design', label: 'UI/Visual Design', agent: 'Layla 🎨 + Sami 🎭' },
            { id: 'coding', label: 'Coding', agent: 'Genius 💻 + Omar ⚙️ + Zainab 🌐' },
            { id: 'integration', label: 'Integration', agent: 'Ammar 🔗' },
            { id: 'review', label: 'Code Review', agent: 'Huda 🔍' },
            { id: 'testing', label: 'Testing & QA', agent: 'Yasser 🧪' },
            { id: 'approval', label: 'Final Approval', agent: 'Nour 🧠' },
        ] : [
            { id: 'planning', label: 'التخطيط', agent: 'أحمد 📋' },
            { id: 'architecture', label: 'البنية المعمارية', agent: 'خالد 🏗️' },
            { id: 'design', label: 'التصميم', agent: 'ليلى 🎨 + سامي 🎭' },
            { id: 'coding', label: 'كتابة الكود', agent: 'العبقري 💻 + عمر ⚙️ + زينب 🌐' },
            { id: 'integration', label: 'الدمج', agent: 'عمار 🔗' },
            { id: 'review', label: 'المراجعة', agent: 'هدى 🔍' },
            { id: 'testing', label: 'الاختبار', agent: 'ياسر 🧪' },
            { id: 'approval', label: 'الموافقة النهائية', agent: 'نور 🧠' },
        ];

        // تحديد المرحلة الحالية (أول مرحلة مش خلصت)
        const currentPhaseIdx = phases.findIndex(p => !completedPhases.includes(p.id));

        const phaseLines = phases.map((p, i) => {
            if (completedPhases.includes(p.id)) {
                return `- [x] **${p.label}** — ${p.agent}`;
            } else if (i === currentPhaseIdx) {
                return `- [/] **${p.label}** — ${p.agent}`;
            } else {
                return `- [ ] **${p.label}** — ${p.agent}`;
            }
        }).join('\n');

        // ═══ الملفات — checkboxes ديناميكية ═══
        const fileEntries = Object.entries(ctx.fileAssignments || {});
        const completedFileNames = (ctx.completedFiles || []).map(f => f.file);

        const englishAgentNamesShort = {
            genius: 'Genius',
            omar: 'Omar',
            zainab: 'Zainab',
            ammar: 'Ammar',
            huda: 'Huda',
            yasser: 'Yasser'
        };

        const fileLines = fileEntries.length > 0
            ? fileEntries.map(([f, agent]) => {
                const done = completedFileNames.includes(f);
                const cf = done ? (ctx.completedFiles || []).find(cf => cf.file === f) : null;
                const lines = cf ? (cf.content || '').split('\n').length : 0;
                
                const agentDisplayName = isEnglish ? (englishAgentNamesShort[agent] || agent) : agent;
                const linesLabel = isEnglish ? 'lines' : 'سطر';

                if (done) {
                    return `- [x] \`${f}\` ← ${agentDisplayName} *(${lines} ${linesLabel})*`;
                } else {
                    return `- [ ] \`${f}\` ← ${agentDisplayName}`;
                }
            }).join('\n')
            : (isEnglish ? '> Files have not been specified yet' : '> لم يتم تحديد الملفات بعد');

        // ═══ إحصائيات ═══
        const totalFiles = fileEntries.length;
        const doneFiles = completedFileNames.filter(f => fileEntries.some(([k]) => k === f)).length;
        const totalLines = (ctx.completedFiles || []).reduce((sum, f) => sum + (f.content || '').split('\n').length, 0);

        const phasesHeader = isEnglish ? 'Phases' : 'المراحل';
        const filesHeader = isEnglish ? 'Files' : 'الملفات';
        const completedLabel = isEnglish ? 'files completed' : 'ملفات مكتملة';
        const linesOfCodeLabel = isEnglish ? 'lines of code' : 'سطر كود';

        return `${title}\n\n` +
            `## ${phasesHeader}\n\n${phaseLines}\n\n` +
            `## ${filesHeader}\n\n${fileLines}\n\n` +
            `---\n` +
            `**${doneFiles}/${totalFiles}** ${completedLabel} · **${totalLines}** ${linesOfCodeLabel}\n`;
    }

    // ═══════════════════════════════════════════════════════════════
    // 🎯 RUN AGENT - صامت + تعليق مختصر في الشات
    // ═══════════════════════════════════════════════════════════════

    async runAgent(agentId, phase, prompt, sendSSE, taskDesc, isEnglish = false) {
        const agent = AGENT_DEFINITIONS[agentId];
        if (!agent) throw Object.assign(new Error(`Agent ${agentId} not found`), { phase });

        // Reset diagnostic counter at start of each agent invocation
        // to prevent stale counts from prior agents blocking this one
        resetDiagnosticCounter(this._sid);

        const startTime = Date.now();
        let result = '';

        const englishAgentNames = {
            nour: 'Nour',
            ahmed: 'Ahmed',
            khalid: 'Khalid',
            layla: 'Layla',
            genius: 'Genius',
            omar: 'Omar',
            zainab: 'Zainab',
            huda: 'Huda',
            yasser: 'Yasser',
            ammar: 'Ammar',
            sami: 'Sami',
            karim: 'Karim'
        };
        const englishAgentRoles = {
            nour: 'General Coordinator',
            ahmed: 'Project Manager',
            khalid: 'Software Architect',
            layla: 'UI/UX Designer',
            genius: 'Lead Developer',
            omar: 'Backend Developer',
            zainab: 'Frontend Developer',
            huda: 'Code Reviewer',
            yasser: 'QA Engineer',
            sami: 'Visual Designer',
            karim: 'General Assistant',
            ammar: 'Integration Specialist'
        };

        const agentName = isEnglish ? (englishAgentNames[agentId] || agent.name) : agent.name;
        const agentRole = isEnglish ? (englishAgentRoles[agentId] || agent.role) : agent.role;

        // وصف المهمة (لو مفيش وصف، نستخدم "يعمل...")
        const defaultDesc = isEnglish ? 'is working on the task' : 'يعمل على المهمة';
        const actionDesc = taskDesc || defaultDesc;

        sendSSE({
            type: AgentEventTypes.AGENT_START,
            agentId, agentName,
            agentRole, agentColor: agent.color,
            phase, description: actionDesc
        });

        try {
            let state = 'TEXT'; // 'TEXT' | 'TAG' | 'THINKING' | 'THINKING_CLOSE' | 'FILE' | 'FILE_CLOSE'
            let tagBuffer = '';
            let closeBuffer = '';
            let fileContentBuffer = '';
            let thinkingContentBuffer = '';
            let currentFilePath = null;

            let systemPrompt = agent.systemPrompt;
            if (isEnglish) {
                systemPrompt += `\n\n⚠️ CRITICAL ENGLISH INSTRUCTION:
- You must write your response entirely in English.
- Use relative file paths instead of absolute file paths (e.g. use "index.html" or "src/app.js" instead of "/home/moustafa/.../index.html").
- You must use exact English agent IDs ("genius", "omar", "zainab", "layla", "sami", "ammar", "yasser", "huda", "khalid", "ahmed") in the file assignments block and planning checklist. Never translate these IDs or use Arabic names.
- Ensure any file assignments block or list matches the exact format specified, with keys as relative paths and values as the exact English agent IDs listed above.
`;
            }

            let loopCount = 0;
            const maxContinuations = 5;
            let needsContinue = false;
            let lastEmittedLength = 0;

            const messagesHistory = [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: prompt }
            ];

            do {
                if (loopCount > 0) {
                    log(`[Orchestrator] 🔄 Auto-continuity: Resuming sequence for ${agentId} (continuation ${loopCount})...`);
                    const newlyGenerated = result.substring(lastEmittedLength);
                    messagesHistory.push({ role: 'assistant', content: newlyGenerated });
                    messagesHistory.push({ role: 'user', content: 'continue' });
                    lastEmittedLength = result.length;
                }

                await chatWithModelStream(
                    agent.model,
                    messagesHistory,
                    (chunk) => {
                        result += chunk;

                        for (let i = 0; i < chunk.length; i++) {
                            const char = chunk[i];
                            if (state === 'TEXT') {
                                if (char === '<') {
                                    state = 'TAG';
                                    tagBuffer = '<';
                                } else {
                                    sendSSE({ type: 'response_chunk', content: char });
                                }
                            } else if (state === 'TAG') {
                                tagBuffer += char;
                                if (char === '>') {
                                    if (/^<thinking>$/i.test(tagBuffer)) {
                                        state = 'THINKING';
                                        thinkingContentBuffer = '';
                                        sendSSE({ type: AgentEventTypes.THINKING_START, agentId, agentName });
                                    } else if (/<file\s+path="([^"]+)">/i.test(tagBuffer)) {
                                        const match = /<file\s+path="([^"]+)">/i.exec(tagBuffer);
                                        currentFilePath = match[1];
                                        state = 'FILE';
                                        fileContentBuffer = '';
                                        sendSSE({
                                            type: AgentEventTypes.FILE_STREAM_START,
                                            agentId,
                                            agentName,
                                            path: currentFilePath
                                        });
                                        this.emitAnalyzed(sendSSE, agentId, currentFilePath, 1, 1);
                                    } else {
                                        sendSSE({ type: 'response_chunk', content: tagBuffer });
                                        state = 'TEXT';
                                    }
                                    tagBuffer = '';
                                } else {
                                    if (tagBuffer.length > 256) {
                                        sendSSE({ type: 'response_chunk', content: tagBuffer });
                                        tagBuffer = '';
                                        state = 'TEXT';
                                    }
                                }
                            } else if (state === 'THINKING') {
                                if (char === '<') {
                                    state = 'THINKING_CLOSE';
                                    closeBuffer = '<';
                                } else {
                                    thinkingContentBuffer += char;
                                    sendSSE({ type: AgentEventTypes.THINKING_CHUNK, agentId, agentName, content: char });
                                }
                            } else if (state === 'THINKING_CLOSE') {
                                closeBuffer += char;
                                if (char === '>') {
                                    if (/^<\/thinking>$/i.test(closeBuffer)) {
                                        sendSSE({ type: AgentEventTypes.THINKING_END, agentId, agentName });
                                        state = 'TEXT';
                                    } else {
                                        sendSSE({ type: AgentEventTypes.THINKING_CHUNK, agentId, agentName, content: closeBuffer });
                                        state = 'THINKING';
                                    }
                                    closeBuffer = '';
                                } else {
                                    if (closeBuffer.length > 50) {
                                        sendSSE({ type: AgentEventTypes.THINKING_CHUNK, agentId, agentName, content: closeBuffer });
                                        closeBuffer = '';
                                        state = 'THINKING';
                                    }
                                }
                            } else if (state === 'FILE') {
                                if (char === '<') {
                                    state = 'FILE_CLOSE';
                                    closeBuffer = '<';
                                } else {
                                    fileContentBuffer += char;
                                    sendSSE({
                                        type: AgentEventTypes.FILE_STREAM_CONTENT,
                                        agentId,
                                        agentName,
                                        path: currentFilePath,
                                        content: char,
                                        linesCount: fileContentBuffer.split('\n').length
                                    });
                                }
                            } else if (state === 'FILE_CLOSE') {
                                closeBuffer += char;
                                if (char === '>') {
                                    if (/^<\/file>$/i.test(closeBuffer)) {
                                        sendSSE({
                                            type: AgentEventTypes.FILE_STREAM_COMPLETE,
                                            agentId,
                                            agentName,
                                            path: currentFilePath,
                                            content: ''
                                        });
                                        this.emitAnalyzed(sendSSE, agentId, currentFilePath, 1, fileContentBuffer.split('\n').length);
                                        currentFilePath = null;
                                        state = 'TEXT';
                                    } else {
                                        fileContentBuffer += closeBuffer;
                                        sendSSE({
                                            type: AgentEventTypes.FILE_STREAM_CONTENT,
                                            agentId,
                                            agentName,
                                            path: currentFilePath,
                                            content: closeBuffer,
                                            linesCount: fileContentBuffer.split('\n').length
                                        });
                                        state = 'FILE';
                                    }
                                    closeBuffer = '';
                                } else {
                                    if (closeBuffer.length > 50) {
                                        fileContentBuffer += closeBuffer;
                                        sendSSE({
                                            type: AgentEventTypes.FILE_STREAM_CONTENT,
                                            agentId,
                                            agentName,
                                            path: currentFilePath,
                                            content: closeBuffer,
                                            linesCount: fileContentBuffer.split('\n').length
                                        });
                                        closeBuffer = '';
                                        state = 'FILE';
                                    }
                                }
                            }
                        }
                    }
                );

                needsContinue = (state !== 'TEXT');
                loopCount++;
            } while (needsContinue && loopCount < maxContinuations);

            // Flush remaining buffers at stream end
            if (state === 'TAG' && tagBuffer) {
                sendSSE({ type: 'response_chunk', content: tagBuffer });
            } else if (state === 'THINKING_CLOSE' && closeBuffer) {
                sendSSE({ type: AgentEventTypes.THINKING_CHUNK, agentId, agentName, content: closeBuffer });
            } else if (state === 'FILE_CLOSE' && closeBuffer) {
                sendSSE({
                    type: AgentEventTypes.FILE_STREAM_CONTENT,
                    agentId,
                    agentName,
                    path: currentFilePath,
                    content: closeBuffer,
                    linesCount: fileContentBuffer.split('\n').length
                });
            }
            if (state === 'THINKING' || state === 'THINKING_CLOSE') {
                sendSSE({ type: AgentEventTypes.THINKING_END, agentId, agentName });
            } else if (state === 'FILE' || state === 'FILE_CLOSE') {
                sendSSE({
                    type: AgentEventTypes.FILE_STREAM_COMPLETE,
                    agentId,
                    agentName,
                    path: currentFilePath,
                    content: ''
                });
            }

            const duration = (Date.now() - startTime) / 1000;
            sendSSE({ type: AgentEventTypes.AGENT_DONE, agentId, agentName, duration });
            agentRegistry.completeTask(agentId);
            return result;

        } catch (error) {
            agentRegistry.failTask(agentId, error.message);
            throw Object.assign(error, { phase });
        }
    }

    // ═══════════════════════════════════════════════════════════════
    // 📝 PROMPTS
    // ═══════════════════════════════════════════════════════════════

    promptMasterPlan(request, existingFiles = []) {
        const isEnglish = !/[\u0600-\u06FF]/.test(request);
        const filesCtx = formatFilesWithLineNumbers(existingFiles, isEnglish);
        if (isEnglish) {
            return `Analyze this request and write a comprehensive implementation plan:
"${request}"
${filesCtx ? `
⚠️ The following files already exist in the project. Modify them instead of writing from scratch:
${filesCtx}` : ''}

You are "Ahmed" (Project Manager). As an intelligent model, build a complete and impressive plan based on your vision.
- Do not stick to a boring fixed template; innovate the best structure for this project.
- You may use Mermaid diagrams if they help visualize flows, schedules, or class structures, but do not force them if unnecessary.
- Use tables to organize data.
- Use emojis and appealing formatting (Headers, Lists, Bold).
- Define the required files precisely (you can create any number of files you deem appropriate).
- Distribute tasks to agents (genius, zainab, omar, layla, sami, ammar, yasser, huda) according to their specialties.
- Explain the strategy and technical steps in a professional manner.

Required Output:
1. The plan text (Markdown) explaining implementation details.
2. At the end of the plan, place a special file assignment block for the system to parse, exactly in this format:
\`\`\`json
{
  "files": {
    "filename.ext": "agent_id",
    "another.file": "agent_id"
  }
}
\`\`\`
`;
        }
        return `حلل هذا الطلب واكتب خطة عمل شاملة:
"${request}"
${filesCtx ? `
⚠️ الملفات التالية موجودة فعلاً في المشروع. عدّل عليهم بدل ما تكتبهم من الصفر:
${filesCtx}` : ''}

أنت "أحمد" (مدير المشروع). بصفتك موديلاً ذكياً، قم ببناء خطة كاملة ومبهرة حسب رؤيتك.
- لا تلتزم بقالب ثابت ممل، بل ابتكر الهيكلية الأنسب للمشروع.
- يمكنك استخدام رسومات Mermaid لتوضيح التدفق أو هيكلية الكلاسات إذا كان ذلك مفيداً، لكن لا تفرضها بدون داعٍ.
- استخدم الجداول (Tables) لتنظيم البيانات.
- استخدم الايموجي والتنسيق الجذاب (Headers, Lists, Bold).
- حدد الملفات المطلوبة بدقة (يمكنك إنشاء أي عدد تراه مناسباً).
- وزع المهام على الوكلاء (genius, zainab, omar, layla, sami, ammar, yasser, huda) حسب تخصصاتهم.
- اشرح الاستراتيجية والخطوات التقنية بأسلوب احترافي.

المخرجات المطلوبة منك:
1. نص الخطة (Markdown) يشرح تفاصيل التنفيذ.
2. في نهاية الخطة، ضع بلوك (Block) خاص بتوزيع الملفات لكي يفهمه النظام، بهذا الشكل حصراً:
\`\`\`json
{
  "files": {
    "filename.ext": "agent_id",
    "another.file": "agent_id"
  }
}
\`\`\`
`;
    }

    promptArchitecture(ctx) {
        if (ctx.isEnglish) {
            return `Plan: ${ctx.masterPlan?.substring(0, 500) || 'N/A'}
Write briefly: CSS classes, JS functions, file relationships. Max 10 lines. No code.`;
        }
        return `الخطة: ${ctx.masterPlan?.substring(0, 500) || 'N/A'}
اكتب باختصار: CSS classes, JS functions, علاقات الملفات. 10 أسطر كحد أقصى. بدون كود.`;
    }

    promptUIDesign(ctx) {
        if (ctx.isEnglish) {
            return `Request: ${ctx.request?.substring(0, 150)}
Brief UI specifications: Layout, Responsive, interactions. 5 points. No code.`;
        }
        return `الطلب: ${ctx.request?.substring(0, 150)}
مواصفات UI مختصرة: Layout, Responsive, تفاعلات. 5 نقاط. بدون كود.`;
    }

    promptVisualDesign(ctx) {
        if (ctx.isEnglish) {
            return `Request: ${ctx.request?.substring(0, 150)}
Hex colors, fonts, effects. 5 points. No code.`;
        }
        return `الطلب: ${ctx.request?.substring(0, 150)}
ألوان hex، خطوط، تأثيرات. 5 نقاط. بدون كود.`;
    }

    promptCoding(ctx, agentId) {
        const isEnglish = ctx.isEnglish;
        const myFiles = Object.entries(ctx.fileAssignments)
            .filter(([_, a]) => a === agentId).map(([f]) => f);
        const otherFiles = ctx.completedFiles
            .filter(f => f.by !== agentId)
            .map(f => `--- ${f.file} ---\n${f.content?.substring(0, 800) || ''}`)
            .join('\n\n');
        
        const roles = isEnglish 
            ? { genius: 'HTML + JavaScript', omar: 'Backend/API', zainab: 'CSS only' }
            : { genius: 'HTML + JavaScript', omar: 'Backend/API', zainab: 'CSS فقط' };

        // 🆕 الملفات الموجودة بالسطر (حتى يعدل عليها بدقة)
        const existingCtx = formatFilesWithLineNumbers(ctx.existingFiles, isEnglish);

        if (isEnglish) {
            return `You are a ${roles[agentId] || ''} developer.
Plan: ${ctx.masterPlan?.substring(0, 500) || 'N/A'}
Architecture: ${ctx.architecture?.substring(0, 300) || 'N/A'}
Design: ${ctx.designSpecs?.substring(0, 300) || 'N/A'}

📋 **Your requested files according to the plan (you must write each of them):**
${myFiles.length > 0 ? myFiles.map((f, i) => `${i + 1}. ${f}`).join('\n') : '(Write appropriate files according to the plan)'}

${otherFiles ? `Colleagues' files (for reference only):\n${otherFiles}` : ''}
${existingCtx ? `
⚠️ The following files already exist in the project (with line numbers). Modify them carefully and do not delete working code:
${existingCtx}` : ''}

📌 **Execution Guidelines:**
- Follow the plan step-by-step. Write the required files specified for you.
- **Architectural Freedom & Modular Design:** You are not forced to write everything in a single file or stick strictly to a static file list. You have full architectural freedom to design and structure the code into clean, modular files (e.g., separate files like \`engine.js\`, \`sound.js\`, \`sprites.js\`, or config/utility modules) as you see fit for the project's complexity. Feel free to inspect existing config files or list working directories to verify the structure.
- Wrap each file in a separate <FILE path="..."> tag.
- Every file must be **complete and working** — no TODOs or placeholders.
- If it's just one file, write it completely in one <FILE> tag.

Write each file in this format:
<FILE path="filename.ext">
Full Code Here
</FILE>

Your files only. Full code. No TODOs.`;
        }

        return `أنت مبرمج ${roles[agentId] || ''}.
الخطة: ${ctx.masterPlan?.substring(0, 500) || 'N/A'}
البنية: ${ctx.architecture?.substring(0, 300) || 'N/A'}
التصميم: ${ctx.designSpecs?.substring(0, 300) || 'N/A'}

📋 **ملفاتك المطلوبة حسب الخطة (يجب كتابة كل واحد منهم):**
${myFiles.length > 0 ? myFiles.map((f, i) => `${i + 1}. ${f}`).join('\n') : '(اكتب الملفات المناسبة حسب الخطة)'}

${otherFiles ? `ملفات الزملاء (للرجوع إليها فقط):\n${otherFiles}` : ''}
${existingCtx ? `
⚠️ الملفات التالية موجودة فعلاً بالمشروع (بأرقام السطور). عدّل عليهم بدقة ولا تمسح كود شغال:
${existingCtx}` : ''}

📌 **تعليمات التنفيذ:**
- امشي على الخطة خطوة بخطوة. اكتب الملفات المطلوبة منك.
- **حرية معمارية وتصميم مجزأ:** لست ملزماً بكتابة كل شيء في ملف واحد أو الالتزام بقائمة ملفات جامدة. لديك الحرية المعمارية الكاملة لتصميم وتجميع الكود في ملفات منفصلة ومنظمة (مثل إنشاء ملفات مستقلة لـ \`engine.js\` أو \`sound.js\` أو \`sprites.js\` أو موديلات الإعدادات) بما يتناسب مع تعقيد المشروع. لا تتردد في فحص ملفات الإعدادات الحالية أو سرد محتويات المجلد للتحقق من الهيكلية.
- كل ملف في <FILE path="..."> tag منفصل.
- كل ملف يكون **كامل وشغال** — بدون TODO أو placeholders.
- لو ملف واحد بس، اكتبه كامل في <FILE> واحد.

اكتب كل ملف بهذا الشكل:
<FILE path="filename.ext">
الكود الكامل
</FILE>

ملفاتك فقط. كود كامل. لا TODO.`;
    }

    promptIntegration(ctx) {
        const allFiles = ctx.completedFiles
            .map(f => `<FILE path="${f.file}">\n${f.content}\n</FILE>`).join('\n\n');
        if (ctx.isEnglish) {
            return `Merge files:
${allFiles || 'No files'}
Verify: CSS↔HTML, JS↔DOM.
<FILE path="filename.ext">
Merged Code Here
</FILE>`;
        }
        return `ادمج الملفات:
${allFiles || 'لا ملفات'}
تحقق: CSS↔HTML, JS↔DOM.
<FILE path="filename.ext">
الكود المدمج
</FILE>`;
    }

    // ═══════════════════════════════════════════════════════════════
    // 🔄 AUTONOMOUS REVIEW-FIX-ENHANCE LOOP
    // ═══════════════════════════════════════════════════════════════

    async reviewFixLoop(ctx, sendSSE, originalRequest) {
        const MAX_ROUNDS = 2; // 🆕 تقليل من 3 إلى 2 جولات كحد أقصى
        let round = 0;

        // 🆕 فلترة لإرسال رسائل الشات للمراجعين لعدم إرباك المستخدم بالتعليقات المكررة
        const silentSendSSE = (event) => {
            if (event && event.type === 'response_chunk') {
                return; // حجب رغي المراجعة التكراري في الشات
            }
            sendSSE(event);
        };

        while (round < MAX_ROUNDS) {
            round++;

            // 🆕 تشغيل هدى وياسر بالتوازي (أسرع) وبصمت في الشات
            const [reviewResult, testResult] = await Promise.all([
                this.runAgent('huda', BuildPhases.REVIEW,
                    this.promptReview(ctx, originalRequest), silentSendSSE, ctx.isEnglish ? 'is reviewing the code' : 'تراجع الكود', ctx.isEnglish),
                this.runAgent('yasser', BuildPhases.TESTING,
                    this.promptTesting(ctx, originalRequest), silentSendSSE, ctx.isEnglish ? 'is testing the code' : 'يختبر الكود', ctx.isEnglish)
            ]);
            ctx.reviewNotes = reviewResult;
            ctx.testReport = testResult;

            // ── تحليل النتائج ──
            const issues = this.parseReviewIssues(reviewResult, testResult);

            // 🆕 VS Code-Style: بث diagnostics للمحرر
            if (issues.diagnostics && issues.diagnostics.length > 0) {
                this.emitDiagnostics(sendSSE, 'huda', issues.diagnostics);
            }

            // 🆕 خروج فوري لو مفيش مشاكل
            if (issues.bugs.length === 0 && issues.enhancements.length === 0) {
                break;
            }

            // 🆕 عرض ملخص المشاكل بشكل مختصر
            if (issues.bugs.length > 0) {
                const cssbugs = issues.bugs.filter(b => /css|style|color|font|margin|padding|hover|animation|transition|display|flex|grid|border|shadow|background|gradient|opacity|z-index|position|width|height/i.test(b));
                const jsBugs = issues.bugs.filter(b => !cssbugs.includes(b));

                // 🧠 Organic: emit searched with REAL bug queries
                if (cssbugs.length > 0) {
                    const cssKeywords = cssbugs.slice(0, 3).map(b => b.substring(0, 50)).join(', ');
                    this.emitSearched(sendSSE, 'huda', `CSS: ${cssKeywords}`, cssbugs.length);
                }
                if (jsBugs.length > 0) {
                    const jsKeywords = jsBugs.slice(0, 3).map(b => b.substring(0, 50)).join(', ');
                    this.emitSearched(sendSSE, 'huda', `JS: ${jsKeywords}`, jsBugs.length);
                }

                // 🆕 إصلاح مستهدف بالملف والسطر (مش إعادة كتابة كاملة)
                if (jsBugs.length > 0) {
                    const fixResult = await this.runAgent('genius', BuildPhases.CODING,
                        this.promptTargetedFix(ctx, jsBugs), sendSSE, ctx.isEnglish ? `is fixing ${jsBugs.length} JS issue(s)` : `يصلح ${jsBugs.length} مشكلة JS`, ctx.isEnglish);
                    this.applyAgentOutput(ctx, fixResult, 'genius', sendSSE);
                }
                if (cssbugs.length > 0) {
                    const fixResult = await this.runAgent('zainab', BuildPhases.CODING,
                        this.promptTargetedFix(ctx, cssbugs), sendSSE, ctx.isEnglish ? `is fixing ${cssbugs.length} CSS issue(s)` : `تصلح ${cssbugs.length} مشكلة CSS`, ctx.isEnglish);
                    this.applyAgentOutput(ctx, fixResult, 'zainab', sendSSE);
                }
            }

            // 🆕 التحسينات فقط في الجولة الأولى وبشكل مستهدف
            if (issues.enhancements.length > 0 && round === 1) {
                const topEnhancements = issues.enhancements.slice(0, 2); // أهم 2 فقط
                const enhAgent = topEnhancements.some(e => /css|style|visual|hover|animation|transition|color/i.test(e)) ? 'zainab' : 'genius';
                const enhResult = await this.runAgent(enhAgent, BuildPhases.CODING,
                    this.promptTargetedFix(ctx, topEnhancements), sendSSE, ctx.isEnglish ? 'is implementing enhancements' : 'ينفذ التحسينات', ctx.isEnglish);
                this.applyAgentOutput(ctx, enhResult, enhAgent, sendSSE);
            }
        }

        // تحديث Task
        sendSSE({ type: 'plan_document', docType: 'task', title: 'Task List', content: this.buildTaskDocument(ctx, ['planning', 'architecture', 'design', 'coding', 'integration', 'review', 'testing']) });

        // ── نور: الموافقة النهائية الصامتة ──
        // 🆕 تمرير silentSendSSE لضمان حجب المخرجات التكرارية تماماً في الشات للوكيل نور
        const safeSilentSSE = (data) => {
            if (data && (data.type === 'agent_chunk' || data.type === 'agent_response')) {
                return; // حجب مخرجات نور النصية تماماً من الشات العام لإلغاء التكرار
            }
            if (typeof silentSendSSE === 'function') {
                silentSendSSE(data);
            }
        };
        await this.runAgent('nour', BuildPhases.APPROVAL,
            this.promptApproval(ctx, originalRequest), safeSilentSSE, ctx.isEnglish ? 'is reviewing and approving' : 'يراجع ويوافق', ctx.isEnglish);
    }

    // ═══════════════════════════════════════════════════════════════
    // 📝 REVIEW & TEST PROMPTS (Deep)
    // ═══════════════════════════════════════════════════════════════

    promptReview(ctx, originalRequest) {
        const isEnglish = ctx.isEnglish;
        const allCode = ctx.completedFiles
            .map(f => `--- ${f.file} ---\n${f.content?.substring(0, 3000) || ''}`)
            .join('\n\n');

        // 🆕 الملفات الأصلية بالسطر
        const existingCtx = formatFilesWithLineNumbers(ctx.existingFiles, isEnglish);

        if (isEnglish) {
            return `You are a strict and practical code reviewer. Review the following files thoroughly.

Original Request: "${originalRequest?.substring(0, 300) || 'Not specified'}"
${existingCtx ? `
📁 Original user files (before modifications):
${existingCtx}` : ''}

Modified Files:
${allCode}

Examine specifically:
1. Buttons without onclick/event handlers
2. Empty links (href="#" without handlers)
3. HTML elements without CSS (no styling)
4. CSS selectors not matching HTML elements
5. Defined functions that are never called
6. Variables used before they are defined
7. Missing images or icons
8. Missing responsive design
9. Improvements strictly within the context of the original request (e.g., missing hover effects, loading states, appropriate animations)

⚠️ Proposing new features outside the context of the original request is strictly forbidden.

Your response MUST follow this format:
BUGS:
- [filename : line] Precise description of the issue
ENHANCEMENTS:
- [filename : line] Description of the improvement in the context of the request
SCORE: X/10

If there are no issues, write: NO_ISSUES`;
        }

        return `أنتِ مراجعة كود صارمة وعملية. راجعي الملفات التالية بدقة.

الطلب الأصلي: "${originalRequest?.substring(0, 300) || 'غير محدد'}"
${existingCtx ? `
📁 الملفات الأصلية للمستخدم (قبل التعديل):
${existingCtx}` : ''}

الملفات المعدلة:
${allCode}

افحصي بالتحديد:
1. أزرار بدون onclick/event handler
2. روابط فاضية (href="#" بدون handler)
3. عناصر HTML بدون CSS (مفيش styling)
4. CSS selectors مش متطابقة مع HTML
5. Functions متعرفة بس مش مستدعاة
6. متغيرات مستخدمة قبل تعريفها
7. صور أو أيقونات ناقصة
8. Responsive design ناقص
9. تحسينات في سياق الطلب الأصلي فقط (مثل: hover effects ناقصة، loading states، animations مناسبة)

⚠️ ممنوع اقتراح features جديدة خارج سياق الطلب الأصلي.

الرد يجب يكون بالشكل:
BUGS:
- [اسم الملف : رقم السطر] وصف المشكلة بالتحديد
ENHANCEMENTS:
- [اسم الملف : رقم السطر] وصف التحسين في سياق الطلب
SCORE: X/10

لو مفيش مشاكل اكتبي: NO_ISSUES`;
    }

    promptTesting(ctx, originalRequest) {
        const allCode = ctx.completedFiles
            .map(f => `--- ${f.file} ---\n${f.content?.substring(0, 2000) || ''}`)
            .join('\n\n');

        if (ctx.isEnglish) {
            return `You are a highly precise QA/testing engineer. Inspect the following files functionally and visually.

Original Request: "${originalRequest?.substring(0, 300) || 'Not specified'}"

Files:
${allCode}

Functional Check:
1. Does every button/a tag have a working event handler?
2. Does every form have a submit handler?
3. Does every input have validation?
4. Potential JavaScript errors?
5. Are referenced DOM elements present?

Visual Check:
1. Are colors harmonious?
2. Is typography clear and readable?
3. Does responsive design work?
4. Are hover/active states present?
5. Is spacing consistent?

Response format:
ISSUES:
- [filename : line] Issue description
SUGGESTIONS:
- [filename : line] Suggestion strictly within the context of the request

If everything is perfect: ALL_CLEAR`;
        }

        return `أنت مهندس اختبار شديد الدقة. افحص الملفات التالية وظيفياً وبصرياً.

الطلب الأصلي: "${originalRequest?.substring(0, 300) || 'غير محدد'}"

الملفات:
${allCode}

الفحص الوظيفي:
1. كل button/a فيه event handler يشتغل؟
2. كل form عندها submit handler؟
3. كل input عنده validation؟
4. JavaScript errors محتملة؟
5. DOM elements مرجعية موجودة؟

الفحص البصري:
1. الألوان متناسقة؟
2. الـ typography واضح ومقري؟
3. Responsive يشتغل؟
4. Hover/Active states موجودة؟
5. التباعد (spacing) منتظم؟

الرد بالشكل:
ISSUES:
- [اسم الملف : رقم السطر] المشكلة
SUGGESTIONS:
- [اسم الملف : رقم السطر] الاقتراح في سياق الطلب فقط

لو كل شيء تمام: ALL_CLEAR`;
    }

    promptApproval(ctx, originalRequest) {
        if (ctx.isEnglish) {
            return `${ctx.completedFiles.length} file(s) built for the request: "${originalRequest?.substring(0, 200) || ''}".
Review notes: ${ctx.reviewNotes?.substring(0, 300) || 'No notes'}
Test report: ${ctx.testReport?.substring(0, 300) || 'No report'}

Your decision: approve or reject? With a brief reason.`;
        }
        return `${ctx.completedFiles.length} ملفات تم بناؤها للطلب: "${originalRequest?.substring(0, 200) || ''}".
ملاحظات المراجعة: ${ctx.reviewNotes?.substring(0, 300) || 'لا ملاحظات'}
نتيجة الاختبار: ${ctx.testReport?.substring(0, 300) || 'لا تقرير'}

قرارك: موافقة أم رفض؟ مع سبب مختصر.`;
    }

    // ═══════════════════════════════════════════════════════════════
    // 🛠️ FIX & ENHANCE PROMPTS
    // ═══════════════════════════════════════════════════════════════

    // 🆕 Prompt مستهدف: يطلب تعديلات بالسطر مش إعادة كتابة
    promptTargetedFix(ctx, issues) {
        const isEnglish = ctx.isEnglish;
        const issueList = issues.map((b, i) => `${i + 1}. ${b}`).join('\n');

        // 🆕 إرسال المناطق المعنية فقط (مش الكود كله)
        const relevantCode = ctx.completedFiles
            .map(f => {
                const lines = (f.content || '').split('\n');
                const totalLines = lines.length;
                // أرسل أول 200 سطر + آخر 50 سطر لو الملف كبير
                if (totalLines > 300) {
                    const head = lines.slice(0, 200).map((l, i) => `${i + 1}: ${l}`).join('\n');
                    const tail = lines.slice(-50).map((l, i) => `${totalLines - 50 + i + 1}: ${l}`).join('\n');
                    return `--- ${f.file} (${totalLines} ${isEnglish ? 'lines' : 'سطر'}) ---\n${head}\n... (${totalLines - 250} ${isEnglish ? 'lines hidden' : 'سطر مخفي'}) ...\n${tail}`;
                }
                return `--- ${f.file} (${totalLines} ${isEnglish ? 'lines' : 'سطر'}) ---\n` + lines.map((l, i) => `${i + 1}: ${l}`).join('\n');
            }).join('\n\n');

        if (isEnglish) {
            return `You are an expert and precise developer. Modify only the required parts without rewriting the entire file.

Required issues/improvements:
${issueList}

Current code (with line numbers):
${relevantCode}

⚠️ **Strict Rules:**
- Use \`<EDIT>\` to modify specific parts (preferred and faster)
- Use \`<FILE>\` only if the file is completely new or requires a complete rewrite
- Do not delete working code
- Do not invent new features

Output formats:

**For partial edits (preferred):**
<EDIT file="app.js" startLine="45" endLine="52">
New code for lines 45-52
</EDIT>

**For a completely new file:**
<FILE path="newfile.js">
Full Code Here
</FILE>`;
        }

        return `أنت مبرمج خبير ودقيق. عدّل الأجزاء المطلوبة فقط بدون إعادة كتابة الملف كله.

المشاكل/التحسينات المطلوبة:
${issueList}

الكود الحالي (بأرقام السطور):
${relevantCode}

⚠️ **قواعد صارمة:**
- استخدم \`<EDIT>\` لتعديل أجزاء محددة (الأفضل والأسرع)
- استخدم \`<FILE>\` فقط إذا كان الملف جديد تماماً أو يحتاج إعادة كتابة كاملة
- لا تمسح كود شغال
- لا تخترع features جديدة

تنسيقات الإخراج:

**للتعديل الجزئي (مفضل):**
<EDIT file="app.js" startLine="45" endLine="52">
الكود الجديد للأسطر 45-52
</EDIT>

**لملف جديد بالكامل:**
<FILE path="newfile.js">
الكود الكامل
</FILE>`;
    }
    // ═══════════════════════════════════════════════════════════════
    // 🔍 PARSE REVIEW RESULTS
    // ═══════════════════════════════════════════════════════════════

    parseReviewIssues(reviewResult, testResult) {
        const combined = `${reviewResult || ''}\n${testResult || ''}`;
        const bugs = [];
        const enhancements = [];

        // لو مفيش مشاكل
        if (/NO_ISSUES|ALL_CLEAR/i.test(combined) && !/BUGS:|ISSUES:/i.test(combined)) {
            return { bugs, enhancements, diagnostics: [] };
        }

        // 🆕 VS Code Diagnostics - استخراج file:line من كل مشكلة
        const diagnostics = [];
        const fileLineRegex = /\[([^\]]+?)\s*:\s*(\d+)\]/;

        // استخراج الأخطاء
        const bugSection = combined.match(/BUGS:\s*\n([\s\S]*?)(?=ENHANCEMENTS:|SCORE:|ISSUES:|SUGGESTIONS:|$)/i);
        if (bugSection) {
            const lines = bugSection[1].split('\n').filter(l => l.trim().startsWith('-'));
            lines.forEach(l => {
                const text = l.replace(/^-\s*/, '').trim();
                bugs.push(text);
                // 🆕 Extract [filename : line] for VS Code markers
                const match = fileLineRegex.exec(text);
                if (match) {
                    diagnostics.push({
                        file: match[1].trim(),
                        line: parseInt(match[2]),
                        col: 1,
                        message: text.replace(fileLineRegex, '').trim(),
                        severity: 'error'
                    });
                }
            });
        }

        // استخراج Issues من ياسر
        const issueSection = combined.match(/ISSUES:\s*\n([\s\S]*?)(?=SUGGESTIONS:|$)/i);
        if (issueSection) {
            const lines = issueSection[1].split('\n').filter(l => l.trim().startsWith('-'));
            lines.forEach(l => {
                const issue = l.replace(/^-\s*/, '').trim();
                if (issue && !bugs.includes(issue)) {
                    bugs.push(issue);
                    const match = fileLineRegex.exec(issue);
                    if (match) {
                        diagnostics.push({
                            file: match[1].trim(),
                            line: parseInt(match[2]),
                            col: 1,
                            message: issue.replace(fileLineRegex, '').trim(),
                            severity: 'error'
                        });
                    }
                }
            });
        }

        // استخراج التحسينات
        const enhSection = combined.match(/ENHANCEMENTS:\s*\n([\s\S]*?)(?=SCORE:|$)/i);
        if (enhSection) {
            const lines = enhSection[1].split('\n').filter(l => l.trim().startsWith('-'));
            lines.forEach(l => {
                const text = l.replace(/^-\s*/, '').trim();
                enhancements.push(text);
                const match = fileLineRegex.exec(text);
                if (match) {
                    diagnostics.push({
                        file: match[1].trim(),
                        line: parseInt(match[2]),
                        col: 1,
                        message: text.replace(fileLineRegex, '').trim(),
                        severity: 'warning'
                    });
                }
            });
        }

        // استخراج Suggestions من ياسر
        const sugSection = combined.match(/SUGGESTIONS:\s*\n([\s\S]*?)$/i);
        if (sugSection) {
            const lines = sugSection[1].split('\n').filter(l => l.trim().startsWith('-'));
            lines.forEach(l => {
                const sug = l.replace(/^-\s*/, '').trim();
                if (sug && !enhancements.includes(sug)) {
                    enhancements.push(sug);
                    const match = fileLineRegex.exec(sug);
                    if (match) {
                        diagnostics.push({
                            file: match[1].trim(),
                            line: parseInt(match[2]),
                            col: 1,
                            message: sug.replace(fileLineRegex, '').trim(),
                            severity: 'info'
                        });
                    }
                }
            });
        }

        log(`[ReviewLoop] 🔍 Parsed: ${bugs.length} bugs, ${enhancements.length} enhancements, ${diagnostics.length} diagnostics`);
        return { bugs: bugs.slice(0, 8), enhancements: enhancements.slice(0, 5), diagnostics };
    }

    // ═══════════════════════════════════════════════════════════════
    // 🛠️ UTILITY
    // ═══════════════════════════════════════════════════════════════

    parseFileAssignments(planText) {
        const assignments = {};
        if (!planText) return assignments;
        const regex = /[-•]\s*([^\s→]+\.\w+)\s*→\s*(\w+)/gi;
        let match;
        while ((match = regex.exec(planText)) !== null) {
            assignments[match[1].trim()] = match[2].trim().toLowerCase();
        }
        log(`[Orchestrator] 📋 Assignments: ${JSON.stringify(assignments)}`);
        return assignments;
    }

    normalizeFileAssignments(assignments, projectPath) {
        const normalized = {};
        if (!assignments) return normalized;

        const agentMap = {
            'أحمد': 'ahmed', 'ahmed': 'ahmed',
            'خالد': 'khalid', 'khalid': 'khalid',
            'ليلى': 'layla', 'layla': 'layla',
            'العبقري': 'genius', 'genius': 'genius', 'العبقرى': 'genius',
            'عمر': 'omar', 'omar': 'omar',
            'زينب': 'zainab', 'zainab': 'zainab',
            'هدى': 'huda', 'huda': 'huda',
            'ياسر': 'yasser', 'yasser': 'yasser',
            'سامي': 'sami', 'sami': 'sami', 'سامى': 'sami',
            'عمار': 'ammar', 'ammar': 'ammar',
            'نور': 'nour', 'nour': 'nour',
            'كريم': 'karim', 'karim': 'karim'
        };

        for (let [filePath, agentVal] of Object.entries(assignments)) {
            if (!filePath || !agentVal) continue;

            // Normalize path: if absolute path, make it relative
            let cleanPath = filePath.trim();
            if (projectPath) {
                const normPath = cleanPath.replace(/\\/g, '/');
                const normProj = projectPath.replace(/\\/g, '/');
                if (normPath.startsWith(normProj)) {
                    cleanPath = normPath.substring(normProj.length);
                }
            }
            cleanPath = cleanPath.replace(/^[/\\]+/, '');

            // Normalize agent value
            let cleanAgent = String(agentVal).trim().toLowerCase();
            if (agentMap[cleanAgent]) {
                cleanAgent = agentMap[cleanAgent];
            } else {
                for (const [arabic, eng] of Object.entries(agentMap)) {
                    if (cleanAgent.includes(arabic.toLowerCase()) || cleanAgent.includes(eng)) {
                        cleanAgent = eng;
                        break;
                    }
                }
            }

            normalized[cleanPath] = cleanAgent;
        }

        log(`[Orchestrator] 📋 Normalized Assignments: ${JSON.stringify(normalized)}`);
        return normalized;
    }

    // 🆕 معالجة مخرجات الوكيل: يدعم EDIT (تعديل جزئي) + FILE (ملف كامل)
    applyAgentOutput(ctx, result, agentId, sendSSE) {
        if (!result) return;

        // 1️⃣ أولاً: معالجة التعديلات الجزئية (EDIT tags)
        const editRegex = /<EDIT\s+file="([^"]+)"\s+startLine="(\d+)"\s+endLine="(\d+)"\s*>([\s\S]*?)<\/EDIT>/gi;
        let editMatch;
        let editCount = 0;

        while ((editMatch = editRegex.exec(result)) !== null) {
            const [, fileName, startStr, endStr, newCode] = editMatch;
            const startLine = parseInt(startStr);
            const endLine = parseInt(endStr);
            const cleanFile = this.validateFileName(fileName) || fileName;

            // 🧠 Organic: emit analyzed for the specific line range being examined
            this.emitAnalyzed(sendSSE, agentId, cleanFile, startLine, endLine);

            const fileIdx = ctx.completedFiles.findIndex(f => f.file === cleanFile);
            if (fileIdx < 0) {
                log(`[EDIT] ⚠️ File not found: ${cleanFile}`);
                continue;
            }

            const lines = ctx.completedFiles[fileIdx].content.split('\n');
            const oldLineCount = endLine - startLine + 1;
            const newLines = newCode.trim().split('\n');

            // تطبيق التعديل الجزئي
            lines.splice(startLine - 1, oldLineCount, ...newLines);
            ctx.completedFiles[fileIdx].content = lines.join('\n');
            ctx.completedFiles[fileIdx].by = agentId;

            // 🆕 تقرير مختصر وذكي
            const linesAdded = newLines.length;
            const linesRemoved = oldLineCount;
            const diff = linesAdded - linesRemoved;
            const diffText = diff > 0 ? `+${diff}` : diff < 0 ? `${diff}` : '±0';
            
            const msg = ctx.isEnglish
                ? `📝 \`${cleanFile}\` lines **${startLine}-${endLine}** → ${newLines.length} line(s) (${diffText})\n`
                : `📝 \`${cleanFile}\` سطر **${startLine}-${endLine}** → ${newLines.length} سطر (${diffText})\n`;
            this.chatMsg(sendSSE, msg, ctx.isEnglish);

            // 🧠 Organic: emit edited with REAL diff stats
            this.emitEdited(sendSSE, agentId, cleanFile, linesAdded, linesRemoved);

            // إرسال الملف المعدل للمحرر
            this.toEditor(sendSSE, cleanFile, ctx.completedFiles[fileIdx].content);
            editCount++;
        }

        // 2️⃣ ثانياً: معالجة الملفات الكاملة (FILE tags) - للملفات الجديدة فقط
        if (editCount === 0) {
            // لو ما لقينا EDIT tags، يعني الوكيل أرسل ملفات كاملة (fallback)
            this.collectFiles(ctx, result, agentId, sendSSE);
        }

        log(`[ApplyOutput] ${agentId}: ${editCount} targeted edits applied`);
    }

    collectFiles(ctx, result, agentId, sendSSE) {
        const files = this.extractFiles(result);
        for (const f of files) {
            const existingFile = (ctx.existingFiles || []).find(ef => ef.file === f.file)
                || ctx.completedFiles.find(cf => cf.file === f.file);
            const oldContent = existingFile?.content || null;

            const idx = ctx.completedFiles.findIndex(cf => cf.file === f.file);
            if (idx >= 0) ctx.completedFiles[idx] = { ...f, by: agentId };
            else ctx.completedFiles.push({ ...f, by: agentId });

            // ملف الكود → المحرر
            this.toEditor(sendSSE, f.file, f.content);

            const newLineCount = (f.content || '').split('\n').length;

            if (oldContent && oldContent !== f.content) {
                const oldLineCount = oldContent.split('\n').length;
                const report = this.generateDiffReport(oldContent, f.content, f.file, ctx.isEnglish);
                this.chatMsg(sendSSE, report, ctx.isEnglish);

                // 🧠 Organic: emit edited with REAL diff stats from actual content comparison
                const linesAdded = Math.max(0, newLineCount - oldLineCount);
                const linesRemoved = Math.max(0, oldLineCount - newLineCount);
                this.emitEdited(sendSSE, agentId, f.file, newLineCount, oldLineCount);
            } else if (!oldContent) {
                const msg = ctx.isEnglish
                    ? `\n📄 **New file:** \`${f.file}\` *(${newLineCount} line(s))*\n`
                    : `\n📄 **ملف جديد:** \`${f.file}\` *(${newLineCount} سطر)*\n`;
                this.chatMsg(sendSSE, msg, ctx.isEnglish);

                // 📁 New file → emitCreated (not emitEdited)
                this.emitCreated(sendSSE, agentId, f.file, newLineCount);
            }
        }
    }

    // ═══════════════════════════════════════════════════════════════
    // 📊 DIFF REPORT - تقرير الفروقات بالسطر
    // ═══════════════════════════════════════════════════════════════

    generateDiffReport(oldContent, newContent, fileName, isEnglish = false) {
        const oldLines = (oldContent || '').split('\n');
        const newLines = (newContent || '').split('\n');

        let added = 0;
        let removed = 0;
        const changes = [];

        const maxLen = Math.max(oldLines.length, newLines.length);
        let changeStart = null;

        for (let i = 0; i < maxLen; i++) {
            const oldLine = i < oldLines.length ? oldLines[i] : undefined;
            const newLine = i < newLines.length ? newLines[i] : undefined;

            if (oldLine !== newLine) {
                if (changeStart === null) changeStart = i + 1;
                if (oldLine === undefined) added++;
                else if (newLine === undefined) removed++;
                else { added++; removed++; }
            } else {
                if (changeStart !== null) {
                    const type = added > removed ? 'added' : removed > added ? 'removed' : 'modified';
                    changes.push({ from: changeStart, to: i, type });
                    changeStart = null;
                }
            }
        }
        if (changeStart !== null) {
            changes.push({ from: changeStart, to: maxLen, type: 'modified' });
        }

        // بناء التقرير بالـ Markdown
        let report = isEnglish
            ? `\n---\n\n📝 **Modified:** \`${fileName}\`\n\n`
            : `\n---\n\n📝 **تعديل:** \`${fileName}\`\n\n`;

        report += `| | |\n|---|---|\n`;
        report += isEnglish
            ? `| 🟢 Line(s) added | **+${added}** |\n| 🔴 Line(s) removed | **-${removed}** |\n\n`
            : `| 🟢 سطر مضاف | **+${added}** |\n| 🔴 سطر محذوف | **-${removed}** |\n\n`;

        const showChanges = changes.slice(0, 5);
        if (showChanges.length > 0) {
            report += isEnglish ? `**Modified regions:**\n\n` : `**المناطق المعدلة:**\n\n`;
            for (const ch of showChanges) {
                const icon = ch.type === 'added' ? '🟢' : ch.type === 'removed' ? '🔴' : '🟡';
                if (isEnglish) {
                    report += `- ${icon} line(s) **${ch.from}**→**${ch.to}**\n`;
                } else {
                    report += `- ${icon} سطر **${ch.from}**→**${ch.to}**\n`;
                }
            }
        }
        if (changes.length > 5) {
            report += isEnglish
                ? `\n> ... and **${changes.length - 5}** other regions\n`
                : `\n> ... و **${changes.length - 5}** مناطق أخرى\n`;
        }

        return report;
    }

    extractFiles(result) {
        if (!result) return [];
        const files = [];
        const xmlRegex = /<FILE\s+path="([^"]+)">([\s\S]*?)<\/FILE>/g;
        let match;
        while ((match = xmlRegex.exec(result)) !== null) {
            const file = this.validateFileName(match[1]) || match[1];
            const content = this.cleanGeneratedCode(match[2].trim());
            if (content.length > 10) files.push({ file, content });
        }
        if (files.length === 0) {
            const mdRegex = /```\w*\s*\/\/\s*(\S+\.\w+)\n([\s\S]*?)```/g;
            while ((match = mdRegex.exec(result)) !== null) {
                files.push({ file: match[1], content: match[2].trim() });
            }
        }
        return files;
    }

    cleanGeneratedCode(code) {
        if (!code || typeof code !== 'string') return code;
        return code.replace(/<\/>/g, '').replace(/<\/\w+\/>/g, '').replace(/^\n+/, '').trimEnd();
    }

    validateFileName(filename) {
        if (!filename || typeof filename !== 'string') return null;
        let cleanName = filename.trim().replace(/[<>:"|?*]/g, '');
        const lastDot = cleanName.lastIndexOf('.');
        if (lastDot === -1 || lastDot === cleanName.length - 1) cleanName += '.html';
        const ext = cleanName.substring(cleanName.lastIndexOf('.')).toLowerCase();
        if (!this.ALLOWED_EXTENSIONS.includes(ext)) {
            cleanName = ext.includes('js') ? cleanName.replace(/\.\w+$/, '.js') : cleanName.replace(/\.\w+$/, '.html');
        }
        return cleanName;
    }
}

const orchestrator = new MultiAgentOrchestrator();
export { orchestrator, MultiAgentOrchestrator };
export default orchestrator;
