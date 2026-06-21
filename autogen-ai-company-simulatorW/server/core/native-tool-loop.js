// core/native-tool-loop.js
// ═══════════════════════════════════════════════════════════════════
// 🔧 UNIVERSAL NATIVE TOOL LOOP — OpenAI-compatible function calling
// Works with: GPT-5.x, Claude (freemodel), Kimi, Nex-N2-Pro, etc.
// Uses /chat/completions with tool_calls — no XML parsing needed.
// ═══════════════════════════════════════════════════════════════════

import { log } from '../utils/logging.js';
import { toolPendingMap, toolDoneMap } from '../utils/tool-mappings.js';
import { chatWithModel } from './llm.js';
import { MODELS, OPENAI_MODEL_ID, resolveProvider } from '../config/models.config.js';
import {
	verifyReasoningGate,
	checkAndInstallDeps,
	checkPlanAdherence,
	verifyStepOutput,
	verifyTaskCompletion
} from '../utils/agent-gates.js';
import { prepareAgentContext } from './llm.js';

const MAX_ITERATIONS = 10;
const OUTPUT_MAX_CHARS = 12_000;

const FILE_TOOLS = new Set([
	'write_to_file', 'write_file', 'replace_file_content', 'edit_file',
	'multi_edit', 'multi_replace_file_content'
]);

// ── Models that support native function calling via OpenAI format ──
const NATIVE_CAPABLE_PROVIDERS = new Set([
	'freemodel',       // gpt-5.x
	'freemodel-claude',// claude-opus/sonnet
	'cloudflare',      // kimi, llama
	'nvidia',          // minimax
	'openrouter',      // nex-n2-pro, gemma-4
]);

/**
 * Check if a model/provider supports native OpenAI-format function calling.
 * Gemini is handled separately by gemini-native-loop.js
 */
export function supportsNativeFunctionCalling(modelId) {
	if (!modelId) return false;
	const resolved = resolveProvider(modelId);
	return NATIVE_CAPABLE_PROVIDERS.has(resolved.provider);
}

/**
 * Run a multi-turn ReAct loop using OpenAI-compatible native function calling.
 * For Gemini use runGeminiNativeToolLoop() instead.
 *
 * @param {object} params
 * @param {string} params.agentKey
 * @param {object[]} params.messages
 * @param {import('../tools/ToolManager.js').ToolManager} params.toolManager
 * @param {object} params.context - { sse, workspacePath, nativeApply, agentId, agentName, sid, pendingTerminalCommands }
 * @param {object} [params.options]
 */
export async function runNativeToolLoop({
	agentKey,
	messages,
	toolManager,
	context,
	options = {}
}) {
	const {
		sse,
		workspacePath,
		nativeApply,
		agentId,
		agentName,
		sid,
		pendingTerminalCommands
	} = context;

	const sendSSE = context.sendSSE || ((payload) => sse?.send?.(payload));
	const streamChunk = context.streamChunk || ((text) => sse?.chunk?.(text));

	const { finalMessages, chatMode } = await prepareAgentContext(agentKey, messages, {
		...options,
		nativeToolsMode: true
	});

	const model = options.model || OPENAI_MODEL_ID || MODELS.FALLBACK || MODELS.CHAT;
	const tools = toolManager.getOpenAITools();

	let workingMessages = [...finalMessages];
	let fullText = '';
	let fileOpsEmitted = 0;
	let hasRunSelfCheck = false;

	log(`[NativeToolLoop] 🔧 Starting | model=${model} | tools=${tools.length}`);

	for (let i = 0; i < MAX_ITERATIONS; i++) {
		let data;
		try {
			// Use chatWithModel with tools injected via options
			data = await _chatWithTools(model, workingMessages, tools, {
				temperature: chatMode === 'fast' ? 0.7 : 0.3,
			});
		} catch (err) {
			log(`[NativeToolLoop] ❌ API error on iteration ${i}: ${err.message}`);
			throw err;
		}

		const choice = data.choices?.[0];
		if (!choice?.message) {
			log('[NativeToolLoop] ⚠️ Empty API choice — stopping');
			break;
		}

		const msg = choice.message;

		if (msg.content) {
			fullText += msg.content;
			streamChunk(msg.content);
		}

		const toolCalls = msg.tool_calls;
		const finishReason = choice.finish_reason;

		// No tool calls → task complete or chat-only
		if (!toolCalls?.length || finishReason === 'stop') {
			if (fileOpsEmitted === 0 || options.intent === 'chat' || (i === 0 && !toolCalls?.length)) {
				log('[NativeToolLoop] 💬 No file mutations, chat intent, or no tools called — returning immediately');
				sendSSE({ type: 'task_complete', agentId: agentId || agentKey, agentName: agentName || agentKey, status: 'success' });
				return { text: fullText, fileOpsEmitted, iterations: i + 1 };
			}

			// One skeptical self-check before marking complete
			if (!hasRunSelfCheck) {
				hasRunSelfCheck = true;
				workingMessages.push({
					role: 'user',
					content: `Before marking this task complete, do a skeptical self-check:
1. Did I actually test this or assume it works?
2. Did I read the actual file or rely on stale memory?
3. Are there edge cases I ignored?
Answer honestly and run any necessary tools to verify.`
				});
				log('[NativeToolLoop] 🔍 Injected self-check prompt');
				continue;
			}

			const verifyResult = await verifyTaskCompletion(workingMessages, { sid, workspacePath });
			if (!verifyResult.verified) {
				const failCount = workingMessages.filter(m =>
					m.role === 'user' && m.content.includes('❌ Verification failed:')).length;
				if (failCount < 2) {
					workingMessages.push({
						role: 'user',
						content: `❌ Verification failed: ${verifyResult.reason}. Please run verification commands or fix the code before completing.`
					});
					continue;
				}
				log('[NativeToolLoop] ⚠️ Verification failed multiple times — allowing completion');
			}

			log(`[NativeToolLoop] ✅ Complete | iterations=${i + 1} | fileOps=${fileOpsEmitted}`);
			sendSSE({ type: 'task_complete', agentId: agentId || agentKey, agentName: agentName || agentKey, status: 'success' });
			return { text: fullText, fileOpsEmitted, iterations: i + 1 };
		}

		// Push assistant turn with tool_calls
		workingMessages.push({
			role: 'assistant',
			content: msg.content ?? null,
			tool_calls: toolCalls
		});

		// Execute each tool call
		for (const tc of toolCalls) {
			const toolName = tc.function?.name;
			let args = {};

			try {
				args = JSON.parse(tc.function?.arguments || '{}');
			} catch (parseErr) {
				log(`[NativeToolLoop] ❌ JSON parse failed for ${toolName}: ${parseErr.message}`);
				workingMessages.push({ role: 'tool', tool_call_id: tc.id, content: `JSON parse error: ${parseErr.message}` });
				continue;
			}

			// Gate 1: Plan adherence
			const adherence = await checkPlanAdherence(toolName, args, workingMessages, { sid, workspacePath });
			if (!adherence.aligned) {
				log(`[NativeToolLoop] 🛡️ Plan deviation blocked ${toolName}: ${adherence.reason}`);
				workingMessages.push({ role: 'tool', tool_call_id: tc.id, content: adherence.reason });
				continue;
			}

			// Gate 2: Reasoning gate
			const gateResult = await verifyReasoningGate({ toolName, params: args, messages: workingMessages, context: { sid, workspacePath } });
			if (!gateResult.allowed) {
				log(`[NativeToolLoop] 🛡️ Reasoning gate blocked ${toolName}: ${gateResult.reason}`);
				workingMessages.push({ role: 'tool', tool_call_id: tc.id, content: gateResult.reason });
				continue;
			}

			// Gate 3: Dependency pre-flight
			await checkAndInstallDeps(toolName, args, workspacePath);

			log(`[NativeToolLoop] 🛠️ ${toolName}`);

			const pendingInfo = toolPendingMap[toolName] || { type: 'agent_activity', label: `Executing ${toolName}` };
			const filePath = args.path || args.TargetFile || args.AbsolutePath || args.DirectoryPath || args.file;
			const activityId = `act_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

			sendSSE({
				id: activityId,
				type: pendingInfo.type,
				agentId: agentId || agentKey,
				agentName: agentName || agentKey,
				action: toolName,
				label: pendingInfo.label,
				text: pendingInfo.label,
				status: 'pending',
				file: filePath,
				query: args.query || args.Query || args.name,
				command: args.command || args.CommandLine
			});

			let toolEmittedOwnEvent = false;
			const toolSendSSE = (payload) => {
				if (payload.type && payload.type !== 'agent_activity' && payload.type !== 'intent_detected') {
					toolEmittedOwnEvent = true;
				}
				sendSSE({ id: activityId, ...payload });
			};

			let result;
			try {
				result = await toolManager.executeTool(
					toolName,
					{ ...args, workspacePath },
					{
						sendSSE: toolSendSSE,
						streamChunk,
						workspacePath,
						agentId: agentId || agentKey,
						agentName: agentName || agentKey,
						nativeApply: nativeApply === true,
						pendingTerminalCommands,
						sid
					}
				);
			} catch (execErr) {
				result = { success: false, output: execErr.message };
			}

			if (result?.success !== false && FILE_TOOLS.has(toolName)) {
				fileOpsEmitted++;
			}

			let output = typeof result?.output === 'string'
				? result.output
				: JSON.stringify(result ?? {});

			// Gate 4: Step output validation
			output = await verifyStepOutput(toolName, args, output, { sid, workspacePath });

			workingMessages.push({
				role: 'tool',
				tool_call_id: tc.id,
				content: output.length > OUTPUT_MAX_CHARS
					? output.slice(0, OUTPUT_MAX_CHARS) + '\n...(truncated)'
					: output
			});

			// Emit completion event only if tool didn't self-emit
			if (!toolEmittedOwnEvent) {
				const doneInfo = toolDoneMap[toolName]
					? toolDoneMap[toolName](args)
					: { type: pendingInfo.type, label: toolName, file: filePath };

				sendSSE({
					id: activityId,
					type: doneInfo.type,
					agentId: agentId || agentKey,
					agentName: agentName || agentKey,
					label: doneInfo.label,
					status: 'done',
					success: result?.success !== false,
					file: doneInfo.file || filePath,
					language: doneInfo.language || (filePath ? (filePath.split('.').pop() || '').toUpperCase() : undefined),
					query: args.query || args.Query || args.name,
					resultsCount: result?.resultsCount,
					command: args.command || args.CommandLine,
					text: output.slice(0, 300)
				});
			}
		}
	}

	log(`[NativeToolLoop] ⚠️ Max iterations (${MAX_ITERATIONS}) reached`);
	return { text: fullText, fileOpsEmitted, iterations: MAX_ITERATIONS, maxedOut: true };
}

// ── Internal: call OpenAI-compatible /chat/completions with tools ──
async function _chatWithTools(model, messages, tools, opts = {}) {
	const { resolveProvider, state } = await import('../config/models.config.js');
	const resolved = resolveProvider(model);
	const chatUrl = `${resolved.baseUrl}/chat/completions`;

	const payload = JSON.stringify({
		model: resolved.model,
		messages,
		tools: tools.length > 0 ? tools : undefined,
		tool_choice: tools.length > 0 ? 'auto' : undefined,
		stream: false,
		max_tokens: 32768,
		temperature: opts.temperature ?? 0.3
	});

	const headers = {
		'Content-Type': 'application/json',
		'Authorization': `Bearer ${resolved.apiKey || state.OPENAI_API_KEY}`,
		...resolved.extraHeaders
	};

	const controller = new AbortController();
	// 20min HTTP timeout: large codegen tasks can take longer than 10min.
	const timeoutId = setTimeout(() => controller.abort(), 20 * 60 * 1000);

	try {
		const response = await fetch(chatUrl, { method: 'POST', headers, body: payload, signal: controller.signal });

		if (!response.ok) {
			const body = await response.text();
			throw new Error(`HTTP ${response.status}: ${body.slice(0, 300)}`);
		}

		return response.json();
	} finally {
		clearTimeout(timeoutId);
	}
}
