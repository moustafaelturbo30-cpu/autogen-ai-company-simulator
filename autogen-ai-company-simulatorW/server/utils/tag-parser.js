// utils/tag-parser.js
// ═══════════════════════════════════════════════════════════════════
// 🏷️ Tag Parser State Machine
// Processes LLM output stream chunk by chunk, extracting:
//   <thinking>, <tool_call>, <browser>
// ═══════════════════════════════════════════════════════════════════

import { log } from './logging.js';
import { isCommandSafe, classifyCommand, LANG_MAP } from '../constants/safety.js';
import { tryJson } from './json-parser.js';
import { toolManager as defaultToolManager } from '../tools/index.js';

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

export class TagParser {
	constructor({ sse, agentId, agentName, workspacePath,
		toolManager, pendingTerminalCommands, sid, onCmdOutput }) {
		this.sse = sse;
		this.agentId = agentId;
		this.agentName = agentName;
		this.cwd = workspacePath || process.cwd();
		this.toolManager = toolManager || defaultToolManager;
		this.pendingCmds = pendingTerminalCommands;
		this.sid = sid;
		this.onCmdOutput = onCmdOutput || (() => {}); // (entry) => void

		// ── Parser State Machine ──────────────────────────────────
		this.state = 'TEXT'; // 'TEXT', 'TAG_OPENING', 'TOOL_BODY', 'TOOL_TAG_CLOSING', 'THINKING', 'THINKING_TAG_CLOSING', 'BROWSER_BODY', 'BROWSER_TAG_CLOSING'
		this.accumulatedTag = '';
		this.accumulatedClosing = '';
		
		this.toolName = '';
		this.toolBuf = '';
		
		this.browserUrl = '';
		this.browserTask = '';
		this.browserBuf = '';

		this.textEmitBuf = '';
		this.thinkingEmitBuf = '';

		this.isThinkingStarted = false;

		// Missed thinking tag headers to auto-start thinking
		this.missedHeaders = [
			/🎯 Prioritizing Specific Tools/i,
			/🔍 Inspecting Specific Files/i,
			/⚙️ Verifying Dispatch & Logic/i,
			/🚀 Streamlining Execution/i
		];
	}

	// ── Public: feed one chunk ─────────────────────────────────────
	async feed(rawChunk) {
		if (!rawChunk) return;

		for (let i = 0; i < rawChunk.length; i++) {
			const char = rawChunk[i];

			switch (this.state) {
				case 'TEXT':
					if (char === '<') {
						this._flushText();
						this.state = 'TAG_OPENING';
						this.accumulatedTag = '<';
					} else {
						this.textEmitBuf += char;
						this._checkMissedHeaders();
					}
					break;

				case 'TAG_OPENING':
					if (char === '>') {
						this.accumulatedTag += '>';
						await this._parseTag();
					} else if (char === '<') {
						// Previous '<' was just plain text, start a new tag
						this.textEmitBuf += this.accumulatedTag;
						this.accumulatedTag = '<';
					} else if (this.accumulatedTag.length > 256) {
						// Safety fallback: tag too long, treat as text
						this.textEmitBuf += this.accumulatedTag + char;
						this.state = 'TEXT';
						this.accumulatedTag = '';
					} else {
						this.accumulatedTag += char;
					}
					break;

				case 'THINKING':
					if (char === '<') {
						this._flushThinking();
						this.state = 'THINKING_TAG_CLOSING';
						this.accumulatedClosing = '<';
					} else {
						this.thinkingEmitBuf += char;
					}
					break;

				case 'THINKING_TAG_CLOSING':
					if (char === '>') {
						this.accumulatedClosing += '>';
						if (this._isThinkingEndTag(this.accumulatedClosing)) {
							this.isThinkingStarted = false;
							this.sse.send({ type: EVT.THINKING_END });
							this.state = 'TEXT';
						} else {
							// Not a closing thinking tag, treat as thinking content
							this.thinkingEmitBuf += this.accumulatedClosing;
							this.state = 'THINKING';
						}
						this.accumulatedClosing = '';
					} else if (char === '<') {
						this.thinkingEmitBuf += this.accumulatedClosing;
						this.accumulatedClosing = '<';
					} else if (this.accumulatedClosing.length > 50) {
						this.thinkingEmitBuf += this.accumulatedClosing + char;
						this.state = 'THINKING';
						this.accumulatedClosing = '';
					} else {
						this.accumulatedClosing += char;
					}
					break;

				case 'TOOL_BODY':
					if (char === '<') {
						this.state = 'TOOL_TAG_CLOSING';
						this.accumulatedClosing = '<';
					} else {
						this.toolBuf += char;
					}
					break;

				case 'TOOL_TAG_CLOSING':
					if (char === '>') {
						this.accumulatedClosing += '>';
						if (this.accumulatedClosing.trim().toLowerCase() === '</tool_call>') {
							this.state = 'TEXT';
							const name = this.toolName;
							const body = this.toolBuf;
							this.toolName = '';
							this.toolBuf = '';
							await this._dispatchTool(name, body.trim());
						} else {
							this.toolBuf += this.accumulatedClosing;
							this.state = 'TOOL_BODY';
						}
						this.accumulatedClosing = '';
					} else if (char === '<') {
						this.toolBuf += this.accumulatedClosing;
						this.accumulatedClosing = '<';
					} else if (this.accumulatedClosing.length > 50) {
						this.toolBuf += this.accumulatedClosing + char;
						this.state = 'TOOL_BODY';
						this.accumulatedClosing = '';
					} else {
						this.accumulatedClosing += char;
					}
					break;

				case 'BROWSER_BODY':
					if (char === '<') {
						this.state = 'BROWSER_TAG_CLOSING';
						this.accumulatedClosing = '<';
					} else {
						this.browserBuf += char;
					}
					break;

				case 'BROWSER_TAG_CLOSING':
					if (char === '>') {
						this.accumulatedClosing += '>';
						if (this.accumulatedClosing.trim().toLowerCase() === '</browser>') {
							this.state = 'TEXT';
							const url = this.browserUrl;
							const task = this.browserTask || this.browserBuf;
							this.browserUrl = '';
							this.browserTask = '';
							this.browserBuf = '';
							await this._dispatchBrowser(url, task.trim());
						} else {
							this.browserBuf += this.accumulatedClosing;
							this.state = 'BROWSER_BODY';
						}
						this.accumulatedClosing = '';
					} else if (char === '<') {
						this.browserBuf += this.accumulatedClosing;
						this.accumulatedClosing = '<';
					} else if (this.accumulatedClosing.length > 50) {
						this.browserBuf += this.accumulatedClosing + char;
						this.state = 'BROWSER_BODY';
						this.accumulatedClosing = '';
					} else {
						this.accumulatedClosing += char;
					}
					break;
			}
		}

		// Flush buffers at the end of chunk feed to keep stream UI responsive
		this._flushText();
		this._flushThinking();
	}

	// ── Flush any remaining buffers at stream end ──────────────────
	async flush() {
		this._flushText();
		this._flushThinking();

		if (this.state === 'TAG_OPENING' && this.accumulatedTag) {
			this._emitText(this.accumulatedTag);
			this.accumulatedTag = '';
			this.state = 'TEXT';
		}

		// Orphan tool buffer — attempt dispatch
		if ((this.state === 'TOOL_BODY' || this.state === 'TOOL_TAG_CLOSING') && this.toolName && this.toolBuf) {
			log(`[TagParser] ⚠️ Orphaned tool buffer for "${this.toolName}" (${this.toolBuf.length} chars) — attempting dispatch`);
			const name = this.toolName;
			const body = this.toolBuf;
			this.toolName = '';
			this.toolBuf = '';
			this.state = 'TEXT';
			await this._dispatchTool(name, body.trim());
		}

		// Orphan browser buffer
		if ((this.state === 'BROWSER_BODY' || this.state === 'BROWSER_TAG_CLOSING') && this.browserUrl) {
			log(`[TagParser] ⚠️ Orphaned browser buffer for "${this.browserUrl}" — attempting dispatch`);
			const url = this.browserUrl;
			const task = this.browserTask || this.browserBuf;
			this.browserUrl = '';
			this.browserTask = '';
			this.browserBuf = '';
			this.state = 'TEXT';
			await this._dispatchBrowser(url, task.trim());
		}

		if (this.isThinkingStarted) {
			this.isThinkingStarted = false;
			this.sse.send({ type: EVT.THINKING_END });
		}
	}

	// ── Private Helpers ──────────────────────────────────────────────
	
	_flushText() {
		if (this.textEmitBuf) {
			this._emitText(this.textEmitBuf);
			this.textEmitBuf = '';
		}
	}

	_flushThinking() {
		if (this.thinkingEmitBuf) {
			this.sse.chunk(this.thinkingEmitBuf, EVT.THINKING_CHUNK);
			this.thinkingEmitBuf = '';
		}
	}

	_emitText(text) {
		if (text === '') return;
		this.sse.chunk(text, EVT.RESPONSE_CHUNK);
	}

	_checkMissedHeaders() {
		for (const regex of this.missedHeaders) {
			const match = this.textEmitBuf.match(regex);
			if (match) {
				const index = match.index;
				const textBefore = this.textEmitBuf.slice(0, index);
				const headerText = match[0];

				if (textBefore) {
					this._emitText(textBefore);
				}

				this.state = 'THINKING';
				this.isThinkingStarted = true;
				this.sse.send({ type: EVT.THINKING_START, agentName: this.agentName || this.agentId });

				this.thinkingEmitBuf = headerText;
				this.textEmitBuf = '';
				break;
			}
		}
	}

	async _parseTag() {
		const tag = this.accumulatedTag.trim();
		this.accumulatedTag = '';

		// 1. Thinking Start
		if (/^<(?:thinking|thought|تفكير)\s*>$/i.test(tag)) {
			this.state = 'THINKING';
			this.isThinkingStarted = true;
			this.sse.send({ type: EVT.THINKING_START, agentName: this.agentName || this.agentId });
			return;
		}

		// 2. Tool Call Start
		const toolMatch = tag.match(/^<tool_call\s+name\s*=\s*["']([^"']+)["']\s*>$/i);
		if (toolMatch) {
			if (this.isThinkingStarted) {
				this.isThinkingStarted = false;
				this.sse.send({ type: EVT.THINKING_END });
			}
			this.toolName = toolMatch[1];
			this.toolBuf = '';
			this.state = 'TOOL_BODY';
			return;
		}

		// 3. Browser Start
		const browserMatch = tag.match(/^<browser\s+url=["']([^"']+)["'](?:\s+task=["']([^"']*)["'])?\s*>$/i);
		if (browserMatch) {
			if (this.isThinkingStarted) {
				this.isThinkingStarted = false;
				this.sse.send({ type: EVT.THINKING_END });
			}
			this.browserUrl = browserMatch[1];
			this.browserTask = browserMatch[2] || '';
			this.browserBuf = '';
			this.state = 'BROWSER_BODY';
			return;
		}

		// 4. Default: It's an unrecognized or standard HTML tag (e.g. <div>)
		// Treat it as normal text and output it.
		this._emitText(tag);
		this.state = 'TEXT';
	}

	_isThinkingEndTag(tag) {
		return /^<\/(?:thinking|thought|تفكير)\s*>$/i.test(tag.trim());
	}

	async _dispatchBrowser(url, task) {
		this.sse.chunk(`\n🌐 **جاري تحليل:** \`${url}\`...\n`);
		this.sse.send({
			type: EVT.AGENT_ACTIVITY, agentId: this.agentId,
			agentName: this.agentName, label: `🌐 Browser: ${url}`
		});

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

			// Feed browser result back to the LLM context so the agent
			// can summarize findings in the chat response
			const browserSummary = [
				`Browser Task Result:`,
				`URL: ${url}`,
				`Task: ${task}`,
				`Status: ${report.success ? 'SUCCESS' : 'FAILED'}`,
				`Summary: ${report.summary || 'N/A'}`,
				`Steps: ${report.stepsCount || 0}`,
				report.consoleErrors?.length > 0
					? `Console Errors (${report.consoleErrors.length}): ${report.consoleErrors.slice(0, 5).map(e => e.text?.slice(0, 100)).join(' | ')}`
					: 'Console Errors: 0',
			].join('\n');
			this.onCmdOutput({ command: 'browser', output: browserSummary, success: report.success });
		} catch (e) {
			log(`[TagParser] 🌐 Browser agent error: ${e.message}`);
			this.sse.chunk(`\n⚠️ **خطأ في المتصفح:** ${e.message}\n`);
			this.onCmdOutput({ command: 'browser', output: `Browser error: ${e.message}`, success: false });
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

		// ── Pre-execution validation ──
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

		log(`[TagParser] 🛠️ Executing tool: ${toolName}`);

		// Map toolName to user-friendly pending event
		const toolPendingMap = {
			view_file: { type: EVT.AGENT_ANALYZED, label: 'Reading file' },
			view_file_outline: { type: EVT.AGENT_ANALYZED, label: 'Analyzing file outline' },
			web_search: { type: EVT.AGENT_WEB_SEARCH, label: 'SEARCH WEB FOR' },
			search_web: { type: EVT.AGENT_WEB_SEARCH, label: 'SEARCH WEB FOR' },
			read_url_content: { type: EVT.AGENT_WEB_SEARCH, label: 'Reading URL' },
			grep_search: { type: EVT.AGENT_SEARCHED, label: 'SEARCHED' },
			codebase_search: { type: EVT.AGENT_SEARCHED, label: 'SEARCHED' },
			find_by_name: { type: EVT.AGENT_SEARCHED, label: 'SEARCHED' },
			list_dir: { type: EVT.AGENT_ANALYZED, label: 'Scanning directory' },
			write_file: { type: EVT.AGENT_CREATED, label: 'Creating file' },
			write_to_file: { type: EVT.AGENT_CREATED, label: 'Creating file' },
			edit_file: { type: EVT.AGENT_EDITED, label: 'Editing file' },
			replace_file_content: { type: EVT.AGENT_EDITED, label: 'Editing file' },
			multi_edit: { type: EVT.AGENT_EDITED, label: 'Applying edits' },
			multi_replace_file_content: { type: EVT.AGENT_EDITED, label: 'Applying edits' },
			delete_file: { type: 'agent_deleted', label: 'Deleting file' },
			rename_file: { type: 'agent_renamed', label: 'Renaming file' },
			copy_file: { type: 'agent_copied', label: 'Copying file' },
			diff_files: { type: EVT.AGENT_ANALYZED, label: 'Comparing files' },
			plan_document: { type: EVT.AGENT_ANALYZED, label: 'Planning document' },
			run_command: { type: EVT.CMD_OUTPUT, label: 'Running command' },
			run_command_async: { type: EVT.CMD_OUTPUT, label: 'Starting command' },
		};

		const pendingInfo = toolPendingMap[toolName] || { type: EVT.AGENT_ACTIVITY, label: `Executing ${toolName}` };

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
			result = await this.toolManager.executeTool(
				toolName,
				{ ...params, workspacePath: this.cwd },
				{
					sendSSE: (payload) => this.sse.send({ id: activityId, ...payload }),
					streamChunk: this.sse.chunk,
					workspacePath: this.cwd,
					agentId: this.agentId,
					agentName: this.agentName,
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
		const output = typeof rawOutput === 'string' && rawOutput.length > 8000
			? rawOutput.slice(0, 8000) + '\n...(truncated)'
			: (typeof rawOutput === 'string' ? rawOutput : String(rawOutput));

		const toolSuccess = result?.success !== false;

		if (!toolSuccess) {
			emitToolActivity({
				type: EVT.AGENT_ACTIVITY,
				agentId: this.agentId,
				agentName: this.agentName,
				label: `❌ Tool ${toolName} failed`,
				text: String(output || 'Unknown error').slice(0, 300),
				success: false
			});
		} else {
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
}
