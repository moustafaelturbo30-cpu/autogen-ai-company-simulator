import { log } from '../utils/logging.js';
import { AGENT_DEFINITIONS } from '../agents/AgentRegistry.js';
import { TagParser } from '../utils/tag-parser.js';
const AGENTS = AGENT_DEFINITIONS;

export function setupChatRoutes(app, { 
    chatWithModel, 
    pendingTerminalCommands, 
    activeStreams, 
    chatAgentStream, 
    loadDB, 
    saveDB 
}) {
// -----------------------------------------------------------------------------
// ✏️ /api/chat/inline-edit (For Ctrl+K Inline Actions)
// -----------------------------------------------------------------------------
app.post('/api/chat/inline-edit', async (req, res) => {
	try {
		const { selection, surroundingContext, instruction, filePath, language, startLine, endLine } = req.body;
		if (!selection || !instruction) return res.status(400).json({ success: false, error: 'Missing selection or instruction' });

		console.log(`[Inline Edit] ✏️ Ctrl+K inside ${filePath?.split('/').pop()} \nInstruction: ${instruction}`);

		const systemPrompt = `أنت مطور خبير. لقد طلب المستخدم تعديل الكود المحدد بناءً على طلبه.
المسار: ${filePath}
اللغة: ${language}
${surroundingContext ? `\n--- السياق المحيط بالكود ---\n${surroundingContext}\n--------------------\n` : ''}

الكود المحدد المطلوب تعديله:
\`\`\`${language}
${selection}
\`\`\`

طلب المستخدم: "${instruction}"

💡 **قواعد هامة جداً**:
1. قم بإرجاع الكود الجديد فقط الذي سيستبدل الكود المحدد.
2. لا تقم بإرجاع أي شيء آخر ولا تشرح الكود المسترجع.
3. قم بإرجاع الكود المعدل فقط دون وضع علامات Markdown (\`\`\`) حوله، إلا إذا كان ضرورياً لتركيب الكود.`;

		// Use a fast model for inline edits, or FALLBACK if needed
		const model = process.env.CHAT_MODEL || 'mistral-large-latest';
		const finalMessages = [{ role: 'system', content: systemPrompt }, { role: 'user', content: instruction }];

		// PHASE 57 FIX: `await import('./core/llm.js')` pointed to a non-existent
		// path (server/routes/core/llm.js) and crashed every Ctrl+K inline edit.
		// chatWithModel is already injected into setupChatRoutes — use it directly.
		const response = await chatWithModel(model, finalMessages, { temperature: 0.1 }); // Low temp for precision

		// Clean up markdown fences if the model returned them despite instructions.
		// PHASE 57 FIX: the old code split on the literal string "backslash n",
		// not real newlines — fenced responses were wiped to EMPTY code.
		let newCode = response;
		if (newCode.startsWith('```') && newCode.trimEnd().endsWith('```')) {
			newCode = newCode.replace(/^```[a-zA-Z0-9]*\r?\n?/, '').replace(/\r?\n?```\s*$/, '');
		}

		res.json({ success: true, code: newCode });
	} catch (error) {
		console.error('[Inline Edit] ❌ Error:', error);
		res.status(500).json({ success: false, error: error.message });
	}
});


// -----------------------------------------------------------------------------
// 🎙️ /api/chat/audio (For Microphone Integration - Audio to Text)
// -----------------------------------------------------------------------------
app.post('/api/chat/audio', async (req, res) => {
	try {
		const { audioBase64 } = req.body;
		if (!audioBase64) return res.status(400).json({ success: false, error: 'Missing audio blob/base64' });

		console.log(`[Audio Processor] 🎙️ Received audio (Length: ${audioBase64.length})`);
		
		// Use Summarizer service
		const { transcribeAudio } = await import('../services/Summarizer.js');
		const transcription = await transcribeAudio(audioBase64);
		
		console.log(`[Audio Processor] ✅ Transcribed: ${transcription}`);
		res.json({ success: true, text: transcription });
	} catch (error) {
		console.error('[Audio Processor] ❌ Error:', error);
		res.status(500).json({ success: false, error: error.message });
	}
});

// -----------------------------------------------------------------------------
// 🔄 /api/chat/resume-stream (For Inline Terminal Feedback - Windsurf Style)
// -----------------------------------------------------------------------------
const resumeStreamHandler = async (req, res) => {
	// Set headers for SSE
	res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
	res.setHeader('Cache-Control', 'no-cache, no-transform');
	res.setHeader('Connection', 'keep-alive');
	res.setHeader('X-Accel-Buffering', 'no');
	res.flushHeaders();

	const sendSSE = (data) => {
		try {
			res.write(`data: ${JSON.stringify(data)}\n\n`);
		} catch (e) {
			console.error('[Resume Stream] Error sending SSE:', e);
		}
	};

	const streamChunk = (content, type = 'response_chunk') => {
		if (!content) return;
		const chunks = content.match(/.{1,24}/g) || [content];
		for (const chunk of chunks) {
			sendSSE({ type, content: chunk });
		}
	};

	req.on('close', () => {
		console.log('[Resume Stream] Client disconnected.');
		res.end();
	});

	try {
		const { sessionId, cmdId, terminalResult, workspacePath, nativeApply } = req.body || req.query;
		const useNativeApply = nativeApply === true || nativeApply === 'true';

		if (!sessionId || !cmdId) {
			sendSSE({ type: 'error', message: 'Missing sessionId or cmdId for stream resume' });
			return res.end();
		}

		const commandData = pendingTerminalCommands.get(cmdId);
		if (!commandData) {
			sendSSE({ type: 'error', message: 'Command request not found or expired' });
			return res.end();
		}

		if (commandData.sessionId !== sessionId) {
			sendSSE({ type: 'error', message: 'Unauthorized session mismatch for command execution' });
			return res.end();
		}

		const executedCommand = commandData.command;
		pendingTerminalCommands.delete(cmdId);

		const db = loadDB();
		const session = db.sessions[sessionId];
		if (!session) {
			sendSSE({ type: 'error', message: 'Session not found for stream resume' });
			return res.end();
		}

		log(`\n[Resume Stream] 🔄 Resuming session: ${sessionId} for command: ${executedCommand}`);

		// Build history context (ignoring the active assistant generation, just get the context up to the tool call)
		const contextLimit = 15;
		const historyToUse = session.chat.messages.slice(-contextLimit);

		// Convert to OpenAI format
		const messagesContext = historyToUse.map(m => {
			let content = m.content || '';
			if (m.image) {
				return {
					role: m.role,
					content: [
						{ type: "text", text: content },
						{ type: "image_url", image_url: { url: m.image } }
					]
				};
			}
			return { role: m.role, content };
		});

		// We must somehow append the tool result AND ask the model to continue its previous turn.
		// Since we don't have true "tool calls" in the history, we will append a system observation
		// simulating the terminal output, and then let the model continue its assistant turn.

		const formattedResult = `[System Notice: The command \`${executedCommand}\` was executed.]\nResult:\n\`\`\`\n${terminalResult || 'No output'}\n\`\`\``;

		messagesContext.push({
			role: 'system',
			content: formattedResult
		});

		// Force system instructions to continue answering inline.
		messagesContext.push({
			role: 'system',
			content: 'You requested a terminal command. It has now been executed and the output is provided above. PLEASE CONTINUE YOUR PREVIOUS RESPONSE NATURALLY, reacting to the output if necessary. Do not start with "Okay" or "Here is the result", just continue the flow of your explanation.'
		});

		// ✅ FIX: memorySettings was undefined here. Default to genius agent.
		const activeAgentKey = 'genius';
		const effectiveAgent = AGENTS[activeAgentKey] ? activeAgentKey : 'fallback';

		res.write(`data: ${JSON.stringify({ type: 'resume_start', agentName: AGENTS[effectiveAgent].name })}\n\n`);

		const parser = new TagParser({
			sse: { send: sendSSE, chunk: streamChunk },
			agentId: effectiveAgent,
			agentName: AGENTS[effectiveAgent]?.name || effectiveAgent,
			workspacePath: workspacePath || process.cwd(),
			nativeApply: useNativeApply,
			toolManager: app.locals.toolManager,
			pendingTerminalCommands,
			sid: sessionId
		});

		const streamResult = await chatAgentStream(
			effectiveAgent,
			messagesContext,
			{
				sessionId: sessionId,
				intent: 'chat',
				projectFiles: [],
				deepSearch: false,
				onEvent: sendSSE
			},
			async (chunk) => {
				await parser.feed(chunk);
			}
		);

		await parser.flush();
		const fullResponse = streamResult.text || '';

		// Save the new response appending to the history. Because it's a resume and not a new message,
		// we technically should append to the last assistant message.
		try {
			const dbForSave = loadDB();
			if (dbForSave.sessions[sessionId]) {
				const chatMsgs = dbForSave.sessions[sessionId].chat.messages;
				const lastMsg = chatMsgs[chatMsgs.length - 1];

				// Append context + response to the last assistant message
				if (lastMsg && lastMsg.role === 'assistant') {
					lastMsg.content += `\n\n${formattedResult}\n\n${fullResponse}`;
				} else {
					// Fallback if not assistant for some reason
					chatMsgs.push({
						id: `msg_${Date.now()}_assistant_resume`,
						role: 'assistant',
						content: `\n\n${formattedResult}\n\n${fullResponse}`,
						timestamp: Date.now()
					});
				}
				dbForSave.sessions[sessionId].updatedAt = Date.now();
				saveDB(dbForSave);
				log(`[Resume Stream] ✅ Saved resumed messages to session: ${sessionId}`);
			}
		} catch (saveError) {
			console.error('[Resume Stream] ❌ Failed to save resumed messages:', saveError);
		}

		sendSSE({ type: 'done' });
		log(`[Resume Stream] ✅ Stream resume complete.`);

	} catch (error) {
		console.error('[Resume Stream] ❌ Error:', error.message);
		sendSSE({ type: 'error', message: error.message });
	}

	res.end();
};

app.post('/api/chat/resume-stream', resumeStreamHandler);

// -----------------------------------------------------------------------------
// ✅ PHASE 57: /api/terminal/approve — approval endpoint for TerminalCard
// The webview's TerminalCard calls this when the user clicks Run/Reject.
// Without it, cards stayed in 'running' forever (the old ChatService module
// was missing from the repo entirely).
// -----------------------------------------------------------------------------
app.post('/api/terminal/approve', async (req, res) => {
	try {
		const { cmdId, approved } = req.body || {};
		if (!cmdId) return res.status(400).json({ success: false, error: 'Missing cmdId' });

		const commandData = pendingTerminalCommands.get(cmdId);
		if (!commandData) {
			return res.status(404).json({ success: false, error: 'Command request not found or expired' });
		}

		if (!approved) {
			pendingTerminalCommands.delete(cmdId);
			if (typeof commandData.reject === 'function') {
				try { commandData.reject(new Error('Rejected by user')); } catch { /* already settled */ }
			} else if (typeof commandData.resolve === 'function') {
				try { commandData.resolve({ approved: false }); } catch { /* already settled */ }
			}
			log(`[Terminal Approve] ❌ User rejected command: ${commandData.command}`);
			return res.json({ success: true, output: 'Command rejected by user.' });
		}

		// Approved — if the agent loop is awaiting a promise, resolve it; the
		// command output flows back through the normal SSE stream (cmd_output).
		if (typeof commandData.resolve === 'function') {
			try { commandData.resolve({ approved: true }); } catch { /* already settled */ }
			pendingTerminalCommands.delete(cmdId);
			log(`[Terminal Approve] ✅ User approved command: ${commandData.command}`);
			return res.json({ success: true, output: 'Command approved — execution continues in the agent stream.' });
		}

		// Legacy entries without a resolver: execute directly via the sandbox.
		const { sandboxExec } = await import('../core/sandbox-executor.js');
		const execResult = await sandboxExec({
			command: commandData.command,
			cwd: commandData.cwd || commandData.workdir || process.cwd(),
			timeout: 3 * 60 * 1000
		});
		pendingTerminalCommands.delete(cmdId);
		const output = execResult?.output || execResult?.stdout || '';
		const ok = execResult?.success !== false && (execResult?.exitCode === undefined || execResult.exitCode === 0);
		log(`[Terminal Approve] ⚙️ Executed legacy pending command directly (ok=${ok}): ${commandData.command}`);
		return res.json({ success: ok, output, error: ok ? undefined : (output || 'Command failed') });
	} catch (error) {
		console.error('[Terminal Approve] ❌ Error:', error);
		return res.status(500).json({ success: false, error: error.message });
	}
});
}
