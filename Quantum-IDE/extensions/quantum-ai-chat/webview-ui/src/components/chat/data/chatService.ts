/**
 * 🚀 خدمة المحادثات مع Real-Time Streaming
 */

export interface Channel {
	id: string;
	name: string;
	type: 'public' | 'private' | 'dm';
	description?: string;
	members?: string[];
	messagesCount?: number;
	updatedAt?: number;
}

export interface Message {
	id: string;
	channelId?: string;
	recipientId?: string;
	senderId: string;
	content: string;
	timestamp: string;
	isStreaming?: boolean;
	role?: string;
	thinking?: string;
	image?: string | null; // 🖼️ Base64 Image
	metadata?: any; // 🆕 Additional metadata (progress cards, thinking, etc)
}

const API_BASE = (window as any).__backendUrl || 'http://localhost:5000';

export function getBase(): string {
	return API_BASE;
}

export const ChatService = {

	async getChannels(): Promise<Channel[]> {
		try {
			const res = await fetch(`${API_BASE}/api/history/sessions`);
			const data = await res.json();
			if (data.success && data.sessions) {
				return data.sessions.map((s: any) => ({
					id: s.id,
					name: s.title || 'New Chat',
					type: 'public' as const,
					description: s.preview || 'No messages',
					messagesCount: s.messagesCount,
					updatedAt: s.updatedAt
				}));
			}
			return [];
		} catch (e) {
			console.error('[ChatService] فشل جلب الجلسات:', e);
			return [];
		}
	},

	async createSession(title?: string): Promise<string | null> {
		try {
			const res = await fetch(`${API_BASE}/api/history/session`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ title: title || 'New Chat' })
			});
			const data = await res.json();
			return data.success ? data.session.id : null;
		} catch (e) {
			console.error('[ChatService] فشل إنشاء الجلسة:', e);
			return null;
		}
	},

	async deleteSession(id: string): Promise<boolean> {
		try {
			const res = await fetch(`${API_BASE}/api/history/session/${id}`, {
				method: 'DELETE'
			});
			const data = await res.json();
			return data.success;
		} catch (e) {
			console.error('[ChatService] فشل حذف الجلسة:', e);
			return false;
		}
	},

	async getMessages(channelId: string): Promise<Message[]> {
		try {
			const res = await fetch(`${API_BASE}/api/history/messages/${channelId}`);
			const data = await res.json();
			if (data.success && data.messages) {
				return data.messages.map((m: any) => ({
					id: m.id,
					channelId,
					senderId: m.role === 'user' ? 'user' : 'assistant',
					content: m.content || '',
					timestamp: new Date(m.timestamp || Date.now()).toISOString(),
					role: m.role,
					thinking: m.thinking || m.metadata?.thinking || '',
					metadata: m.metadata || {}
				}));
			}
			return [];
		} catch (e) {
			console.error('[ChatService] فشل جلب الرسائل:', e);
			return [];
		}
	},

	async checkResume(buildId: string): Promise<{
		canResume: boolean;
		buildId?: string;
		stage?: string;
		status?: string;
		projectPath?: string | null;
		completedPhases?: string[];
		timestamp?: number;
		updatedAt?: string | null;
		error?: string | null;
	}> {
		try {
			const res = await fetch(`${API_BASE}/api/project/check-resume/${buildId}`);
			return await res.json();
		} catch (e) {
			console.error('[ChatService] Check resume failed:', e);
			return { canResume: false };
		}
	},

	async saveMessage(sessionId: string, role: string, content: string, thinking?: string, progressCards?: any[]): Promise<boolean> {
		try {
			const body: any = { sessionId, role, content };
			if (thinking || (progressCards && progressCards.length > 0)) {
				body.metadata = { thinking, progressCards };
			}
			const res = await fetch(`${API_BASE}/api/history/message`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(body)
			});
			const data = await res.json();
			return data.success;
		} catch (e) {
			console.error('[ChatService] فشل حفظ الرسالة:', e);
			return false;
		}
	},

	async resumeTerminalStream(
		sessionId: string,
		cmdId: string,
		terminalResult: string,
		onResponseChunk: (chunk: string) => void,
		onStreamEnd: () => void,
		onError: (err: any) => void
	): Promise<void> {
		const url = `${API_BASE}/api/chat/resume-stream`;
		
		try {
			const response = await fetch(url, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ sessionId, cmdId, terminalResult })
			});

			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			if (!response.body) throw new Error('No response body');

			const reader = response.body.getReader();
			const decoder = new TextDecoder('utf-8');
			let buffer = '';

			while (true) {
				const { done, value } = await reader.read();
				if (done) break;

				buffer += decoder.decode(value, { stream: true });
				const lines = buffer.split('\n');
				buffer = lines.pop() || '';

				for (const line of lines) {
					const trimmed = line.trim();
					if (!trimmed.startsWith('data:')) continue;
					
					const jsonStr = trimmed.substring(5).trim();
					if (!jsonStr) continue;

					try {
						const data = JSON.parse(jsonStr);
						if (data.type === 'response_chunk') {
							onResponseChunk(data.content);
						} else if (data.type === 'error') {
							onError(data.message);
						} else if (data.type === 'done') {
							onStreamEnd();
						}
					} catch (e) {
						// ignore parse error for chunk
					}
				}
			}
			
			// Process any remaining data
			if (buffer && buffer.startsWith('data:')) {
				try {
					const data = JSON.parse(buffer.substring(5).trim());
					if (data.type === 'response_chunk') onResponseChunk(data.content);
				} catch(e) {}
			}
			
			onStreamEnd();
		} catch (err) {
			onError(err);
		}
	},

	// ═══════════════════════════════════════════════════════════════════
	// 🖥️ Terminal Approval
	// ═══════════════════════════════════════════════════════════════════
	async approveTerminal(cmdId: string, approved: boolean): Promise<{ success: boolean, output?: string, error?: string }> {
		try {
			const response = await fetch(`${API_BASE}/api/terminal/approve`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ cmdId, approved })
			});
			return await response.json();
		} catch (error) {
			console.error('❌ [ChatService] approveTerminal error:', error);
			throw error;
		}
	},

	// ═══════════════════════════════════════════════════════════════════
	// ⏪ Revert Session to Message
	// ═══════════════════════════════════════════════════════════════════
	async revertToMessage(sessionId: string, messageId: string): Promise<{ success: boolean, messages?: Message[], error?: string }> {
		try {
			const response = await fetch(`${API_BASE}/api/history/session/${sessionId}/revert/${messageId}`, {
				method: 'DELETE'
			});
			return await response.json();
		} catch (error) {
			console.error('❌ [ChatService] revertToMessage error:', error);
			return { success: false, error: (error as Error).message };
		}
	},

	/**
	 * 🚀 الدالة الرئيسية - Streaming حقيقي
	 */
	async sendMessageWithThinking(
		msg: Message,
		agentId: string,
		onThinkingStart: (agentName: string) => void,
		onThinkingChunk: (content: string) => void,
		onThinkingEnd: () => void,
		onResponseChunk: (content: string) => void,
		onDone: () => void,
		onError: (error: string) => void,
		onBuildComplete: (projectPath: string, files: any[]) => void,
		onThinkingType?: (type: string) => void,
		onAgentEvent?: (event: { type: string; agentId?: string; agentName?: string; content?: string; step?: string; status?: string; duration?: number;[key: string]: any }) => void,
		abortSignal?: AbortSignal, // 🛑 NEW: For Interrupt functionality
		resumeBuildId?: string, // ♻️ NEW: For Resume functionality
		options?: { deepSearch?: boolean; mode?: 'planning' | 'fast' }, // 🔍 Deep Search + ⚡ Mode
		getGroupProgressCards?: () => any[] // 🎴 Pass progress cards to save to DB
	): Promise<void> {

		// حفظ رسالة المستخدم
		if (msg.channelId) {
			this.saveMessage(msg.channelId, 'user', msg.content);
		}

		// 🚀 SWITCH TO POST FOR IMAGES (Large Payloads)
		const url = `${API_BASE}/api/chat/stream`;

		// 🧠 Smart File Attachment: Only send files when the message ACTUALLY needs code context
		// Just like a real AI assistant — don't read files for "اهلا" or simple chat
		const allProjectFiles = (window as any).__projectFiles || [];
		let projectFiles: any[] = [];

		if (allProjectFiles.length > 0) {
			const msgLower = msg.content.toLowerCase();
			const needsFileContext =
				msg.image ||  // Image analysis may need code context
				msgLower.length > 80 ||  // Long messages likely about code
				/(@file|@workspace|@selection)/.test(msg.content) ||  // Explicit references
				/(code|bug|fix|error|edit|modify|create|build|refactor|analyze|explain|review|debug|implement|function|class|component|variable|import|شرح|عدل|صلح|اصلح|انشئ|ابني|حلل|اشرح|غير|امسح|ضيف|خطأ|مشكل|كود|ملف|دالة|كلاس|متغير|محرر|editor|tabs|فاتح|فاتحه|مفتوح)/.test(msgLower);

			if (needsFileContext) {
				projectFiles = allProjectFiles;
				console.log(`🧠 [ChatService] Attaching ${projectFiles.length} files (message needs code context)`);
			} else {
				console.log(`💬 [ChatService] Skipping file attachment (simple chat message)`);
			}
		}

		const bodyContent = {
			message: msg.content,
			agentName: agentId || 'genius',
			sessionId: msg.channelId || 'default-session',
			imageData: msg.image || undefined,
			projectFiles: projectFiles.length > 0 ? projectFiles : undefined,
			resumeBuildId: resumeBuildId,
			deepSearch: options?.deepSearch || false,
			mode: options?.mode || 'planning', // ⚡🧠 Planning/Fast mode
			workspacePath: (window as any).__workspacePath || undefined,
			// 🗜️ Layer 0: Pass ambient context for compression pipeline
			ambientContext: (msg as any).ambientContext || undefined,
			nativeApply: true // 🚀 Force backend to skip FS writes and let VS Code handle it natively
		};

		console.log('🚀 [ChatService] Connecting:', url);
		console.log('🚀 [ChatService] workspacePath being sent:', bodyContent.workspacePath || 'UNDEFINED!');

		let fullThinking = '';
		let fullResponse = '';
		let doneCalled = false; // 🔒 Guard against double onDone()

		try {
			const response = await fetch(url, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(bodyContent),
				signal: abortSignal
			});

			if (!response.ok) {
				throw new Error(`HTTP ${response.status}`);
			}

			if (!response.body) {
				throw new Error('No response body');
			}

			const reader = response.body.getReader();
			const decoder = new TextDecoder('utf-8');
			let buffer = '';

			while (true) {
				const { done, value } = await reader.read();

				if (done) {
					console.log('🏁 [ChatService] Stream finished');
					break;
				}

				const text = decoder.decode(value, { stream: true });
				buffer += text;

				const lines = buffer.split('\n');
				buffer = lines.pop() || '';

				for (const line of lines) {
					const trimmed = line.trim();

					if (!trimmed || !trimmed.startsWith('data:')) {
						continue;
					}

					const jsonStr = trimmed.substring(5).trim();

					if (!jsonStr) {
						continue;
					}

					try {
						const data = JSON.parse(jsonStr);
						console.log('📨 [ChatService] Event:', data.type);

						switch (data.type) {
							case 'response_chunk':
								if (data.content) {
									fullResponse += data.content;
									onResponseChunk(data.content);
								}
								break;

							case 'done':
							case 'stream_end':
								console.log('🏁 [ChatService] Stream End');
								if (msg.channelId && fullResponse) {
									const progressCards = getGroupProgressCards ? getGroupProgressCards() : undefined;
									await this.saveMessage(msg.channelId, 'assistant', fullResponse, fullThinking, progressCards);
								}
								if (!doneCalled) { doneCalled = true; onDone(); }
								return;

							case 'error':
								console.error('❌ [ChatService] Stream Error:', data.message);
								onError(data.message || 'Error');
								return;

							case 'build_complete':
								console.log('📦 Build complete:', data.projectPath);
								if (onAgentEvent) onAgentEvent(data);
								if (onBuildComplete) {
									onBuildComplete(data.projectPath, data.files || []);
								}
								break;

							case 'code_block':
								if (data.content) {
									fullResponse += data.content;
									onResponseChunk(data.content);
								}
								break;

							case 'code_ready':
								console.log(`🖥️ Code ready: ${data.files?.length || 0} files`);
								if (data.files && data.files.length > 0 && (data.files[0].path || data.files[0].file)) {
									window.dispatchEvent(new CustomEvent('editor-code-ready', {
										detail: { files: data.files }
									}));
								}
								break;

							case 'agent_start':
							case 'agent_done':
							case 'progress_step':
							case 'file_created':
							case 'build_start':
							case 'build_checkpoint':
							case 'build_resumed':
							case 'build_failed':
							case 'build_error':
							case 'plan_approval_required':
								if (onAgentEvent) onAgentEvent(data);
								break;

							case 'thinking_start':
								console.log('🧠 Thinking started:', data.agentName);
								if (onThinkingStart) onThinkingStart(data.agentName || 'Agent');
								if (onAgentEvent) onAgentEvent(data);
								if (data.thinkingType && onThinkingType) onThinkingType(data.thinkingType);
								break;

							case 'thinking_chunk':
								if (data.content) {
									fullThinking += data.content;
									if (onThinkingChunk) onThinkingChunk(data.content);
									if (onAgentEvent) onAgentEvent(data);
								}
								break;

							case 'thinking_end':
								console.log('💡 Thinking ended');
								if (onThinkingEnd) onThinkingEnd();
								if (onAgentEvent) onAgentEvent(data);
								break;

							case 'plan_ready':
								console.log(`📋 Master Plan ready`);
								window.dispatchEvent(new CustomEvent('editor-plan-ready', {
									detail: { content: data.content || '' }
								}));
								if (onAgentEvent) onAgentEvent(data);
								break;

							case 'file_stream_start':
							case 'file_stream_content':
							case 'file_stream_complete':
								if (onAgentEvent) onAgentEvent(data);
								break;

							case 'plan_document':
								if (data.content && data.docType) {
									// Plan viewer payload — trigger the UI plan viewer
									console.log(`📋 Plan document ready: ${data.docType} — ${data.title}`);
									window.dispatchEvent(new CustomEvent('editor-plan-document', {
										detail: { docType: data.docType, title: data.title, content: data.content || '' }
									}));
								} else if (data.label || data.success !== undefined) {
									// Activity card payload — inject into activity stream
									const actStr = `\n\n__ACTIVITY__:${JSON.stringify(data)}\n\n`;
									fullResponse += actStr;
									onResponseChunk(actStr);
									if (onAgentEvent) onAgentEvent(data);
								}
								break;

							case 'agent_analyzed':
							case 'agent_searched':
							case 'agent_edited':
							case 'agent_created':
							case 'agent_deleted':
							case 'agent_renamed':
							case 'agent_copied':
							case 'agent_diagnostics':
							case 'agent_activity':
							case 'agent_web_search':
							case 'cmd_output':
								// 🪄 Inject __ACTIVITY__ tag natively into the message array so UI renders the Card!
								if (['agent_edited', 'agent_created', 'agent_deleted', 'agent_renamed', 'agent_copied', 'agent_searched', 'agent_analyzed', 'agent_web_search', 'cmd_output', 'agent_activity', 'agent_diagnostics'].includes(data.type)) {
									const actStr = `\n\n__ACTIVITY__:${JSON.stringify(data)}\n\n`;
									fullResponse += actStr;
									onResponseChunk(actStr);
								}
								
								if (onAgentEvent) onAgentEvent(data);
								if (data.type === 'agent_diagnostics') {
									window.dispatchEvent(new CustomEvent('editor-diagnostics', {
										detail: { diagnostics: data.diagnostics || [] }
									}));
								}
								break;

							case 'browser_report':
								console.log(`🌐 Browser report received: ${data.report?.summary}`);
								window.dispatchEvent(new CustomEvent('browser-report', {
									detail: data.report
								}));
								if (onAgentEvent) onAgentEvent(data);
								break;

							case 'terminal_request':
								console.log(`🖥️ Terminal request: ${data.command} (${data.cmdId})`);
								// 🪄 Inject __TERMINAL_REQUEST__ tag so MessageItem regex routes to TerminalCard!
								const termStr = `\n\n__TERMINAL_REQUEST__:${JSON.stringify(data)}\n`;
								fullResponse += termStr;
								onResponseChunk(termStr);
								if (onAgentEvent) onAgentEvent(data);
								break;
						}
					} catch (parseErr) {
						// تجاهل أخطاء JSON
					}
				}
			}
			if (!doneCalled) { doneCalled = true; onDone(); }
		} catch (err: any) {
			console.error('❌ [ChatService] Error:', err);
			if (err.name === 'AbortError') {
				console.log('🛑 [ChatService] Stream aborted by user');
				if (msg.channelId && fullResponse) {
					// Save the partial message so it doesn't get wiped by the next loadMessages
					await this.saveMessage(msg.channelId, 'assistant', fullResponse, fullThinking);
				}
				// Call onDone so the frontend drops streaming status gracefully
				if (!doneCalled) { doneCalled = true; onDone(); }
				return;
			}
			onError(err.message || 'Connection failed');
		}
	},

	/**
	 * 🔄 Resume stream after terminal command execution
	 * Continues the agent's response inline in the same message bubble
	 */
	async resumeStream(
		sessionId: string,
		cmdId: string,
		terminalResult: string,
		onResponseChunk: (content: string) => void,
		onDone: () => void,
		onError: (error: string) => void,
		onAgentEvent?: (event: any) => void,
		abortSignal?: AbortSignal
	): Promise<void> {
		const url = `${API_BASE}/api/chat/resume-stream`;
		let doneCalled = false; // 🔒 Guard against double onDone()

		try {
			const response = await fetch(url, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ sessionId, cmdId, terminalResult }),
				signal: abortSignal
			});

			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			if (!response.body) throw new Error('No response body');

			const reader = response.body.getReader();
			const decoder = new TextDecoder('utf-8');
			let buffer = '';

			while (true) {
				const { done, value } = await reader.read();
				if (done) break;

				buffer += decoder.decode(value, { stream: true });
				const lines = buffer.split('\n');
				buffer = lines.pop() || '';

				for (const line of lines) {
					const trimmed = line.trim();
					if (!trimmed || !trimmed.startsWith('data:')) continue;
					const jsonStr = trimmed.substring(5).trim();
					if (!jsonStr) continue;

					try {
						const data = JSON.parse(jsonStr);

						switch (data.type) {
							case 'response_chunk':
								if (data.content) onResponseChunk(data.content);
								break;
							case 'done':
							case 'stream_end':
								if (!doneCalled) { doneCalled = true; onDone(); }
								return;
							case 'error':
								onError(data.message || 'Error');
								return;
							case 'agent_edited':
							case 'agent_created':
							case 'agent_deleted':
							case 'agent_renamed':
							case 'agent_copied':
							case 'agent_searched':
							case 'agent_analyzed':
							case 'agent_web_search':
							case 'agent_activity':
							case 'agent_diagnostics':
							case 'cmd_output':
								// 🪄 Inject __ACTIVITY__ tag natively into the message array so UI renders the Card!
								if (['agent_edited', 'agent_created', 'agent_deleted', 'agent_renamed', 'agent_copied', 'agent_searched', 'agent_analyzed', 'agent_web_search', 'cmd_output', 'agent_activity', 'agent_diagnostics'].includes(data.type)) {
									const actStr = `\n\n__ACTIVITY__:${JSON.stringify(data)}\n\n`;
									onResponseChunk(actStr);
								}
								if (onAgentEvent) onAgentEvent(data);
								break;
							case 'terminal_request':
							default:
								if (onAgentEvent) onAgentEvent(data);
								break;
						}
					} catch (e) { /* skip parse errors */ }
				}
			}
			if (!doneCalled) { doneCalled = true; onDone(); }
		} catch (err: any) {
			console.error('[ChatService] Resume stream error:', err);
			if (err.name === 'AbortError') {
				console.log('🛑 [ChatService] Resume stream aborted by user');
				if (!doneCalled) { doneCalled = true; onDone(); }
				return;
			}
			onError(err.message || 'Failed to resume response');
		}
	},

	async getModels(): Promise<{ active: string; available: string[]; modelNames?: Record<string, string> }> {
		try {
			const res = await fetch(`${API_BASE}/api/models`);
			const data = await res.json();
			return {
				active: data.active || 'gemini-2.5-flash',
				available: data.available || ['gemini-2.5-flash'],
				modelNames: data.modelNames || undefined
			};
		} catch (e) {
			console.error('Failed to get models', e);
			return { active: 'gemini-2.5-flash', available: ['gemini-2.5-flash'] };
		}
	},

	async switchModel(model: string): Promise<{ ok: boolean; active?: string }> {
		try {
			const res = await fetch(`${API_BASE}/api/models/switch`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ model })
			});
			const data = await res.json();
			return { ok: !!data.ok, active: data.active || data.activeModel };
		} catch (e) {
			console.error('Failed to switch model', e);
			return { ok: false };
		}
	}
};
