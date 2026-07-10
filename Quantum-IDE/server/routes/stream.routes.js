// routes/stream.routes.js
// ═══════════════════════════════════════════════════════════════════
// 🚀 STREAM ROUTES — ReAct Loop + Tag Parser + Tool Executor
// ═══════════════════════════════════════════════════════════════════

import { log } from '../utils/logging.js';
import { AGENT_DEFINITIONS } from '../agents/AgentRegistry.js';
import { tryJson } from '../utils/json-parser.js';
import { toolManager as defaultToolManager } from '../tools/index.js';
import { viewFileGate } from '../tools/viewFileGate.js';  // Phase 38
import { tryMarkdownFileFallback } from './stream-tools.js';
import { runGeminiNativeToolLoop, isGeminiModel } from '../core/gemini-native-loop.js';
import { runNativeToolLoop, supportsNativeFunctionCalling } from '../core/native-tool-loop.js';
import { MODELS, OPENAI_MODEL_ID } from '../config/models.config.js';
import { supportsVision } from '../core/llm.js';
import { toolPendingMap as sharedToolPendingMap, SELF_EMITTING_TOOLS } from '../utils/tool-mappings.js';
import {
	verifyReasoningGate,
	checkAndInstallDeps,
	checkPlanAdherence,
	verifyStepOutput,
	verifyTaskCompletion
} from '../utils/agent-gates.js';
import {
	isCommandSafe,
	validateTerminalCommand
} from '../constants/safety.js';
// Phase 50: New reliability modules
import { agentMetrics } from '../monitoring/agent-metrics.js';
import { circuitBreaker, diagnoseError, buildRecoveryMessage } from '../utils/error-recovery.js';
import { semanticMemory } from '../memory/semantic-memory.js';
import { isContinueIntent, buildResumePrompt, saveCheckpoint } from '../core/session-checkpoint.js';

const AGENTS = AGENT_DEFINITIONS;

// ═══════════════════════════════════════════════════════════════════
// 📌 Constants — Single Source of Truth
// ═══════════════════════════════════════════════════════════════════
const MAX_REACT_ITERATIONS = 1000; // Increased to 1000 — was 5 (requested by user)
// PHASE 57: A hung command must never freeze the server. execSafeCommand uses
// spawnSync, which blocks the WHOLE Node event loop — with an infinite timeout (0)
// one stuck command froze SSE, terminal cards and every other request forever.
// Default 3 minutes; override with QUANTUM_CMD_TIMEOUT_MS.
const CMD_EXEC_TIMEOUT_MS = Number(process.env.QUANTUM_CMD_TIMEOUT_MS || 180000);
const CMD_MAX_BUFFER_BYTES = 512 * 1024;
const CMD_OUTPUT_MAX_CHARS = 8_000;
const HISTORY_WINDOW = 20;
// MAX 1 self-check per turn - يوقف الـ loop اللانهائي
const MAX_SELF_CHECKS = 1;
const MAX_VERIFY_ATTEMPTS = 2;

// ── Safe / Dangerous command sets ──────────────────────────────────
const SAFE_PREFIXES = Object.freeze([
	'cat ', 'cat\t', 'grep ', 'grep\t', 'find ', 'find\t',
	'ls ', 'ls\t', 'ls\n', 'wc ', 'wc\t',
	'head ', 'head\t', 'tail ', 'tail\t',
	'sed -n', 'file ', 'stat ', 'tree ',
	'pwd', 'echo ', 'du ', 'du\t',
	'sort ', 'sort\t', 'awk ', 'awk\t',
	'cut ', 'cut\t', 'uniq '
]);

const DANGEROUS_PATTERNS = Object.freeze([
	'rm ', 'rm\t', 'rmdir', 'mv ', 'cp ',
	'chmod', 'chown', 'sudo',
	'npm ', 'npx ', 'yarn ', 'pnpm ', 'pip ', 'apt', 'brew ',
	'docker ', 'git push', 'git reset', 'git rebase', 'git checkout',
	'curl ', 'wget ', '>>', '&&', ';',
	'kill ', 'pkill',
	'xargs rm', 'xargs mv', 'xargs cp', 'xargs chmod'
]);

const SAFE_PIPE_TARGETS = Object.freeze([
	'sort', 'head', 'tail', 'grep', 'wc',
	'awk', 'cut', 'uniq', 'sed', 'tr ',
	'tee ', 'less', 'more', 'cat', 'xargs'
]);

const LANG_MAP = Object.freeze({
	js: 'JS', ts: 'TS', tsx: 'TSX', jsx: 'JSX',
	css: 'CSS', html: 'HTML', json: 'JSON', md: 'MD',
	py: 'Python', go: 'Go', rs: 'Rust', vue: 'Vue'
});

// ── Single-Agent Architecture ─────────────────────────────────────────
// 🔒 Multi-agent routing removed. All intents are handled by "genius".
// "genius" now takes on the full role of all 12 former agents.
// (old INTENT_AGENT_MAP removed — archived in AgentRegistry.js.bak.phase38b)

// ── SSE event types (exhaustive list for IDE autocomplete) ──────────
const EVT = Object.freeze({
	RESPONSE_CHUNK: 'response_chunk',
	THINKING_CHUNK: 'thinking_chunk',
	THINKING_START: 'thinking_start',
	THINKING_END: 'thinking_end',
	INTENT_DETECTED: 'intent_detected',
	AGENT_ACTIVITY: 'agent_activity',
	AGENT_ANALYZED: 'agent_analyzed',
	AGENT_EDITED: 'agent_edited',
	AGENT_CREATED: 'agent_created',
	AGENT_SEARCHED: 'agent_searched',
	AGENT_WEB_SEARCH: 'agent_web_search',
	FILE_STREAM_START: 'file_stream_start',
	FILE_STREAM_DONE: 'file_stream_complete',
	CMD_OUTPUT: 'cmd_output',
	TERMINAL_REQUEST: 'terminal_request',
	TERMINAL_RUNNING: '__TERMINAL_RUNNING__',
	TERMINAL_RESULT: '__TERMINAL_RESULT__',
	BUILD_COMPLETE: 'build_complete',
	BROWSER_REPORT: 'browser_report',
	STREAM_END: 'stream_end',
	DONE: 'done',
	ERROR: 'error',
});



// ═══════════════════════════════════════════════════════════════════
// 📊 Command Context Classifier
// Determines what kind of agent_* event to fire for a given command
// ═══════════════════════════════════════════════════════════════════
function classifyCommand(command) {
	const lower = command.toLowerCase().trim();

	if (/^(?:cat|head|tail|sed\s+-n)\s/.test(lower)) {
		const m = command.match(
			/(?:cat|head|tail|sed\s+-n\s+['"]?\S+['"]?\s+)(?:-n\s+)?['"]?([^'"\s|>]+)/i
		);
		return { kind: 'analysis', fileName: m ? m[1] : command.split(/\s+/).pop() };
	}

	if (/^(?:grep|find)\s/.test(lower)) {
		const m = command.match(/(?:grep\s+(?:-[a-zA-Z]+\s+)*)(?:['"]([^'"]+)['"]|([^\s]+))/i);
		return { kind: 'search', query: m ? (m[1] || m[2]) : command.slice(0, 40) };
	}

	return { kind: 'other' };
}

// ═══════════════════════════════════════════════════════════════════
// ⚡ Safe Command Executor — returns { output, success }
// ═══════════════════════════════════════════════════════════════════
async function execSafeCommand(command, cwd) {
	const { spawnSync } = await import('child_process');
	try {
		// 1. Run early validation (e.g. intercept bare 'npm run')
		const earlyValidation = validateTerminalCommand(command);
		if (!earlyValidation.valid) {
			return { output: earlyValidation.output, success: earlyValidation.success };
		}

		// 2. Execute command via spawnSync using bash to guarantee stream piping and proper WSL environment loading
		const result = spawnSync('bash', ['-c', command], {
			cwd,
			encoding: 'utf8',
			timeout: CMD_EXEC_TIMEOUT_MS || undefined,
			maxBuffer: CMD_MAX_BUFFER_BYTES
		});

		const stdout = result.stdout || '';
		const stderr = result.stderr || '';
		const exitCode = result.status;

		// 3. Post-execution validation (e.g. check for empty outputs on run/test scripts)
		const validation = validateTerminalCommand(command, stdout, stderr);
		if (!validation.valid) {
			return { output: validation.output, success: validation.success };
		}

		// 4. Combine stdout and stderr to preserve full output details for sub-agents
		let output = stdout;
		if (stderr.trim()) {
			output += (output ? '\n' : '') + stderr;
		}

		if (result.error && !output) {
			output = result.error.message || 'Execution error';
		}

		const success = (exitCode === 0);
		const finalOutput = output.length > CMD_OUTPUT_MAX_CHARS
			? output.slice(0, CMD_OUTPUT_MAX_CHARS) + '\n...(truncated)'
			: output;

		return { output: finalOutput, success };
	} catch (err) {
		const stdout = err.stdout || '';
		const stderr = err.stderr || '';

		const validation = validateTerminalCommand(command, stdout, stderr);
		if (!validation.valid) {
			return { output: validation.output, success: validation.success };
		}

		const combinedOutput = (stdout + (stderr ? '\n' : '') + stderr) || err.message || 'Command failed';
		return {
			output: combinedOutput.slice(0, 8000),
			success: false
		};
	}
}

// ═══════════════════════════════════════════════════════════════════
// 📤 SSE Writer — single point for all server-sent events
// ═══════════════════════════════════════════════════════════════════
function makeSSE(res) {
	const safeStringify = (value) => {
		const seen = new WeakSet();
		return JSON.stringify(value, (key, val) => {
			if (key === 'resolve' || key === 'reject' || key === 'timeoutId') return undefined;
			if (typeof val === 'function') return undefined;
			if (val && typeof val === 'object') {
				if (seen.has(val)) return undefined;
				seen.add(val);
				const ctorName = val.constructor?.name;
				if (ctorName === 'Timeout' || ctorName === 'TimersList' || ctorName === 'Socket') return undefined;
			}
			return val;
		});
	};

	// send(): fires an SSE event object
	const send = (data) => {
		try {
			res.write(`data: ${safeStringify(data)}\n\n`);
			if (res.flush) res.flush();
		} catch (err) {
			console.error('[SSE] Failed to serialize event:', err?.message || err);
			res.write(`data: ${JSON.stringify({
				type: EVT.AGENT_ACTIVITY,
				label: 'Internal stream event skipped',
				text: 'A non-serializable event was skipped so the chat stream can continue.',
				success: false
			})}\n\n`);
			if (res.flush) res.flush();
		}
	};

	// chunk(): fires a response_chunk or thinking_chunk
	const chunk = (content, type = EVT.RESPONSE_CHUNK) => {
		if (!content) return;
		send({ type, content });
	};

	return { send, chunk };
}

// ═══════════════════════════════════════════════════════════════════
// 🔍 Leaked Tool Call Recovery Fallback
// Scans conversation history for raw <tool_call> tags that never got
// executed, executes them, and feeds the output back as a user response.
// ═══════════════════════════════════════════════════════════════════
// Per-session rate-limit state for handleLeakedToolCalls.
// Tracks the last successful invocation timestamp per session id.
const _leakedRecoveryLastCall = new Map(); // sid -> ms timestamp
const _LEAKED_RECOVERY_MIN_INTERVAL_MS = 30_000; // 30 seconds between recovery runs per session

async function handleLeakedToolCalls(
	messagesContext, toolManager, sse, pendingTerminalCommands,
	sid, workspacePath, nativeApply, agentId, agentName
) {
	// Per-session rate limit: skip recovery if called too soon after last call.
	// Without this, a malformed stream could trigger repeated history replays.
	const _now = Date.now();
	const _last = _leakedRecoveryLastCall.get(sid) || 0;
	if (_now - _last < _LEAKED_RECOVERY_MIN_INTERVAL_MS) {
		log(`[Stream] Skipping leaked tool recovery for session ${sid} - rate limited (last call ${Math.round((_now - _last) / 1000)}s ago)`);
		return false;
	}
	_leakedRecoveryLastCall.set(sid, _now);

	let executedAny = false;
	const results = [];

	for (let i = 0; i < messagesContext.length; i++) {
		const msg = messagesContext[i];
		// Phase 50: XML tool_call detection removed — models use native function-calling.
		// If raw XML appears in legacy messages, log it but don't auto-parse.
		if (msg.role === 'assistant' && msg.content && msg.content.includes('<tool_call')) {
			console.warn('[stream.routes] Legacy XML tool_call detected in message', msg.id || '(no id)', '— recovering (legacy history)');
			// 🛡️ Fix: toolCallRegex was referenced but never defined after the
			// Phase 50/51 XML-parser removal — a ReferenceError crashed this whole
			// recovery path the moment legacy history contained a <tool_call> tag.
			const toolCallRegex = /<tool_call\s+name="([^"]+)"[^>]*>([\s\S]*?)<\/tool_call>/gi;
			let match;
			const toolCalls = [];
			while ((match = toolCallRegex.exec(msg.content)) !== null) {
				toolCalls.push({ name: match[1], jsonStr: match[2].trim() });
			}

			if (toolCalls.length === 0) continue;

			let hasSubsequentResult = false;
			for (let j = i + 1; j < messagesContext.length; j++) {
				const nextMsg = messagesContext[j];
				if (nextMsg.role === 'user' && (
					nextMsg.content.includes('تم تنفيذ الأوامر') ||
					nextMsg.content.includes('Verification failed') ||
					nextMsg.content.includes('Tool result') ||
					nextMsg.content.includes('✅') ||
					nextMsg.content.includes('❌') ||
					nextMsg.content.includes('recovered leaked tool')
				)) {
					hasSubsequentResult = true;
					break;
				}
			}

			if (!hasSubsequentResult) {
				log(`[Stream] 🛡️ Found leaked, unexecuted tool calls in assistant message at index ${i}`);
				executedAny = true;

				for (const tc of toolCalls) {
					const toolName = tc.name;
					const jsonStr = tc.jsonStr;
					log(`[Stream] ⚙️ Auto-executing leaked tool: ${toolName}`);

					const activityId = `act_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
					const emitToolActivity = (payload) => {
						const fullPayload = { id: activityId, ...payload };
						sse.send(fullPayload);
						sse.chunk(`\n__ACTIVITY__:${JSON.stringify(fullPayload)}\n`);
					};

					let params;
					try {
						params = tryJson(jsonStr, toolName);
					} catch (e) {
						log(`[Stream] ❌ Leaked tool JSON parse failed (${toolName}): ${e.message}`);
						results.push({ name: toolName, output: `JSON parse error: ${e.message}`, success: false });
						continue;
					}

					if (!params) {
						results.push({ name: toolName, output: `JSON parse error: empty parameters`, success: false });
						continue;
					}

					sse.send({
						id: activityId,
						type: EVT.AGENT_ACTIVITY,
						agentId,
						agentName,
						label: `Executing ${toolName} (leaked recovery)`,
						status: 'pending',
						file: params.path || params.file || params.TargetFile,
						query: params.query || params.Query,
						command: params.command || params.CommandLine
					});

					try {
						const _gateRefusal = viewFileGate.check(
							toolName, params, { sid }
						);
						if (_gateRefusal) {
							results.push({ name: toolName, output: _gateRefusal, success: false });
							emitToolActivity({
								type: EVT.AGENT_ACTIVITY,
								agentId,
								agentName,
								label: `❌ Tool ${toolName} blocked`,
								text: _gateRefusal,
								success: false
							});
							continue;
						}

						const result = await toolManager.executeTool(
							toolName,
							{ ...params, workspacePath },
							{
								sendSSE: (payload) => sse.send({ id: activityId, ...payload }),
								streamChunk: sse.chunk,
								workspacePath,
								agentId,
								agentName,
								nativeApply,
								pendingTerminalCommands,
								sid
							}
						);

						const rawOutput = result?.output || result?.content || JSON.stringify(result) || '';
						let output = typeof rawOutput === 'string' && rawOutput.length > 8000
							? rawOutput.slice(0, 8000) + '\n...(truncated)'
							: String(rawOutput);

						const toolSuccess = result?.success !== false;
						results.push({ name: toolName, output, success: toolSuccess });

						// Silent diagnostic tools: suppress redundant completion events
						const SILENT_TOOLS = new Set(['view_file', 'view_file_outline', 'list_dir', 'grep_search', 'find_by_name', 'codebase_search']);
						if (!SILENT_TOOLS.has(toolName) || !toolSuccess) {
							emitToolActivity({
								type: EVT.AGENT_ACTIVITY,
								agentId,
								agentName,
								label: toolSuccess ? `✅ Tool ${toolName} completed` : `❌ Tool ${toolName} failed`,
								text: toolSuccess ? `Executed successfully.` : String(output).slice(0, 300),
								success: toolSuccess
							});
						}
					} catch (err) {
						log(`[Stream] ❌ Leaked tool execution failed (${toolName}): ${err.message}`);
						results.push({ name: toolName, output: `Error: ${err.message}`, success: false });
						emitToolActivity({
							type: EVT.AGENT_ACTIVITY,
							agentId,
							agentName,
							label: `❌ Tool ${toolName} failed`,
							text: err.message || 'Execution failed',
							success: false
						});
					}
				}
			}
		}
	}

	if (executedAny && results.length > 0) {
		let followUp = '✅ (Auto-recovered leaked tool calls) تم تنفيذ الأدوات:\n\n';
		for (const r of results) {
			followUp += `${r.success ? '✅' : '❌'} \`${r.name}\`:\n\`\`\`\n${r.output}\n\`\`\`\n\n`;
		}
		messagesContext.push({ role: 'user', content: followUp });
	}

	return executedAny;
}

// ═══════════════════════════════════════════════════════════════════
// 🏷️ Tag Parser — DEPRECATED passthrough stub (legacy XML ReAct removed)
// ═══════════════════════════════════════════════════════════════════
// As of the native tool-calling migration (Phase 51), the XML ReAct parsing
// path has been retired. TagParser is kept as a minimal passthrough so the
// legacy non-native fallback (chatAgentStream with enableNativeTools:false)
// still compiles and streams text to the user without crashing.
// Tool execution for old history (XML leaked in past messages) is handled by
// handleLeakedToolCalls() below — which now has a per-session rate limit.
// ═══════════════════════════════════════════════════════════════════
export class TagParser {
	constructor(opts) {
		this.sse = opts.sse;
		this.agentId = opts.agentId;
		this.agentName = opts.agentName;
		this.cwd = opts.workspacePath || process.cwd();
		this.fileOpsEmitted = 0;
		// State vars default to falsy so the caller\'s auto-continuity
		// while-loop (which checks parser._inTool/_inCmd/...) exits immediately.
		this._tagBuf = '';
		this._isThinking = false;
		this._inTool = false; this._inCmd = false; this._inFile = false; this._inEdit = false;
		this._toolBuf = ''; this._toolName = '';
	}

	async feed(chunk) {
		// Passthrough: stream content directly to SSE without XML parsing.
		// The native tool-calling loop is the primary path; this stub only
		// keeps non-native models functional (text-only responses).
		if (this.sse && typeof this.sse.chunk === 'function') this.sse.chunk(chunk);
	}

	async flush() {
		// No-op: no buffers to flush.
	}
}


// ═══════════════════════════════════════════════════════════════════
// 🔍 Codebase Search Helpers
// ═══════════════════════════════════════════════════════════════════
const SEARCH_STOPWORDS = new Set([
	'the', 'be', 'to', 'of', 'and', 'in', 'that', 'have', 'it', 'for', 'not', 'on', 'with',
	'as', 'you', 'do', 'at', 'this', 'but', 'by', 'from', 'they', 'we', 'will', 'my', 'one',
	'all', 'would', 'there', 'their', 'what', 'so', 'up', 'out', 'if', 'about', 'who', 'get',
	'which', 'go', 'me', 'when', 'make', 'can', 'like', 'time', 'no', 'just', 'know', 'take',
	'into', 'your', 'good', 'some', 'could', 'them', 'see', 'other', 'than', 'then', 'now',
	'only', 'come', 'its', 'over', 'think', 'back', 'after', 'use', 'two', 'how', 'our',
	'work', 'first', 'well', 'way', 'even', 'new', 'want', 'any', 'give', 'day', 'most', 'us',
	'is', 'are', 'was', 'were', 'been', 'has', 'had', 'did', 'does', 'doing', 'done', 'should',
	'must', 'need', 'may', 'might', 'shall', 'here', 'very', 'more', 'much', 'many', 'such',
	'own', 'same', 'still', 'each', 'every', 'both', 'few', 'those', 'never', 'always',
	'home', 'user', 'file', 'read', 'ask', 'source', 'truth', 'history', 'conversation',
	'sessions', 'using', 'based', 'open', 'close', 'start', 'stop', 'run', 'keep', 'set',
	'put', 'end', 'help', 'try', 'again', 'off', 'right', 'left', 'big', 'small', 'long',
	'great', 'high', 'real', 'sure', 'through', 'where', 'down', 'got', 'made', 'find',
	'found', 'call', 'called', 'part', 'last', 'full', 'next', 'plan', 'point', 'group',
	'case', 'place', 'world', 'hand', 'line', 'turn', 'move', 'live', 'thing', 'told',
	'project', 'system', 'process', 'data', 'information', 'description', 'memory'
]);

function shouldSearchCodebase(intent, message) {
	if (intent === 'build') return false;
	if (/انترن[تي]|نت|ويب|internet|web|online|google/i.test(message)) return false;
	const hasEnglishTechnical = /[a-zA-Z_][a-zA-Z0-9_\-\.]{2,}/.test(message);
	if (!hasEnglishTechnical) return false;
	if (['modify', 'debug', 'search'].includes(intent)) return true;
	return hasEnglishTechnical;
}

function extractSearchTerms(message, max = 5) {
	const AR_TO_EN = {
		'تسجيل': ['login', 'auth'],
		'قاعد': ['database', 'schema'],
		'تصميم': ['style', 'css', 'theme'],
		'خطأ': ['error', 'catch', 'exception'],
		'اختبار': ['test', 'jest', 'spec'],
		'مصادق': ['auth', 'jwt', 'token'],
		'أمان': ['security', 'permission', 'role'],
	};

	const terms = [];
	const words = message.match(/[a-zA-Z_][a-zA-Z0-9_\-\.]*[a-zA-Z0-9]/g) || [];

	const technical = [], regular = [];
	for (const w of words) {
		if (w.length < 3 || SEARCH_STOPWORDS.has(w.toLowerCase())) continue;
		const isTechnical = /[A-Z]/.test(w.slice(1)) || /[._-]/.test(w);
		(isTechnical ? technical : regular).push(w);
	}
	terms.push(...technical, ...regular);

	const lower = message.toLowerCase();
	for (const [ar, en] of Object.entries(AR_TO_EN)) {
		if (lower.includes(ar)) terms.push(...en);
	}

	return [...new Set(terms)].filter(t => t.length >= 3).slice(0, max);
}

async function enrichWithCodebaseSearch(userMsg, keywords, codebaseIntelligence) {
	let context = '';
	const seen = new Set();

	for (const keyword of keywords) {
		const results = await codebaseIntelligence.search(keyword, 3);
		for (const r of results) {
			const key = `${r.file}:${r.startLine}`;
			if (seen.has(key)) continue;
			seen.add(key);

			const sanitized = (r.content || '').replace(/<(\/?[a-zA-Z_]+)/g, '&lt;$1');
			const lines = sanitized.split('\n')
				.slice(0, 40)
				.map((l, i) => `${r.startLine + i}: ${l}`)
				.join('\n');
			const truncNote = (r.content || '').split('\n').length > 40 ? '\n... (truncated)' : '';
			context += `\n--- 📄 ${r.file} [L${r.startLine}-L${r.endLine}] (${r.name || r.type}) ---\n${lines}${truncNote}\n`;
		}
	}

	return { context, matchCount: seen.size };
}

// ═══════════════════════════════════════════════════════════════════
// 🤖 Auto-Search Fallback
// If agent promised to search but produced no tool output,
// trigger codebase search and append results for next iteration
// ═══════════════════════════════════════════════════════════════════
const SEARCH_PROMISE_RE = /سأبحث|هبحث|سأحلل|هحلل|سأفحص|هفحص|سأقرأ|هقرأ|let me search|I'll search|I will search|I'll look|let me look|let me check|I'll analyze|I'll read/i;

async function tryAutoSearchFallback({
	fullResponse, message, cmdOutputs, workspacePath,
	codebaseIntelligence, messagesContext, sse,
	agentId, agentName, reactIteration
}) {
	if (cmdOutputs.length > 0) return false;
	if (reactIteration > 0) return false;
	if (!SEARCH_PROMISE_RE.test(fullResponse)) return false;
	if (!workspacePath || !codebaseIntelligence?.getStatus().isReady) return false;

	log('[ReAct] 🔧 Auto-search fallback triggered');

	const keywords = extractSearchTerms(message, 3);
	if (!keywords.length) return false;

	const { context, matchCount } = await enrichWithCodebaseSearch(null, keywords, codebaseIntelligence);
	if (!context) return false;

	keywords.forEach(kw =>
		sse.send({ type: EVT.AGENT_SEARCHED, agentId, agentName, query: kw, label: 'Searched' })
	);

	sse.chunk('\n\n*(🔍 جار البحث في الكودبيس...)*\n\n');
	messagesContext.push({ role: 'assistant', content: fullResponse });
	messagesContext.push({
		role: 'user',
		content: `Here are the search results from the codebase:\n${context}\n\nAnalyze these results and provide your answer. Do not say you will search again — the results are above.`
	});

	return true; // signal: continue loop
}

// handleBuildIntent was removed during the clean-up campaign.

// ═══════════════════════════════════════════════════════════════════
// 🚀 Main: setupStreamRoutes
// ═══════════════════════════════════════════════════════════════════
// isComplexTask - للـ Plan-First Pattern (2.1)
// مهمة كبيرة = اكتر من 50 كلمة او فيها intent صريح للبناء/التطوير
function isComplexTask(message) {
	if (!message) return false;
	const wordCount = message.trim().split(/\s+/).length;
	const isBuildIntent = /^(ابن|اعمل|اصنع|انشئ|اكتب|طور|build|create|implement|develop|make|write)\b/i.test(message.trim());
	return wordCount > 50 || isBuildIntent;
}

export function setupStreamRoutes(app, {
	activeStreams, intentRouter, chatHistory, codebaseIntelligence,
	chatAgentStream, push, loadDB, saveDB, chatWithModel,
	path, fs, pendingTerminalCommands,
	AGENTS: AGENTS_PARAM
}) {

	// ─────────────────────────────────────────────────────────────
	// 📡 Stream Handler
	// ─────────────────────────────────────────────────────────────
	const streamHandler = async (req, res) => {

		// ── SSE setup ────────────────────────────────────────────
		res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
		res.setHeader('Cache-Control', 'no-cache');
		res.setHeader('Connection', 'keep-alive');
		res.setHeader('Access-Control-Allow-Origin', '*');
		res.setHeader('X-Accel-Buffering', 'no');
		res.setHeader('X-Content-Type-Options', 'nosniff');
		if (res.flushHeaders) res.flushHeaders();
		if (res.socket) { res.socket.setNoDelay(true); res.socket.setTimeout(0); }

		const sse = makeSSE(res);

		// ── 🔒 Activity Event Capture for Persistence ──────────────
		// The frontend appends __ACTIVITY__: tags to the message string
		// client-side. To persist them so they survive a restart, we
		// intercept sse.send server-side and record every activity event.
		const _PERSISTENT_ACTIVITY_TYPES = new Set([
			'cmd_output', 'agent_edited', 'agent_created', 'agent_deleted',
			'agent_searched', 'agent_analyzed', 'agent_web_search',
			'agent_activity', 'agent_dir_listed', 'agent_diagnostics', 'agent_renamed',
			'agent_copied', 'plan_document'
		]);
		const _capturedActivityEvents = [];
		const _originalSseSend = sse.send.bind(sse);
		sse.send = (payload) => {
			_originalSseSend(payload);
			if (payload?.type && _PERSISTENT_ACTIVITY_TYPES.has(payload.type)) {
				_capturedActivityEvents.push(payload);
			}
		};

		// ── Phase 45: SSE Heartbeat (every 25s) ──
		// Prevents proxy/browser from killing the connection during long streams.
		const HEARTBEAT_INTERVAL_MS = 25000;
		const heartbeat = setInterval(() => {
			try {
				if (res.writableEnded || res.destroyed) {
					clearInterval(heartbeat);
					return;
				}
				sse.send({ type: 'heartbeat', ts: Date.now() });
			} catch (e) {
				log(`[Stream] Heartbeat failed: ${e.message}`);
				clearInterval(heartbeat);
			}
		}, HEARTBEAT_INTERVAL_MS);
		let _streamEndSent = false;
		const _safeStreamEnd = () => {
			if (_streamEndSent) return;
			_streamEndSent = true;
			clearInterval(heartbeat);
			try {
				_originalSseSend({ type: EVT.DONE });
			} catch (e) {
				log(`[Stream] stream_end send failed: ${e.message}`);
			}
		};


		// ── Parse request (GET or POST) ───────────────────────────
		const src = req.method === 'POST' ? req.body : req.query;
		const {
			message, agentName, sessionId, visionData, imageData,
			projectFiles, resumeBuildId, deepSearch,
			workspacePath, mode, nativeApply
		} = src || {};
		const useNativeApply = nativeApply === true || nativeApply === 'true';

		const agentKey = agentName || 'genius';
		// 🔒 لا تستخدم default-session أبداً — كل محادثة لها ID فريد
		// لو ما جاش sessionId من الفرونت، نولّد واحد مؤقت (الفرونت المفروض دايماً يبعته)
		const sid = sessionId || `auto_${Date.now()}_${Math.random().toString(36).slice(2,8)}`;

		// 🐧 تحويل Windows path إلى WSL path تلقائياً
		// لو الفرونت بعت C:\Users\... → نحوله لـ /mnt/c/users/...
		let resolvedWorkspacePath = workspacePath;
		if (resolvedWorkspacePath && /^[A-Za-z]:[\\\/]/.test(resolvedWorkspacePath)) {
			resolvedWorkspacePath = resolvedWorkspacePath
				.replace(/^([A-Za-z]):[\\\/]/, (_, drive) => `/mnt/${drive.toLowerCase()}/`)
				.replace(/\\/g, '/');
			log(`[Stream] 🔄 Windows→WSL path: "${workspacePath}" → "${resolvedWorkspacePath}"`);
		}

		log(`[Stream] 📂 workspacePath: "${workspacePath || 'UNDEFINED'}" | files: ${projectFiles?.length || 0} | nativeApply: ${useNativeApply}`);

		if (!message) {
			sse.send({ type: EVT.ERROR, message: 'الرسالة مطلوبة' });
			return res.end();
		}

		// ── Track active stream ───────────────────────────────────
			activeStreams.set(sid, res);
			req.on('close', () => { if (activeStreams.get(sid) === res) activeStreams.delete(sid); });

			// 🔒 FIX (مسح المحادثة): نرفع fullResponseAll/fullThinkingAll لـ scope
			// الـ streamHandler عشان الـ catch يقدر يحفظ الرد الجزئي لو الـ agent loop
			// رمى استثناء (rate-limit / 503) في نص الشغل.
			let fullResponseAll = '';
			let fullThinkingAll = '';

			// ── 💾 Persist Turn Helper ───────────────────────────────
			// بيحمي المحادثة من الضياع لو حصل خطأ في نص الشغل. آمنة للندب
			// المتكرر (idempotent) عشان مفيش duplicate لو الـ success path
			// والـ catch path اشتغلوا مع بعض.
			const _persistTurn = (isPartial = false) => {
				try {
					const dbSave = loadDB();
					const sess = dbSave.sessions[sid] ??= {
						id: sid, title: (message || '').slice(0, 30) + '...',
						chat: { messages: [] }, createdAt: Date.now(), updatedAt: Date.now()
					};

					let persistedContent = fullResponseAll || '';
					if (_capturedActivityEvents.length > 0) {
						const activityTags = _capturedActivityEvents
							.map(ev => `\n\n__ACTIVITY__:${JSON.stringify(ev)}\n\n`)
							.join('');
						persistedContent = persistedContent + activityTags;
					}
					if (isPartial && !persistedContent.trim()) {
						persistedContent = '⚠️ تمت مقاطعة المهمة قبل إنتاج رد كامل. قد تكون النتائج الجزئية (الأدوات بالأعلى) محفوظة.';
					}

					// Idempotent guard: لو نفس المحتوى موجود، مينفعش نضيفه تاني.
					if (sess.chat.messages.some(m => m.role === 'assistant' && m.content && m.content === persistedContent)) {
						log(`[Stream] 💾 Turn already persisted for ${sid} — skipping`);
						return;
					}

					const uMsgId = `msg_${Date.now()}_u`;
					const aMsgId = `msg_${Date.now() + 1}_a`;
					const _existingIds = new Set(sess.chat.messages.map(m => m.id));
					if (!_existingIds.has(uMsgId)) {
						sess.chat.messages.push(
							{ id: uMsgId, role: 'user', content: message || '', image: imageData || undefined, timestamp: Date.now() },
							{ id: aMsgId, role: 'assistant', content: persistedContent, thinking: (fullThinkingAll || '').trim() || undefined, timestamp: Date.now() + 1 }
						);
					}
					sess.updatedAt = Date.now();
					saveDB(dbSave, { flush: true });
					log(`[Stream] 💾 db.sessions saved: ${sid} (msgs=${sess.chat.messages.length}, partial=${isPartial})`);

					try {
						if (chatHistory?.createSessionWithId) {
							chatHistory.createSessionWithId(sid, sess.title || (message || '').slice(0, 30));
						}
					} catch (hsErr) {
						log(`[Stream] ⚠️ chatHistory sync failed (non-fatal): ${hsErr.message}`);
					}
				} catch (e) {
					console.error('[Stream] ❌ DB save failed:', e);
				}
			};

			try {
			log(`[Stream] 🎙️ ${agentKey}: "${message.slice(0, 50)}…"`);

			// ── 0. Intent detection ───────────────────────────────
			const intentResult = resumeBuildId
				? { intent: 'build', confidence: 100, projectType: 'resume' }
				: await intentRouter.route(message);

			log(`[Stream] 🎯 Intent: ${intentResult.intent} (${intentResult.confidence}%)`);
			sse.send({ type: EVT.INTENT_DETECTED, intent: intentResult.intent, confidence: intentResult.confidence });

			// ── 1. Build intent — now handled by the SINGLE-agent path ─────────
			// 🔒 PHASE FIX — إلغاء مسار الـ 12 وكيل (multi-agent orchestrator) نهائياً.
			// السبب: المسار ده كان بيتـ stream كلام كل الوكلاء في الشات → هلوسة ورغي.
			// الحل: طلب "ابني" دلوقتي بيمشي في نفس مسار "عدّل/اكتب كود" —
			// يعني وكيل واحد (genius) بيستخدم أدواته (write_to_file...) وينشئ
			// الملفات في المحرر، وفي الآخر ملخص مختصر. زي Cursor بالظبط.
			// (ملاحظة: تم حذف ملفات multi-agent-orchestrator.js و handleBuildIntent
			//  بالكامل في حملة التطهير والتنظيف لمنع الكود الميت وتخفيف المشروع.)

			// 1b. Plan-First - للمهام الكبيرة: وضح ما ستفعله قبل التنفيذ
			if (isComplexTask(message) && !src.skipPlanning) {
				log('[Stream] Complex task - Plan-First mode active');
				sse.send({ type: 'plan_mode', message: 'مهمة كبيرة - جاري التخطيط...' });
			}

			// ── 2. Resolve effective agent ────────────────────────
			// 🔒 Force all requests to the single-agent "genius" as requested by user.
			let effectiveAgent = 'genius';
			log(`[Stream] 🧠 Using single-agent: ${effectiveAgent}`);

			// ── 3. Load conversation history ──────────────────────
			const db = loadDB();
			const history = (db.sessions[sid]?.chat?.messages || [])
				.slice(-HISTORY_WINDOW)
				.map(({ role, content }) => ({ role, content }));

			// ── 4. Build current user message ─────────────────────
			let finalMessage = message;
			if (isContinueIntent(message)) {
				const resumePrompt = buildResumePrompt(sid);
				if (resumePrompt) {
					finalMessage += resumePrompt;
					log(`[Stream] 🔄 Continue intent detected. Injected resume context.`);
				}
			} else {
				// Phase 55: New task — extract and persist the user's goal so resume works correctly.
				// Goal is the first 300 chars of the user message. workflowPhase starts at 'discovery'.
				saveCheckpoint(sid, {
					goal: (message || '').slice(0, 300),
					workflowPhase: 'discovery',
					completedSteps: [],
					pendingSteps: [],
				});
				log(`[Stream] 📌 Goal captured for sid=${sid}`);
			}

			const currentUserMsg = {
				role: 'user',
				content: finalMessage,
				...(imageData && { images: [imageData] })
			};
			const userMsg = currentUserMsg;

			// ── 5. Attach open project files as ambient context ───
			if (projectFiles?.length > 0) {
				const tree = projectFiles.map(f => {
					const kb = f.fileSize ? `${(f.fileSize / 1024).toFixed(1)}KB` : '?';
					const ln = f.totalLines || (f.content || '').split('\n').length;
					const trunc = f.truncated ? ` ⚠️ TRUNCATED (${f.linesIncluded || '?'}/${ln})` : '';
					return `  📄 ${f.file} (${f.language || '?'}, ${ln} lines, ${kb})${trunc}`;
				}).join('\n');

				const contents = projectFiles.map(f => {
					const sanitized = (f.content || '').replace(/<(\/?[a-zA-Z_]+)/g, '&lt;$1');
					const lines = sanitized.split('\n');
					const total = f.totalLines || lines.length;
					const numbered = lines.map((l, i) => `${i + 1}: ${l}`).join('\n');
					const header = f.truncated
						? `--- ${f.file} (showing 1-${lines.length} of ${total}) ---`
						: `--- ${f.file} (${total} lines) ---`;
					return `\n${header}\n${numbered}`;
				}).join('\n\n');

				currentUserMsg.content +=
					`\n\n📂 [Ambient Context] الملفات المفتوحة (${projectFiles.length} ملفات):\n${tree}\n${contents}` +
					`\n\n⚠️ [RULE]: هذه الملفات للسياق فقط. لا تشرحها ولا تتدخل فيها ما لم يطلب المستخدم صراحة.`;
			}

			// ── 6. Codebase enrichment — file references ──────────
			if (resolvedWorkspacePath && codebaseIntelligence?.getStatus().isReady) {
				const fileRefs = message.match(
					/[a-zA-Z_][a-zA-Z0-9_-]*\.(js|ts|tsx|jsx|css|html|json|py|go|rs|vue|svelte)\b/g
				);

				if (fileRefs?.length) {
					const unique = [...new Set(fileRefs)].slice(0, 3);
					const { context, matchCount } = await enrichWithCodebaseSearch(
						null, unique, codebaseIntelligence
					);
					if (context) {
						currentUserMsg.content +=
							`\n\n🔍 ═══ سياق الملفات المذكورة (${matchCount} matches) ═══\n${context}\n═══ نهاية السياق ═══\n`;
						log(`[Stream] 🔍 File-ref enrichment: ${unique.join(', ')} → ${matchCount} results`);
					}
				}
			}

			// ── 7. Codebase keyword search ────────────────────────
			if (resolvedWorkspacePath && codebaseIntelligence?.getStatus().isReady
				&& shouldSearchCodebase(intentResult.intent, message)) {
				const keywords = extractSearchTerms(message);
				if (keywords.length) {
					const { context, matchCount } = await enrichWithCodebaseSearch(
						null, keywords, codebaseIntelligence
					);
					if (context) {
						currentUserMsg.content +=
							`\n\n🔍 ═══ نتائج البحث في الكودبيس (${matchCount} matches) ═══\n${context}\n═══ نهاية نتائج البحث ═══\n`;
						log(`[Stream] 🔍 Keyword enrichment: [${keywords.join(', ')}] → ${matchCount} results`);
					}
				}
			}

			// ── 8. Agent loop (native tool-calling primary; legacy passthrough for non-native models) ──
			const messagesContext = [...history, currentUserMsg];
			let streamFileOps = 0;

			const chatMode = mode || 'planning';
			// OPENAI_MODEL_ID is live — agent.model strings are stale copies from boot
			const resolvedModel = OPENAI_MODEL_ID || MODELS.FALLBACK || MODELS.CHAT;

			// Strip images if model doesn't support vision
			if (!supportsVision(resolvedModel) && messagesContext.some(m => m.images?.length)) {
				log(`[Stream] 🖼️ Model ${resolvedModel} does not support vision — stripping images`);
				for (const m of messagesContext) {
					delete m.images;
				}
				currentUserMsg.content += '\n\n⚠️ [النظام]: الموديل الحالي لا يدعم الصور. تم إرسال الرسالة بدون الصورة المرفقة.';
			}

			let usedNative = false;
			let hasRunSelfCheck = false;
			let selfCheckCount = 0;
			let verifyAttempts = 0;

			// Shared options for both native loops
			const _nativeOpts = {
				agentKey: effectiveAgent,
				messages: messagesContext,
				toolManager: req.app.locals.toolManager || defaultToolManager,
				context: {
					sse,
					workspacePath: resolvedWorkspacePath,
					nativeApply: useNativeApply,
					agentId: effectiveAgent,
					agentName: AGENTS[effectiveAgent]?.name || effectiveAgent,
					sid,
					pendingTerminalCommands
				},
				options: {
					intent: intentResult.intent,
					projectFiles: projectFiles || [],
					resolvedWorkspacePath: resolvedWorkspacePath || null,
					mode: chatMode,
					deepSearch: !!deepSearch,
					sessionId: sid,
					model: resolvedModel,
					originalMessage: message
				}
			};

			if (isGeminiModel(resolvedModel)) {
				// ── Path A: Gemini native (Google Gemini API direct) ──────────
				try {
					log(`[Stream] 🔷 Gemini native | model=${resolvedModel}`);
					const r = await runGeminiNativeToolLoop(_nativeOpts);
					fullResponseAll = r.text || '';
					streamFileOps = r.fileOpsEmitted || 0;
					usedNative = true;
					log(`[Stream] ✅ Gemini native done | fileOps=${streamFileOps} | iter=${r.iterations}`);
				} catch (err) {
					log(`[Stream] ⚠️ Gemini native failed (${err.message}) — falling back to XML ReAct`);
				}
			} else if (supportsNativeFunctionCalling(resolvedModel)) {
				// ── Path B: Universal OpenAI-format native (GPT-5, Claude, Kimi…) ──
				try {
					log(`[Stream] 🟢 Universal native | model=${resolvedModel}`);
					const r = await runNativeToolLoop(_nativeOpts);
					fullResponseAll = r.text || '';
					streamFileOps = r.fileOpsEmitted || 0;
					usedNative = true;
					log(`[Stream] ✅ Universal native done | fileOps=${streamFileOps} | iter=${r.iterations}`);
				} catch (err) {
					log(`[Stream] ⚠️ Universal native failed (${err.message}) — falling back to XML`);
				}
			}

			if (!usedNative) for (let iter = 0; iter < MAX_REACT_ITERATIONS; iter++) {
				const cmdOutputs = [];

				// Check for and auto-execute leaked tool calls in messagesContext
				await handleLeakedToolCalls(
					messagesContext,
					req.app.locals.toolManager || defaultToolManager,
					sse,
					pendingTerminalCommands,
					sid,
					resolvedWorkspacePath,
					useNativeApply,
					effectiveAgent,
					AGENTS[effectiveAgent]?.name || effectiveAgent
				);


			// ── Legacy fallback: chatAgentStream + TagParser passthrough ─
			// Non-native-capable models stream text-only via the stub.
				const parser = new TagParser({
					sse,
					agentId: effectiveAgent,
					agentName: AGENTS[effectiveAgent]?.name || effectiveAgent,
					workspacePath: resolvedWorkspacePath,
					nativeApply: useNativeApply,
					toolManager: req.app.locals.toolManager || defaultToolManager,
					pendingTerminalCommands,
					sid,
					onCmdOutput: (entry) => cmdOutputs.push(entry),
					messages: messagesContext
				});

				let streamResult = await chatAgentStream(
					effectiveAgent,
					messagesContext,
					{
						sessionId: sid,
						intent: intentResult.intent,
						projectFiles: projectFiles || [],
						visionData,
						onEvent: sse.send,
						deepSearch: !!deepSearch,
						resolvedWorkspacePath: resolvedWorkspacePath || null,
						mode: chatMode,
						enableNativeTools: false,
						originalMessage: message
					},
					async (chunk) => { await parser.feed(chunk); }
				);

				await parser.flush();

				// Auto-continuity hook: check for unclosed TagParser buffers/tags
				while (parser._inTool || parser._inCmd || parser._inFile || parser._inEdit || parser._tagBuf) {
					log(`[Stream] 🔄 Auto-continuity triggered. Unclosed tag/buffer detected in TagParser.`);

					messagesContext.push({ role: 'assistant', content: streamResult.text || '' });
					messagesContext.push({ role: 'user', content: 'continue' });

					const nextStreamResult = await chatAgentStream(
						effectiveAgent,
						messagesContext,
						{
							sessionId: sid,
							intent: intentResult.intent,
							projectFiles: projectFiles || [],
							visionData,
							onEvent: sse.send,
							deepSearch: !!deepSearch,
							resolvedWorkspacePath: resolvedWorkspacePath || null,
							mode: chatMode,
							enableNativeTools: false,
							originalMessage: message
						},
						async (chunk) => { await parser.feed(chunk); }
					);

					await parser.flush();

					streamResult.text = (streamResult.text || '') + (nextStreamResult.text || '');
					streamResult.thinking = (streamResult.thinking || '') + (nextStreamResult.thinking || '');

					// Clean up the temporary continue context
					messagesContext.pop(); // Pop 'continue' user message
					messagesContext.pop(); // Pop intermediate assistant message
				}

				streamFileOps += parser.fileOpsEmitted;

				const fullResponse = streamResult.text || '';
				const fullThinking = streamResult.thinking || '';
				fullResponseAll += (iter > 0 ? '\n\n' : '') + fullResponse;
				fullThinkingAll += (iter > 0 ? '\n\n' : '') + fullThinking;

				// ── Markdown bash fallback ───────────────────────
				if (cmdOutputs.length === 0) {
					const bashRe = /```(?:bash|sh)\n([\s\S]*?)\n```/gi;
					let m;
					while ((m = bashRe.exec(fullResponse)) !== null) {
						const cmd = m[1].trim();
						if (cmd && !cmd.includes('\n')) { // single-line only
							if (isCommandSafe(cmd)) {
								log(`[Stream] 💻 Bash fallback: ${cmd}`);
								const { output, success } = await execSafeCommand(cmd, resolvedWorkspacePath || process.cwd());
								cmdOutputs.push({ command: cmd, output, success });
								sse.send({ type: EVT.CMD_OUTPUT, command: cmd, output, success });
								sse.chunk(`\n> 💻 **(Auto-fallback)** \`${cmd}\`\n`);
							} else {
								const cmdId = `cmd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
								pendingTerminalCommands.set(cmdId, { command: cmd, cwd: resolvedWorkspacePath || process.cwd(), sessionId: sid });
								sse.send({ type: EVT.TERMINAL_REQUEST, command: cmd, cmdId });
							}
						}
					}
				}

				// ── Auto-search/Verification fallback ──────────────────────────
				const textOnly = fullResponse.replace(/<[^>]+>/g, '').trim();
				const isAskingQuestion = textOnly.length > 50 && /[?؟]|قولي|ما رأيك|هل تريد/.test(textOnly);

			if (cmdOutputs.length === 0) {
				if (isAskingQuestion) {
					log('[ReAct] 🛑 Agent is asking a question — breaking loop early');
					break;
				}

				// Chat or search intents → لا داعي للـ self-check أو verification
				if (['chat', 'search', 'web_search'].includes(intentResult.intent)) {
					log(`[ReAct] 💬 Intent is ${intentResult.intent} — skipping self-check/verify loop`);
					break;
				}

				// MAX_SELF_CHECKS=1 - يوقف الـ loop اللانهائي بعد self-check واحد
					if (selfCheckCount < MAX_SELF_CHECKS) {
						hasRunSelfCheck = true;
							selfCheckCount++;
						messagesContext.push({
							role: 'user',
							content: `Before you mark this task as complete, perform a skeptical self-check:
1. Did I actually test this or assume it works?
2. Did I read the actual file or rely on stale memory?
3. Are there edge cases I ignored?
Answer these questions honestly and run any necessary tools to verify your assumptions.`
						});
						log('[ReAct] 🔍 Injected skeptical self-check prompt');
						continue;
					}

					// MAX_VERIFY_ATTEMPTS - يوقف الـ loop لو تجاوز الحد ويخبر المستخدم
					if (verifyAttempts >= MAX_VERIFY_ATTEMPTS) {
						log('[ReAct] STOP: Max verify attempts reached - stopping loop');
						sse.chunk('\n\n⚠️ تعذر التحقق بعد عدة محاولات. يرجى المراجعة يدوياً.\n');
						break;
					}
					verifyAttempts++;
					log('[ReAct] 🧪 Running task verification check');
					const verifyResult = await verifyTaskCompletion(messagesContext, { sid, resolvedWorkspacePath });
					if (!verifyResult.verified) {
						log(`[ReAct] ❌ Task verification failed: ${verifyResult.reason}`);
						messagesContext.push({
							role: 'user',
							content: `❌ Verification failed: ${verifyResult.reason}. Please run verification commands (e.g. ${verifyResult.suggestedVerificationCommand || 'npm run build'}) or fix the code before completing.`
						});
						continue;
					}

					// Verification passed! Emit task_complete
					sse.send({
						type: 'task_complete',
						agentId: effectiveAgent,
						agentName: AGENTS[effectiveAgent]?.name || effectiveAgent,
						status: 'success'
					});

					const shouldContinue = await tryAutoSearchFallback({
						fullResponse, message, cmdOutputs, resolvedWorkspacePath,
						codebaseIntelligence, messagesContext, sse,
						agentId: effectiveAgent,
						agentName: AGENTS[effectiveAgent]?.name || effectiveAgent,
						reactIteration: iter
					});
					if (shouldContinue) continue;
					break; // nothing left to do
				}

				// ── Feed results back for next iteration ──────────
				messagesContext.push({ role: 'assistant', content: fullResponse || 'جاري التنفيذ...' });

				// Separate web_search results from other tool outputs for special handling
				const webSearchOutputs = cmdOutputs.filter(r => r.command?.includes('web_search'));
				const otherOutputs = cmdOutputs.filter(r => !r.command?.includes('web_search'));

				let followUp = '✅ تم تنفيذ الأوامر. إليك النتائج:\n\n';

				// Web search results: instruct LLM to summarize in Arabic, NOT reproduce verbatim
				if (webSearchOutputs.length > 0) {
					followUp += `🌐 **نتائج البحث على الإنترنت** (للاستخدام كمرجع فقط - لا تنسخها حرفياً):\n\n`;
					for (const r of webSearchOutputs) {
						followUp += `${r.output}\n\n`;
					}
					followUp += `\n⚠️ **تعليمات مهمة جداً:**\n`;
					followUp += `- لا تنسخ النتائج أعلاه كما هي\n`;
					followUp += `- لخّص المعلومات المفيدة **بالعربية** بأسلوبك الخاص\n`;
					followUp += `- اذكر المصادر المهمة فقط كروابط مختصرة\n`;
					followUp += `- ركّز على الإجابة الفعلية لسؤال المستخدم\n\n`;
				}

				// Other tool outputs (terminal, file ops, etc.)
				for (const r of otherOutputs) {
					followUp += `${r.success ? '✅' : '❌'} \`${r.command}\`:\n\`\`\`\n${r.output}\n\`\`\`\n\n`;
				}

				followUp += '\nقدم إجابتك النهائية بالعربية، ولا تستمر في استخدام الأدوات إلا إذا كان هناك خطأ يستدعي الإصلاح.';
				messagesContext.push({ role: 'user', content: followUp });
			}

			// ── 8b. Markdown code-block fallback (model dumped ```html in chat) ──
			if (streamFileOps === 0 && fullResponseAll) {
				if (/```(?:html|css|javascript|js|tsx?|jsx)/i.test(fullResponseAll)) {
					log('[Stream] WARN: Model used markdown code blocks instead of <file>/write_to_file tools');
				}
				const { created } = await tryMarkdownFileFallback(fullResponseAll, {
					sendSSE: sse.send,
					resolvedWorkspacePath,
					agentId: effectiveAgent,
					agentName: AGENTS[effectiveAgent]?.name || effectiveAgent,
					nativeApply: useNativeApply
				});
				if (created > 0) {
					log(`[Stream] 📄 Markdown fallback created ${created} file intent(s)`);
					streamFileOps += created;
				}
			}

			// ── 9. Persist to database ────────────────────────────
			// 🔒 FIX: استدعاء الـ helper اللي اتعرّف قبل الـ try — بيحمي المحادثة.
			_persistTurn(false);


				// ── 10. Background: knowledge indexing ───────────────
				setTimeout(async () => {
					try {
						const { agentMemory } = await import('../core/agent-memory.js');
						// 🔒 PHASE FIX — عزل الذاكرة لكل مشروع: نمرّر projectId
						// عشان الذاكرة الجديدة تتخزن لمشروع الوكيل الحالي فقط.
						const projectId = resolvedWorkspacePath || sid;
						await agentMemory.autoSummarize(effectiveAgent, messagesContext, projectId);
						// استخراج حقائق المشروع للذاكرة الدلالية
						semanticMemory.extractAndStore(projectId, [
						{ role: 'user', content: message },
						{ role: 'assistant', content: fullResponseAll }
					]);

					const { knowledgeIndex } = await import('../core/knowledge-index.js');
					const last = [
						{ role: 'user', content: message },
						{ role: 'assistant', content: fullResponseAll }
					];
					await knowledgeIndex.summarizeConversation(sid, last, { agentId: effectiveAgent });

					const count = await knowledgeIndex.generateMemories(sid, last, effectiveAgent);
					if (count > 0) log(`[Knowledge] 🧠 ${count} memories generated for ${effectiveAgent}`);
				} catch (e) {
					log(`[Knowledge] ⚠️ ${e.message}`);
				}
			}, 500);

			// ── 11. Background: smart session title ───────────────
			setTimeout(async () => {
				try {
					// 🛡️ Fix: use `sid` (always defined) — `sessionId` is undefined when
					// the frontend didn't send one and an auto id was generated, which
					// silently broke smart-title generation for those sessions.
					const session = chatHistory.getSession(sid);
					if (session?.messages.length <= 2) {
						const { MODELS } = await import('../config/models.config.js');
						const title = await chatWithModel(MODELS.FALLBACK, [
							{ role: 'system', content: 'لخص المحادثة التالية في عنوان قصير (5 كلمات). رد بالعنوان فقط.' },
							{ role: 'user', content: `المستخدم: ${message}\nالرد: ${fullResponseAll.slice(0, 500)}` }
						], { timeout: 60_000 });

						if (title?.trim()) {
							chatHistory.renameSession(sid, title.trim());
							push(sid, 'session_updated', { id: sid, title: title.trim() });
						}
					}
				} catch (e) {
					log(`[Stream] ⚠️ Title generation failed: ${e.message}`);
				}
			}, 100);

			// ── 12. End stream ────────────────────────────────────
			_safeStreamEnd();
			log('[Stream] ✅ Complete');

		} catch (err) {
			console.error('[Stream] ❌', err);
			// 🔒 FIX (مسح المحادثة): احفظ الرد الجزئي اللي اتجمع لحد لحظة الخطأ
			// قبل ما نبعت الـ error event. ده بيمنع ضياع ساعات الشغل لما
			// الـ rate-limit / 503 يضرب في نص الـ agent loop.
			if (fullResponseAll || _capturedActivityEvents.length > 0) {
				log(`[Stream] 💾 Saving partial response before error event (len=${fullResponseAll.length}, activities=${_capturedActivityEvents.length})`);
				_persistTurn(true);
				// ابعت الرد الجزئي للفرونت قبل الـ error عشان يظهر في الشات.
				if (fullResponseAll) {
					try { sse.chunk('\n\n---\n\n⚠️ **(تمت مقاطعة المهمة — تم حفظ ما سبق)**'); } catch (_) {}
				}
			}
			const isRateLimit = /rate.limit|429|quota/i.test(err.message);
			const isTimeout = /timeout|ECONNRESET|ETIMEDOUT/i.test(err.message);
			const isServerBusy = /overloaded|503|502/i.test(err.message);
			sse.send({
				type: EVT.ERROR,
				message: err.message,
				recoverable: true,
				errorType: isRateLimit ? 'rate_limit' : isTimeout ? 'timeout' : isServerBusy ? 'server_busy' : 'general'
			});
		} finally {
			// ── Phase 45: Stream Guard — ALWAYS send stream_end, even on exception ──
			_safeStreamEnd();
			if (!res.writableEnded) {
				try { res.end(); } catch (e) { log(`[Stream] res.end failed: ${e.message}`); }
			}
		}
	};

	app.get('/api/chat/stream', streamHandler);
	app.post('/api/chat/stream', streamHandler);
}
