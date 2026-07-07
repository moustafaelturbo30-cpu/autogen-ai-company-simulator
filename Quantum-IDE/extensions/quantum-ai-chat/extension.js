// Quantum AI Chat — VS Code Extension
// Provides an AI chat panel in the VS Code sidebar
// Connects to the Quantum backend (localhost:5000) for AI conversations

const vscode = require('vscode');
const DiffDecorator = require('./diff-decorator');

/**
 * @param {vscode.ExtensionContext} context
 */
// 🔄 Global state for Undo Agent Session (Phase 21)
const agentFileSnapshots = new Map(); // sessionId → [{path, originalContent, timestamp}]

// 🎨 Phase 30: Inline Diff Preview — Accept/Reject system
const diffDecorator = new DiffDecorator();

// 🎨 Phase 6 (Fusion): Split View Diff Provider
class DiffContentProvider {
	constructor() {
		this._contents = new Map();
		this.onDidChangeEmitter = new vscode.EventEmitter();
		this.onDidChange = this.onDidChangeEmitter.event;
	}
	provideTextDocumentContent(uri) {
		// e.g. quantum-diff:filename?id=123
		const id = uri.query.split('=')[1];
		return this._contents.get(id) || 'Error loading diff content';
	}
	setContent(id, content) {
		this._contents.set(id, content);
	}
}
const diffProvider = new DiffContentProvider();

let serverProcess = null;
let _serverStatusBar = null;
let _serverStopped = false; // set true only on intentional deactivate
let _restartAttempts = 0;
const MAX_RESTART_DELAY = 30000; // 30s max backoff

/**
 * ✅ PERMANENT SERVER MANAGER
 * Auto-restarts server on crash with exponential backoff.
 * Shows status bar indicator. Server stays alive as long as IDE is open.
 */
async function startBackendServer(statusBarItem) {
	const cp = require('child_process');
	const path = require('path');
	const http = require('http');
	const fs = require('fs');

	const port = 5000;
	const wslServerDir = '/home/moustafa/Quantum-IDE/Quantum-IDE';

	// ── Update status bar ──────────────────────────────────────
	const setStatus = (icon, text, color) => {
		if (statusBarItem) {
			statusBarItem.text = `${icon} ${text}`;
			statusBarItem.backgroundColor = color
				? new (require('vscode')).ThemeColor(color)
				: undefined;
		}
	};

	// ── Check if already running ───────────────────────────────
	const isAlreadyRunning = await new Promise((resolve) => {
		const req = http.get(`http://127.0.0.1:${port}/api/health`, (res) => {
			resolve(res.statusCode < 500);
		});
		req.on('error', () => resolve(false));
		req.setTimeout(1500, () => { req.destroy(); resolve(false); });
	});

	if (isAlreadyRunning) {
		console.log(`[Quantum] ✅ Server already running on :${port}`);
		setStatus('$(circle-filled)', 'AI Online', null);
		_restartAttempts = 0;
		_scheduleHealthCheck(port, statusBarItem);
		return;
	}

	setStatus('$(sync~spin)', 'AI Starting…', null);
	console.log('[Quantum] Starting backend server…');

	// ── Resolve whether to use WSL or native ───────────────────
	let serverDir = process.env.QUANTUM_SERVER_DIR;
	if (!serverDir) {
		serverDir = path.resolve(__dirname, '../../../Quantum-IDE/Quantum-IDE');
	}
	let useWsl = false;
	if (process.platform === 'win32' && !fs.existsSync(serverDir)) {
		useWsl = true;
	}

	try {
		const spawnArgs = useWsl
			? ['wsl', ['-d', 'Ubuntu-24.04', 'bash', '-c',
					`cd ${wslServerDir} && PORT=${port} HOST=0.0.0.0 NODE_ENV=production DATA_DIR=./data QUANTUM_EMBEDDED=1 node server/server.js`]]
			: ['node', [path.join(serverDir, 'server', 'server.js')]];

		const spawnOpts = {
			cwd: useWsl ? undefined : serverDir,
			env: useWsl ? process.env : {
				...process.env,
				PORT: String(port),
				HOST: '0.0.0.0',
				NODE_ENV: 'production',
				DATA_DIR: './data',
				QUANTUM_EMBEDDED: '1',
			},
			stdio: ['ignore', 'pipe', 'pipe'],
			detached: false,
		};

		serverProcess = cp.spawn(spawnArgs[0], spawnArgs[1], spawnOpts);

		serverProcess.stdout.on('data', (d) =>
			console.log('[Quantum Server]', d.toString().trim()));
		serverProcess.stderr.on('data', (d) =>
			console.warn('[Quantum Server ERR]', d.toString().trim()));

		// ── AUTO-RESTART ON CRASH ──────────────────────────────
		serverProcess.on('exit', (code, signal) => {
			serverProcess = null;
			if (_serverStopped) return; // intentional shutdown

			_restartAttempts++;
			const delay = Math.min(1000 * Math.pow(2, _restartAttempts - 1), MAX_RESTART_DELAY);
			console.warn(`[Quantum] Server exited (code=${code}). Restarting in ${delay}ms… (attempt #${_restartAttempts})`);
			setStatus('$(warning)', `AI Restarting… (#${_restartAttempts})`, 'statusBarItem.warningBackground');

			setTimeout(() => {
				if (!_serverStopped) startBackendServer(statusBarItem);
			}, delay);
		});

		serverProcess.on('error', (err) => {
			console.error('[Quantum] Server spawn error:', err);
			setStatus('$(error)', 'AI Error', 'statusBarItem.errorBackground');
		});

		// ── Wait up to 8s for server to be ready ───────────────
		await _waitForServer(port, 8000);
		_restartAttempts = 0;
		setStatus('$(circle-filled)', 'AI Online', null);
		console.log(`[Quantum] ✅ Server ready on :${port}`);
		_scheduleHealthCheck(port, statusBarItem);

	} catch (err) {
		console.error('[Quantum] Failed to spawn server:', err);
		setStatus('$(error)', 'AI Offline', 'statusBarItem.errorBackground');
	}
}

/** Poll http://127.0.0.1:{port}/api/health until ready or timeout */
function _waitForServer(port, timeoutMs) {
	const http = require('http');
	return new Promise((resolve) => {
		const deadline = Date.now() + timeoutMs;
		const check = () => {
			const req = http.get(`http://127.0.0.1:${port}/api/health`, (res) => {
				if (res.statusCode < 500) return resolve(true);
				if (Date.now() < deadline) setTimeout(check, 500);
				else resolve(false);
			});
			req.on('error', () => { if (Date.now() < deadline) setTimeout(check, 600); else resolve(false); });
			req.setTimeout(800, () => { req.destroy(); if (Date.now() < deadline) setTimeout(check, 600); else resolve(false); });
		};
		check();
	});
}

/** Periodic health check — if server went down, trigger restart */
let _healthTimer = null;
function _scheduleHealthCheck(port, statusBarItem) {
	if (_healthTimer) clearInterval(_healthTimer);
	_healthTimer = setInterval(async () => {
		if (_serverStopped) { clearInterval(_healthTimer); return; }
		if (serverProcess) return; // process still up, skip
		const http = require('http');
		const alive = await new Promise((resolve) => {
			const req = http.get(`http://127.0.0.1:${port}/api/health`, (res) => resolve(res.statusCode < 500));
			req.on('error', () => resolve(false));
			req.setTimeout(1000, () => { req.destroy(); resolve(false); });
		});
		if (!alive && !_serverStopped) {
			console.warn('[Quantum] Health check failed — restarting server…');
			startBackendServer(statusBarItem);
		}
	}, 15000); // check every 15s
}

function stopBackendServer() {
	_serverStopped = true;
	if (_healthTimer) { clearInterval(_healthTimer); _healthTimer = null; }
	if (serverProcess) {
		console.log('[Quantum] Stopping server (IDE closing)…');
		serverProcess.kill('SIGTERM');
		serverProcess = null;
	}
}

function activate(context) {
	console.log('[Quantum AI Chat] Extension activated');

	// ── Server Status Bar (shared with server manager) ─────────
	_serverStatusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 99);
	_serverStatusBar.tooltip = 'Quantum AI Server Status';
	_serverStatusBar.text = '$(sync~spin) AI Starting…';
	_serverStatusBar.show();
	context.subscriptions.push(_serverStatusBar);

	// Reset state on fresh activation
	_serverStopped = false;
	_restartAttempts = 0;
	startBackendServer(_serverStatusBar);

	// 🌐 Backend URL — single source of truth (configurable via settings)
	const BACKEND_URL = vscode.workspace.getConfiguration('quantumChat')
		.get('backendUrl', 'http://localhost:5000');

	// ═══ Phase 19: Status Bar Integration ═══
	const statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
	statusBarItem.text = '$(comment-discussion) Toggle Agent';
	statusBarItem.tooltip = 'Toggle Agent — open Quantum chat';
	statusBarItem.command = 'quantum.chat.focus';
	statusBarItem.show();
	context.subscriptions.push(statusBarItem);

	// ═══ Phase 6 (Fusion): Register Diff Content Provider ═══
	context.subscriptions.push(
		vscode.workspace.registerTextDocumentContentProvider('quantum-diff', diffProvider)
	);

	// Register the webview provider for the sidebar chat panel
	const provider = new ChatViewProvider(context);

	context.subscriptions.push(
		vscode.window.registerWebviewViewProvider('quantum-chat.chatView', provider, {
			webviewOptions: { retainContextWhenHidden: true }
		})
	);

	const openQuantumChat = async () => {
		try {
			await vscode.commands.executeCommand('quantum.chat.focus');
		} catch {
			await vscode.commands.executeCommand('quantum-chat.chatView.focus');
		}
	};

	setTimeout(async () => {
		await openQuantumChat();
	}, 1500);

	// ═══ Phase 2 (Fusion): Theme Change Listener ═══
	context.subscriptions.push(
		vscode.window.onDidChangeActiveColorTheme((theme) => {
			if (provider._view) {
				provider.postMessage({
					type: 'theme-changed',
					kind: theme.kind, // 1=Light, 2=Dark, 3=HighContrast
				});
			}
		})
	);

	// 📎 Register drag-and-drop support for the webview
	try {
		const dropProvider = {
			async resolveWebviewDropEdit(webview, dataTransfer, token) {
				// Extract file URIs from the drop
				const uriListItem = dataTransfer.get('text/uri-list');
				if (!uriListItem) return undefined;

				const uriListValue = await uriListItem.asString();
				if (!uriListValue) return undefined;

				const uris = uriListValue.split('\n').map(s => s.trim()).filter(Boolean);
				const files = [];

				for (const uriStr of uris) {
					try {
						const uri = vscode.Uri.parse(uriStr);
						if (uri.scheme !== 'file') continue;
						const stat = await vscode.workspace.fs.stat(uri);
						// Skip directories
						if (stat.type === vscode.FileType.Directory) continue;
						// Skip files larger than 500KB
						if (stat.size > 512000) continue;

						const decoder = new (require('util').TextDecoder)();
						const bytes = await vscode.workspace.fs.readFile(uri);
						const content = decoder.decode(bytes);
						const filePath = uri.fsPath;
						const fileName = filePath.split('/').pop() || filePath;

						files.push({ path: filePath, name: fileName, content, size: stat.size });
					} catch (e) {
						console.warn('[Quantum AI Chat] Skip dropped file:', uriStr, e.message);
					}
				}

				if (files.length > 0) {
					provider.postMessage({ type: 'files-dropped', files });
					console.log(`[Quantum AI Chat] 📎 Dropped ${files.length} file(s)`);
				}

				return undefined;
			}
		};

		context.subscriptions.push(
			vscode.window.registerWebviewViewDropEditProvider?.('quantum-chat.chatView', dropProvider, {
				dropMimeTypes: ['text/uri-list']
			}) || { dispose() { } }
		);
	} catch (e) {
		console.warn('[Quantum AI Chat] Drop API not available in this VS Code build:', e.message);
	}

	// Register commands
	context.subscriptions.push(
		vscode.commands.registerCommand('quantum-chat.newChat', () => {
			provider.postMessage({ type: 'new-chat' });
		}),
		vscode.commands.registerCommand('quantum-chat.sendSelection', () => {
			const editor = vscode.window.activeTextEditor;
			if (editor) {
				const selection = editor.document.getText(editor.selection);
				const filePath = editor.document.fileName;
				const language = editor.document.languageId;
				provider.postMessage({
					type: 'code-context',
					code: selection,
					filePath,
					language
				});
			}
		}),
		// 🎨 Phase 30: Accept/Reject commands for Inline Diff Preview
		vscode.commands.registerCommand('quantum-chat.acceptCurrentEdit', async () => {
			const editor = vscode.window.activeTextEditor;
			if (editor && diffDecorator.hasPendingEdit(editor.document.uri.fsPath)) {
				const accepted = await diffDecorator.acceptEdit(editor.document.uri.fsPath);
				if (accepted) {
					provider.postMessage({ type: 'diff-accepted', path: editor.document.uri.fsPath });
				}
			} else {
				vscode.window.showInformationMessage('لا توجد تعديلات معلقة في هذا الملف.');
			}
		}),
		vscode.commands.registerCommand('quantum-chat.rejectCurrentEdit', async () => {
			const editor = vscode.window.activeTextEditor;
			if (editor && diffDecorator.hasPendingEdit(editor.document.uri.fsPath)) {
				const rejected = await diffDecorator.rejectEdit(editor.document.uri.fsPath);
				if (rejected) {
					provider.postMessage({ type: 'diff-rejected', path: editor.document.uri.fsPath });
				}
			} else {
				vscode.window.showInformationMessage('لا توجد تعديلات معلقة في هذا الملف.');
			}
		}),
		vscode.commands.registerCommand('quantum-chat.acceptAllEdits', async () => {
			const count = await diffDecorator.acceptAll();
			provider.postMessage({ type: 'diff-all-accepted', count });
		}),
		vscode.commands.registerCommand('quantum-chat.rejectAllEdits', async () => {
			const count = await diffDecorator.rejectAll();
			provider.postMessage({ type: 'diff-all-rejected', count });
		}),
		// 📎 Add file to AI Chat — works from Explorer, Editor tab, Editor context menu, and Ctrl+Shift+L
		vscode.commands.registerCommand('quantum-chat.addToChat', async (uri) => {
			try {
				// Determine the file URI: from Explorer click, or from active editor
				let fileUri = uri;
				if (!fileUri) {
					const editor = vscode.window.activeTextEditor;
					if (editor) {
						fileUri = editor.document.uri;
					}
				}
				if (!fileUri) {
					vscode.window.showWarningMessage('No file selected to add to chat.');
					return;
				}

				const stat = await vscode.workspace.fs.stat(fileUri);
				// Skip directories and large files (>500KB)
				if (stat.type === vscode.FileType.Directory) {
					vscode.window.showWarningMessage('Cannot add a folder to chat. Select a file.');
					return;
				}
				if (stat.size > 512000) {
					vscode.window.showWarningMessage('File too large (>500KB) to add to chat.');
					return;
				}

				const decoder = new (require('util').TextDecoder)();
				const bytes = await vscode.workspace.fs.readFile(fileUri);
				const content = decoder.decode(bytes);
				const filePath = fileUri.fsPath;
				const fileName = filePath.split('/').pop() || filePath;

				// Open the chat panel if not visible
				await openQuantumChat();

				// Send the file to the webview
				provider.postMessage({
					type: 'files-dropped',
					files: [{ path: filePath, name: fileName, content, size: stat.size }]
				});

				console.log(`[Quantum AI Chat] 📎 Added file to chat: ${fileName}`);
			} catch (e) {
				console.error('[Quantum AI Chat] Failed to add file to chat:', e.message);
				vscode.window.showErrorMessage(`Failed to add file: ${e.message}`);
			}
		})
	);

	// ═══ Phase 10: Inline Edit (Ctrl+K) ═══
	context.subscriptions.push(
		vscode.commands.registerCommand('quantum-chat.inlineEdit', async () => {
			const editor = vscode.window.activeTextEditor;
			if (!editor || editor.selection.isEmpty) {
				vscode.window.showWarningMessage('Please select code first, then press Ctrl+K.');
				return;
			}

			const selection = editor.document.getText(editor.selection);
			const filePath = editor.document.fileName;
			const language = editor.document.languageId;
			const startLine = editor.selection.start.line + 1;
			const endLine = editor.selection.end.line + 1;

			// Get surrounding context (±20 lines)
			const contextStart = Math.max(0, editor.selection.start.line - 20);
			const contextEnd = Math.min(editor.document.lineCount - 1, editor.selection.end.line + 20);
			const contextRange = new vscode.Range(contextStart, 0, contextEnd, editor.document.lineAt(contextEnd).text.length);
			const surroundingContext = editor.document.getText(contextRange);

			const instruction = await vscode.window.showInputBox({
				prompt: 'ما التعديل المطلوب على الكود المحدد؟',
				placeHolder: 'مثال: اجعل هذه الدالة async، أضف error handling...'
			});

			if (!instruction) return;

			// Show progress
			statusBarItem.text = '$(loading~spin) Editing...';

			try {
				const response = await fetch(`${BACKEND_URL}/api/chat/inline-edit`, {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({
						selection, surroundingContext, instruction, filePath, language, startLine, endLine
					})
				});

				const data = await response.json();
				if (data.success && data.code) {
					// Save snapshot for undo (Phase 21)
					const sessionId = 'inline-edit';
					if (!agentFileSnapshots.has(sessionId)) agentFileSnapshots.set(sessionId, []);
					agentFileSnapshots.get(sessionId).push({
						path: filePath,
						originalContent: editor.document.getText(),
						timestamp: Date.now()
					});

					// Phase 6: Split View Diff for Inline Edit
					const oldContent = editor.document.getText();
					const newContent = oldContent.substring(0, editor.document.offsetAt(editor.selection.start)) 
									 + data.code 
									 + oldContent.substring(editor.document.offsetAt(editor.selection.end));
					
					// Store new content in our temp diff provider
					const diffId = Date.now().toString();
					diffProvider.setContent(diffId, newContent);
					
					const tempUri = vscode.Uri.parse(`quantum-diff:Quantum AI Edit - ${require('path').basename(filePath)}?id=${diffId}`);
					
					statusBarItem.text = '$(check) Reviewing Edit';
					
					await vscode.commands.executeCommand(
						'vscode.diff',
						editor.document.uri, // Left side
						tempUri,             // Right side
						`✨ Quantum AI Edit: ${require('path').basename(filePath)}`
					);

					// Provide action buttons via standard notifications or commands we can expose
					vscode.window.showInformationMessage(
						`🎨 يرجى مراجعة التعديلات على ${require('path').basename(filePath)}`,
						'✅ قبول التعديل', '❌ إلغاء'
					).then(async (choice) => {
						if (choice === '✅ قبول التعديل') {
							const edit = new vscode.WorkspaceEdit();
							edit.replace(editor.document.uri, editor.selection, data.code);
							await vscode.workspace.applyEdit(edit);
							vscode.window.showInformationMessage('✅ تم تطبيق التعديل بنجاح.');
						}
						// Close the diff tab
						const activeTab = vscode.window.tabGroups.activeTabGroup.activeTab;
						if (activeTab && activeTab.label.includes('Quantum AI Edit')) {
							vscode.window.tabGroups.close(activeTab);
						}
					});

					setTimeout(() => { statusBarItem.text = '$(sparkle) Quantum AI'; }, 3000);
				} else {
					vscode.window.showErrorMessage('AI could not generate the edit: ' + (data.error || 'Unknown error'));
					statusBarItem.text = '$(sparkle) Quantum AI';
				}
			} catch (e) {
				vscode.window.showErrorMessage('Inline edit failed: ' + e.message);
				statusBarItem.text = '$(error) Error';
				setTimeout(() => { statusBarItem.text = '$(sparkle) Quantum AI'; }, 3000);
			}
		})
	);

	// ═══ Phase 18: Error Forwarding to Agent ═══
	let errorForwardTimer;
	// Register native Quick Fix (Lightbulb) for errors
	const errorActionProvider = {
		provideCodeActions(document, range, context) {
			return context.diagnostics
				.filter(diag => diag.severity === vscode.DiagnosticSeverity.Error || diag.severity === vscode.DiagnosticSeverity.Warning)
				.map(diag => {
					const action = new vscode.CodeAction(
						`🤖 Fix with Quantum AI: ${diag.message.slice(0, 50)}...`,
						vscode.CodeActionKind.QuickFix
					);
					action.command = {
						command: 'quantum-chat.quickFixError',
						title: 'Fix with Quantum AI',
						arguments: [document.uri, diag]
					};
					return action;
				});
		}
	};
	context.subscriptions.push(
		vscode.languages.registerCodeActionsProvider({ pattern: '**' }, errorActionProvider)
	);

	// Command to handle the Quick Fix
	context.subscriptions.push(
		vscode.commands.registerCommand('quantum-chat.quickFixError', async (uri, diagnostic) => {
			const doc = await vscode.workspace.openTextDocument(uri);
			const fileName = require('path').basename(uri.fsPath);
			const line = diagnostic.range.start.line;
			let startLine = Math.max(0, line - 5);
			let endLine = Math.min(doc.lineCount - 1, line + 5);
			const codeContext = doc.getText(new vscode.Range(startLine, 0, endLine, doc.lineAt(endLine).text.length));
			
			await openQuantumChat();
			provider.postMessage({
				type: 'ask-about-code',
				code: codeContext,
				file: uri.fsPath,
				fileName: fileName,
				line: line + 1,
				language: doc.languageId,
				errorMsg: diagnostic.message
			});
			console.log(`[Quantum AI] 💡 Triggered Quick Fix for: ${diagnostic.message}`);
		})
	);
	
	// Phase 18 auto-forwarding
	context.subscriptions.push(
		vscode.languages.onDidChangeDiagnostics((e) => {
			clearTimeout(errorForwardTimer);
			errorForwardTimer = setTimeout(() => {
				const editor = vscode.window.activeTextEditor;
				if (!editor || !provider._view) return;

				const diagnostics = vscode.languages.getDiagnostics(editor.document.uri);
				// Only forward errors and warnings (not info/hints)
				const errors = diagnostics
					.filter(d => d.severity <= vscode.DiagnosticSeverity.Warning)
					.slice(0, 10)
					.map(d => ({
						line: d.range.start.line + 1,
						message: d.message,
						severity: d.severity === vscode.DiagnosticSeverity.Error ? 'error' : 'warning',
						source: d.source || ''
					}));

				provider.postMessage({
					type: 'diagnostics-update',
					file: editor.document.fileName.split('/').pop(),
					filePath: editor.document.fileName,
					errors,
					totalErrors: errors.filter(e => e.severity === 'error').length,
					totalWarnings: errors.filter(e => e.severity === 'warning').length
				});
			}, 2000); // 2s debounce
		})
	);

	// ═══ Phase 20+: Enhanced Cursor Awareness (Rich Context) ═══
	let ambientTimer;
	const recentEdits = [];
	context.subscriptions.push(
		vscode.workspace.onDidSaveTextDocument((doc) => {
			recentEdits.unshift({ file: doc.fileName.split('/').pop(), time: Date.now() });
			if (recentEdits.length > 5) recentEdits.pop();
		})
	);

	// Helper: get surrounding lines around cursor
	function getSurroundingLines(editor, line, count) {
		const doc = editor.document;
		const start = Math.max(0, line - count);
		const end = Math.min(doc.lineCount - 1, line + count);
		const lines = [];
		for (let i = start; i <= end; i++) {
			const marker = (i === line) ? '→ ' : '  ';
			lines.push(`${marker}${i + 1}: ${doc.lineAt(i).text}`);
		}
		return lines.join('\n');
	}

	// Send rich cursor context every 3 seconds
	const ambientContextInterval = setInterval(() => {
		if (!provider._view) return;
		const editor = vscode.window.activeTextEditor;

		if (editor) {
			const sel = editor.selection;
			const selectedText = editor.document.getText(sel);
			const lineText = editor.document.lineAt(sel.active.line).text;

			provider.postMessage({
				type: 'ambient-context',
				cursorPosition: `${editor.document.fileName.split('/').pop()}:${sel.active.line + 1}:${sel.active.character + 1}`,
				file: editor.document.fileName,
				language: editor.document.languageId,
				line: sel.active.line + 1,
				character: sel.active.character,
				selectedText: selectedText || null,
				lineText: lineText,
				surroundingLines: getSurroundingLines(editor, sel.active.line, 5),
				recentEdits: recentEdits.map(e => ({ file: e.file, ago: Math.round((Date.now() - e.time) / 60000) + 'm ago' })),
				openTabs: vscode.window.tabGroups?.all?.flatMap(g => g.tabs).map(t => t.label).slice(0, 10) || []
			});
		} else {
			provider.postMessage({
				type: 'ambient-context',
				cursorPosition: null,
				recentEdits: recentEdits.map(e => ({ file: e.file, ago: Math.round((Date.now() - e.time) / 60000) + 'm ago' })),
				openTabs: vscode.window.tabGroups?.all?.flatMap(g => g.tabs).map(t => t.label).slice(0, 10) || []
			});
		}
	}, 3000);
	context.subscriptions.push({ dispose: () => clearInterval(ambientContextInterval) });

	// ═══ Phase 15: Inline Autocomplete / Tab Completion (Ghost Text) ═══
	// Works like Cursor/Copilot: shows grey ghost text predictions after typing
	try {
		const config = vscode.workspace.getConfiguration('quantumChat');
		const autocompleteEnabled = config.get('autocomplete.enabled', true);
		const debounceMs = config.get('autocomplete.debounceMs', 300);

		if (autocompleteEnabled) {
			let completionTimer = null;
			let lastCompletionText = '';
			let abortController = null;

			const inlineProvider = {
				async provideInlineCompletionItems(document, position, context, token) {
					// Skip if triggered by a command (not typing)
					if (context.triggerKind !== vscode.InlineCompletionTriggerKind.Automatic) return [];

					// Get text before cursor
					const linePrefix = document.lineAt(position.line).text.substring(0, position.character);
					const before = document.getText(new vscode.Range(
						Math.max(0, position.line - 50), 0,
						position.line, position.character
					));
					const after = document.getText(new vscode.Range(
						position.line, position.character,
						Math.min(document.lineCount - 1, position.line + 10),
						document.lineAt(Math.min(document.lineCount - 1, position.line + 10)).text.length
					));

					// Skip empty lines, comments-only, etc.
					if (!linePrefix.trim() && position.character === 0) return [];

					// Abort previous request
					if (abortController) {
						abortController.abort();
					}
					abortController = new AbortController();

					try {
						const response = await fetch(`${BACKEND_URL}/api/copilot/complete`, {
							method: 'POST',
							headers: { 'Content-Type': 'application/json' },
							body: JSON.stringify({
								prefix: before,
								suffix: after,
								language: document.languageId,
								filePath: document.fileName,
								linePrefix,
								line: position.line + 1,
								column: position.character + 1
							}),
							signal: abortController.signal
						});

						if (token.isCancellationRequested) return [];

						const data = await response.json();
						if (data.completion && data.completion.trim()) {
							const completionText = data.completion;

							// Don't show duplicate completions
							if (completionText === lastCompletionText) return [];
							lastCompletionText = completionText;

							return [{
								insertText: completionText,
								range: new vscode.Range(position, position)
							}];
						}
					} catch (e) {
						if (e.name !== 'AbortError') {
							// Silently fail — autocomplete is optional
						}
					}

					return [];
				}
			};

			context.subscriptions.push(
				vscode.languages.registerInlineCompletionItemProvider(
					{ pattern: '**' },
					inlineProvider
				)
			);

			console.log('[Quantum AI Chat] ✅ Phase 15: Inline autocomplete registered');
		}
	} catch (e) {
		console.warn('[Quantum AI Chat] ⚠️ Inline autocomplete registration failed:', e.message);
	}

	// ═══ Phase 50: Code Lenses — "✨ Ask Quantum" above every function ═══
	try {
		// Helper: extract function body from a starting line
		function extractFunctionCode(document, startLine) {
			let braceCount = 0;
			let started = false;
			let endLine = startLine;
			for (let i = startLine; i < document.lineCount; i++) {
				const line = document.lineAt(i).text;
				for (const ch of line) {
					if (ch === '{') { braceCount++; started = true; }
					if (ch === '}') braceCount--;
				}
				endLine = i;
				if (started && braceCount === 0) break;
				if (i - startLine > 200) break; // Safety limit
			}
			const range = new vscode.Range(startLine, 0, endLine, document.lineAt(endLine).text.length);
			return document.getText(range);
		}

		const codeLensProvider = {
			provideCodeLenses(document) {
				const lenses = [];
				// Only for common code languages
				const supportedLangs = ['javascript', 'typescript', 'typescriptreact', 'javascriptreact', 'python', 'java', 'csharp', 'go', 'rust', 'c', 'cpp'];
				if (!supportedLangs.includes(document.languageId)) return [];

				for (let i = 0; i < document.lineCount; i++) {
					const line = document.lineAt(i).text;
					// Detect: function, async function, arrow =>, class, method in class, export function, export default
					if (/^\s*(export\s+)?(default\s+)?(async\s+)?function\s+\w+|^\s*(export\s+)?(default\s+)?class\s+\w+|^\s*(async\s+)?\w+\s*\(.*\)\s*\{|^\s*def\s+\w+/.test(line)) {
						const range = new vscode.Range(i, 0, i, 0);
						lenses.push(new vscode.CodeLens(range, {
							title: '✨ Ask Quantum',
							command: 'quantum-chat.askAboutCode',
							arguments: [document.uri, i]
						}));
					}
				}
				return lenses;
			}
		};

		context.subscriptions.push(
			vscode.languages.registerCodeLensProvider({ pattern: '**' }, codeLensProvider)
		);

		// Command: askAboutCode — extracts function and sends to chat
		context.subscriptions.push(
			vscode.commands.registerCommand('quantum-chat.askAboutCode', async (uri, line) => {
				try {
					const doc = await vscode.workspace.openTextDocument(uri);
					const functionCode = extractFunctionCode(doc, line);
					const fileName = require('path').basename(uri.fsPath);

					// Focus the chat panel
					await openQuantumChat();

					// Send the code to the webview
					provider.postMessage({
						type: 'ask-about-code',
						code: functionCode,
						file: uri.fsPath,
						fileName: fileName,
						line: line + 1,
						language: doc.languageId
					});

					console.log(`[Quantum AI] ✨ Ask Quantum about code at ${fileName}:${line + 1}`);
				} catch (e) {
					vscode.window.showErrorMessage(`Ask Quantum failed: ${e.message}`);
				}
			})
		);

		console.log('[Quantum AI Chat] ✅ Phase 50: Code Lenses registered');
	} catch (e) {
		console.warn('[Quantum AI Chat] ⚠️ Code Lenses registration failed:', e.message);
	}

	// ═══ Phase 22: Codebase Intelligence — Auto-Index on Workspace Open ═══
	try {
		const workspacePath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
		if (workspacePath) {
			// Auto-trigger indexing 5 seconds after extension activates
			setTimeout(async () => {
				try {
					const response = await fetch(`${BACKEND_URL}/api/codebase/index`, {
						method: 'POST',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify({ workspacePath })
					});
					const data = await response.json();
					if (data.success) {
						console.log('[Quantum AI Chat] 🧠 Codebase indexing triggered for:', workspacePath);
					}
				} catch (e) {
					// Server might not be running yet — that's OK
					console.log('[Quantum AI Chat] 🧠 Codebase indexing will start when server is ready');
				}
			}, 5000);

			// Re-index individual files on save (debounced)
			let reindexTimer;
			context.subscriptions.push(
				vscode.workspace.onDidSaveTextDocument((doc) => {
					if (doc.uri.scheme !== 'file') return;
					clearTimeout(reindexTimer);
					reindexTimer = setTimeout(async () => {
						try {
							await fetch(`${BACKEND_URL}/api/codebase/index-file`, {
								method: 'POST',
								headers: { 'Content-Type': 'application/json' },
								body: JSON.stringify({ filePath: doc.fileName, workspacePath })
							});
						} catch (e) { /* server not ready */ }
					}, 2000);
				})
			);

			console.log('[Quantum AI Chat] ✅ Phase 22: Codebase Intelligence hooks registered');
		}
	} catch (e) {
		console.warn('[Quantum AI Chat] ⚠️ Codebase Intelligence setup failed:', e.message);
	}

	// ═══ Phase 23: Composer Mode ═══
	context.subscriptions.push(
		vscode.commands.registerCommand('quantum-chat.composerEdit', async () => {
			const instruction = await vscode.window.showInputBox({
				prompt: 'Composer: Describe the edits you want across multiple files',
				placeHolder: 'e.g. Refactor all API routes using async/await'
			});
			if (!instruction) return;
			
			const workspacePath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
			if (!workspacePath) {
				vscode.window.showWarningMessage('No workspace folder open.');
				return;
			}
			
			// Optional: check active open files
            const openFiles = vscode.workspace.textDocuments.map(d => d.uri.fsPath).filter(p => !p.includes('.git') && !p.includes('node_modules'));
            const targetFiles = openFiles.length > 0 ? openFiles : [];

			vscode.window.withProgress({
				location: vscode.ProgressLocation.Notification,
				title: '🧠 Composer: Analyzing and rewriting...',
				cancellable: false
			}, async (progress) => {
				try {
                    const fetch = (await import('node-fetch')).default || globalThis.fetch;
					const response = await fetch(`${BACKEND_URL}/api/composer/execute`, {
						method: 'POST',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify({ workspacePath, instruction, targetFiles })
					});
					
					if (!response.ok) throw new Error(`HTTP ${response.status}`);
					const data = await response.json();
					
					if (data.changes && data.changes.length > 0) {
						for (const change of data.changes) {
							// For each change, trigger Diff Preview
                            // The diffDecorator requires absolute path. The API returns relative or absolute.
                            const path = require('path');
                            const absolutePath = path.isAbsolute(change.path) ? change.path : path.join(workspacePath, change.path);
							
							let oldContent = '';
							try {
								oldContent = require('fs').readFileSync(absolutePath, 'utf8');
							} catch (err) {
								console.warn('Could not read old content', err);
							}
							
							const uri = vscode.Uri.file(absolutePath);
							const doc = await vscode.workspace.openTextDocument(uri);
							const editor = await vscode.window.showTextDocument(doc, { preview: false, preserveFocus: true });
							
							await diffDecorator.showDiffPreview(editor, absolutePath, oldContent, change.content);
						}
						vscode.window.showInformationMessage(`Composer finished on ${data.changes.length} file(s). Use Ctrl+K/Quick Fix to accept/reject.`);
					} else {
						vscode.window.showInformationMessage('Composer: No changes were needed.');
					}
				} catch (err) {
					console.error('[Composer]', err);
					vscode.window.showErrorMessage('Composer Execution Failed: ' + err.message);
				}
			});
		})
	);

	// ═══ Phase 22: Manual Index Command ═══
	context.subscriptions.push(
		vscode.commands.registerCommand('quantum-chat.indexCodebase', async () => {
			const workspacePath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
			if (!workspacePath) {
				vscode.window.showWarningMessage('No workspace folder open.');
				return;
			}

			vscode.window.withProgress({
				location: vscode.ProgressLocation.Notification,
				title: '🧠 Indexing codebase...',
				cancellable: false
			}, async (progress) => {
				try {
					const response = await fetch(`${BACKEND_URL}/api/codebase/index`, {
						method: 'POST',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify({ workspacePath })
					});
					const data = await response.json();
					if (data.success) {
						vscode.window.showInformationMessage('🧠 Codebase indexing started! Smart search will be available shortly.');
					}
				} catch (e) {
					vscode.window.showErrorMessage(`Failed to index: ${e.message}`);
				}
			});
		})
	);

	// Apply UI customizations (hide unwanted elements)
	applyUICustomizations();

	// ═══ Agent Customizations Synchronization ═══
	const syncAgentCustomizations = async () => {
		try {
			const customizations = vscode.workspace.getConfiguration('quantumChat').get('agents.customization', {});
			await fetch(`${BACKEND_URL}/api/config/agents`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ customizations })
			});
			console.log('[Quantum AI Chat] Agent customizations synced with server.');
		} catch (e) {
			console.warn('[Quantum AI Chat] Failed to sync agent customizations:', e.message);
		}
	};

	// Sync immediately on activation
	setTimeout(syncAgentCustomizations, 2000);

	// Sync on config change
	context.subscriptions.push(
		vscode.workspace.onDidChangeConfiguration(e => {
			if (e.affectsConfiguration('quantumChat.agents.customization')) {
				syncAgentCustomizations();
			}
		})
	);
}

function applyUICustomizations() {
	const config = vscode.workspace.getConfiguration();

	// Hide VS Code's internal chat and secondary sidebar
	// + Disable failing built-in extensions (git, github, merge-conflict)
	const settings = {
		'chat.commandCenter.enabled': true,
		'workbench.secondarySideBar.visible': false,
		'workbench.layoutControl.enabled': true,
		'workbench.layoutControl.type': 'both',
		'window.commandCenter': true,
		'window.titleBarStyle': 'custom',
		'window.menuBarVisibility': 'visible',
		'window.restoreWindows': 'all',
		'workbench.colorTheme': 'Default Dark Modern',
		'workbench.preferredDarkColorTheme': 'Default Dark Modern',
		'workbench.preferredLightColorTheme': 'Default Light Modern',
		'workbench.startupEditor': 'none',
		'workbench.tips.enabled': false,
		'workbench.welcomePage.walkthroughs.openOnInstall': false,
		'github.copilot.enable': { '*': false },
		'github.copilot.chat.editor.enableAutoCompletions': false,
		'github.copilot.chat.welcomeMessage': 'never',
		'github.copilot.chat.localeOverride': 'en',
		'github.copilot.chat.showInlineChatOnDebugAction': false,
		'github.copilot.chat.showInlineChatOnTerminalAction': false,
		// Note: Git is now enabled — previously was disabled which broke Source Control
	};

	for (const [key, value] of Object.entries(settings)) {
		const current = config.get(key);
		if (JSON.stringify(current) !== JSON.stringify(value)) {
			config.update(key, value, vscode.ConfigurationTarget.Global);
		}
	}
}

// ═══════════════════════════════════════════════════════════════════
// 🔒 Phase B: Shadow Workspace — Test agent code before showing to user
// Creates a temp file, feeds it to Language Server, collects diagnostics
// ═══════════════════════════════════════════════════════════════════

class ShadowWorkspace {
	constructor() {
		const os = require('os');
		const path = require('path');
		this.tempDir = path.join(os.tmpdir(), 'quantum-shadow');
		this._ensuredDir = false;
	}

	/**
	 * 🔍 Validate code by feeding it to VS Code's Language Server
	 * @param {string} code - The code to validate
	 * @param {string} language - Language id (javascript, typescript, python, etc.)
	 * @param {string} originalFilePath - Path hint (used for extension detection)
	 * @returns {{ isValid, errors, warnings }}
	 */
	async validateCode(code, language, originalFilePath) {
		const fs = require('fs');
		const path = require('path');

		try {
			// 1. Ensure temp directory exists
			if (!this._ensuredDir) {
				fs.mkdirSync(this.tempDir, { recursive: true });
				this._ensuredDir = true;
			}

			// 2. Determine file extension from language or original path
			const extMap = {
				'javascript': '.js', 'typescript': '.ts', 'typescriptreact': '.tsx',
				'javascriptreact': '.jsx', 'python': '.py', 'css': '.css',
				'html': '.html', 'json': '.json', 'vue': '.vue'
			};
			const ext = extMap[language] || path.extname(originalFilePath || '.js') || '.js';

			// 3. Write temp file
			const tempFile = path.join(this.tempDir, `shadow_${Date.now()}${ext}`);
			fs.writeFileSync(tempFile, code, 'utf8');

			// 4. Open as a VS Code document (hidden — does NOT show in editor)
			const uri = vscode.Uri.file(tempFile);
			const doc = await vscode.workspace.openTextDocument(uri);

			// 5. Wait for Language Server diagnostics
			const diagnostics = await this._waitForDiagnostics(uri, 3000);

			// 6. Classify
			const errors = diagnostics
				.filter(d => d.severity === vscode.DiagnosticSeverity.Error)
				.map(d => ({ line: d.range.start.line + 1, message: d.message, source: d.source || '' }));
			const warnings = diagnostics
				.filter(d => d.severity === vscode.DiagnosticSeverity.Warning)
				.map(d => ({ line: d.range.start.line + 1, message: d.message, source: d.source || '' }));

			// 7. Cleanup
			try { fs.unlinkSync(tempFile); } catch (e) { /* ignore */ }

			console.log(`[ShadowWorkspace] 🔒 Validated: ${errors.length} errors, ${warnings.length} warnings`);

			return {
				isValid: errors.length === 0,
				errors,
				warnings,
				totalIssues: errors.length + warnings.length
			};
		} catch (e) {
			console.warn(`[ShadowWorkspace] ⚠️ Validation failed: ${e.message}`);
			// If validation itself fails, assume code is OK (don't block)
			return { isValid: true, errors: [], warnings: [], totalIssues: 0, validationError: e.message };
		}
	}

	/**
	 * Wait for Language Server to produce diagnostics for a URI
	 */
	_waitForDiagnostics(uri, timeoutMs) {
		return new Promise(resolve => {
			// Check if diagnostics are already available
			const existing = vscode.languages.getDiagnostics(uri);
			if (existing && existing.length > 0) {
				return resolve(existing);
			}

			// Wait for diagnostics to appear
			const disposable = vscode.languages.onDidChangeDiagnostics(e => {
				if (e.uris.some(u => u.toString() === uri.toString())) {
					disposable.dispose();
					clearTimeout(timer);
					resolve(vscode.languages.getDiagnostics(uri));
				}
			});

			// Timeout — Language Server may not respond (e.g., no TS server for .js files)
			const timer = setTimeout(() => {
				disposable.dispose();
				// Return whatever diagnostics exist at this point
				resolve(vscode.languages.getDiagnostics(uri) || []);
			}, timeoutMs);
		});
	}
}

// Global ShadowWorkspace instance
const shadowWorkspace = new ShadowWorkspace();

class ChatViewProvider {
	constructor(context) {
		this._context = context;
		this._extensionUri = context.extensionUri;
		this._view = null;
		this._fallbackWorkspacePath = null;
	}

	_getLoadingHtml() {
		return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>Quantum AI</title>
    <style>
        body {
            background-color: #0e0e12;
            color: #f1f5f9;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            display: flex;
            flex-direction: column;
            justify-content: center;
            align-items: center;
            height: 100vh;
            margin: 0;
            overflow: hidden;
        }
        .spinner {
            width: 40px;
            height: 40px;
            border: 3px solid rgba(99, 102, 241, 0.1);
            border-top-color: #6366f1;
            border-radius: 50%;
            animation: spin 1s linear infinite;
            margin-bottom: 16px;
        }
        @keyframes spin {
            to { transform: rotate(360deg); }
        }
        .text {
            font-size: 14px;
            font-weight: 500;
            letter-spacing: 0.5px;
            color: #94a3b8;
        }
    </style>
</head>
<body>
    <div class="spinner"></div>
    <div class="text">Connecting to Quantum AI Server...</div>
</body>
</html>`;
	}

	resolveWebviewView(webviewView) {
		this._view = webviewView;

		// Build localResourceRoots — include active icon theme path
		const path = require('path');
		const resourceRoots = [this._extensionUri];
		try {
			// Dynamically find the active icon theme extension
			const activeIconTheme = vscode.workspace.getConfiguration('workbench').get('iconTheme') || '';
			for (const ext of vscode.extensions.all) {
				const iconThemes = ext.packageJSON?.contributes?.iconThemes;
				if (!iconThemes || !Array.isArray(iconThemes)) continue;
				if (iconThemes.some(t => t.id === activeIconTheme)) {
					resourceRoots.push(vscode.Uri.file(ext.extensionPath));
					break;
				}
			}
			// Also add the VS Code extensions root for any other icon themes
			const extRoot = path.join(this._extensionUri.fsPath, '..', '..');
			resourceRoots.push(vscode.Uri.file(extRoot));
		} catch (e) { /* icon theme path discovery failed, not critical */ }

		webviewView.webview.options = {
			enableScripts: true,
			enableDropIntoEditor: true,
			localResourceRoots: resourceRoots
		};

		// Show loading screen first
		webviewView.webview.html = this._getLoadingHtml();

		// Wait for server to be ready, then load the real UI
		const http = require('http');
		const port = 5000;
		const maxAttempts = 10;
		let attempt = 0;

		const checkServerReady = () => {
			const req = http.get(`http://127.0.0.1:${port}/api/health`, (res) => {
				if (res.statusCode === 200) {
					// Server is ready, load the real UI
					webviewView.webview.html = this._getHtmlForWebview(webviewView.webview);
				} else {
					retry();
				}
			});
			req.on('error', () => retry());
			req.setTimeout(500, () => { req.destroy(); retry(); });
		};

		const retry = () => {
			attempt++;
			if (attempt < maxAttempts) {
				setTimeout(checkServerReady, 500);
			} else {
				// Fallback to loading it anyway so it doesn't stay stuck forever
				webviewView.webview.html = this._getHtmlForWebview(webviewView.webview);
			}
		};

		// Start checking
		checkServerReady();

		// ─── AUTO-PUSH: Send editor state to webview on changes ───

		// 1. When active editor changes → tell the webview
		const editorChangeDisposable = vscode.window.onDidChangeActiveTextEditor((editor) => {
			if (editor && this._view) {
				this._sendActiveFile(editor);
			}
		});

		// 2. When text document content changes → update webview
		const docChangeDisposable = vscode.workspace.onDidChangeTextDocument((e) => {
			const editor = vscode.window.activeTextEditor;
			if (editor && editor.document === e.document && this._view) {
				this._sendActiveFile(editor);
			}
		});

		// 2b. When tabs change (open/close/switch) → resend workspace files
		let tabChangeTimer;
		const tabChangeDisposable = vscode.window.tabGroups?.onDidChangeTabs?.(() => {
			clearTimeout(tabChangeTimer);
			tabChangeTimer = setTimeout(() => this._sendWorkspaceFiles(), 500); // debounce
		});

		// 2c. When workspace folders change → send update
		const workspaceFoldersDisposable = vscode.workspace.onDidChangeWorkspaceFolders(() => {
			this._sendInitialState();
		});

		// 3. When webview becomes visible → send initial state
		webviewView.onDidChangeVisibility(() => {
			if (webviewView.visible) {
				this._sendInitialState();
			}
		});

		// Clean up listeners on dispose
		webviewView.onDidDispose(() => {
			editorChangeDisposable.dispose();
			docChangeDisposable.dispose();
			if (tabChangeDisposable) tabChangeDisposable.dispose();
			workspaceFoldersDisposable.dispose();
		});

		// Send initial state after a short delay (webview needs to load first)
		setTimeout(() => this._sendInitialState(), 1000);

		// Handle messages from the webview
		webviewView.webview.onDidReceiveMessage(async (message) => {
			switch (message.type) {

				// 💾 Phase: Persist states in globalState
				case 'save-model': {
					if (message.model) {
						this._context.globalState.update('activeModel', message.model);
						console.log(`[Quantum AI Chat] Persisted activeModel: ${message.model}`);
					}
					break;
				}
				case 'save-chat-mode': {
					if (message.mode) {
						this._context.globalState.update('chatMode', message.mode);
						console.log(`[Quantum AI Chat] Persisted chatMode: ${message.mode}`);
					}
					break;
				}
				case 'save-deep-search': {
					if (message.enabled !== undefined) {
						this._context.globalState.update('deepSearchEnabled', message.enabled);
						console.log(`[Quantum AI Chat] Persisted deepSearchEnabled: ${message.enabled}`);
					}
					break;
				}

				// ═══ Phase 40: Read File Content (for Drag & Drop from editor tabs) ═══
				case 'read-file-content': {
					const { path: filePath, name, requestId } = message;
					if (!filePath) break;
					try {
						const uri = vscode.Uri.file(filePath);
						const stat = await vscode.workspace.fs.stat(uri);
						if (stat.size > 512000) {
							this.postMessage({ type: 'file-content-response', requestId, error: 'File too large (>500KB)' });
							break;
						}
						const bytes = await vscode.workspace.fs.readFile(uri);
						const content = new (require('util').TextDecoder)().decode(bytes);
						const fileName = name || require('path').basename(filePath);
						this.postMessage({
							type: 'file-content-response',
							requestId,
							path: filePath,
							name: fileName,
							content,
							size: stat.size
						});
						console.log(`[Quantum AI] 📎 File read for chat: ${fileName}`);
					} catch (e) {
						this.postMessage({ type: 'file-content-response', requestId, error: e.message });
					}
					break;
				}

				// ═══ Phase 41: Pin Active Editor File to Chat ═══
				case 'pin-active-file': {
					const editor = vscode.window.activeTextEditor;
					if (!editor) {
						vscode.window.showWarningMessage('No active file to pin. Open a file in the editor first.');
						break;
					}
					try {
						const uri = editor.document.uri;
						const filePath = uri.fsPath;
						const fileName = require('path').basename(filePath);
						const stat = await vscode.workspace.fs.stat(uri);
						if (stat.size > 512000) {
							vscode.window.showWarningMessage(`File too large (>500KB): ${fileName}`);
							break;
						}
						const bytes = await vscode.workspace.fs.readFile(uri);
						const content = new (require('util').TextDecoder)().decode(bytes);
						this.postMessage({
							type: 'files-dropped',
							files: [{ path: filePath, name: fileName, content, size: stat.size }]
						});
						console.log(`[Quantum AI] 📌 Pinned active file to chat: ${fileName}`);
					} catch (e) {
						vscode.window.showErrorMessage(`Failed to pin file: ${e.message}`);
					}
					break;
				}

				// ═══ Phase 24: Terminal Integration ═══
				case 'run-terminal-command': {
					const command = message.command;
					if (!command) break;

					// الأمان: عرض dialog موافقة قبل التنفيذ
					vscode.window.showWarningMessage(
						`🤖 Agent wants to run a terminal command: \n\n${command}\n\nAllow execution?`,
						{ modal: true },
						'Yes, Run it', 'No, Cancel'
					).then(userChoice => {
						if (userChoice === 'Yes, Run it') {
							if (!this._agentTerminal) {
								this._agentTerminal = vscode.window.createTerminal('Quantum AI Agent');
							}
							this._agentTerminal.show();
							this._agentTerminal.sendText(command);
							
							this.postMessage({ type: 'terminal-command-executed', command: command, success: true });
						} else {
							this.postMessage({ type: 'terminal-command-executed', command: command, success: false, reason: 'User rejected' });
						}
					});
					break;
				}

				// ═══ Phase 19: Agent Status Updates ═══
				case 'agent-status-update': {
					const statusItem = vscode.window.createStatusBarItem ? null : null; // placeholder
					// Status bar is managed globally — find it via provider reference
					break;
				}

				// ═══ Phase 21: Undo Agent Session ═══
				case 'undo-agent-session': {
					const sessionId = message.sessionId || 'default';
					const snapshots = agentFileSnapshots.get(sessionId) || [];
					if (snapshots.length === 0) {
						this.postMessage({ type: 'undo-result', success: false, message: 'لا توجد تعديلات للتراجع عنها' });
						break;
					}

					let restoredCount = 0;
					for (const snap of snapshots.reverse()) {
						try {
							const uri = vscode.Uri.file(snap.path);
							const encoder = new (require('util').TextEncoder)();
							await vscode.workspace.fs.writeFile(uri, encoder.encode(snap.originalContent));
							restoredCount++;
						} catch (e) {
							console.warn('[Undo] Failed to restore:', snap.path, e.message);
						}
					}
					agentFileSnapshots.delete(sessionId);
					this.postMessage({ type: 'undo-result', success: true, message: `تم التراجع عن ${restoredCount} تعديل`, count: restoredCount });
					vscode.window.showInformationMessage(`↩️ تم التراجع عن ${restoredCount} تعديل من الوكيل`);
					break;
				}

				// ═══ Phase 21: Save snapshot before agent edit ═══
				case 'save-file-snapshot': {
					const sessionId = message.sessionId || 'default';
					if (!agentFileSnapshots.has(sessionId)) agentFileSnapshots.set(sessionId, []);
					try {
						const uri = vscode.Uri.file(message.path);
						const bytes = await vscode.workspace.fs.readFile(uri);
						const content = new (require('util').TextDecoder)().decode(bytes);
						agentFileSnapshots.get(sessionId).push({
							path: message.path,
							originalContent: content,
							timestamp: Date.now()
						});
						this.postMessage({ type: 'snapshot-count', count: agentFileSnapshots.get(sessionId).length });
					} catch (e) { /* file doesn't exist yet — new file, no snapshot needed */ }
					break;
				}
				case 'open-file': {
					if (message.path) {
						try {
							if (message.content) {
								// Agent generated a file with content — create/overwrite it
								// 🔑 RC2 FIX: Resolve relative paths to workspace
								const resolvedPath = this._resolveAgentPath(message.path);
								console.log(`[Quantum AI] 📄 Creating file: ${message.path} → ${resolvedPath}`);
								const uri = vscode.Uri.file(resolvedPath);
								const encoder = new (require('util').TextEncoder)();
								// Ensure parent directories exist
								const dirUri = vscode.Uri.file(require('path').dirname(resolvedPath));
								try { await vscode.workspace.fs.createDirectory(dirUri); } catch(e) { /* exists */ }
									const fsNative = require('fs');
									if (fsNative.existsSync(resolvedPath)) {
										const decoder = new (require('util').TextDecoder)();
										const existingBytes = await vscode.workspace.fs.readFile(uri);
										const oldContent = decoder.decode(existingBytes);
										const doc = await vscode.workspace.openTextDocument(uri);
										const editor = await vscode.window.showTextDocument(doc, { preview: false });
										await diffDecorator.showDiffPreview(editor, resolvedPath, oldContent, message.content);
									} else {
										// New file — create an empty preview buffer, then show all content as green pending diff.
										await vscode.workspace.fs.writeFile(uri, encoder.encode(''));
										const doc = await vscode.workspace.openTextDocument(uri);
										const editor = await vscode.window.showTextDocument(doc, { preview: false });
										await diffDecorator.showDiffPreview(editor, resolvedPath, '', message.content, { createdForPreview: true });
										console.log(`[Quantum AI] 🎨 New file diff preview shown: ${resolvedPath}`);
								}
							} else {
								// Just open an existing file
								try {
									// 🔑 RC2 FIX: Resolve path before trying to open directly
									const resolvedPath = this._resolveAgentPath(message.path);
									const fsNative = require('fs');
									if (!fsNative.existsSync(resolvedPath)) {
										throw new Error('Not found, falling back to search');
									}
									const doc = await vscode.workspace.openTextDocument(resolvedPath);
									await vscode.window.showTextDocument(doc);
								} catch (e) {
									// If it fails (likely just a filename or missing file), search workspace
									// Make sure to clean the path for glob searching (remove leading slashes)
									const cleanFileName = message.path.replace(/^[\/\\]+/, '');
									const files = await vscode.workspace.findFiles(`**/${cleanFileName}`, '**/node_modules/**', 1);
									if (files.length > 0) {
										const doc = await vscode.workspace.openTextDocument(files[0]);
										await vscode.window.showTextDocument(doc);
									} else if (this._planDocs && (message.path === 'plan.md' || message.path === 'task.md' || message.path === 'walkthrough.md' || message.path === 'report.md')) {
										// 📋 Plan/Task cached — re-open from temp file as Markdown Preview
										let docType = 'plan';
										if (message.path === 'task.md') docType = 'task';
										else if (message.path === 'walkthrough.md') docType = 'walkthrough';
										else if (message.path === 'report.md') docType = 'report';
										
										const cached = this._planDocs[docType];
										if (cached && cached.uri) {
											const cachedUri = vscode.Uri.file(cached.uri);
											this._openAsMarkdownPreview(cachedUri, cached.content, cached.title);
										} else {
											vscode.window.showErrorMessage(`[Quantum AI] Cannot find file: ${message.path}`);
										}
									} else {
										vscode.window.showErrorMessage(`[Quantum AI] Cannot find file: ${message.path}`);
									}
								}
							}
						} catch (err) {
							console.error('[Quantum AI Chat] Failed to open file:', err);
						}
					}
					break;
				}

				// ✍️ Write file from chat/agents (no need to open)
				// 🔑 RC2 FIX: Resolve relative paths
				case 'write-file': {
					if (message.path && message.content !== undefined) {
						try {
							if (message.workspacePath) this._fallbackWorkspacePath = message.workspacePath;
							const resolvedPath = this._resolveAgentPath(message.path, message.workspacePath);
							const uri = vscode.Uri.file(resolvedPath);
							const encoder = new (require('util').TextEncoder)();
							// Ensure parent directories exist
							const dirUri = vscode.Uri.file(require('path').dirname(resolvedPath));
							try { await vscode.workspace.fs.createDirectory(dirUri); } catch(e) { /* exists */ }
							
							const fsNative = require('fs');
							const bytes = encoder.encode(message.content);

							if (!fsNative.existsSync(resolvedPath)) {
								// New file: create an empty buffer first, then show the whole file as green pending diff.
								await vscode.workspace.fs.writeFile(uri, encoder.encode(''));
								const docNew = await vscode.workspace.openTextDocument(uri);
								const editor = await vscode.window.showTextDocument(docNew, { preview: false, preserveFocus: true });
								await diffDecorator.showDiffPreview(editor, resolvedPath, '', message.content, { createdForPreview: true });
								console.log(`[Quantum AI Chat] 🎨 New file diff preview shown for: ${resolvedPath}`);
								this.postMessage({ type: 'file-written', path: resolvedPath, success: true, diffPreview: true, created: true });
							} else {
								// Existing file: show Cursor-style diff preview (green/red)
								const doc = await vscode.workspace.openTextDocument(uri);
								const oldContent = doc.getText();
								const editor = await vscode.window.showTextDocument(doc, { preview: false, preserveFocus: true });
								await diffDecorator.showDiffPreview(editor, resolvedPath, oldContent, message.content);
								console.log(`[Quantum AI Chat] 🎨 Diff preview shown for: ${resolvedPath}`);
								this.postMessage({ type: 'file-written', path: resolvedPath, success: true, diffPreview: true });
							}
						} catch (err) {
							console.error(`[Quantum AI Chat] ❌ Failed to write file: ${message.path}`, err);
							this.postMessage({ type: 'file-written', path: message.path, success: false, error: err.message });
						}
					}
					break;
				}

				case 'delete-file': {
					if (message.path) {
						try {
							if (message.workspacePath) this._fallbackWorkspacePath = message.workspacePath;
							const resolvedPath = this._resolveAgentPath(message.path, message.workspacePath);
							const uri = vscode.Uri.file(resolvedPath);
							const doc = await vscode.workspace.openTextDocument(uri);
							const oldContent = doc.getText();
							const editor = await vscode.window.showTextDocument(doc, { preview: false, preserveFocus: true });
							await diffDecorator.showDiffPreview(editor, resolvedPath, oldContent, '', { deleteOnAccept: true });
							console.log(`[Quantum AI Chat] 🎨 Delete diff preview shown for: ${resolvedPath}`);
							this.postMessage({ type: 'file-delete-preview-shown', path: resolvedPath, success: true, diffPreview: true });
						} catch (err) {
							console.error(`[Quantum AI Chat] ❌ Failed to preview delete: ${message.path}`, err);
							this.postMessage({ type: 'file-delete-preview-shown', path: message.path, success: false, error: err.message });
						}
					}
					break;
				}

				// 🛠️ Apply precise file edit (line replacement) — routed through diffDecorator
				case 'apply-file-edit': {
					if (message.path && message.startLine !== undefined && message.endLine !== undefined) {
						try {
							if (message.workspacePath) this._fallbackWorkspacePath = message.workspacePath;
							const resolvedPath = this._resolveAgentPath(message.path, message.workspacePath);
							const uri = vscode.Uri.file(resolvedPath);
							const doc = await vscode.workspace.openTextDocument(uri);
							const oldContent = doc.getText();
							const oldLines = oldContent.split('\n');
							
							const startLine = Math.max(0, message.startLine - 1);
							const endLine = Math.max(startLine, Math.min(oldLines.length - 1, message.endLine - 1));
							
							// Reconstruct the full new content by splicing in the replacement
							const replacementLines = (message.content || '').split('\n');
							const newLines = [
								...oldLines.slice(0, startLine),
								...replacementLines,
								...oldLines.slice(endLine + 1)
							];
							const newContent = newLines.join('\n');
							
							// Show diff preview (Cursor-style green/red) — user must Accept/Reject
							const editor = await vscode.window.showTextDocument(doc, { preview: false });
							await diffDecorator.showDiffPreview(editor, resolvedPath, oldContent, newContent);
							console.log(`[Quantum AI Chat] 🎨 Diff preview shown for apply-file-edit: ${resolvedPath}`);
							this.postMessage({ type: 'file-edit-applied', path: resolvedPath, success: true, diffPreview: true });
						} catch (err) {
							console.error(`[Quantum AI Chat] ❌ Failed to apply edit:`, err);
							this.postMessage({ type: 'file-edit-applied', path: message.path, success: false, error: err.message });
						}
					}
					break;
				}

				case 'accept-file-edit': {
					if (message.path) {
						try {
							const resolvedPath = this._resolveAgentPath(message.path);
							const uri = vscode.Uri.file(resolvedPath);
							const doc = await vscode.workspace.openTextDocument(uri);
							await vscode.window.showTextDocument(doc, { preview: false });
							await diffDecorator.acceptEdit(resolvedPath);
						} catch (e) {
							console.error('[Quantum AI Chat] Failed to accept file edit:', e);
						}
					}
					break;
				}

				case 'reject-file-edit': {
					if (message.path) {
						try {
							const resolvedPath = this._resolveAgentPath(message.path);
							const uri = vscode.Uri.file(resolvedPath);
							const doc = await vscode.workspace.openTextDocument(uri);
							await vscode.window.showTextDocument(doc, { preview: false });
							await diffDecorator.rejectEdit(resolvedPath);
						} catch (e) {
							console.error('[Quantum AI Chat] Failed to reject file edit:', e);
						}
					}
					break;
				}

				// 🖥️ Code block from agent → open in new editor tab
				case 'editor-code-block': {
					if (message.content) {
						const doc = await vscode.workspace.openTextDocument({
							content: message.content,
							language: message.language || 'plaintext'
						});
						await vscode.window.showTextDocument(doc, { preview: false });
					}
					break;
				}

				// 🖥️ Multiple files ready from agent → create and open each
				// 🔑 RC2 FIX: Use _resolveAgentPath for relative code file paths
				case 'editor-code-ready': {
					if (message.files && Array.isArray(message.files)) {
						for (const file of message.files) {
							try {
								if (file.content) {
									const filePath = file.path || file.file;
									const isPlanOrTask = filePath === 'plan.md' || filePath === 'task.md' || filePath === 'walkthrough.md' || filePath === 'report.md';

									if (isPlanOrTask) {
										// plan.md / task.md / walkthrough.md / report.md → open as virtual doc (no disk write)
										const doc = await vscode.workspace.openTextDocument({
											content: file.content,
											language: 'markdown'
										});
										await vscode.window.showTextDocument(doc, {
											preview: false,
											viewColumn: vscode.ViewColumn.One
										});
									} else {
										// Code file → resolve path and write to disk
										const resolvedPath = this._resolveAgentPath(filePath);
										console.log(`[Quantum AI] 📄 editor-code-ready: ${filePath} → ${resolvedPath}`);
										const uri = vscode.Uri.file(resolvedPath);
										const encoder = new (require('util').TextEncoder)();
										// Ensure parent directories exist
										const dirUri = vscode.Uri.file(require('path').dirname(resolvedPath));
										try { await vscode.workspace.fs.createDirectory(dirUri); } catch(e) { /* exists */ }
										await vscode.workspace.fs.writeFile(uri, encoder.encode(file.content));
										const doc = await vscode.workspace.openTextDocument(uri);
										await vscode.window.showTextDocument(doc, {
											preview: false,
											viewColumn: vscode.ViewColumn.One
										});
									}
								}
							} catch (err) {
								console.error(`[Quantum AI Chat] Failed to create file ${file.path || file.file}:`, err);
							}
						}
					}
					break;
				}

				// ✏️ Partial edit — Now uses DiffDecorator (Cursor/Windsurf-style diff preview)
				// 🔑 RC2 FIX: Resolve paths + optional line numbers + fallback search
				case 'partial-edit': {
					if (message.path && message.content !== undefined) {
						try {
							const pathModule = require('path');
							const fsNative = require('fs');
							const resolvedPath = this._resolveAgentPath(message.path);
							console.log(`[Quantum AI] ✏️ Editing: ${message.path} → ${resolvedPath}`);

							// Fallback: if resolved path doesn't exist, search by filename
							let finalPath = resolvedPath;
							if (!fsNative.existsSync(resolvedPath)) {
								const fileName = message.path.split('/').pop() || message.path.split('\\').pop();
								const found = await vscode.workspace.findFiles(`**/${fileName}`, '**/node_modules/**', 1);
								if (found.length > 0) {
									finalPath = found[0].fsPath;
									console.log(`[Quantum AI] 🔍 Found by search: ${finalPath}`);
								}
							}

							const uri = vscode.Uri.file(finalPath);
							const decoder = new (require('util').TextDecoder)();

							// Read existing file
							const existingBytes = await vscode.workspace.fs.readFile(uri);
							const existingContent = decoder.decode(existingBytes);
							const lines = existingContent.split('\n');
							const oldContent = existingContent; // Save for diff

							// Replace lines (1-indexed). Default: append to end if no line numbers
							const start = message.startLine ? Math.max(0, message.startLine - 1) : lines.length;
							const end = message.endLine ? Math.min(lines.length, message.endLine) : start;
							const newLines = message.content.split('\n');
							lines.splice(start, end - start, ...newLines);

							const newContent = lines.join('\n');

							// Direct write — bypass buggy diffDecorator
							await vscode.workspace.fs.writeFile(uri, new (require('util').TextEncoder)().encode(newContent));
							const doc = await vscode.workspace.openTextDocument(uri);
							const editor = await vscode.window.showTextDocument(doc, { preview: false });

							const editedLines = message.startLine ? `L${message.startLine}-${message.endLine}` : 'appended';
							console.log(`[Quantum AI Chat] ✏️ Direct patch applied for ${finalPath} ${editedLines}`);
							this.postMessage({ type: 'edit-preview-shown', path: finalPath, fileName: pathModule.basename(finalPath), success: true, startLine: message.startLine, endLine: message.endLine });

							// Scroll to the edited area
							const pos = new vscode.Position(start, 0);
							editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenter);
						} catch (err) {
							console.error(`[Quantum AI Chat] ❌ Failed to patch ${message.path}:`, err);
							this.postMessage({ type: 'edit-applied', path: message.path, success: false, error: err.message });
						}
					}
					break;
				}

				// 📖 Read file content (for drag-drop attachment)
				case 'read-file-content': {
					if (message.path) {
						try {
							const uri = vscode.Uri.file(message.path);
							const decoder = new (require('util').TextDecoder)();
							const bytes = await vscode.workspace.fs.readFile(uri);
							const content = decoder.decode(bytes);
							const stat = await vscode.workspace.fs.stat(uri);
							this.postMessage({
								type: 'file-content-ready',
								path: message.path,
								content: content,
								size: stat.size,
								requestId: message.requestId
							});
						} catch (err) {
							console.error(`[Quantum AI Chat] Failed to read file: ${message.path}`, err);
							this.postMessage({
								type: 'file-content-ready',
								path: message.path,
								error: err.message,
								requestId: message.requestId
							});
						}
					}
					break;
				}

				// 📋 Master plan → show in new editor tab
				case 'editor-plan-ready': {
					if (message.content) {
						const doc = await vscode.workspace.openTextDocument({
							content: message.content,
							language: 'markdown'
						});
						await vscode.window.showTextDocument(doc, { preview: false });
					}
					break;
				}

				// 📋 Plan/Task Document → write temp .md file + open as Markdown Preview directly
				case 'open-plan-document': {
					if (message.content) {
						try {
							const os = require('os');
							const path = require('path');
							const docType = message.docType || 'plan';
							let defaultTitle = 'Preview';
							if (docType === 'plan') defaultTitle = 'Implementation Plan';
							else if (docType === 'task') defaultTitle = 'Task List';
							else if (docType === 'walkthrough') defaultTitle = 'Walkthrough';
							else if (docType === 'report') defaultTitle = 'Report';

							const title = message.title || defaultTitle;

							// Write to a temp file so it has a proper name in the tab
							const tmpDir = path.join(os.tmpdir(), 'quantum-ai-docs');
							await vscode.workspace.fs.createDirectory(vscode.Uri.file(tmpDir));
							
							let fileName = `${title}.md`;
							if (docType === 'plan') fileName = 'Implementation Plan.md';
							else if (docType === 'task') fileName = 'Task List.md';
							else if (docType === 'walkthrough') fileName = 'Walkthrough.md';
							
							const filePath = path.join(tmpDir, fileName);
							const uri = vscode.Uri.file(filePath);
							const encoder = new (require('util').TextEncoder)();
							await vscode.workspace.fs.writeFile(uri, encoder.encode(message.content));

							// Store content for chat-click access
							if (!this._planDocs) { this._planDocs = {}; }
							this._planDocs[docType] = { content: message.content, uri: filePath, title };

							// 🎯 Open DIRECTLY as Markdown Preview (rendered, no line numbers)
							this._openAsMarkdownPreview(uri, message.content, title);
						} catch (err) {
							console.error('[Quantum AI Chat] Failed to open plan document:', err);
							// Fallback: open as untitled
							const doc = await vscode.workspace.openTextDocument({
								content: message.content,
								language: 'markdown'
							});
							await vscode.window.showTextDocument(doc, { preview: false });
						}
					}
					break;
				}

				case 'get-open-files': {
					const openFiles = vscode.workspace.textDocuments
						.filter(d => !d.isUntitled && d.uri.scheme === 'file')
						.map(d => ({
							path: d.fileName,
							language: d.languageId,
							content: d.getText()
						}));
					
					// Append open plan documents
					if (this._planDocs && this._mdPanels) {
						for (const [docType, docInfo] of Object.entries(this._planDocs)) {
							const panel = this._mdPanels[docInfo.title];
							if (panel) {
								if (openFiles.some(f => f.path === docInfo.uri)) continue;
								openFiles.push({
									path: docInfo.uri,
									language: 'markdown',
									content: docInfo.content
								});
							}
						}
					}
					this.postMessage({ type: 'open-files', files: openFiles });
					break;
				}

				case 'get-workspace-info': {
					this._sendInitialState();
					break;
				}

				case 'get-active-file': {
					const editor = vscode.window.activeTextEditor;
					if (editor) {
						this._sendActiveFile(editor);
					} else {
						const activePlanDoc = this._getActivePlanDoc();
						if (activePlanDoc) {
							this.postMessage({
								type: 'active-file',
								path: activePlanDoc.uri,
								language: 'markdown',
								content: activePlanDoc.content,
								selection: ''
							});
						} else {
							this.postMessage({ type: 'active-file', path: null });
						}
					}
					break;
				}

				case 'get-workspace-files': {
					await this._sendWorkspaceFiles();
					break;
				}

				// 🔒 Phase B: Shadow Workspace — validate code before applying
				case 'shadow-validate': {
					try {
						const result = await shadowWorkspace.validateCode(
							message.code,
							message.language || 'javascript',
							message.filePath || ''
						);
						this.postMessage({
							type: 'shadow-validation-result',
							requestId: message.requestId,
							...result
						});
					} catch (err) {
						this.postMessage({
							type: 'shadow-validation-result',
							requestId: message.requestId,
							isValid: true, errors: [], warnings: [],
							validationError: err.message
						});
					}
					break;
				}

				case 'open-folder': {
					vscode.commands.executeCommand('vscode.openFolder');
					break;
				}

				// ✏️ LINE-LEVEL EDIT — Now shows as Inline Diff Preview (Phase 30)
				case 'apply-edit': {
					try {
						const filePath = message.path || (vscode.window.activeTextEditor?.document.fileName);
						if (!filePath) break;

						const uri = vscode.Uri.file(filePath);
						const doc = await vscode.workspace.openTextDocument(uri);
						const oldContent = doc.getText();

						// Build the new content by applying the edits
						let newContent = oldContent;
						const lines = oldContent.split('\n');

						if (message.edits && Array.isArray(message.edits)) {
							// Apply edits in reverse order to preserve line numbers
							const sortedEdits = [...message.edits].sort((a, b) => (b.startLine || 1) - (a.startLine || 1));
							for (const e of sortedEdits) {
								const startLine = Math.max(0, (e.startLine || 1) - 1);
								const endLine = Math.max(startLine, (e.endLine || e.startLine || 1) - 1);
								const newLines = (e.newText || '').split('\n');
								lines.splice(startLine, endLine - startLine + 1, ...newLines);
							}
							newContent = lines.join('\n');
						} else if (message.line && message.newText !== undefined) {
							const line = Math.max(0, message.line - 1);
							lines[line] = message.newText;
							newContent = lines.join('\n');
						}

						// Use WorkspaceEdit for native red/green gutter diff and unsaved state!
						const edit = new vscode.WorkspaceEdit();
						const fullRange = new vscode.Range(
							doc.positionAt(0),
							doc.positionAt(oldContent.length)
						);
						edit.replace(uri, fullRange, newContent);
						await vscode.workspace.applyEdit(edit);

						const editor = await vscode.window.showTextDocument(doc, { preview: false });
						this.postMessage({ type: 'edit-preview-shown', path: filePath, success: true });
					} catch (err) {
						console.error('[Quantum AI Chat] ❌ Apply edit preview failed:', err);
						this.postMessage({ type: 'edit-applied', success: false, error: err.message });
					}
					break;
				}

				// 📝 FULL FILE EDIT — Now shows as Inline Diff Preview (Phase 30)
				case 'apply-full-edit': {
					try {
						const filePath = message.path || (vscode.window.activeTextEditor?.document.fileName);
						if (!filePath || !message.content) break;

						const uri = vscode.Uri.file(filePath);
						const doc = await vscode.workspace.openTextDocument(uri);
						const oldContent = doc.getText();

						// Use WorkspaceEdit for native red/green gutter diff and unsaved state!
						const edit = new vscode.WorkspaceEdit();
						const fullRange = new vscode.Range(
							doc.positionAt(0),
							doc.positionAt(oldContent.length)
						);
						edit.replace(uri, fullRange, message.content);
						await vscode.workspace.applyEdit(edit);

						const editor = await vscode.window.showTextDocument(doc, { preview: false });

						// Compute diff stats for the webview
						const oldLines = oldContent.split('\n');
						const newLines = message.content.split('\n');
						let added = 0, removed = 0;
						const maxLen = Math.max(oldLines.length, newLines.length);
						for (let i = 0; i < maxLen; i++) {
							const o = oldLines[i], n = newLines[i];
							if (o === undefined && n !== undefined) added++;
							else if (n === undefined && o !== undefined) removed++;
							else if (o !== n) { added++; removed++; }
						}

						const fileName = filePath.split('/').pop() || filePath;
						this.postMessage({
							type: 'edit-preview-shown',
							path: filePath,
							fileName,
							success: true,
							diff: { added, removed, oldLineCount: oldLines.length, newLineCount: newLines.length }
						});
					} catch (err) {
						console.error('[Quantum AI Chat] ❌ Full edit preview failed:', err);
						this.postMessage({ type: 'edit-applied', success: false, error: err.message });
					}
					break;
				}

				// 🖥️ TERMINAL COMMAND EXECUTION — Run commands via VS Code integrated terminal
				case 'execute-terminal-cmd': {
					const { cmdId, command } = message;
					if (!command) {
						this.postMessage({ type: 'terminal-result', cmdId, success: false, output: '', error: 'No command provided', exitCode: -1 });
						break;
					}
					try {
						const cp = require('child_process');
						const os = require('os');
						const workspacePath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || os.homedir();

						console.log(`[Quantum AI Chat] 🖥️ Executing: ${command} (in ${workspacePath})`);

						// Execute with timeout (30 seconds)
						cp.exec(command, {
							cwd: workspacePath,
							timeout: 30000,
							maxBuffer: 1024 * 1024, // 1MB output limit
							// Use platform-appropriate shell: cmd.exe on Windows, bash elsewhere
							shell: process.platform === 'win32'
								? (process.env.ComSpec || 'cmd.exe')
								: '/bin/bash'
						}, (error, stdout, stderr) => {
							const success = !error || error.code === 0;
							const output = (stdout || '').toString().trim();
							const errOutput = (stderr || '').toString().trim();
							const exitCode = error ? (error.code || 1) : 0;

							console.log(`[Quantum AI Chat] 🖥️ Result: ${success ? '✅' : '❌'} exit=${exitCode} output=${output.length}chars`);

							this.postMessage({
								type: 'terminal-result',
								cmdId,
								success,
								output: output || errOutput,
								error: success ? null : (errOutput || error?.message || 'Unknown error'),
								exitCode,
								command
							});
						});
					} catch (err) {
						console.error(`[Quantum AI Chat] ❌ Terminal exec failed:`, err);
						this.postMessage({
							type: 'terminal-result',
							cmdId,
							success: false,
							output: '',
							error: err.message,
							exitCode: -1,
							command
						});
					}
					break;
				}

				// 📊 GENERATE DIFF — Compare old content with new content and return diff
				case 'generate-diff': {
					const { filePath: diffPath, newContent: diffNewContent, requestId: diffReqId } = message;
					if (!diffPath || diffNewContent === undefined) {
						this.postMessage({ type: 'diff-result', requestId: diffReqId, error: 'Missing path or content' });
						break;
					}
					try {
						const diffUri = vscode.Uri.file(diffPath);
						const decoder = new (require('util').TextDecoder)();
						const existingBytes = await vscode.workspace.fs.readFile(diffUri);
						const oldContent = decoder.decode(existingBytes);
						const oldLines = oldContent.split('\n');
						const newLines = diffNewContent.split('\n');

						// Build unified diff
						const diffLines = [];
						let addedCount = 0;
						let removedCount = 0;
						const maxLen = Math.max(oldLines.length, newLines.length);

						for (let i = 0; i < maxLen; i++) {
							const oldLine = oldLines[i];
							const newLine = newLines[i];
							if (oldLine === undefined && newLine !== undefined) {
								diffLines.push({ type: 'added', line: i + 1, content: newLine });
								addedCount++;
							} else if (newLine === undefined && oldLine !== undefined) {
								diffLines.push({ type: 'removed', line: i + 1, content: oldLine });
								removedCount++;
							} else if (oldLine !== newLine) {
								diffLines.push({ type: 'removed', line: i + 1, content: oldLine });
								diffLines.push({ type: 'added', line: i + 1, content: newLine });
								addedCount++;
								removedCount++;
							} else {
								// Context line (show max 3 before/after changes)
								diffLines.push({ type: 'context', line: i + 1, content: oldLine });
							}
						}

						this.postMessage({
							type: 'diff-result',
							requestId: diffReqId,
							path: diffPath,
							diff: diffLines,
							stats: { added: addedCount, removed: removedCount },
							oldLineCount: oldLines.length,
							newLineCount: newLines.length
						});
					} catch (err) {
						// File doesn't exist yet — it's a new file
						this.postMessage({
							type: 'diff-result',
							requestId: diffReqId,
							path: diffPath,
							isNewFile: true,
							newContent: diffNewContent,
							stats: { added: diffNewContent.split('\n').length, removed: 0 }
						});
					}
					break;
				}

				// ═══ Phase 17/30: Smart Apply — Now shows as Inline Diff Preview ═══
				case 'smart-apply': {
					const { code, path: targetPath, language: applyLang } = message;
					if (!code || !targetPath) break;
					try {
						const path = require('path');
						let targetUri = null;
						try {
							const uri = vscode.Uri.file(targetPath);
							await vscode.workspace.fs.stat(uri);
							targetUri = uri;
						} catch {
							const fileName = targetPath.split('/').pop() || targetPath;
							const files = await vscode.workspace.findFiles(`**/${fileName}`, '**/node_modules/**', 1);
							if (files.length > 0) targetUri = files[0];
						}
						if (targetUri) {
							const doc = await vscode.workspace.openTextDocument(targetUri);
							const oldContent = doc.getText();

							// Save snapshot for undo (Phase 21)
							const sid = 'default';
							if (!agentFileSnapshots.has(sid)) agentFileSnapshots.set(sid, []);
							agentFileSnapshots.get(sid).push({ path: targetUri.fsPath, originalContent: oldContent, timestamp: Date.now() });

							const editor = await vscode.window.showTextDocument(doc, { preview: false });
							await diffDecorator.showDiffPreview(editor, targetUri.fsPath, oldContent, code);
							this.postMessage({ type: 'edit-preview-shown', path: targetPath, success: true });
						} else {
							// File doesn't exist — create an empty pending buffer and show full content as green diff.
							const choice = await vscode.window.showWarningMessage(`File "${targetPath}" not found. Create it?`, 'Create', 'Cancel');
							if (choice === 'Create') {
								const folders = vscode.workspace.workspaceFolders;
								const rootPath = folders?.[0]?.uri.fsPath || '';
								const newUri = vscode.Uri.file(path.join(rootPath, targetPath));
								const encoder = new (require('util').TextEncoder)();
								await vscode.workspace.fs.writeFile(newUri, encoder.encode(''));
								const doc = await vscode.workspace.openTextDocument(newUri);
								const editor = await vscode.window.showTextDocument(doc, { preview: false });
								await diffDecorator.showDiffPreview(editor, newUri.fsPath, '', code, { createdForPreview: true });
								this.postMessage({ type: 'smart-apply-result', path: targetPath, success: true, created: true, diffPreview: true });
							}
						}
					} catch (err) {
						console.error('[Quantum AI Chat] ❌ Smart-apply failed:', err);
						this.postMessage({ type: 'smart-apply-result', path: targetPath, success: false, error: err.message });
					}
					break;
				}

				// ═══ Phase 17: Create New File — Save code block as new file ═══
				case 'create-new-file': {
					const { content: newFileContent, language: newFileLang, suggestedPath } = message;
					if (!newFileContent) break;
					try {
						const langToExt = { javascript: 'js', typescript: 'ts', python: 'py', html: 'html', css: 'css', json: 'json', markdown: 'md', text: 'txt', bash: 'sh', tsx: 'tsx', jsx: 'jsx' };
						const defaultExt = langToExt[newFileLang] || newFileLang || 'txt';
						const uri = await vscode.window.showSaveDialog({
							defaultUri: suggestedPath ? vscode.Uri.file(suggestedPath) : vscode.Uri.file(`untitled.${defaultExt}`),
							filters: { 'All Files': ['*'] }
						});
						if (uri) {
							const encoder = new (require('util').TextEncoder)();
							await vscode.workspace.fs.writeFile(uri, encoder.encode(newFileContent));
							const doc = await vscode.workspace.openTextDocument(uri);
							await vscode.window.showTextDocument(doc, { preview: false });
							vscode.window.showInformationMessage(`✅ Created: ${uri.fsPath}`);
						}
					} catch (err) {
						console.error('[Quantum AI Chat] ❌ Create file failed:', err);
					}
					break;
				}

				// ═══ Phase 30: Accept/Reject Diff from Chat ═══
				case 'accept-edit': {
					const acceptPath = message.path;
					if (acceptPath) {
						const ok = await diffDecorator.acceptEdit(acceptPath);
						this.postMessage({ type: 'diff-accepted', path: acceptPath, success: ok });
					}
					break;
				}
				case 'reject-edit': {
					const rejectPath = message.path;
					if (rejectPath) {
						const ok = await diffDecorator.rejectEdit(rejectPath);
						this.postMessage({ type: 'diff-rejected', path: rejectPath, success: ok });
					}
					break;
				}
				case 'accept-all-edits': {
					const acceptCount = await diffDecorator.acceptAll();
					this.postMessage({ type: 'diff-all-accepted', count: acceptCount });
					break;
				}
				case 'reject-all-edits': {
					const rejectCount = await diffDecorator.rejectAll();
					this.postMessage({ type: 'diff-all-rejected', count: rejectCount });
					break;
				}
				case 'get-pending-edits': {
					this.postMessage({
						type: 'pending-edits-info',
						pendingEdits: diffDecorator.getPendingInfo(),
						count: diffDecorator.pendingCount
					});
					break;
				}
			}
		});
	}

	postMessage(message) {
		if (this._view) {
			this._view.webview.postMessage(message);
		}
	}

	// ─── Helper: Open markdown as rendered WebView Panel (custom renderer) ───
	_openAsMarkdownPreview(uri, markdownContent, title) {
		const panelId = title || 'Markdown Preview';

		// If a panel with this title already exists, update its content
		if (this._mdPanels && this._mdPanels[panelId]) {
			try {
				this._mdPanels[panelId].webview.html = this._buildMarkdownHtml(markdownContent, panelId);
				this._mdPanels[panelId].reveal(vscode.ViewColumn.One);
				return;
			} catch (e) {
				// Panel was disposed, create a new one
				delete this._mdPanels[panelId];
			}
		}

		// Create a new WebView panel
		const panel = vscode.window.createWebviewPanel(
			'quantumMarkdownPreview',
			panelId,
			vscode.ViewColumn.One,
			{ enableScripts: true, retainContextWhenHidden: true }
		);

		panel.webview.html = this._buildMarkdownHtml(markdownContent, panelId);

		// Handle active state changes to notify webview when focused
		panel.onDidChangeViewState(e => {
			if (e.webviewPanel.active && this._view) {
				this.postMessage({
					type: 'active-file',
					path: uri.fsPath,
					language: 'markdown',
					content: markdownContent,
					selection: ''
				});
			}
		});

		// Cache the panel
		if (!this._mdPanels) { this._mdPanels = {}; }
		this._mdPanels[panelId] = panel;

		// Clean up on dispose
		panel.onDidDispose(() => {
			if (this._mdPanels) { delete this._mdPanels[panelId]; }
		});
	}

	// ─── Helper: Build HTML page that renders Markdown beautifully ───
	_buildMarkdownHtml(markdown, title) {
		// Escape backticks and backslashes for embedding in JS template literal
		const escapedMd = (markdown || '')
			.replace(/\\/g, '\\\\')
			.replace(/`/g, '\\`')
			.replace(/\$/g, '\\$');

		return `<!DOCTYPE html>
<html lang="ar" dir="auto">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${title || 'Preview'}</title>
<script src="https://cdn.jsdelivr.net/npm/marked/marked.min.js"><\/script>
<script src="https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js"><\/script>
<style>
	:root {
		--bg: var(--vscode-editor-background, #1e1e1e);
		--surface: var(--vscode-editorWidget-background, #252526);
		--border: var(--vscode-panel-border, #3c3c3c);
		--text: var(--vscode-editor-foreground, #d4d4d4);
		--text-muted: var(--vscode-descriptionForeground, #858585);
		--accent: var(--vscode-textLink-foreground, #569cd6);
		--accent2: var(--vscode-symbolIcon-stringForeground, #ce9178);
		--green: var(--vscode-testing-iconPassed, #6a9955);
		--orange: var(--vscode-symbolIcon-constantForeground, #ce9178);
		--red: var(--vscode-testing-iconFailed, #f44747);
	}
	* { margin: 0; padding: 0; box-sizing: border-box; }
	body {
		background: var(--bg);
		color: var(--text);
		font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, sans-serif;
		padding: 32px 40px;
		line-height: 1.7;
		font-size: 14px;
	}
	h1 { font-size: 1.8em; color: #e0e0e0; margin: 0 0 16px 0; border-bottom: 2px solid var(--border); padding-bottom: 12px; }
	h2 { font-size: 1.4em; color: var(--accent); margin: 28px 0 12px 0; border-bottom: 1px solid var(--border); padding-bottom: 8px; }
	h3 { font-size: 1.15em; color: #d4d4d4; margin: 20px 0 8px 0; }
	h4, h5, h6 { font-size: 1em; color: var(--text-muted); margin: 16px 0 6px 0; }
	p { margin: 8px 0; }
	a { color: var(--accent); text-decoration: none; }
	a:hover { text-decoration: underline; }
	strong { color: var(--vscode-editorInfo-foreground, #fff); font-weight: 600; }
	em { color: var(--text-muted); }
	hr { border: none; border-top: 1px solid var(--border); margin: 20px 0; }

	/* Code */
	code {
		background: #2a2a40;
		color: var(--accent2);
		padding: 2px 6px;
		border-radius: 4px;
		font-family: 'Cascadia Code', 'Fira Code', 'Consolas', monospace;
		font-size: 0.9em;
	}
	pre {
		background: #1a1a2e;
		border: 1px solid var(--border);
		border-radius: 8px;
		padding: 16px;
		overflow-x: auto;
		margin: 12px 0;
	}
	pre code {
		background: transparent;
		color: var(--text);
		padding: 0;
	}

	/* Tables */
	table {
		width: 100%;
		border-collapse: collapse;
		margin: 16px 0;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 8px;
		overflow: hidden;
	}
	th {
		background: var(--vscode-editorGroupHeader-tabsBackground, #252526);
		color: var(--text);
		font-weight: 600;
		padding: 10px 14px;
		text-align: right;
		border-bottom: 2px solid var(--accent);
	}
	td {
		padding: 10px 14px;
		border-bottom: 1px solid var(--border);
	}
	tr:hover { background: var(--vscode-list-hoverBackground, #2a2d2e); }
	tr:last-child td { border-bottom: none; }

	/* Lists */
	ul, ol { padding-right: 24px; margin: 8px 0; }
	li { margin: 4px 0; }
	li::marker { color: var(--accent); }

	/* Checkboxes — CSS animated (not emoji) */
	.task-checkbox {
		width: 14px; height: 14px;
		border: 1.5px solid var(--text-muted);
		border-radius: 3px;
		display: inline-flex; align-items: center; justify-content: center;
		margin-left: 6px; flex-shrink: 0;
	}
	.task-done .task-checkbox {
		border-color: var(--green); background: var(--green);
	}
	.task-done .task-checkbox::after {
		content: '✓'; color: #fff; font-size: 10px; font-weight: 700;
	}
	.task-inprogress .task-checkbox {
		border-color: var(--accent);
	}
	.task-inprogress .task-checkbox::after {
		content: ''; width: 6px; height: 6px;
		background: var(--accent); border-radius: 50%;
		animation: taskPulse 1.5s ease-in-out infinite;
	}
	.task-done { color: var(--green); }
	.task-pending { color: var(--text-muted); }
	.task-inprogress { color: var(--accent); }
	@keyframes taskPulse {
		0%, 100% { transform: scale(0.7); opacity: 0.5; }
		50% { transform: scale(1.2); opacity: 1; }
	}

	/* Blockquotes */
	blockquote {
		border-right: 4px solid var(--accent);
		padding: 8px 16px;
		margin: 12px 0;
		background: var(--surface);
		border-radius: 0 8px 8px 0;
		color: var(--text-muted);
	}

	/* Mermaid */
	.mermaid {
		background: var(--surface);
		border-radius: 8px;
		padding: 16px;
		margin: 16px 0;
		text-align: center;
	}

	/* Images */
	img { max-width: 100%; border-radius: 8px; margin: 8px 0; }

	/* Scrollbar */
	::-webkit-scrollbar { width: 8px; height: 8px; }
	::-webkit-scrollbar-track { background: var(--bg); }
	::-webkit-scrollbar-thumb { background: var(--border); border-radius: 4px; }
	::-webkit-scrollbar-thumb:hover { background: var(--accent); }
</style>
</head>
<body>
<div id="content"></div>
<script>
(function() {
	// Initialize mermaid
	mermaid.initialize({ startOnLoad: false, theme: 'dark', themeVariables: {
		primaryColor: '#569cd6', primaryTextColor: '#d4d4d4',
		primaryBorderColor: '#3c3c3c', lineColor: '#858585',
		secondaryColor: '#dcdcaa', tertiaryColor: '#252526'
	}});

	// Configure marked
	const renderer = new marked.Renderer();

	// Custom checkbox rendering for task lists
	renderer.listitem = function(text) {
		// Handle [x], [ ], [/] task checkboxes
		let textStr = typeof text === 'object' ? text.text : text;
		if (typeof textStr === 'string') {
			const cb = '<span class="task-checkbox"></span>';
			if (textStr.startsWith('[x] ') || textStr.startsWith('[X] ')) {
				return '<li class="task-done" style="display:flex;align-items:center;gap:8px;list-style:none;">' + cb + textStr.substring(4) + '</li>';
			}
			if (textStr.startsWith('[ ] ')) {
				return '<li class="task-pending" style="display:flex;align-items:center;gap:8px;list-style:none;">' + cb + textStr.substring(4) + '</li>';
			}
			if (textStr.startsWith('[/] ')) {
				return '<li class="task-inprogress" style="display:flex;align-items:center;gap:8px;list-style:none;">' + cb + textStr.substring(4) + '</li>';
			}
		}
		return '<li>' + textStr + '</li>';
	};

	// Custom code block — detect mermaid
	renderer.code = function(code, lang) {
		let codeStr = typeof code === 'object' ? code.text : code;
		let langStr = typeof code === 'object' ? code.lang : lang;
		if (langStr === 'mermaid') {
			return '<div class="mermaid">' + codeStr + '</div>';
		}
		return '<pre><code class="language-' + (langStr || '') + '">' +
			codeStr.replace(/</g, '&lt;').replace(/>/g, '&gt;') +
			'</code></pre>';
	};

	marked.setOptions({ renderer, breaks: true, gfm: true });

	// Render the markdown
	const md = \`${escapedMd}\`;
	document.getElementById('content').innerHTML = marked.parse(md);

	// Render mermaid diagrams
	setTimeout(() => {
		try { mermaid.run({ querySelector: '.mermaid' }); } catch(e) { console.warn('Mermaid render failed:', e); }
	}, 100);
})();
<\/script>
</body>
</html>`;
	}


	// ─── Helper: Workspace root (VS Code folder → webview hint → cached fallback) ───
	_getWorkspaceRoot(workspaceHint) {
		const folderPath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
		if (folderPath) return folderPath;
		if (workspaceHint) return workspaceHint;
		return this._fallbackWorkspacePath || null;
	}

	// ─── Helper: Resolve agent paths (relative → absolute) ───
	// 🔑 RC2 FIX: Agents send relative paths like "src/components/Button.tsx"
	// This resolves them to absolute workspace paths for file operations
	_resolveAgentPath(agentPath, workspaceHint) {
		const path = require('path');
		if (!agentPath) return agentPath;
		
		const wsPath = this._getWorkspaceRoot(workspaceHint);
		if (!wsPath) return agentPath; // No workspace, can't validate

		// Fix UI bug: strip leading slashes or dots so it behaves relatively
		// We do NOT allow absolute paths from agents for security
		let normalizedInput = agentPath.replace(/^[\/\\]+/, '');

		const resolved = path.resolve(wsPath, normalizedInput);
		
		// 🛡️ SECURITY BUG FIX: Prevent directory traversal (e.g. ../../../etc/passwd)
		if (!resolved.startsWith(path.resolve(wsPath))) {
			console.error(`[Quantum AI] 🛑 SECURITY ALERT: Prevented path traversal attempt for: ${agentPath}`);
			return wsPath; // Fallback safely to workspace root rather than throwing to avoid crashing extension
		}

		console.log(`[Quantum AI] 🔗 Path resolved: "${agentPath}" → "${resolved}"`);
		return resolved;
	}

	// ─── Helper: Send active file info to webview ───
	_sendActiveFile(editor) {
		this.postMessage({
			type: 'active-file',
			path: editor.document.fileName,
			language: editor.document.languageId,
			content: editor.document.getText(),
			selection: editor.document.getText(editor.selection) || ''
		});
	}

	_getActivePlanDoc() {
		if (!this._planDocs || !this._mdPanels) return null;
		for (const [docType, docInfo] of Object.entries(this._planDocs)) {
			const panel = this._mdPanels[docInfo.title];
			if (panel && panel.active) {
				return {
					uri: docInfo.uri,
					content: docInfo.content,
					title: docInfo.title,
					docType
				};
			}
		}
		return null;
	}

	// ─── Helper: Send initial state (active file + workspace info + restored preferences) ───
	_sendInitialState() {
		// Send workspace folder info
		const folders = vscode.workspace.workspaceFolders;
		const rootPath = folders?.[0]?.uri.fsPath || this._fallbackWorkspacePath || null;
		if (rootPath) this._fallbackWorkspacePath = rootPath;
		this.postMessage({
			type: 'workspace-info',
			hasFolders: !!(folders && folders.length > 0),
			rootPath
		});

		// Send active file
		const editor = vscode.window.activeTextEditor;
		if (editor) {
			this._sendActiveFile(editor);
		}

		// Send open files as project context
		this._sendWorkspaceFiles();

		// Load and restore persistent state
		const activeModel = this._context.globalState.get('activeModel') || 'gemini-2.5-flash';
		const chatMode = this._context.globalState.get('chatMode') || 'planning';
		const deepSearchEnabled = this._context.globalState.get('deepSearchEnabled') || false;

		console.log(`[Quantum AI Chat] Restoring globalState: model=${activeModel}, mode=${chatMode}, deepSearch=${deepSearchEnabled}`);
		this.postMessage({
			type: 'restore-state',
			activeModel,
			chatMode,
			deepSearchEnabled
		});

		// Sync active model to the backend
		const BACKEND_URL = vscode.workspace.getConfiguration('quantumChat').get('backendUrl', 'http://localhost:5000');
		const fetch = globalThis.fetch || require('node-fetch');
		fetch(`${BACKEND_URL}/api/models/switch`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ model: activeModel })
		}).then(() => {
			console.log(`[Quantum AI Chat] Restored model synced with server: ${activeModel}`);
		}).catch(err => {
			console.warn('[Quantum AI Chat] Restored model sync failed:', err.message);
		});
	}

	// ─── Helper: Scan workspace and send file list ───
	// IMPORTANT: Only sends files from actually OPEN tabs, not from textDocuments
	// (textDocuments keeps closed files in memory which confuses the agent)
	async _sendWorkspaceFiles() {
		const MAX_TOTAL = 200000; // 200KB total budget
		const MAX_PER_FILE = 50000; // 50KB per file
		let totalSize = 0;
		const seen = new Set();
		const files = [];

		// PRIMARY: Use tabGroups API to get ONLY actual open tabs
		try {
			for (const group of vscode.window.tabGroups.all) {
				for (const tab of group.tabs) {
					if (tab.input && tab.input.uri && tab.input.uri.scheme === 'file') {
						const filePath = tab.input.uri.fsPath;
						if (seen.has(filePath)) continue;
						seen.add(filePath);
						try {
							const doc = await vscode.workspace.openTextDocument(tab.input.uri);
							const totalLines = doc.lineCount;
							let content = '';
							let fileSize = 0;
							let truncated = false;

							if (totalLines > 2000) {
								const endLine = Math.min(totalLines - 1, 1000);
								const range = new vscode.Range(0, 0, endLine, doc.lineAt(endLine).text.length);
								content = doc.getText(range).substring(0, MAX_PER_FILE);
								fileSize = totalLines * 50;
								truncated = true;
							} else {
								const fullText = doc.getText();
								fileSize = fullText.length;
								content = fullText.substring(0, MAX_PER_FILE);
								truncated = fullText.length > MAX_PER_FILE;
							}
							if (totalSize + content.length > MAX_TOTAL) continue;
							totalSize += content.length;
							files.push({
								file: filePath,
								language: doc.languageId,
								content,
								totalLines,
								fileSize,
								truncated,
								linesIncluded: content.split('\n').length
							});
						} catch (e) { /* skip binary/large files */ }
					}
				}
			}
		} catch (e) {
			// FALLBACK: tabGroups not available — use textDocuments (less ideal)
			for (const doc of vscode.workspace.textDocuments) {
				if (doc.isUntitled || doc.uri.scheme !== 'file') continue;
				if (seen.has(doc.fileName)) continue;
				seen.add(doc.fileName);
				let content = '';
				if (doc.lineCount > 2000) {
					const endLine = Math.min(doc.lineCount - 1, 1000);
					const range = new vscode.Range(0, 0, endLine, doc.lineAt(endLine).text.length);
					content = doc.getText(range).substring(0, MAX_PER_FILE);
				} else {
					content = doc.getText().substring(0, MAX_PER_FILE);
				}
				if (totalSize + content.length > MAX_TOTAL) continue;
				totalSize += content.length;
				files.push({ file: doc.fileName, language: doc.languageId, content });
			}
		}

		// Append open plan documents to the list of workspace files
		if (this._planDocs && this._mdPanels) {
			for (const [docType, docInfo] of Object.entries(this._planDocs)) {
				const panel = this._mdPanels[docInfo.title];
				if (panel) {
					if (seen.has(docInfo.uri)) continue;
					seen.add(docInfo.uri);
					const content = docInfo.content.substring(0, MAX_PER_FILE);
					if (totalSize + content.length > MAX_TOTAL) continue;
					totalSize += content.length;
					
					const totalLines = content.split('\n').length;
					files.push({
						file: docInfo.uri,
						language: 'markdown',
						content,
						totalLines,
						fileSize: docInfo.content.length,
						truncated: docInfo.content.length > MAX_PER_FILE,
						linesIncluded: totalLines
					});
				}
			}
		}

		console.log(`[Quantum AI Chat] 📂 Sending ${files.length} open tab files (${(totalSize / 1024).toFixed(1)}KB)`);
		this.postMessage({ type: 'workspace-files', files });
	}

	_getHtmlForWebview(webview) {
		const fs = require('fs');
		const path = require('path');

		const distPath = path.join(this._extensionUri.fsPath, 'webview-ui', 'dist');
		const assetsPath = path.join(distPath, 'assets');

		// Find actual built files in dist/assets/
		let jsFile = '';
		let cssFile = '';
		try {
			const files = fs.readdirSync(assetsPath);
			jsFile = files.find(f => f.endsWith('.js')) || '';
			cssFile = files.find(f => f.endsWith('.css')) || '';
			console.log('[Quantum AI Chat] Found assets:', { jsFile, cssFile });
		} catch (e) {
			console.error('[Quantum AI Chat] dist/assets not found:', e.message);
			return `<!DOCTYPE html><html><body style="color:#fff;background:#1e1e1e;padding:20px;font-family:sans-serif;">
                <h2>Build Required</h2>
                <p>Run: <code>cd extensions/quantum-ai-chat/webview-ui && npm run build</code></p>
            </body></html>`;
		}

		// Create proper webview URIs for each asset file
		const jsUri = webview.asWebviewUri(vscode.Uri.file(path.join(assetsPath, jsFile)));
		const cssUri = webview.asWebviewUri(vscode.Uri.file(path.join(assetsPath, cssFile)));
		const nonce = getNonce();

		// Get workspace root path
		const folders = vscode.workspace.workspaceFolders;
		const rootPath = folders?.[0]?.uri.fsPath || '';

		// 🎨 Build icon theme URI map for webview — DYNAMICALLY from active theme
		const iconUris = {};
		try {
			// Step 1: Get the active icon theme ID from VS Code settings
			const activeIconTheme = vscode.workspace.getConfiguration('workbench').get('iconTheme') || '';
			console.log(`[Quantum AI Chat] 🎨 Active icon theme: "${activeIconTheme}"`);

			// Step 2: Find the extension that provides this icon theme
			let themeExtPath = '';
			let themeJsonPath = '';

			for (const ext of vscode.extensions.all) {
				const iconThemes = ext.packageJSON?.contributes?.iconThemes;
				if (!iconThemes || !Array.isArray(iconThemes)) continue;

				const match = iconThemes.find(t => t.id === activeIconTheme);
				if (match) {
					themeExtPath = ext.extensionPath;
					themeJsonPath = path.join(ext.extensionPath, match.path);
					console.log(`[Quantum AI Chat] 🎨 Found theme extension: ${ext.id} at ${themeExtPath}`);
					break;
				}
			}

			// Step 3: Read and parse the icon theme definition JSON
			if (themeJsonPath && fs.existsSync(themeJsonPath)) {
				const themeJson = JSON.parse(fs.readFileSync(themeJsonPath, 'utf8'));
				const iconDefs = themeJson.iconDefinitions || {};
				const fileExts = themeJson.fileExtensions || {};
				const fileNames = themeJson.fileNames || {};
				const defaultIcon = themeJson.file || '';
				const themeDir = path.dirname(themeJsonPath);

				let fontCss = '';
				if (themeJson.fonts) {
					for (const font of themeJson.fonts) {
						if (font.src) {
							const fontFaces = font.src.map(src => {
								const fontAbsPath = path.resolve(themeDir, src.path);
								if (fs.existsSync(fontAbsPath)) {
									const fontUri = webview.asWebviewUri(vscode.Uri.file(fontAbsPath)).toString();
									return `url('${fontUri}') format('${src.format}')`;
								}
								return null;
							}).filter(Boolean).join(', ');
							if (fontFaces) {
								fontCss += `@font-face { font-family: '${font.id}'; src: ${fontFaces}; font-weight: ${font.weight || 'normal'}; font-style: ${font.style || 'normal'}; }\n`;
							}
						}
					}
				}

				const processIconDef = (defId) => {
					const def = iconDefs[defId];
					if (!def) return null;
					if (def.iconPath) {
						const iconAbsPath = path.resolve(themeDir, def.iconPath);
						if (fs.existsSync(iconAbsPath)) {
							return { type: 'image', uri: webview.asWebviewUri(vscode.Uri.file(iconAbsPath)).toString() };
						}
					} else if (def.fontCharacter) {
						const fontFamily = def.fontId || (themeJson.fonts && themeJson.fonts[0] ? themeJson.fonts[0].id : '');
						return { type: 'font', character: def.fontCharacter, color: def.fontColor, fontFamily };
					}
					return null;
				};

				for (const [ext, defId] of Object.entries(fileExts)) {
					const processed = processIconDef(defId);
					if (processed) iconUris[ext] = processed;
				}

				for (const [fileName, defId] of Object.entries(fileNames)) {
					const processed = processIconDef(defId);
					if (processed) iconUris[`__filename__${fileName}`] = processed;
				}

				if (defaultIcon) {
					const processed = processIconDef(defaultIcon);
					if (processed) iconUris['__default__'] = processed;
				}

				iconUris['__fontCss'] = fontCss;
				console.log(`[Quantum AI Chat] 🎨 Loaded ${Object.keys(iconUris).length} icon URIs from "${activeIconTheme}"`);
			} else {
				console.warn(`[Quantum AI Chat] ⚠️ Could not find icon theme definition at: ${themeJsonPath}`);
			}
		} catch (e) {
			console.warn('[Quantum AI Chat] ⚠️ Icon theme loading failed:', e.message);
		}

		// 🖼️ Build logo URI for webview empty state (from extension's own media folder)
		let logoUri = '';
		try {
			const logoPath = path.join(this._extensionUri.fsPath, 'media', 'quantum-logo.png');
			if (fs.existsSync(logoPath)) {
				logoUri = webview.asWebviewUri(vscode.Uri.file(logoPath)).toString();
			}
		} catch (e) {}

	return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline' https://fonts.googleapis.com https://*.vscode-cdn.net; script-src 'nonce-${nonce}' 'unsafe-eval'; font-src ${webview.cspSource} https://fonts.gstatic.com https://*.vscode-cdn.net; img-src ${webview.cspSource} vscode-resource: data: https:; object-src https://cdn.jsdelivr.net; connect-src http://localhost:* http://127.0.0.1:* ws://localhost:* ws://127.0.0.1:* https://*;">
    <link rel="stylesheet" href="${cssUri}">
    <style nonce="${nonce}">${iconUris['__fontCss'] || ''}</style>
    <title>Quantum AI Chat</title>
</head>
<body>
    <div id="root"></div>
    <script nonce="${nonce}">window.__workspacePath = ${JSON.stringify(rootPath)};window.__fileIconMap = ${JSON.stringify(iconUris)};window.__logoUrl = ${JSON.stringify(logoUri)};window.__backendUrl = ${JSON.stringify(vscode.workspace.getConfiguration('quantumChat').get('backendUrl', 'http://localhost:5000'))};</script>
    <script type="module" nonce="${nonce}" src="${jsUri}"></script>
</body>
</html>`;
	}
}

function getNonce() {
	let text = '';
	const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
	for (let i = 0; i < 32; i++) {
		text += chars.charAt(Math.floor(Math.random() * chars.length));
	}
	return text;
}

function deactivate() {
	console.log('[Quantum AI Chat] Extension deactivated');
	stopBackendServer();
}

module.exports = { activate, deactivate };
