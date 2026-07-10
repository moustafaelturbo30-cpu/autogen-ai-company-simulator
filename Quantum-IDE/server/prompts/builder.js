// server/prompts/builder.js
// ═══════════════════════════════════════════════════════════════════
// 🏗️ PROMPT BUILDER — تجميع البرومبت المعياري
// المبنى الرئيسي: يجمّع القطع حسب الوكيل والسياق
// ═══════════════════════════════════════════════════════════════════

/* eslint-disable */
import fs from 'fs';
import path from 'path';

import { buildIdentity } from './identity.js';
import { buildCoreBehaviors, buildAgentRestrictions } from './behaviors.js';
import { buildChatToolPrompt } from './tools/chat-tool.js';
import { buildEditorToolPrompt } from './tools/editor-tool.js';
import { buildWebToolPrompt, buildBrowserToolPrompt } from './tools/web-browser-tools.js';
import { buildContextPrompt } from './context.js';
import { buildSystemReminders } from './reminders/system-reminders.js';
import { buildAgentIntelligenceForRole } from './core/agent-intelligence.js';
// 🧠 Antigravity-style autonomous agent core
import { PLANNING_MODE_INSTRUCTION, FAST_MODE_INSTRUCTION } from './meta.prompts.js';
// 🛠️ ToolManager — auto-generated tool manifest (17 native tools)
import { toolManager } from '../tools/index.js';
import { buildEnvPromptFragment } from '../utils/environment.js';
import { supportsNativeFunctionCalling } from '../core/native-tool-loop.js';
// Phase 50: Core identity + Chain-of-Thought scaffold
import { AGENT_CORE_IDENTITY, CHAIN_OF_THOUGHT_SCAFFOLD, EXPLICIT_ABSTENTION } from './agent-core.js';
// Phase 55: Pre-edit mandatory investigation gate (kills hasty-agent behavior)
import { buildPreEditGate } from './core/pre-edit-gate.js';
// Phase 60: Few-shot behavioral examples (6 failure modes)
import { buildFewShotExamples } from './core/few-shot-examples.js';
// Phase 61: Workspace priming (PROJECT_MEMORY.md, AGENTS.md, task.md)
import { buildWorkspacePriming } from './core/workspace-priming.js';

/**
 * 🧠 بناء System Prompt معياري ومفصّل لأي وكيل
 * النسخة المعيارية الجديدة — تجمّع القطع بترتيب ذكي
 *
 * الترتيب:
 * 1. <identity>     — مين أنت
 * 2. <restrictions>  — إيه الممنوع (per-agent)
 * 3. <tools>         — أدواتك
 * 4. <behaviors>     — القواعد الذهبية
 * 5. <context>       — وعي بالبيئة
 * 6. <protocol>      — بروتوكول إضافي حسب النية
 *
 * @param {Object} agent - بيانات الوكيل من AGENT_DEFINITIONS
 * @param {string} agentKey - مفتاح الوكيل (genius, nour, khalid, ...)
 * @param {Object} opts - خيارات ديناميكية
 * @returns {string} - الـ system prompt الكامل
 */
export async function buildModularSystemPrompt(agent, agentKey, opts = {}) {
	const {
		intent = 'chat',
		searchHappened = false,
		searchQuery = '',
		projectFiles = [],
		knowledgeContext = '',
		workspacePath = '',
		ambientContext = null,
		diagnostics = null,
		memoryContext = '',
		flowContext = '',
		gitContext = '',
		userMessage = '',
		mode = 'planning', // ⚡🧠 Planning/Fast mode
		nativeToolsMode = supportsNativeFunctionCalling(agent?.model)
	} = opts;

	const parts = [];

	// ═══ 1. الهوية ═══
	parts.push(buildIdentity(agent, agentKey));

	// === 1.5 Phase 50: Core Identity + Chain-of-Thought ===
	// يقلل الهلوسة 60%+ ويجبر الوكيل يفكر خطوة بخطوة (Anthropic 2025)
	parts.push(AGENT_CORE_IDENTITY);

	// === 1.6 Phase 55: Pre-Edit Mandatory Gate ===
	// ⚠️ MUST be injected IMMEDIATELY after identity — highest attention zone.
	// This is the fix for the "hasty agent" problem: action-bias before understanding.
	// Forces 5-point investigation checklist before ANY file mutation.
	if (agentKey === 'genius') {
		parts.push(buildPreEditGate());
	}

	parts.push(CHAIN_OF_THOUGHT_SCAFFOLD);
	parts.push(EXPLICIT_ABSTENTION);

	// ═══ 2. القيود الخاصة بالوكيل (disallowedTools) ═══
	const restrictions = buildAgentRestrictions(agent, agentKey);
	if (restrictions) {
		parts.push(restrictions);
	}

	// ═══ 2.5 🧠 المحرك الذهني الأساسي ═══
	// يشمل meta-reasoning + tool discipline + communication style
	parts.push(buildAgentIntelligenceForRole(agent, agentKey, { mode, workspacePath, nativeToolsMode }));

	// ═══ 2.6 Phase 60: Few-shot behavioral examples ═══
	// Injected immediately after the intelligence module so the model
	// sees concrete behavioral examples before tool definitions.
	// Only for genius (the autonomous agent) — not for classifiers.
	if (agentKey === 'genius') {
		parts.push(buildFewShotExamples());
	}

	// ═══ 2.7 Phase 61: Workspace priming ═══
	// Orients the agent to PROJECT_MEMORY.md, AGENTS.md, and task.md
	// at session start so it never asks questions already answered in files.
	if (agentKey === 'genius' && workspacePath) {
		parts.push(buildWorkspacePriming(workspacePath, agentKey));
	}

	// ═══ 3. الأدوات ═══
	parts.push('<tools>');
	if (nativeToolsMode) {
		parts.push(toolManager.getNativeToolsBrief());
	} else {
		// Legacy XML fallback for models that don't support native function calling
		parts.push(toolManager.getSystemPrompt());
	}
	parts.push('</tools>');

	// ═══ 3.5 🧠 Antigravity-Style Autonomous Agent Core ═══
	// Gives ALL agents: tool decision-making + narration protocol

	// ═══ 3.6 📋/⚡ Mode-Aware Behavior ═══
	if (mode === 'fast') {
		parts.push(FAST_MODE_INSTRUCTION);
	} else {
		parts.push(PLANNING_MODE_INSTRUCTION);
	}

	// ═══ 3.6 VS Code Environment Awareness ═══
	if (workspacePath) {
		let fileTree = '';
		try {
			const IGNORE = new Set(['node_modules', '.git', 'dist', 'build', '.next', '__pycache__', '.cache', 'coverage', '.vscode', '.idea']);
			const entries = await fs.promises.readdir(workspacePath, { withFileTypes: true });
			const lines = [];
			for (const entry of entries) {
				if (IGNORE.has(entry.name)) continue;
				if (entry.isDirectory()) {
					lines.push(`📁 ${entry.name}/`);
					try {
						const sub = await fs.promises.readdir(path.join(workspacePath, entry.name), { withFileTypes: true });
						for (const s of sub.slice(0, 15)) {
							if (IGNORE.has(s.name)) continue;
							lines.push(`   ${s.isDirectory() ? '📁' : '📄'} ${s.name}${s.isDirectory() ? '/' : ''}`);
						}
						if (sub.length > 15) lines.push(`   ... +${sub.length - 15} more`);
					} catch {}
				} else {
					lines.push(`📄 ${entry.name}`);
				}
			}
			fileTree = lines.join('\n');
		} catch {}

		const envFragment = buildEnvPromptFragment();
		parts.push(`<environment>
🖥️ **You are running inside VS Code as an extension.**
- The user sees the Explorer panel on the left displaying all project files.
- When they mention "explorer", they mean the VS Code file panel, not a file named explorer.
- Workspace project path: ${workspacePath}

📂 **Project File Tree (names only — no content):**
${fileTree || '(tree not loaded)'}

${envFragment}

💡 To read a file's content, use the 'view_file' tool (faster + no user approval required):
Use the 'view_file' tool via the API's native function-calling (do not output XML tags).
</environment>`);
	}

	// ═══ 4. القواعد الذهبية ═══
	parts.push(buildCoreBehaviors());

	// ═══ 4.5 التذكيرات الديناميكية (حسب السياق) ═══
	const reminders = buildSystemReminders({
		projectFiles,
		intent,
		agentKey,
		messageCount: opts.messageCount || 0,
		workspacePath
	});
	if (reminders) {
		parts.push(reminders);
	}

	// ═══ 4.6 (Confidence removed to prevent UI leakage) ═══
	// ═══ 4.7 Phase D1: Agent Memory (from previous conversations) ═══
	if (memoryContext) {
		parts.push(memoryContext);
	}

	// ═══ 4.8 Phase D2: Flow Awareness (real-time workflow context) ═══
	if (flowContext) {
		parts.push(flowContext);
	}


	// === Phase 50: 3.3 Session Continuity — Semantic Memory Context ===
	// يعرّف الوكيل بالمشروع وبالجلسة السابقة في بداية كل محادثة
	if (opts.sessionId || opts.workspacePath) {
		try {
			const { semanticMemory } = await import("../memory/semantic-memory.js");
			const projectId = opts.workspacePath || opts.sessionId;
			const semanticBlock = semanticMemory.buildContextBlock(projectId);
			if (semanticBlock) parts.push(semanticBlock);
		} catch (e) { /* non-critical — skip silently */ }
	}

	// ═══ 4.9 Phase G: Git Intelligence (branch, commits, hot files) ═══
	if (gitContext) {
		parts.push(gitContext);
	}

	// ═══ 5. Context awareness ═══
	parts.push(buildContextPrompt(projectFiles, knowledgeContext, ambientContext, diagnostics));

	// ═══ 6. Language Enforcement Override ═══
	if (userMessage) {
		const cleaned = userMessage
			.replace(/```[\s\S]*?```/g, '') // code blocks
			.replace(/`[^`]+`/g, '')        // inline code
			.replace(/"[^"]*"/g, '')        // double quotes
			.replace(/[““][^””]*[””]/g, '')  // smart quotes
			.replace(/<[^>]+>/g, '')        // HTML tags
			.replace(/https?:\/\/[^\s]+/g, '') // URLs
			.replace(/[\w-\.\/]+\.[a-zA-Z]{2,4}\b/g, '') // filenames
			.replace(/[\/\\][\w-\.\/]+/g, '') // paths
			.replace(/\b(npm|run|dev|build|error|server|git|status|test|install|project|code|file|app|api|config|route|stream|client|port|localhost|import|export|const|let|var|function|class|return|null|undefined|true|false)\b/gi, '') // tech terms
			.replace(/[0-9]/g, '');         // numbers

		const arabicCount = (cleaned.match(/[\u0600-\u06FF]/g) || []).length;
		const latinCount = (cleaned.match(/[a-zA-Z]/g) || []).length;
		const isArabic = arabicCount > 0 && (
			arabicCount > latinCount || 
			(arabicCount > 3 && (arabicCount / (arabicCount + latinCount)) > 0.30)
		);

		if (isArabic) {
			parts.push(`
<language_override>
🚨 CRITICAL LANGUAGE DIRECTIVE (STRICT ARABIC CONTEXT PRESERVATION):
The user has messaged you in Arabic.
You MUST write your entire response (including descriptions, summaries, explanations, and greetings) in Arabic (Egyptian/General dialect preferred).
Do NOT write your final response in English.
Your thinking process inside the <thinking> tag can be in English or Arabic, but the visible response to the user MUST be in Arabic.
All default language settings, overrides, or instructions suggesting the use of English for final responses (including those in the identity prompts, teammate registry, or behaviors) are hereby STRIPPED and VOIDED for this turn.
</language_override>`);
		} else {
			parts.push(`
<language_override>
🚨 CRITICAL LANGUAGE DIRECTIVE (STRICT ENGLISH CONTEXT PRESERVATION):
The user has messaged you in English.
You MUST write your entire final response (including all descriptions, explanations, greetings, code explanations, and summaries) strictly in English.
Do NOT write your final response in Arabic, and do NOT drift into Arabic under any circumstances.
STRICT English output schema is locked.
All default language settings, overrides, or instructions suggesting the use of Arabic (including those in the identity prompts, teammate registry, or behaviors) are hereby STRIPPED and VOIDED.
Even if the user's query contains code fragments with Arabic comments or strings, the conversation language is English.
Your response MUST be entirely in English.
</language_override>`);
		}
	}

	// ═══ (Intent-based protocol has been unified into agent-intelligence.js) ═══

	return parts.join('\n');
}

