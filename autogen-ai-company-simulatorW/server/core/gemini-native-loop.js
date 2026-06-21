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

const MAX_ITERATIONS = 20;
// Head+tail truncation: keeps first 6k (context) + last 4k (errors/final output).
// Guarantees build failures at the END of output are always visible to the agent.
const OUTPUT_HEAD_CHARS = 6_000;
const OUTPUT_TAIL_CHARS = 4_000;
const OUTPUT_MAX_CHARS  = OUTPUT_HEAD_CHARS + OUTPUT_TAIL_CHARS; // effective 10k cap

// PHASE FIX — Stall Guard: حد زمني إجمالي على حلقة ReAct لمنع التجمد.
// 4 دقائق كحد أقصى للمهمة الواحدة (يتجاوز الوقت → break بأمان ويرجع ما تم).
// الحد ده أعلى من الوقت اللازم للمهام الطبيعية، وأقل من حد التجمد الملحوظ.
// Stall guard: maximum wall-clock time per loop.
// Set high enough for large multi-file tasks (15 min).
// On timeout, we pause gracefully (recoverable) — NOT kill the task.
const MAX_LOOP_DURATION_MS = 15 * 60 * 1000;

const FILE_TOOLS = new Set([
	'write_to_file', 'write_file', 'replace_file_content', 'edit_file',
	'multi_edit', 'multi_replace_file_content'
]);

export { isGeminiModel };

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

/**
 * Smart head+tail truncation so the agent always sees both the beginning
 * (context / command echoed) AND the end (errors / final result) of long outputs.
 * This prevents build failures at the tail from being silently discarded.
 */
function _truncateOutput(output) {
	if (output.length <= OUTPUT_MAX_CHARS) return output;
	const head = output.slice(0, OUTPUT_HEAD_CHARS);
	const tail = output.slice(-OUTPUT_TAIL_CHARS);
	const skipped = output.length - OUTPUT_HEAD_CHARS - OUTPUT_TAIL_CHARS;
	return head + `\n\n... [${skipped} chars omitted — use grep_search or view_file to inspect specific sections] ...\n\n` + tail;
}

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

	const tools = toolManager.getOpenAITools();
	let workingMessages = [...finalMessages];
	let fullText = '';
	let fileOpsEmitted = 0;
	let hasRunSelfCheck = false;

	log(`[GeminiNative] 🔧 Starting | model=${model} | tools=${tools.length} | nativeApply=${!!nativeApply}`);

	// PHASE FIX — Stall Guard: نتبع وقت البداية عشان نكسر الحلقة لو طالت فوق الحد.
	const loopStartTime = Date.now();

	for (let i = 0; i < MAX_ITERATIONS; i++) {
		// ── Stall guard: لو الـ loop استغرق أكتر من الحد، نوقف بأمان ──
		if (Date.now() - loopStartTime > MAX_LOOP_DURATION_MS) {
			log(`[GeminiNative] ⏱️ Stall guard: exceeded ${MAX_LOOP_DURATION_MS / 1000}s — pausing gracefully (recoverable)`);
			// IMPORTANT: Do NOT send task_complete here — the task may be legitimately large.
			// Instead, surface a recoverable pause so the user can say 'continue'.
			sendSSE({
				type: 'agent_message',
				agentId: agentId || agentKey,
				agentName: agentName || agentKey,
				content: '⏸️ المهمة شغلت وقتًا أكثر من المتوقع. التقدم اللي تم اتحفظ. قولي "كمّل" عشان أكمل من حيث وقفت دون بدء من الأول.',
				recoverable: true,
				reason: 'time_limit_pause'
			});
			return {
				text: fullText,
				fileOpsEmitted,
				iterations: i,
				maxedOut: false,
				timedOut: true,
				recoverable: true
			};
		}

		let data;
		try {
			data = await chatCompletionWithGeminiNative(model, workingMessages, tools, {
				// Quality temperature: always 0.3 regardless of mode.
			// Fast mode means 'less ceremony', NOT 'less accuracy'.
			// Raising temperature in fast mode causes random/incorrect edits.
			temperature: 0.3,
				skipCompress: i > 0
			});
		} catch (err) {
			if (err instanceof LLMError && err.code === 'MALFORMED_FUNCTION_CALL') {
				log('[GeminiNative] ⚠️ MALFORMED_FUNCTION_CALL — caller should fall back to XML path');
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

		if (!toolCalls?.length || finishReason === 'stop') {
			// Chat-only intent, no tools called, or no files modified -> return immediately without self-check/verify
			if (fileOpsEmitted === 0 || options.intent === 'chat' || (i === 0 && !toolCalls?.length)) {
				log('[GeminiNative] 💬 No file mutations, chat intent, or no tools called — returning immediately');
				sendSSE({
					type: 'task_complete',
					agentId: agentId || agentKey,
					agentName: agentName || agentKey,
					status: 'success'
				});
				return { text: fullText, fileOpsEmitted, iterations: i + 1 };
			}

			if (!hasRunSelfCheck) {
				hasRunSelfCheck = true;
				workingMessages.push({
					role: 'user',
					content: `Before you mark this task as complete, perform a skeptical self-check:
1. Did I actually test this or assume it works?
2. Did I read the actual file or rely on stale memory?
3. Are there edge cases I ignored?
Answer these questions honestly and run any necessary tools to verify your assumptions.`
				});
				log('[GeminiNative] 🔍 Injected skeptical self-check prompt');
				continue;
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
				let rawArgs = tc.function?.arguments || '{}';
				if (rawArgs.trim().startsWith('```')) {
					rawArgs = rawArgs.trim().replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
				}
				args = JSON.parse(rawArgs);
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
			// Forward self-assessment nudge into conversation (tool still runs).
			if (gateResult.selfAssessment) {
				workingMessages.push({ role: 'user', content: gateResult.selfAssessment });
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

			if (result?.success !== false && FILE_TOOLS.has(toolName)) {
				fileOpsEmitted++;
			}

			let output = typeof result?.output === 'string'
				? result.output
				: JSON.stringify(result ?? {});

			// ─── Gate 4: Step Output Validation against Plan ───
			output = await verifyStepOutput(toolName, args, output, { sid, workspacePath });

			workingMessages.push({
				role: 'tool',
				tool_call_id: tc.id,
				content: _truncateOutput(output)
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
	// Surface a human-readable notice so the user knows the agent paused — not crashed.
	sendSSE({
		type: 'agent_message',
		agentId: agentId || agentKey,
		agentName: agentName || agentKey,
		content: '⚠️ وصلت لحد التكرارات المسموح بيها. اللي اتعمل اتحفظ. قولي "كمِّل" عشان أكمل من حيث وقفت.',
		recoverable: true
	});
	return { text: fullText, fileOpsEmitted, iterations: MAX_ITERATIONS, maxedOut: true };
}
