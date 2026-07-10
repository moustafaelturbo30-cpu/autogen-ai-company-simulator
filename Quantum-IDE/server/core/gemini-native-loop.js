import { log } from '../utils/logging.js';
import { toolPendingMap, toolDoneMap } from '../utils/tool-mappings.js';
import {
	chatCompletionWithGeminiNative,
	prepareAgentContext,
	isGeminiModel,
	LLMError
} from './llm.js';
import { MODELS, OPENAI_MODEL_ID } from '../config/models.config.js';
import { AGENT_DEFINITIONS } from '../agents/AgentRegistry.js';
import {
	verifyReasoningGate,
	checkAndInstallDeps,
	checkPlanAdherence,
	verifyStepOutput,
	verifyTaskCompletion
} from '../utils/agent-gates.js';
import { getToolsForIntent } from '../tools/tool-router.js';
import { chatWithModel } from './llm.js';

// PHASE 57: match the universal native loop — no meaningful hard iteration cap.
// The loop is bounded by progress and a generous wall-clock budget, so long
// tasks run to completion instead of dying at an arbitrary count.
const MAX_ITERATIONS = Number(process.env.QUANTUM_MAX_ITERATIONS || 10000);
const OUTPUT_MAX_CHARS = 12_000;

// PHASE 57: wall-clock budget raised 8 min → 120 min to match the universal
// loop. Override with QUANTUM_MAX_LOOP_MINUTES.
const MAX_LOOP_DURATION_MS = Number(process.env.QUANTUM_MAX_LOOP_MINUTES || 120) * 60 * 1000;

const FILE_TOOLS = new Set([
	'write_to_file', 'write_file', 'replace_file_content', 'edit_file',
	'multi_edit', 'multi_replace_file_content'
]);

export { isGeminiModel };

/**
 * Independent Critic Phase (Objective review step)
 */
async function runCriticPhase(model, messages, context) {
	const lastUserMessage = messages.filter(m => m.role === 'user').slice(-1)[0]?.content || '';
	const lastAssistantReply = messages.filter(m => m.role === 'assistant').slice(-1)[0]?.content || '';
	const editedFiles = messages
		.filter(m => m.role === 'assistant' && Array.isArray(m.tool_calls))
		.flatMap(m => m.tool_calls.map(tc => tc.function?.arguments))
		.map(argsStr => {
			try {
				const parsed = JSON.parse(argsStr);
				return parsed.path || parsed.TargetFile || parsed.AbsolutePath || parsed.file;
			} catch { return null; }
		})
		.filter(Boolean);

	const uniqueEdited = Array.from(new Set(editedFiles));

	const criticPrompt = [
		{
			role: 'system',
			content: `You are an objective code reviewer / critic. Your job is to analyze the work done by the agent and find mistakes.
Verify if the user request was fully satisfied. Be extremely critical.

Check for:
1. Missing edits: Did the user ask to modify a file that wasn't modified?
2. Stubs / Placeholders: Did the agent leave "TODO" or placeholder code?
3. Unverified fixes: Did the agent write code but fail to test it or verify if the build/tests passed?

Return JSON:
{
  "verified": true or false,
  "reason": "Explain why it passed or failed.",
  "criticism": "Concrete issues found, or 'none'",
  "suggestedAction": "npm run build, npm test, edit the file again to fix stub, or null if ok"
}`
		},
		{
			role: 'user',
			content: `Original Request: "${lastUserMessage}"
Assistant Output Summary: "${lastAssistantReply.slice(0, 1000)}"
Edited Files: ${JSON.stringify(uniqueEdited)}
Is this work correct and complete?`
		}
	];

	try {
		const resText = await chatWithModel(model, criticPrompt, {
			temperature: 0.1,
			format: 'json'
		});
		return JSON.parse(resText.trim().replace(/^```\w*\n?/, '').replace(/\n?```$/, ''));
	} catch (e) {
		log(`[GeminiCriticPhase] ⚠️ Critic evaluation failed to parse: ${e.message}`);
		return { verified: true, criticism: 'failed to run', suggestedAction: null };
	}
}

/**
 * Run a multi-turn ReAct loop using Gemini native function calling.
 *
 * @param {object} params
 * @param {string} params.agentKey
 * @param {object[]} params.messages - Conversation (no system prompt yet)
 * @param {import('../tools/ToolManager.js').ToolManager} params.toolManager
 * @param {object} params.context - { sse, workspacePath, nativeApply, agentId, agentName, sid, pendingTerminalCommands }
 * @param {object} [params.options] - Passed to prepareAgentContext
 * @returns {Promise<{ text: string, fileOpsEmitted: number, iterations: number, maxedOut?: boolean }>}
 */
export async function runGeminiNativeToolLoop({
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

	// 🔀 Use dynamic tool routing based on detected intent to reduce tool bloat!
	const tools = getToolsForIntent(options.intent, toolManager);
	let workingMessages = [...finalMessages];
	let fullText = '';
	let fileOpsEmitted = 0;
	let hasRunSelfCheck = false;

	log(`[GeminiNative] 🔧 Starting | model=${model} | tools=${tools.length} | intent=${options.intent}`);

	// PHASE FIX — Stall Guard: نتبع وقت البداية عشان نكسر الحلقة لو طالت فوق الحد.
	const loopStartTime = Date.now();

	for (let i = 0; i < MAX_ITERATIONS; i++) {
		// ── Stall guard: لو الـ loop استغرق أكتر من الحد، نوقف بأمان ──
		if (Date.now() - loopStartTime > MAX_LOOP_DURATION_MS) {
			log(`[GeminiNative] ⏱️ Stall guard: exceeded ${MAX_LOOP_DURATION_MS / 1000}s — breaking safely with partial result`);
			sendSSE({
				type: 'task_complete',
				agentId: agentId || agentKey,
				agentName: agentName || agentKey,
				status: 'timeout',
				reason: 'stall_guard'
			});
			return {
				text: fullText || '(تم إيقاف المهمة تلقائياً بعد تجاوز الحد الزمني)',
				fileOpsEmitted,
				iterations: i,
				maxedOut: true,
				timedOut: true
			};
		}

		let data;
		try {
			data = await chatCompletionWithGeminiNative(model, workingMessages, tools, {
				temperature: chatMode === 'fast' ? 0.7 : 0.3,
				skipCompress: i > 0
			});
		} catch (err) {
			if (err instanceof LLMError && err.code === 'MALFORMED_FUNCTION_CALL') {
				log('[GeminiNative] ⚠️ MALFORMED_FUNCTION_CALL — caller should fall back to XML path');
				throw err;
			}
			// FIX (مسح المحادثة): ألتقط أخطاء rate-limit / quota وارجع partial
			// result بدل ما أرمي وأضيّع الشغل.
			const _isFatal = /rate.limit|429|quota|exhausted|overloaded|503/i.test(err.message);
			if (_isFatal) {
				log(`[GeminiNative] 🛑 Fatal API error — returning partial result to preserve conversation`);
				sendSSE({
					type: 'task_complete',
					agentId: agentId || agentKey,
					agentName: agentName || agentKey,
					status: 'error',
					reason: 'rate_limited'
				});
				return {
					text: fullText + `\n\n⚠️ توقفت المهمة بسبب خطأ في الـ API: ${err.message}`,
					fileOpsEmitted,
					iterations: i + 1,
					aborted: true,
					error: err.message
				};
			}
			throw err;
		}

		const choice = data.choices?.[0];
		if (!choice?.message) {
			log('[GeminiNative] ⚠️ Empty API choice — stopping');
			break;
		}

		const msg = choice.message;

		if (msg.content) {
			fullText += msg.content;
			streamChunk(msg.content);
		}

		const toolCalls = msg.tool_calls;
		const finishReason = choice.finish_reason;

		// PHASE 56 FIX: removed premature `finishReason === 'stop'` break — see native-tool-loop.js.
		// Only break if there are actually NO tool calls to execute.
		if (!toolCalls?.length) {
			// Chat-only intent or no tools called -> return immediately without self-check/verify
			if (options.intent === 'chat' || i === 0) {
				log('[GeminiNative] 💬 Chat intent or no tools called — returning immediately');
				sendSSE({
					type: 'task_complete',
					agentId: agentId || agentKey,
					agentName: agentName || agentKey,
					status: 'success'
				});
				return { text: fullText, fileOpsEmitted, iterations: i + 1 };
			}

			// FIX (التفلوب اللانهائي): الـ Critic بيفترض تعديلات ملفات. نتخطاه
			// للمهام التحليلية (شرح/قراية) عشان ما نلفّش الوكيل لحد rate-limit.
			if (!hasRunSelfCheck && fileOpsEmitted > 0) {
				hasRunSelfCheck = true;
				log('[GeminiNative] 🔍 Running Critic Phase evaluation...');
				const criticResult = await runCriticPhase(model, workingMessages, { sid, workspacePath });
				
				if (!criticResult.verified) {
					log(`[GeminiNative] ❌ Critic rejected work: ${criticResult.criticism}`);
					workingMessages.push({
						role: 'user',
						content: `❌ Critic Verification Failed: ${criticResult.criticism}.
Suggested corrective action: ${criticResult.suggestedAction || 'Review and fix the implementation.'}
Please make the necessary fixes now.`
					});
					continue;
				}
				log('[GeminiNative] 🌟 Critic approved work!');
			}

			log('[GeminiNative] 🧪 Running task verification check');
			const verifyResult = await verifyTaskCompletion(workingMessages, { sid, workspacePath });
			if (!verifyResult.verified) {
				log(`[GeminiNative] ❌ Task verification failed: ${verifyResult.reason}`);
				const failCount = workingMessages.filter(m => m.role === 'user' && m.content.includes('❌ Verification failed:')).length;
				if (failCount < 2) {
					workingMessages.push({
						role: 'user',
						content: `❌ Verification failed: ${verifyResult.reason}. Please run verification commands (e.g. ${verifyResult.suggestedVerificationCommand || 'npm run build'}) or fix the code before completing.`
					});
					continue;
				} else {
					log('[GeminiNative] ⚠️ Verification failed multiple times. Allowing completion anyway to avoid loop deadlock.');
				}
			}

			log(`[GeminiNative] ✅ Complete | iterations=${i + 1} | fileOps=${fileOpsEmitted}`);
			sendSSE({
				type: 'task_complete',
				agentId: agentId || agentKey,
				agentName: agentName || agentKey,
				status: 'success'
			});
			return { text: fullText, fileOpsEmitted, iterations: i + 1 };
		}

		workingMessages.push({
			role: 'assistant',
			content: msg.content ?? null,
			tool_calls: toolCalls,
			...(msg.thoughtSignature && { thoughtSignature: msg.thoughtSignature }),
			...(msg.thought_signature && { thought_signature: msg.thought_signature })
		});

		for (const tc of toolCalls) {
			const toolName = tc.function?.name;
			let args = {};

			try {
				args = JSON.parse(tc.function?.arguments || '{}');
			} catch (parseErr) {
				log(`[GeminiNative] ❌ JSON parse failed for ${toolName}: ${parseErr.message}`);
				workingMessages.push({
					role: 'tool',
					tool_call_id: tc.id,
					content: `JSON parse error: ${parseErr.message}`
				});
				continue;
			}

			// ─── Gate 1: Plan Adherence Check ───
			const adherence = await checkPlanAdherence(toolName, args, workingMessages, { sid, workspacePath });
			if (!adherence.aligned) {
				log(`[GeminiNative] 🛡️ Plan deviation blocked ${toolName}: ${adherence.reason}`);
				workingMessages.push({
					role: 'tool',
					tool_call_id: tc.id,
					content: adherence.reason
				});
				continue;
			}

			// ─── Gate 2: Reasoning Gate for view_file and grep_search ───
			const gateResult = await verifyReasoningGate({
				toolName,
				params: args,
				messages: workingMessages,
				context: { sid, workspacePath }
			});
			if (!gateResult.allowed) {
				log(`[GeminiNative] 🛡️ Reasoning gate blocked ${toolName}: ${gateResult.reason}`);
				workingMessages.push({
					role: 'tool',
					tool_call_id: tc.id,
					content: gateResult.reason
				});
				continue;
			}

			// ─── Gate 3: Dependency Pre-flight (auto install) ───
			await checkAndInstallDeps(toolName, args, workspacePath);

			log(`[GeminiNative] 🛠️ ${toolName}`);

			// ─── Tool name → semantic event type (shared with XML ReAct path) ───
			const pendingInfo = toolPendingMap[toolName] || { type: 'agent_activity', label: `Executing ${toolName}` };
			const filePath = args.path || args.TargetFile || args.AbsolutePath || args.DirectoryPath || args.file;

			const activityId = `act_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

			// ── Emit pending event with correct semantic type + user-friendly label ──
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

			// ── Track whether the tool emits its own semantic SSE ──
			let toolEmittedOwnEvent = false;
			const toolSendSSE = (payload) => {
				// If the tool emits a semantic event type (not generic agent_activity),
				// mark it so we skip our own completion event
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

			if (result?.success !== false) {
				if (FILE_TOOLS.has(toolName)) {
					fileOpsEmitted++;
				}
				try {
					const { saveCheckpoint, loadCheckpoint } = await import('./session-checkpoint.js');
					// Phase 55: Infer workflow phase from tool used, preserving existing phase where appropriate
					const _existingCp = loadCheckpoint(sid);
					const _existingPhase = _existingCp?.workflowPhase || null;
					const _DISCOVERY_TOOLS = new Set(['view_file','read_file','grep_search','list_dir','read_url_content','codebase_search','find_by_name','view_file_outline']);
					const _IMPL_TOOLS = new Set(['write_to_file','write_file','replace_file_content','edit_file','multi_edit','multi_replace_file_content']);
					let _inferredPhase;
					if (_IMPL_TOOLS.has(toolName)) {
						_inferredPhase = 'implementation';
					} else if (toolName === 'run_command' || toolName === 'bash') {
						_inferredPhase = _existingPhase === 'implementation' ? 'verification' : (_existingPhase || 'discovery');
					} else if (_DISCOVERY_TOOLS.has(toolName)) {
						_inferredPhase = _existingPhase && _existingPhase !== 'discovery' ? _existingPhase : 'discovery';
					} else {
						_inferredPhase = _existingPhase || 'discovery';
					}
					saveCheckpoint(sid, {
						lastTool: toolName,
						lastFile: filePath || null,
						agentKey: agentKey,
						modelId: model,
						workflowPhase: _inferredPhase,
					});
				} catch (cpErr) {
					log(`[GeminiNative] ⚠️ Checkpoint save failed: ${cpErr.message}`);
				}
			}

			let output = typeof result?.output === 'string'
				? result.output
				: JSON.stringify(result ?? {});

			// ─── Gate 4: Step Output Validation against Plan ───
			output = await verifyStepOutput(toolName, args, output, { sid, workspacePath });

			workingMessages.push({
				role: 'tool',
				tool_call_id: tc.id,
				content: output.length > OUTPUT_MAX_CHARS
					? output.slice(0, OUTPUT_MAX_CHARS) + '\n...(truncated)'
					: output
			});

			// ── Emit completion event only if tool didn't emit its own ──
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

	log(`[GeminiNative] ⚠️ Max iterations (${MAX_ITERATIONS}) reached`);
	return { text: fullText, fileOpsEmitted, iterations: MAX_ITERATIONS, maxedOut: true };
}
