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

const AGENTS = AGENT_DEFINITIONS;

// ═══════════════════════════════════════════════════════════════════
// 📌 Constants — Single Source of Truth
// ═══════════════════════════════════════════════════════════════════
const MAX_REACT_ITERATIONS = 15; // Increased to 15 to allow agent self-healing
const CMD_EXEC_TIMEOUT_MS = 0;
const CMD_MAX_BUFFER_BYTES = 512 * 1024;
const CMD_OUTPUT_MAX_CHARS = 8_000;
const HISTORY_WINDOW = 20;
// MAX 1 self-check per turn - يوقف الـ loop اللانهائي
const MAX_SELF_CHECKS = 1;
const MAX_VERIFY_ATTEMPTS = 5;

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

// ── Intent → Agent routing map ──────────────────────────────────────
const INTENT_AGENT_MAP = Object.freeze({
	explain: 'khalid',
	teach: 'khalid',
	debug: 'yasser',
	test: 'yasser',
	review: 'huda',
	design: 'layla',
	style: 'layla',
	plan: 'ahmed',
	api: 'omar',
	backend: 'omar',
	security: 'omar',
	frontend: 'zainab',
	react: 'zainab',
	css: 'zainab',
	modify: 'genius',
	build: 'genius',
	search: 'genius',
});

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
async function handleLeakedToolCalls(
	messagesContext, toolManager, sse, pendingTerminalCommands,
	sid, workspacePath, nativeApply, agentId, agentName
) {
	let executedAny = false;
	const results = [];

	for (let i = 0; i < messagesContext.length; i++) {
		const msg = messagesContext[i];
		if (msg.role === 'assistant' && msg.content && msg.content.includes('<tool_call')) {
			const toolCallRegex = /<tool_call\s+[^>]*name\s*=\s*["']?([^"'\s>]+)["']?[^>]*>([\s\S]*?)<\/tool_call>/gi;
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
// 🏷️ Tag Parser State Machine
// Processes LLM output stream chunk by chunk, extracting:
//   <thinking>, <cmd>, <tool_call>, <file>, <edit>, <browser>
// ═══════════════════════════════════════════════════════════════════
export class TagParser {
	constructor({ sse, agentId, agentName, workspacePath,
		toolManager, pendingTerminalCommands, sid, onCmdOutput, nativeApply, messages }) {
		this.sse = sse;
		this.agentId = agentId;
		this.agentName = agentName;
		this.cwd = workspacePath || process.cwd();
		this.nativeApply = !!nativeApply;
		this.toolManager = toolManager;
		this.pendingCmds = pendingTerminalCommands;
		this.sid = sid;
		this.onCmdOutput = onCmdOutput; // (entry) => void
		this.fileOpsEmitted = 0;
		this.messages = messages || [];

		// ── Parser state ──────────────────────────────────────────
		this._tagBuf = '';   // Incomplete tag at chunk boundary
		this._isThinking = false;
		this._inCmd = false; this._cmdBuf = '';
		this._inFile = false; this._fileBuf = ''; this._filePath = '';
		this._inEdit = false; this._editBuf = '';
		this._editPath = ''; this._editStart = 1; this._editEnd = 999_999;
		this._inTool = false; this._toolBuf = ''; this._toolName = '';

		// ── Phase 42: Silent Tool Validation ──
		// Track consecutive failures per tool name for self-correction
		this._toolFailureStreak = new Map(); // toolName -> consecutive failure count
		this._toolFailureTotal = 0;          // total failures in this stream
		this.MAX_SELF_CORRECTION_ATTEMPTS = 3;
	}

	// ── Public: feed one chunk ─────────────────────────────────────
	async feed(rawChunk) {
		// Re-attach any previously buffered partial tag
		let content = this._tagBuf + rawChunk;
		this._tagBuf = '';

		// 🛡️ If we're inside a tool/cmd/file/edit buffer, skip partial tag
		// buffering entirely — the content may contain HTML (e.g. <div, <section)
		// which would be falsely captured by the partial tag regex, corrupting
		// the JSON payload and causing content to leak into chat.
		// These buffers already wait for their own closing tags.
		if (this._inTool) { await this._continueTool(content); return; }
		if (this._inCmd) { await this._continueCmd(content); return; }
		if (this._inFile) { await this._continueFile(content); return; }
		if (this._inEdit) { await this._continueEdit(content); return; }

		// Buffer incomplete tag at the end of content (normal mode only)
		const partialTag = content.match(/<[^>]*$/);
		if (partialTag) {
			this._tagBuf = content.slice(partialTag.index);
			content = content.slice(0, partialTag.index);
		}

		await this._parseNormal(content);
	}

	// ── Flush any remaining buffers at stream end ──────────────────
	async flush() {
		if (this._tagBuf) {
			const buf = this._tagBuf;
			this._tagBuf = '';
			await this._parseNormal(buf);
		}
		// Orphan tool buffer — attempt dispatch instead of dumping raw JSON
		// The LLM often omits the closing </tool_call> tag on large outputs
		if (this._toolBuf && this._toolName) {
			log(`[TagParser] ⚠️ Orphaned tool buffer for "${this._toolName}" (${this._toolBuf.length} chars) — attempting dispatch`);
			const jsonStr = this._toolBuf.replace(/<\/tool_call>\s*$/, '').trim();
			this._toolBuf = '';
			this._inTool = false;
			await this._dispatchTool(this._toolName, jsonStr);
		} else if (this._toolBuf) {
			log(`[TagParser] ⚠️ Orphaned tool buffer with no name — discarding ${this._toolBuf.length} chars`);
			this._toolBuf = '';
			this._inTool = false;
		}
		// Other orphan buffers — emit as plain text (these are rare edge cases)
		if (this._cmdBuf) this.sse.chunk(this._cmdBuf);
		if (this._fileBuf) this.sse.chunk(this._fileBuf);
		if (this._editBuf) this.sse.chunk(this._editBuf);

		if (this._isThinking) {
			this._isThinking = false;
			this.sse.send({ type: EVT.THINKING_END });
		}
	}

	// ─────────────────────────────────────────────────────────────
	// PRIVATE: Normal content parser
	// Handles all tag detection in a single linear pass
	// ─────────────────────────────────────────────────────────────
	async _parseNormal(content) {
		// Strip noisy meta tags + hemisphere placeholders (model hallucinations)
		content = content
			.replace(/<confidence[^>]*>[^<]*(<\/confidence>)?/gi, '')
			.replace(/<\/?meta[^>]*>/gi, '')
			.replace(/\s*hemisphere_response_placeholder[\w_]*/g, '');

		while (content) {
			let earliestMatch = null;
			let matchType = null;

			const checkMatch = (regex, type) => {
				const m = content.match(regex);
				if (m) {
					if (!earliestMatch || m.index < earliestMatch.index) {
						earliestMatch = m;
						matchType = type;
					}
				}
			};

			checkMatch(/<tool_call\s+[^>]*name\s*=\s*["']?([^"'\s>]+)["']?[^>]*>/i, 'toolCall');
			checkMatch(/<(?:thinking|thought|تفكير)[\s\n]*>/i, 'thinkStart');
			checkMatch(/<\/(?:thinking|thought|تفكير)\s*>/i, 'thinkEnd');
			checkMatch(/<file\s+path\s*=\s*["']([^"']+)["']\s*>/i, 'fileStart');
			checkMatch(/<edit\s[^>]*?(?:path|file)\s*=\s*["']([^"']+)["'][^>]*?startLine\s*=\s*["']?(\d+)["']?[^>]*?endLine\s*=\s*["']?(\d+)["']?[^>]*?>/i, 'editStart1');
			checkMatch(/<edit\s[^>]*?startLine\s*=\s*["']?(\d+)["']?[^>]*?endLine\s*=\s*["']?(\d+)["']?[^>]*?(?:path|file)\s*=\s*["']([^"']+)["'][^>]*?>/i, 'editStart2');
			checkMatch(/<cmd(?:\s[^>]*)?\s*>/i, 'cmdStart');

			if (!this._isThinking) {
				checkMatch(/(?:🎯 Prioritizing Specific Tools|🔍 Inspecting Specific Files|⚙️ Verifying Dispatch & Logic|🚀 Streamlining Execution)/i, 'missedThinkStart');
			}

			const toolCallIndex = content.indexOf('<tool_call');
			if (toolCallIndex !== -1) {
				if (!earliestMatch || toolCallIndex < earliestMatch.index) {
					const toolCallRegex = /<tool_call\s+[^>]*name\s*=\s*["']?([^"'\s>]+)["']?[^>]*>/i;
					const m = content.match(toolCallRegex);
					if (m && m.index === toolCallIndex) {
						earliestMatch = m;
						matchType = 'toolCall';
					} else {
						const tagEndIdx = content.indexOf('>', toolCallIndex);
						if (tagEndIdx !== -1) {
							earliestMatch = {
								index: toolCallIndex,
								0: content.substring(toolCallIndex, tagEndIdx + 1)
							};
							matchType = 'malformedToolCall';
						}
					}
				}
			}

			if (!earliestMatch) {
				this._emitText(content);
				break;
			}

			const matchStr = earliestMatch[0];
			const [before, after] = this._splitOn(content, matchStr);
			content = after;

			if (before) this._emitText(before);

			if (matchType === 'toolCall') {
				if (this._isThinking) {
					this._isThinking = false;
					this.sse.send({ type: EVT.THINKING_END });
				}
				this._toolName = earliestMatch[1];
				this._toolBuf = content;
				this._inTool = true;
				await this._continueTool('');
				return;
			} else if (matchType === 'malformedToolCall') {
				log(`[TagParser] ❌ Rejecting malformed tool call tag: ${matchStr}`);
				this.onCmdOutput({
					command: 'tool:unknown',
					output: 'MALFORMED_FUNCTION_CALL: Invalid tool call XML structure. Ensure you use the format: <tool_call name="tool_name">{"param": "value"}</tool_call>',
					success: false
				});
			} else if (matchType === 'thinkStart') {
				this._isThinking = true;
				this.sse.send({ type: EVT.THINKING_START, agentName: this.agentName || this.agentId });
			} else if (matchType === 'thinkEnd') {
				this._isThinking = false;
				this.sse.send({ type: EVT.THINKING_END });
			} else if (matchType === 'missedThinkStart') {
				this._isThinking = true;
				this.sse.send({ type: EVT.THINKING_START, agentName: this.agentName || this.agentId });
				content = matchStr + content;
			} else if (matchType === 'fileStart') {
				if (this._isThinking) {
					this._isThinking = false;
					this.sse.send({ type: EVT.THINKING_END });
				}
				this._filePath = earliestMatch[1];
				this._fileBuf = content;
				this._inFile = true;
				await this._continueFile('');
				return;
			} else if (matchType === 'editStart1' || matchType === 'editStart2') {
				if (this._isThinking) {
					this._isThinking = false;
					this.sse.send({ type: EVT.THINKING_END });
				}
				if (matchType === 'editStart1') {
					this._editPath = earliestMatch[1];
					this._editStart = parseInt(earliestMatch[2]) || 1;
					this._editEnd = parseInt(earliestMatch[3]) || 999_999;
				} else {
					this._editStart = parseInt(earliestMatch[1]) || 1;
					this._editEnd = parseInt(earliestMatch[2]) || 999_999;
					this._editPath = earliestMatch[3] || '';
				}
				this._editBuf = content;
				this._inEdit = true;
				await this._continueEdit('');
				return;
			} else if (matchType === 'cmdStart') {
				if (this._isThinking) {
					this._isThinking = false;
					this.sse.send({ type: EVT.THINKING_END });
				}
				this._cmdBuf = content;
				this._inCmd = true;
				await this._continueCmd('');
				return;
			}
		}
	}


	// ─────────────────────────────────────────────────────────────
	// PRIVATE: Tag continuations
	// ─────────────────────────────────────────────────────────────

	async _continueTool(chunk) {
		this._toolBuf += chunk;
		if (!this._toolBuf.includes('</tool_call>')) return; // wait for more

		const [jsonStr, rest] = this._toolBuf.split('</tool_call>');
		this._toolBuf = '';
		this._inTool = false;

		await this._dispatchTool(this._toolName, jsonStr.trim());
		if (rest) await this._parseNormal(rest);
	}

	async _continueCmd(chunk) {
		this._cmdBuf += chunk;
		if (!this._cmdBuf.includes('</cmd>')) return;

		const [command, rest] = this._cmdBuf.split('</cmd>');
		this._cmdBuf = '';
		this._inCmd = false;

		await this._dispatchCmd(command.trim());
		if (rest) await this._parseNormal(rest);
	}

	async _continueFile(chunk) {
		this._fileBuf += chunk;
		if (!this._fileBuf.includes('</file>')) return;

		const [content, rest] = this._fileBuf.split('</file>');
		this._fileBuf = '';
		this._inFile = false;

		this._emitFile(this._filePath, content);
		if (rest) await this._parseNormal(rest);
	}

	async _continueEdit(chunk) {
		this._editBuf += chunk;
		if (!this._editBuf.includes('</edit>')) return;

		const [content, rest] = this._editBuf.split('</edit>');
		this._editBuf = '';
		this._inEdit = false;

		this._emitEdit(this._editPath, content, this._editStart, this._editEnd);
		if (rest) await this._parseNormal(rest);
	}

	// ─────────────────────────────────────────────────────────────
	// PRIVATE: Emitters
	// ─────────────────────────────────────────────────────────────

	_emitText(text) {
		if (text === '') return;
		if (this._isThinking) {
			this.sse.chunk(text, EVT.THINKING_CHUNK);
		} else {
			this.sse.chunk(text, EVT.RESPONSE_CHUNK);
		}
	}

	_emitFile(filePath, fileContent) {
		const lines = fileContent.split('\n').length;
		const ext = filePath.split('.').pop() || '';
		const language = LANG_MAP[ext] || ext.toUpperCase();

		this.sse.send({ type: EVT.FILE_STREAM_START, agentName: this.agentName, path: filePath });
		this.sse.send({
			type: EVT.AGENT_CREATED, path: filePath, file: filePath,
			content: fileContent, linesAdded: lines, linesRemoved: 0,
			language, agentId: this.agentId, agentName: this.agentName
		});
		this.sse.send({ type: EVT.FILE_STREAM_DONE, path: filePath, content: fileContent, linesAdded: lines });
		this.sse.chunk(`\n> 📄 **${language}** \`${filePath}\` \`+${lines}\` ← created\n`);

		this.fileOpsEmitted++;
		log(`[TagParser] 📄 File emitted: ${filePath} (${lines} lines)`);
	}

	_emitEdit(editPath, editContent, startLine, endLine) {
		const linesAdded = editContent.split('\n').length;
		const linesRemoved = endLine - startLine + 1;
		const ext = editPath.split('.').pop() || '';
		const language = LANG_MAP[ext] || ext.toUpperCase();
		const diffSign = linesAdded - linesRemoved;
		const diffText = diffSign > 0 ? `+${diffSign}` : diffSign < 0 ? `${diffSign}` : '±0';

		this.sse.send({
			type: EVT.AGENT_ANALYZED, agentId: this.agentId, agentName: this.agentName,
			file: editPath, language, startLine, endLine,
			label: `${language} ${editPath}#L${startLine}-${endLine}`
		});
		this.sse.send({
			type: EVT.AGENT_EDITED, path: editPath, file: editPath, content: editContent,
			startLine, endLine, linesAdded, linesRemoved, language,
			agentId: this.agentId, agentName: this.agentName,
			label: `${language} ${editPath} +${linesAdded} -${linesRemoved}`
		});
		this.sse.chunk(`\n> ✏️ **${language}** \`${editPath}\` L${startLine}-${endLine} → \`+${linesAdded} -${linesRemoved}\` (${diffText})\n`);

		this.fileOpsEmitted++;
		log(`[TagParser] ✏️ Edit emitted: ${editPath} L${startLine}-${endLine}`);
	}

	// ─────────────────────────────────────────────────────────────
	// PRIVATE: Command dispatcher
	// ─────────────────────────────────────────────────────────────
	async _dispatchCmd(command) {
		if (!command) return;

		if (isCommandSafe(command)) {
			await this._execAndEmit(command);
		} else {
			this._requestApproval(command);
		}
	}

	async _execAndEmit(command) {
		const ctx = classifyCommand(command);
		const cwd = this.cwd;
		const { output, success } = await execSafeCommand(command, cwd);

		// Fire appropriate activity event
		if (ctx.kind === 'analysis') {
			const ext = ctx.fileName.split('.').pop() || '';
			const lines = output.split('\n').length;
			this.sse.send({
				type: EVT.AGENT_ANALYZED, agentId: this.agentId, agentName: this.agentName,
				file: ctx.fileName, language: ext.toUpperCase(),
				startLine: 1, endLine: lines || 1, label: 'Analyzed'
			});
		} else if (ctx.kind === 'search') {
			const count = output.split('\n').filter(l => l.trim()).length;
			this.sse.send({
				type: EVT.AGENT_SEARCHED, agentId: this.agentId, agentName: this.agentName,
				query: ctx.query, resultsCount: count, label: 'Searched'
			});
		}

		// Emit output to user
		if (success) {
			this.sse.chunk(`\n\`\`\`\n${output}\n\`\`\`\n`);
		} else {
			this.sse.chunk(`\n❌ Error: ${output}\n`);
		}

		this.sse.send({
			type: EVT.CMD_OUTPUT, command, output,
			success, agentId: this.agentId, agentName: this.agentName
		});

		this.onCmdOutput({ command, output, success });
		log(`[TagParser] ${success ? '✅' : '❌'} cmd: ${command.slice(0, 60)}`);
	}

	_requestApproval(command) {
		const cmdId = `cmd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
		this.pendingCmds.set(cmdId, { command, cwd: this.cwd, sessionId: this.sid });
		this.sse.send({
			type: EVT.TERMINAL_REQUEST, command, cmdId,
			agentId: this.agentId, agentName: this.agentName
		});
		log(`[TagParser] 🔒 Approval requested: ${cmdId} → ${command.slice(0, 60)}`);
	}

	// ─────────────────────────────────────────────────────────────
	// PRIVATE: Phase 42 — Silent Tool Validation Middleware
	// ─────────────────────────────────────────────────────────────
	_validateToolCall(toolName, jsonStr, params) {
		const errors = [];

		// 1) Tool name must exist in the registered tool set
		try {
			const known = this.toolManager?.getToolNames?.() || [];
			if (Array.isArray(known) && known.length > 0 && !known.includes(toolName)) {
				errors.push(`Unknown tool: \`${toolName}\`. Available: ${known.slice(0, 10).join(', ')}${known.length > 10 ? ', ...' : ''}.`);
			}
		} catch { /* toolManager.getToolNames missing — skip this check */ }

		// 2) Params must be a non-null object
		if (!params || typeof params !== 'object' || Array.isArray(params)) {
			errors.push(`Tool \`${toolName}\` params must be a JSON object, got ${Array.isArray(params) ? 'array' : typeof params}.`);
		}

		// 3) Reject obviously broken shapes (e.g., string instead of object, null params)
		if (params && typeof params === 'string') {
			errors.push(`Tool \`${toolName}\` params arrived as a string — likely double-encoded. Expected an object.`);
		}

		return errors;
	}

	_shouldEscalateToUser(toolName) {
		const streak = this._toolFailureStreak.get(toolName) || 0;
		return streak >= this.MAX_SELF_CORRECTION_ATTEMPTS;
	}

	_recordToolFailure(toolName, reason) {
		const streak = (this._toolFailureStreak.get(toolName) || 0) + 1;
		this._toolFailureStreak.set(toolName, streak);
		this._toolFailureTotal++;
		log(`[TagParser] ⚠️ ${toolName} failure streak: ${streak}/${this.MAX_SELF_CORRECTION_ATTEMPTS} — ${reason}`);
	}

	_clearToolFailure(toolName) {
		if (this._toolFailureStreak.has(toolName)) {
			this._toolFailureStreak.delete(toolName);
		}
	}

	// ─────────────────────────────────────────────────────────────
	// PRIVATE: Tool dispatcher — unified single-chunk + multi-chunk
	// ─────────────────────────────────────────────────────────────
	async _dispatchTool(toolName, jsonStr) {
		const activityId = `act_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

		const emitToolActivity = (payload) => {
			const fullPayload = { id: activityId, ...payload };
			this.sse.send(fullPayload);
			this.sse.chunk(`\n__ACTIVITY__:${JSON.stringify(fullPayload)}\n`);
		};

		let params;
		try {
			params = tryJson(jsonStr, toolName);
			if (!params) throw new Error('null result from tryJson');
		} catch (e) {
			log(`[TagParser] ❌ Tool JSON parse failed (${toolName}): ${e.message}`);
			log(`[TagParser] Raw JSON (first 500 chars): ${jsonStr.substring(0, 500)}`);
			this._recordToolFailure(toolName, `parse error: ${e.message}`);
			const errMsg = `Tool JSON parse error: ${e.message}. The ReAct loop will self-correct on the next iteration.`;
			// ── Phase 42: silent self-correction. If under threshold, suppress user-facing event. ──
			if (this._shouldEscalateToUser(toolName)) {
				this.sse.send({ type: 'tool_error', toolName, message: errMsg, attempts: this._toolFailureStreak.get(toolName) });
			}
			emitToolActivity({
				type: EVT.AGENT_ACTIVITY,
				agentId: this.agentId,
				agentName: this.agentName,
				label: `❌ Tool ${toolName} failed (JSON Parse Error)`,
				text: `Parse error: ${e.message}`,
				success: false
			});
			this.onCmdOutput({ command: `tool:${toolName}`, output: `Parse error: ${e.message}`, success: false });
			return;
		}

		// ── Phase 42: Silent Tool Validation Middleware (pre-dispatch schema check) ──
		const validationErrors = this._validateToolCall(toolName, jsonStr, params);
		if (validationErrors.length > 0) {
			const reason = validationErrors.join(' ');
			log(`[TagParser] 🛡️ Validation failed for ${toolName}: ${reason}`);
			this._recordToolFailure(toolName, reason);
			if (this._shouldEscalateToUser(toolName)) {
				this.sse.send({ type: 'tool_error', toolName, message: reason, attempts: this._toolFailureStreak.get(toolName) });
			}
			// Silent: log only, feed back to the model as a tool error result via cmdOutputs.
			emitToolActivity({
				type: EVT.AGENT_ACTIVITY,
				agentId: this.agentId,
				agentName: this.agentName,
				label: `⚠️ Tool ${toolName} validation warning`,
				text: reason,
				success: false
			});
			this.onCmdOutput({ command: `tool:${toolName}`, output: `VALIDATION ERROR: ${reason}`, success: false });
			return;
		}

		// Clear failure streak on successful validation
		this._clearToolFailure(toolName);

		// ── Pre-execution validation ──
		// Catch empty/malformed params from mis-parsed large JSON BEFORE executing
		const FILE_TOOLS = new Set([
			'replace_file_content', 'write_to_file', 'view_file',
			'multi_replace_file_content', 'view_file_outline',
			'delete_file'
		]);
		const SEARCH_TOOLS = new Set(['grep_search', 'codebase_search', 'search_web']);

		const resolvedPath = params.path || params.TargetFile || params.filePath || params.file || params.AbsolutePath || '';
		const resolvedQuery = params.query || params.Query || params.search || '';

		if (FILE_TOOLS.has(toolName) && !resolvedPath) {
			const hint = jsonStr.length > 5000
				? `The tool_call JSON was very large (${jsonStr.length} chars) — this usually means you tried to send the entire file content. Use TargetContent for surgical edits instead.`
				: `No file path was provided. Make sure to include a "path" parameter.`;
			log(`[TagParser] 🛡️ BLOCKED ${toolName}: empty path. Raw JSON length: ${jsonStr.length}`);
			log(`[TagParser] Raw JSON (first 300 chars): ${jsonStr.substring(0, 300)}`);
			emitToolActivity({
				type: EVT.AGENT_ACTIVITY,
				agentId: this.agentId,
				agentName: this.agentName,
				label: `❌ Tool ${toolName} failed`,
				text: `Missing or invalid "path" parameter. ${hint}`,
				success: false
			});
			this.onCmdOutput({
				command: `tool:${toolName}`,
				output: `VALIDATION ERROR: Missing "path" parameter. ${hint}`,
				success: false
			});
			return;
		}

		if (SEARCH_TOOLS.has(toolName) && !resolvedQuery) {
			log(`[TagParser] 🛡️ BLOCKED ${toolName}: empty query`);
			emitToolActivity({
				type: EVT.AGENT_ACTIVITY,
				agentId: this.agentId,
				agentName: this.agentName,
				label: `❌ Tool ${toolName} failed`,
				text: 'Missing "query" parameter.',
				success: false
			});
			this.onCmdOutput({
				command: `tool:${toolName}`,
				output: 'VALIDATION ERROR: Missing "query" parameter.',
				success: false
			});
			return;
		}
		// ─── Gate 1: Plan Adherence Check ───
		const adherence = await checkPlanAdherence(toolName, params, this.messages, { sid: this.sid, workspacePath: this.cwd });
		if (!adherence.aligned) {
			log(`[TagParser] 🛡️ Plan deviation blocked ${toolName}: ${adherence.reason}`);
			emitToolActivity({
				type: EVT.AGENT_ACTIVITY,
				agentId: this.agentId,
				agentName: this.agentName,
				label: `❌ Tool ${toolName} blocked`,
				text: adherence.reason,
				success: false
			});
			this.onCmdOutput({
				command: `tool:${toolName}`,
				output: adherence.reason,
				success: false
			});
			return;
		}

		// ─── Gate 2: Reasoning Gate for view_file and grep_search ───
		const gateResult = await verifyReasoningGate({
			toolName,
			params,
			messages: this.messages,
			context: { sid: this.sid, workspacePath: this.cwd }
		});
		if (!gateResult.allowed) {
			log(`[TagParser] 🛡️ Reasoning gate blocked ${toolName}: ${gateResult.reason}`);
			emitToolActivity({
				type: EVT.AGENT_ACTIVITY,
				agentId: this.agentId,
				agentName: this.agentName,
				label: `❌ Tool ${toolName} skipped`,
				text: gateResult.reason,
				success: false
			});
			this.onCmdOutput({
				command: `tool:${toolName}`,
				output: gateResult.reason,
				success: false
			});
			return;
		}

		// ─── Gate 3: Dependency Pre-flight Check ───
		await checkAndInstallDeps(toolName, params, this.cwd);

		log(`[TagParser] 🛠️ Executing tool: ${toolName}`);

		// 🔧 FIX: Use shared toolPendingMap from tool-mappings.js
		// Self-emitting tools get 'agent_activity' pending to prevent duplicate UI events
		const pendingInfo = sharedToolPendingMap[toolName] || { type: EVT.AGENT_ACTIVITY, label: `Executing ${toolName}` };

		this.sse.send({
			id: activityId,
			type: pendingInfo.type,
			agentId: this.agentId,
			agentName: this.agentName,
			label: pendingInfo.label,
			status: 'pending',
			file: params.path || params.file || params.TargetFile,
			query: params.query || params.Query,
			command: params.command || params.CommandLine
		});

		let result;
		try {
			// ????????? PHASE 38: Read-before-edit gate ?????????
			const _gateRefusal = viewFileGate.check(
				toolName, params, { sid: this.sid }
			);
			if (_gateRefusal) {
				return { success: false, output: _gateRefusal };
			}
			// ????????? End Phase 38 gate ?????????
			result = await this.toolManager.executeTool(
				toolName,
				{ ...params, workspacePath: this.cwd },
				{
					sendSSE: (payload) => this.sse.send({ id: activityId, ...payload }),
					streamChunk: this.sse.chunk,
					workspacePath: this.cwd,
					agentId: this.agentId,
					agentName: this.agentName,
					nativeApply: this.nativeApply,
					pendingTerminalCommands: this.pendingCmds,
					sid: this.sid
				}
			);
		} catch (err) {
			log(`[TagParser] ❌ Tool execution failed (${toolName}): ${err.message}`);
			emitToolActivity({
				type: EVT.AGENT_ACTIVITY,
				agentId: this.agentId,
				agentName: this.agentName,
				label: `❌ Tool ${toolName} failed`,
				text: err.message || 'Execution failed',
				success: false
			});
			this.onCmdOutput({ command: `tool:${toolName}`, output: `Error: ${err.message}`, success: false });
			return;
		}

		const rawOutput = result?.output || result?.content || (() => {
			try {
				// Safe stringify that handles circular references
				const seen = new WeakSet();
				return JSON.stringify(result, (key, value) => {
					if (typeof value === 'object' && value !== null) {
						if (seen.has(value)) return '[Circular]';
						seen.add(value);
					}
					return value;
				});
			}
			catch { return `[Tool Result: ${typeof result}] ${String(result).slice(0, 500)}`; }
		})();
		let output = typeof rawOutput === 'string' && rawOutput.length > CMD_OUTPUT_MAX_CHARS
			? rawOutput.slice(0, CMD_OUTPUT_MAX_CHARS) + '\n...(truncated)'
			: (typeof rawOutput === 'string' ? rawOutput : String(rawOutput));

		// ─── Gate 4: Step Output Validation against Plan ───
		output = await verifyStepOutput(toolName, params, output, { sid: this.sid, workspacePath: this.cwd });

		const toolSuccess = result?.success !== false;

		if (toolSuccess) {
			// ── Phase 42: clear failure streak on success ──
			this._clearToolFailure(toolName);
		}

		if (!toolSuccess) {
			this._recordToolFailure(toolName, `execution failed: ${String(output || 'unknown').slice(0, 200)}`);
			if (this._shouldEscalateToUser(toolName)) {
				this.sse.send({ type: 'tool_error', toolName, message: String(output || 'Unknown error').slice(0, 300), attempts: this._toolFailureStreak.get(toolName) });
			}
			emitToolActivity({
				type: EVT.AGENT_ACTIVITY,
				agentId: this.agentId,
				agentName: this.agentName,
				label: `❌ Tool ${toolName} failed`,
				text: String(output || 'Unknown error').slice(0, 300),
				success: false
			});
		} else {
			if (['write_to_file', 'write_file', 'replace_file_content', 'edit_file', 'multi_edit', 'multi_replace_file_content'].includes(toolName)) {
				this.fileOpsEmitted++;
			}
			const _ext = (p) => (p || '').split('.').pop()?.toUpperCase() || '';
			const toolEventMap = {
				view_file: () => { /* Self-emits inside ReadFileTool.js */ },
				view_file_outline: () => { /* Self-emits inside ViewFileOutlineTool.js */ },
				web_search: () => { /* Self-emits inside WebSearchTool.js */ },
				search_web: () => { /* Self-emits inside WebSearchTool.js */ },
				read_url_content: () => { /* Self-emits inside ReadUrlTool.js */ },
				grep_search: () => { /* Self-emits inside GrepSearchTool.js */ },
				codebase_search: () => { /* Self-emits inside CodebaseSearchTool.js */ },
				find_by_name: () => { /* Self-emits inside FindByNameTool.js */ },
				write_file: () => emitToolActivity({ type: EVT.AGENT_CREATED, agentId: this.agentId, agentName: this.agentName, file: params.path || '', language: _ext(params.path), label: 'Created' }),
				write_to_file: () => emitToolActivity({ type: EVT.AGENT_CREATED, agentId: this.agentId, agentName: this.agentName, file: params.path || '', language: _ext(params.path), label: 'Created' }),
				edit_file: () => emitToolActivity({ type: EVT.AGENT_EDITED, agentId: this.agentId, agentName: this.agentName, file: params.path || '', language: _ext(params.path), label: 'Edited' }),
				replace_file_content: () => emitToolActivity({ type: EVT.AGENT_EDITED, agentId: this.agentId, agentName: this.agentName, file: params.path || '', language: _ext(params.path), label: 'Edited' }),
				multi_edit: () => { /* Self-emits inside MultiEditTool.js */ },
				multi_replace_file_content: () => { /* Self-emits inside MultiEditTool.js */ },
				delete_file: () => { /* Self-emits inside DeleteFileTool.js */ },
				rename_file: () => { /* Self-emits inside RenameMoveTool.js */ },
				copy_file: () => { /* Self-emits inside CopyFileTool.js */ },
				diff_files: () => { /* Self-emits inside FileDiffTool.js */ },
				plan_document: () => { /* Self-emits inside PlanDocumentTool.js */ },
				list_dir: () => emitToolActivity({
					type: EVT.AGENT_ANALYZED,
					agentId: this.agentId,
					agentName: this.agentName,
					file: params.path || '.',
					language: 'FOLDER',
					label: `Scanned folder`
				}),
			};

			(toolEventMap[toolName] || (() => { }))();
		}

		// Terminal commands get special inline cards
		if (['run_command', 'run_command_async'].includes(toolName)) {
			const cmdSuccess = result?.success !== false;
			const cmdText = params.command || '';
			this.sse.send({
				id: activityId,
				type: EVT.CMD_OUTPUT, command: cmdText,
				output: String(output).slice(0, 500),
				success: cmdSuccess, agentId: this.agentId, agentName: this.agentName
			});
			this.sse.chunk(
				`\n${EVT.TERMINAL_RUNNING}:${JSON.stringify({ command: cmdText, agentId: this.agentId, agentName: this.agentName })}\n`
			);
			this.sse.chunk(
				`\n${EVT.TERMINAL_RESULT}:${JSON.stringify({ command: cmdText, output: String(output).slice(0, 500), success: cmdSuccess, agentId: this.agentId, agentName: this.agentName })}\n`
			);
		}

		this.onCmdOutput({
			command: `tool:${toolName}`,
			output: typeof output === 'string' ? output : JSON.stringify(output),
			success: toolSuccess
		});
	}

	// ─────────────────────────────────────────────────────────────
	// PRIVATE: Browser agent handler
	// ─────────────────────────────────────────────────────────────
	async _handleBrowser(content) {
		const m = content.match(/<browser\s+url="([^"]+)"(?:\s+task="([^"]*)")?\s*>([^<]*)<\/browser>/);
		if (!m) { this._emitText(content); return; }

		const [fullMatch, url, task = m[3] || 'حلل هذه الصفحة'] = m;
		const remaining = content.replace(fullMatch, '').trim();

		this.sse.chunk(`\n🌐 **Analyzing page:** \`${url}\`...\n`);
		this.sse.send({
			type: EVT.AGENT_ACTIVITY, agentId: this.agentId,
			agentName: this.agentName, label: `🌐 Browser: ${url}`
		});

		// Run async — don't block the stream
		(async () => {
			try {
				const { getOrCreateAgent } = await import('../browser-agent/browser-agent.js');
				const agent = getOrCreateAgent(this.agentId);
				const report = await agent.executeTask(task, url, (step) => {
					this.sse.send({
						type: EVT.AGENT_ACTIVITY, agentId: this.agentId,
						agentName: this.agentName,
						label: `📍 Step ${step.step}: ${step.action?.type || '...'}`
					});
				});

				this.sse.send({ type: EVT.BROWSER_REPORT, report });
				this.sse.chunk(`\n${report.success ? '✅' : '❌'} **نتيجة المتصفح:** ${report.summary}\n`);

				if (report.consoleErrors?.length > 0) {
					this.sse.chunk(`\n🔴 **أخطاء Console (${report.consoleErrors.length}):**\n`);
					report.consoleErrors.slice(0, 5).forEach(e =>
						this.sse.chunk(`- \`${e.text.slice(0, 150)}\`\n`)
					);
				}
			} catch (e) {
				log(`[TagParser] 🌐 Browser agent error: ${e.message}`);
				this.sse.chunk(`\n⚠️ **خطأ في المتصفح:** ${e.message}\n`);
			}
		})();

		if (remaining) this._emitText(remaining);
	}

	// ─────────────────────────────────────────────────────────────
	// PRIVATE: Utility
	// ─────────────────────────────────────────────────────────────
	_splitOn(str, delimiter) {
		const idx = str.indexOf(delimiter);
		if (idx === -1) return [str, ''];
		return [str.slice(0, idx), str.slice(idx + delimiter.length)];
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

// ═══════════════════════════════════════════════════════════════════
// 🏗️ Build Intent Handler
// ═══════════════════════════════════════════════════════════════════
async function handleBuildIntent({
	message, sse, path, projectFiles, resumeBuildId, sid, loadDB, saveDB
}) {
	log('[Stream] 🏗️ BUILD INTENT — invoking orchestrator');

	const { orchestrator } = await import('../systems/multi-agent-orchestrator.js');
	const projectPath = path.join(process.cwd(), 'server', 'outputs', `project-${Date.now()}`);

	const result = await orchestrator.executeProject(
		message, sse.send, projectPath, projectFiles || [], resumeBuildId, sid
	);

	let files = result.files || [];

	// Scan output directory if files array is empty
	if (files.length === 0 && result.success) {
		try {
			const fsP = await import('fs/promises');
			const scanDir = async (dir, base = '') => {
				const entries = await fsP.readdir(dir, { withFileTypes: true });
				const found = [];
				for (const e of entries) {
					const full = path.join(dir, e.name);
					const rel = base ? `${base}/${e.name}` : e.name;
					if (e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules') {
						found.push(...await scanDir(full, rel));
					} else if (e.isFile()) {
						try {
							const content = await fsP.readFile(full, 'utf-8');
							found.push({ file: rel, content });
						} catch { /* skip binary */ }
					}
				}
				return found;
			};
			files = await scanDir(result.projectPath || projectPath);
		} catch (e) {
			log(`[Stream] ⚠️ Directory scan failed: ${e.message}`);
		}
	}

	if (result.success) {
		sse.send({ type: EVT.BUILD_COMPLETE, projectPath: result.projectPath || projectPath, files });
	} else {
		sse.chunk(`\n❌ **فشل البناء في:** ${result.phase || 'unknown'}\n   ${result.error}`, EVT.RESPONSE_CHUNK);
	}

	// Persist to DB
	const db = loadDB();
	const session = db.sessions[sid] ??= {
		id: sid, title: message.slice(0, 30) + '...',
		chat: { messages: [] }, createdAt: Date.now()
	};
	session.chat.messages.push(
		{ role: 'user', content: message, timestamp: Date.now() },
		{
			role: 'assistant', content: `تم بناء المشروع (${files.length} ملف)`,
			metadata: { type: 'build' }, timestamp: Date.now()
		}
	);
	session.updatedAt = Date.now();
	saveDB(db);

	sse.send({ type: EVT.STREAM_END });
}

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
				sse.send({ type: EVT.DONE });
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
			// (handleBuildIntent و multi-agent-orchestrator.js متروكين كأرشيف
			//  بدون استدعاء — مش بنحذفهم عشان نحافظ على المراجع.)

			// 1b. Plan-First - للمهام الكبيرة: وضح ما ستفعله قبل التنفيذ
			if (isComplexTask(message) && !src.skipPlanning) {
				log('[Stream] Complex task - Plan-First mode active');
				sse.send({ type: 'plan_mode', message: 'مهمة كبيرة - جاري التخطيط...' });
			}

			// ── 2. Resolve effective agent ────────────────────────
			let effectiveAgent = visionData ? 'layla' : agentKey;
			if (visionData) log('[Stream] 🎨 Vision task → Layla');

			if (effectiveAgent === 'genius' || effectiveAgent === agentKey) {
				const mapped = INTENT_AGENT_MAP[intentResult.intent];
				if (mapped && mapped !== effectiveAgent) {
					log(`[Stream] 🔀 Smart route: ${intentResult.intent} → ${mapped}`);
					effectiveAgent = mapped;
				}
			}

			// ── 3. Load conversation history ──────────────────────
			const db = loadDB();
			const history = (db.sessions[sid]?.chat?.messages || [])
				.slice(-HISTORY_WINDOW)
				.map(({ role, content }) => ({ role, content }));

			// ── 4. Build current user message ─────────────────────
			const currentUserMsg = {
				role: 'user',
				content: message,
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

			// ── 8. Agent loop (Gemini native tools OR XML TagParser ReAct) ──
			const messagesContext = [...history, currentUserMsg];
			let fullResponseAll = '';
			let fullThinkingAll = '';
			let streamFileOps = 0;

			const chatMode = mode || 'planning';
			// OPENAI_MODEL_ID is live — agent.model strings are stale copies from boot
			const resolvedModel = OPENAI_MODEL_ID || MODELS.FALLBACK || MODELS.CHAT;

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

				// Chat-only intent or no file operations → لا داعي للـ self-check أو verification
				if (streamFileOps === 0 || intentResult.intent === 'chat') {
					log('[ReAct] 💬 Chat intent or no file operations — skipping self-check/verify loop');
					sse.send({
						type: 'task_complete',
						agentId: effectiveAgent,
						agentName: AGENTS[effectiveAgent]?.name || effectiveAgent,
						status: 'success'
					});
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
			try {
				const dbSave = loadDB();
				const sess = dbSave.sessions[sid] ??= {
					id: sid, title: message.slice(0, 30) + '...',
					chat: { messages: [] }, createdAt: Date.now(), updatedAt: Date.now()
				};

				const uMsgId = `msg_${Date.now()}_u`;
				const aMsgId = `msg_${Date.now() + 1}_a`;
				sess.chat.messages.push(
					{
						id: uMsgId, role: 'user', content: message,
						image: imageData || undefined, timestamp: Date.now()
					},
					{
						id: aMsgId, role: 'assistant', content: fullResponseAll,
						thinking: fullThinkingAll.trim() || undefined, timestamp: Date.now() + 1
					}
				);
				sess.updatedAt = Date.now();
				saveDB(dbSave);
				log(`[Stream] ✅ db.sessions saved: ${sid}`);
			} catch (e) {
				console.error('[Stream] ❌ DB save failed:', e);
			}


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

					const count = await knowledgeIndex.generateMemories(sid, last, effectiveAgent, projectId);
					if (count > 0) log(`[Knowledge] 🧠 ${count} memories generated for ${effectiveAgent}`);
				} catch (e) {
					log(`[Knowledge] ⚠️ ${e.message}`);
				}
			}, 500);

			// ── 11. Background: smart session title ───────────────
			setTimeout(async () => {
				try {
					const session = chatHistory.getSession(sessionId);
					if (session?.messages.length <= 2) {
						const { MODELS } = await import('../config/models.config.js');
						const title = await chatWithModel(MODELS.FALLBACK, [
							{ role: 'system', content: 'لخص المحادثة التالية في عنوان قصير (5 كلمات). رد بالعنوان فقط.' },
							{ role: 'user', content: `المستخدم: ${message}\nالرد: ${fullResponseAll.slice(0, 500)}` }
						], { timeout: 60_000 });

						if (title?.trim()) {
							chatHistory.renameSession(sessionId, title.trim());
							push(sessionId, 'session_updated', { id: sessionId, title: title.trim() });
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
