// core/native-tool-loop.js
// ═══════════════════════════════════════════════════════════════════
// 🔧 UNIVERSAL NATIVE TOOL LOOP — OpenAI-compatible function calling
// Works with: Kimi, Gemma-4, Llama, Minimax, etc.
// Uses /chat/completions with tool_calls — no XML parsing needed.
// ═══════════════════════════════════════════════════════════════════

import { log } from '../utils/logging.js';
import { toolPendingMap, toolDoneMap } from '../utils/tool-mappings.js';
import { chatWithModel, prepareAgentContext, mapMessagesForOpenAI, supportsVision } from './llm.js';
import { MODELS, OPENAI_MODEL_ID, resolveProvider } from '../config/models.config.js';
import {
	verifyReasoningGate,
	checkAndInstallDeps,
	checkPlanAdherence,
	verifyStepOutput,
	verifyTaskCompletion
} from '../utils/agent-gates.js';
import { getToolsForIntent } from '../tools/tool-router.js';
import { getTrace, endTrace } from './agent-tracer.js';
import { emitCommitSuggestion } from './smart-diff-engine.js';

// PHASE 57: No meaningful hard iteration cap anymore. The loop is bounded by
// PROGRESS, not by count: a no-progress guard stops the loop only when the agent
// keeps repeating the exact same failing tool call, and a generous wall-clock
// budget catches true runaways. Long tasks are allowed to run to completion.
const MAX_ITERATIONS = Number(process.env.QUANTUM_MAX_ITERATIONS || 10000);
const OUTPUT_MAX_CHARS = 12_000;
// PHASE 57: Wall-clock budget raised 8 min → 120 min (the old 8-minute guard was
// what killed long tasks halfway). Override with QUANTUM_MAX_LOOP_MINUTES.
const MAX_LOOP_DURATION_MS = Number(process.env.QUANTUM_MAX_LOOP_MINUTES || 120) * 60 * 1000;
// PHASE 57: No-progress guard thresholds — identical failing tool calls tolerated
// before corrective feedback is injected / the loop stops with a clear report.
const REPEAT_FAILURE_HINT_AT = 2;   // 2nd identical failure → inject corrective hint
const REPEAT_FAILURE_STOP_AT = 4;   // 4th identical failure → stop gracefully

const FILE_TOOLS = new Set([
	'write_to_file', 'write_file', 'replace_file_content', 'edit_file',
	'multi_edit', 'multi_replace_file_content'
]);

// ── Models that support native function calling via OpenAI format ──
const NATIVE_CAPABLE_PROVIDERS = new Set([
	'gateway',         // claude-fable-5, gemini-3.5-flash, glm-5.2
	'cloudflare',      // kimi, llama
	'nvidia',          // minimax
	'openrouter',      // gemma-4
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
		log(`[CriticPhase] ⚠️ Critic evaluation failed to parse: ${e.message}`);
		return { verified: true, criticism: 'failed to run', suggestedAction: null };
	}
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
	// 🔀 Use dynamic tool routing based on detected intent to reduce tool bloat!
	const tools = getToolsForIntent(options.intent, toolManager);

	let workingMessages = [...finalMessages];
	let fullText = '';
	let fileOpsEmitted = 0;
	let hasRunSelfCheck = false;
	// PHASE 57: has any verification step (run_command / bash / browser) succeeded?
	let terminalVerified = false;

	log(`[NativeToolLoop] 🔧 Starting | model=${model} | tools=${tools.length} | intent=${options.intent}`);

	// ── Agent Tracer: start session trace ─────────────────────────
	const _trace = getTrace(sid || 'no-sid', model);

	// PHASE 56: Stall guard start time — same protection the Gemini path has.
	const loopStartTime = Date.now();
	// PHASE 57: No-progress guard state — "tool|args" key → consecutive failure count.
	const _failureCounts = new Map();

	for (let i = 0; i < MAX_ITERATIONS; i++) {
		// ── Stall guard: لو الـ loop استغرق أكتر من الحد، نوقف بأمان ──
		if (Date.now() - loopStartTime > MAX_LOOP_DURATION_MS) {
			log(`[NativeToolLoop] ⏱️ Stall guard: exceeded ${MAX_LOOP_DURATION_MS / 1000}s — breaking safely with partial result`);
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
			// Use chatWithModel with tools injected via options
			data = await _chatWithTools(model, workingMessages, tools, {
				temperature: chatMode === 'fast' ? 0.7 : 0.3,
			});
		} catch (err) {
			log(`[NativeToolLoop] ❌ API error on iteration ${i}: ${err.message}`);
			// FIX (مسح المحادثة): بدل ما نرمي الخطأ ونخلي كل الشغل يضيع،
			// نلتقط أخطاء الـ rate-limit / quota ونرجع partial result
			// عشان الـ caller يقدر يحفظ اللي اتعمل لحد دلوقتي.
			const _isFatal = /rate.limit|429|quota|exhausted|overloaded|503/i.test(err.message);
			if (_isFatal) {
				log(`[NativeToolLoop] 🛑 Fatal API error — returning partial result to preserve conversation`);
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
			throw err; // أخطاء تانية (network blips) ترمى براحتها للـ retry
		}

		// ── Agent Tracer: record token usage for cost calculation ─
		if (data?.usage) {
			_trace.llmResponse(data.usage, i);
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

		// PHASE 56 FIX: Removed the premature `finishReason === 'stop'` break.
		// Many OpenAI-compatible providers (OpenRouter, Cloudflare, NVIDIA)
		// return `finish_reason: 'stop'` even when they ALSO return `tool_calls`.
		// The old check `!toolCalls?.length || finishReason === 'stop'` was killing
		// the loop after a single tool call whenever the provider did this.
		// Now: only break if there are actually NO tool calls to execute.
		if (!toolCalls?.length) {
			if (options.intent === 'chat' || i === 0) {
				log('[NativeToolLoop] 💬 Chat intent or no tools called — returning immediately');
				sendSSE({ type: 'task_complete', agentId: agentId || agentKey, agentName: agentName || agentKey, status: 'success' });
				return { text: fullText, fileOpsEmitted, iterations: i + 1 };
			}

			// FIX (التفلوب اللانهائي): الـ Critic بيفترض إن فيه تعديلات ملفات
			// وبيقول للموديل "أنت ما عدّلتش حاجة!" ده بيلف الوكيل التحليلي
			// (شرح/قراية) لحد ما الـ rate-limit يخلص. نتخطى الـ Critic خالص
			// لو مفيش أي file operations حصلت.
			if (!hasRunSelfCheck && fileOpsEmitted > 0) {
				hasRunSelfCheck = true;
				log('[NativeToolLoop] 🔍 Running Critic Phase evaluation...');
				const criticResult = await runCriticPhase(model, workingMessages, { sid, workspacePath });
				
				if (!criticResult.verified) {
					log(`[NativeToolLoop] ❌ Critic rejected work: ${criticResult.criticism}`);
					workingMessages.push({
						role: 'user',
						content: `❌ Critic Verification Failed: ${criticResult.criticism}.
Suggested corrective action: ${criticResult.suggestedAction || 'Review and fix the implementation.'}
Please make the necessary fixes now.`
					});
					continue;
				}
				log('[NativeToolLoop] 🌟 Critic approved work!');
			}

			// PHASE 57: Mandatory verification — files changed but nothing was ever run.
			if (fileOpsEmitted > 0 && !terminalVerified &&
				!workingMessages.some(m => m.role === 'user' && typeof m.content === 'string' && m.content.includes('⚠️ Verification required:'))) {
				log('[NativeToolLoop] 🧪 Files modified but no verification command was run — requesting verification');
				workingMessages.push({
					role: 'user',
					content: '⚠️ Verification required: You modified files but never verified them. Run the appropriate command now (build/test/lint, e.g. `npm run build` or `npm test`) — or use the `browser` tool for web UIs — confirm the result, then finish.'
				});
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

			// ── Auto-Commit Suggestion: fire-and-forget, only if files were changed ─
			if (fileOpsEmitted > 0 && workspacePath) {
				const _changedFiles = _trace.summary().filesTouched;
				const _origGoal = options.originalMessage || '';
				emitCommitSuggestion(sse, workspacePath, _changedFiles, _origGoal, agentId || agentKey)
					.catch(e => log(`[NativeToolLoop] ⚠️ Commit suggestion failed: ${e.message}`));
			}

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
			const _traceIdx = _trace.toolStart(toolName, args);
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
			_trace.toolEnd(_traceIdx, result);

			// PHASE 57: No-progress guard — stop repeating the SAME failing call.
			const _failKey = `${toolName}|${JSON.stringify(args)}`;
			if (result?.success === false) {
				const _fails = (_failureCounts.get(_failKey) || 0) + 1;
				_failureCounts.set(_failKey, _fails);
				if (_fails >= REPEAT_FAILURE_STOP_AT) {
					log(`[NativeToolLoop] 🛑 No-progress guard: ${toolName} failed ${_fails}x with identical args — stopping gracefully`);
					workingMessages.push({ role: 'tool', tool_call_id: tc.id, content: String(result?.output || 'failed').slice(0, OUTPUT_MAX_CHARS) });
					sendSSE({ type: 'task_complete', agentId: agentId || agentKey, agentName: agentName || agentKey, status: 'no_progress', reason: `Repeated identical failure in ${toolName}` });
					return {
						text: fullText + `\n\n⚠️ توقفت المهمة: الأداة ${toolName} فشلت ${_fails} مرات متتالية بنفس المدخلات. آخر خطأ:\n${String(result?.output || '').slice(0, 500)}`,
						fileOpsEmitted,
						iterations: i + 1,
						noProgress: true
					};
				}
				if (_fails >= REPEAT_FAILURE_HINT_AT) {
					result.output = `${result?.output || ''}\n\n🛑 SYSTEM HINT: You have now made this EXACT same failing call ${_fails} times. Do NOT retry it unchanged. First call view_file to re-read the current file state, then take a DIFFERENT approach (different TargetContent, a different tool, or write_to_file for a full rewrite).`;
				}
			} else {
				_failureCounts.delete(_failKey);
			}

			if (result?.success !== false) {
				if (FILE_TOOLS.has(toolName)) {
					fileOpsEmitted++;
				}
				// PHASE 57: successful verification step → completion gate satisfied.
				if (toolName === 'run_command' || toolName === 'bash' || toolName === 'browser') {
					terminalVerified = true;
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
					log(`[NativeToolLoop] ⚠️ Checkpoint save failed: ${cpErr.message}`);
				}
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
					text: doneInfo.type === 'cmd_output' ? output : output.slice(0, 300)
				});
			}
		}
	}

	log(`[NativeToolLoop] ⚠️ Max iterations (${MAX_ITERATIONS}) reached`);
	return { text: fullText, fileOpsEmitted, iterations: MAX_ITERATIONS, maxedOut: true };
}

// Export stall-guard constant for tests/monitoring.
export const NATIVE_LOOP_MAX_DURATION_MS = MAX_LOOP_DURATION_MS;

// ── Internal: call OpenAI-compatible /chat/completions with tools ──
async function _chatWithTools(model, messages, tools, opts = {}) {
	const { resolveProvider, state } = await import('../config/models.config.js');
	const resolved = resolveProvider(model);
	const chatUrl = `${resolved.baseUrl}/chat/completions`;

	// Convert internal message format → OpenAI format (handles images → image_url)
	const visionSupported = supportsVision(model);
	const oaiMessages = mapMessagesForOpenAI(messages).map(msg => {
		if (!visionSupported && msg.content && Array.isArray(msg.content)) {
			// Model doesn't support vision — strip image_url parts, keep text
			msg.content = msg.content
				.filter(part => part.type === 'text')
				.map(part => part.text)
				.join('\n');
		}
		return msg;
	});

	const payload = JSON.stringify({
		model: resolved.model,
		messages: oaiMessages,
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
	const timeoutId = setTimeout(() => controller.abort(), 10 * 60 * 1000);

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
