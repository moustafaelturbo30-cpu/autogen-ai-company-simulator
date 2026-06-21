// server/routes/stream-tools.js
// ═══════════════════════════════════════════════════════════════════
// 🛠️ STREAM TOOLS — دوال مشتركة لمعالجة أدوات الوكيل
// تجمع كل logic الأمان والتنفيذ في مكان واحد
// ═══════════════════════════════════════════════════════════════════

import {
	isCommandSafe,
	isBlocklisted,
	classifyCommand,
	LANG_MAP
} from '../constants/safety.js';

function countContentLines(content) {
	return content.length === 0 ? 0 : content.split('\n').length;
}

import pathM from 'path';

/**
 * 🛡️ Sanitize file paths to prevent directory traversal outside workspace
 */
export function sanitizeFilePath(filePath, workspacePath) {
	const safeWorkspace = pathM.resolve(workspacePath || process.cwd());
	
	// 1. Normalize slashes
	let cleanPath = filePath.replace(/\\/g, '/');
	
	// 2. Strip Windows drive letters (e.g. C:/ or D:/)
	cleanPath = cleanPath.replace(/^[A-Za-z]:\/?/, '');
	
	// 3. If the path contains the workspace folder name, extract the relative part
	const workspaceDirName = pathM.basename(safeWorkspace);
	const idx = cleanPath.indexOf(`/${workspaceDirName}/`);
	if (idx !== -1) {
		cleanPath = cleanPath.substring(idx + workspaceDirName.length + 2);
	} else if (cleanPath.startsWith(`${workspaceDirName}/`)) {
		cleanPath = cleanPath.substring(workspaceDirName.length + 1);
	}
	
	// Resolve the requested path against the workspace
	const absolutePath = pathM.resolve(safeWorkspace, cleanPath);
	
	// Ensure the resolved path strictly starts with the workspace path
	if (!absolutePath.startsWith(safeWorkspace)) {
		throw new Error(`[Security] Path traversal attempt detected: filePath=${filePath} (cleaned=${cleanPath}), workspacePath=${safeWorkspace}`);
	}
	return absolutePath;
}

// Safety functions imported from safety.js

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 💻 تنفيذ الأوامر — الدالة الموحدة
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/**
 * 💻 اطلب موافقة المستخدم على الأمر — يوقف الـ pipeline حتى يرد
 * كل الأوامر تحتاج موافقة، والـ pipeline ينتظر فعلياً عبر Promise
 */
export async function executeOrApproveCommand(command, ctx) {
	const { sendSSE, streamChunk, workspacePath, agentId, agentName, sid } = ctx || {};
	let pendingTerminalCommands = ctx?.pendingTerminalCommands;

	// 🛡️ Guard against missing context
	if (!pendingTerminalCommands) {
		console.warn('[SERVER] ⚠️ ctx.pendingTerminalCommands was undefined in executeOrApproveCommand! Refusing command execution.');
		return { command, output: `[Error] Context error: pendingTerminalCommands map not provided for session.`, success: false };
	}

	// 1. فحص القائمة السوداء المطلقة — يُرفض بلا استئذان
	if (isBlocklisted(command)) {
		console.log(`[SERVER] 💣 Blocked catastrophic command: ${command}`);
		return { command, output: `[Security] Blocked: ${command}`, success: false };
	}

	// 2. أنشئ Promise يُحلّ لما يرد المستخدم
	const cmdId = `cmd_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
	let resolveApproval;
	const approvalPromise = new Promise(resolve => { resolveApproval = resolve; });

	// 3. Smart Timeout: disabled (0)
	let smartTimeout = 0;

	// 4. خزّن البيانات مع الـ resolver
	pendingTerminalCommands.set(cmdId, {
		command,
		cwd: workspacePath || process.cwd(),
		sessionId: sid,
		resolve: resolveApproval,
		timeoutMs: smartTimeout
	});

	// 5. أرسل بطاقة الموافقة للـ UI
	console.log(`[SERVER] ⏳ Awaiting user approval for: ${command} (id: ${cmdId}, timeout: ${smartTimeout/1000}s)`);
	if (typeof sendSSE === 'function') {
		sendSSE({
			type: 'terminal_request',
			command,
			cmdId,
			cwd: workspacePath || process.cwd(),
			agentId,
			agentName,
			timeoutMs: smartTimeout
		});
	} else {
		console.warn(`[SERVER] ⚠️ sendSSE was not provided in context. Command ${command} will hang waiting for approval!`);
	}

	// 5. انتظر قرار المستخدم — الـ pipeline يتوقف هنا فعلياً
	const result = await approvalPromise;
	return result;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 📄 إنشاء ملف — الدالة الموحدة
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/**
 * إنشاء ملف جديد على القرص وإرسال الأحداث
 * @returns {{ file: string, message: string, success: boolean }}
 */
export async function handleFileCreation(filePath, fileContent, ctx) {
	const { sendSSE, streamChunk, workspacePath, agentId, agentName, nativeApply } = ctx;

	const linesCount = countContentLines(fileContent);
	const ext = filePath.split('.').pop() || '';
	const language = LANG_MAP[ext] || ext.toUpperCase();

	let linesRemoved = 0;
	let absolutePath = '';
	try {
		absolutePath = sanitizeFilePath(filePath, workspacePath);
		const fsNative = await import('fs');
		if (fsNative.existsSync(absolutePath)) {
			const oldContent = fsNative.readFileSync(absolutePath, 'utf-8');
			linesRemoved = countContentLines(oldContent);
		}
	} catch (e) {
		// Ignore if unable to read old file or if traversal detected
		if (e.message.includes('traversal')) {
			return { file: filePath, message: `[failed] ${e.message}`, success: false };
		}
	}

	if (nativeApply) {
		sendSSE({ type: 'agent_created', path: filePath, file: filePath, content: fileContent, linesAdded: linesCount, linesRemoved, language, agentId, agentName });
		return { file: filePath, message: `[native-apply] Create intent emitted for ${filePath}.`, success: true };
	}

	// Write the file on disk for legacy webview clients.
	let fsMsg = '';
	let success = true;
	try {
		const pathM = await import('path');
		const fsP = await import('fs/promises');
		if (!absolutePath) absolutePath = sanitizeFilePath(filePath, workspacePath);
		await fsP.mkdir(pathM.dirname(absolutePath), { recursive: true });
		await fsP.writeFile(absolutePath, fileContent, 'utf-8');
		fsMsg = `[success] Created ${filePath}.`;
	} catch (fsErr) {
		console.error(`[SERVER] FS Write Error:`, fsErr);
		fsMsg = `[failed] Could not create ${filePath}: ${fsErr.message}`;
		success = false;
	}

	sendSSE({ type: 'file_stream_start', agentName: agentName || agentId, path: filePath });
	sendSSE({ type: 'agent_created', path: filePath, file: filePath, content: fileContent, linesAdded: linesCount, linesRemoved, language, agentId, agentName });
	sendSSE({ type: 'file_stream_complete', path: filePath, content: fileContent, linesAdded: linesCount });

	return { file: filePath, message: fsMsg, success };
}

// ------------------------------------------------------------
// File edit handling
// ------------------------------------------------------------

/**
 * Edit selected lines and emit events
 * @returns {{ file: string, message: string, success: boolean }}
 */
export async function handleFileEdit(editPath, editContent, startLine, endLine, ctx) {
	const { sendSSE, streamChunk, workspacePath, agentId, agentName, nativeApply } = ctx;

	const linesAdded = countContentLines(editContent);
	const linesRemoved = endLine - startLine + 1;
	const ext = editPath.split('.').pop() || '';
	const language = LANG_MAP[ext] || ext.toUpperCase();

	if (nativeApply) {
		sendSSE({ type: 'agent_edited', path: editPath, file: editPath, content: editContent, startLine, endLine, linesAdded, linesRemoved, language, agentId, agentName, label: `${language} ${editPath} +${linesAdded} -${linesRemoved}` });
		return { file: editPath, message: `[native-apply] Edit intent emitted for ${editPath}.`, success: true };
	}

	// Apply the edit on disk for legacy webview clients.
	let fsMsg = '';
	let success = true;
	try {
		const fsP = await import('fs/promises');
		const absolutePath = sanitizeFilePath(editPath, workspacePath);
		const currentContent = await fsP.readFile(absolutePath, 'utf-8');
		const lines = currentContent.split('\n');
		const startIdx = Math.max(0, startLine - 1);
		const endIdx = Math.min(lines.length, endLine);
		const removedContent = lines.slice(startIdx, endIdx).join('\n');
		const newLines = [...lines.slice(0, startIdx), editContent, ...lines.slice(endIdx)];
		await fsP.writeFile(absolutePath, newLines.join('\n'), 'utf-8');
		fsMsg = `[success] Edited ${editPath} lines ${startLine}-${endLine}.\n\n[agent preview only] Removed lines:\n\`\`\`\n${removedContent}\n\`\`\``;
	} catch (fsErr) {
		console.error(`[SERVER] FS Edit Error:`, fsErr);
		fsMsg = `[failed] Could not edit ${editPath}: ${fsErr.message}`;
		success = false;
	}

	sendSSE({ type: 'agent_analyzed', agentId, agentName, file: editPath, language, startLine, endLine, label: `${language} ${editPath}#L${startLine}-${endLine}` });
	sendSSE({ type: 'agent_edited', path: editPath, file: editPath, content: editContent, startLine, endLine, linesAdded, linesRemoved, language, agentId, agentName, label: `${language} ${editPath} +${linesAdded} -${linesRemoved}` });

	return { file: editPath, message: fsMsg, success };
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 📄 Markdown code-block fallback — when the model dumps ```html in chat
// instead of using <file> tags or write_to_file tools
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// PHASE FIX: توسيع القائمة لتشمل كل اللغات الشائعة + كشف اسم الملف
// من السياق (مثلاً سطر "// file: App.tsx" أو comment قبل الكود).
// الهدف: أي كود في الشات يتحوّل لملف في المحرر بدل ما يظهر كنص.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

const MARKDOWN_LANG_FILES = {
	// Web frontend
	html: 'index.html',
	htm: 'index.html',
	css: 'styles.css',
	scss: 'styles.scss',
	sass: 'styles.scss',
	less: 'styles.less',
	// JavaScript family
	javascript: 'app.js',
	js: 'app.js',
	mjs: 'module.js',
	cjs: 'config.cjs',
	typescript: 'app.ts',
	ts: 'app.ts',
	tsx: 'App.tsx',
	jsx: 'App.jsx',
	vue: 'App.vue',
	svelte: 'App.svelte',
	// Data / config
	json: 'data.json',
	yaml: 'config.yaml',
	yml: 'config.yml',
	xml: 'data.xml',
	toml: 'config.toml',
	env: '.env',
	// Backend / systems
	python: 'main.py',
	py: 'main.py',
	go: 'main.go',
	rs: 'main.rs',
	rust: 'main.rs',
	java: 'Main.java',
	kt: 'Main.kt',
	kotlin: 'Main.kt',
	php: 'index.php',
	rb: 'main.rb',
	ruby: 'main.rb',
	csharp: 'Program.cs',
	cs: 'Program.cs',
	cpp: 'main.cpp',
	cc: 'main.cpp',
	cxx: 'main.cpp',
	c: 'main.c',
	h: 'header.h',
	hpp: 'header.hpp',
	// Shell / scripting
	sh: 'script.sh',
	bash: 'script.sh',
	zsh: 'script.sh',
	powershell: 'script.ps1',
	ps1: 'script.ps1',
	bat: 'script.bat',
	cmd: 'script.bat',
	// Database
	sql: 'schema.sql',
	// Docs / misc
	md: 'README.md',
	markdown: 'README.md',
	text: 'notes.txt',
	plain: 'notes.txt',
	dockerfile: 'Dockerfile',
	makefile: 'Makefile',
	// Graphics
	svg: 'icon.svg',
	glsl: 'shader.glsl',
};

/**
 * محاولة استخراج اسم الملف من سياق كود الـ LLM.
 * يدعم الأنماط الشائعة:
 *   // file: src/App.tsx
 *   // path: components/Button.tsx
 *   # filename: main.py
 *   <!-- file: index.html -->
 *   <!-- filename: style.css -->
 * @param {string} codeContent - محتوى الكود
 * @param {string} fallbackLang - اللغة لو مفيش اسم صريح
 * @returns {string|null} اسم الملف النسبي أو null
 */
function _extractFileNameFromContext(codeContent, fallbackLang) {
	if (!codeContent) return null;
	// نفحص أول 5 أسطر فقط (التعليقات التوضيحية عادة في المقدمة)
	const head = codeContent.split('\n').slice(0, 5).join('\n');

	// الأنماط المدعومة (مع/بدون مسافات، علامات اقتباس اختيارية)
	const patterns = [
		/(?:\/\/|#|<!--|\/\*)\s*(?:file|filename|path|filepath|ملف|مسار)\s*[:=]\s*["']?([^\s"'<>*|]+)["']?/i,
		/(?:\/\/|#|<!--|\/\*)\s*(?:save|create|write|اكتب|أنشئ|احفظ|انشاء)\s+(?:as|to|in|في|باسم)?\s*["']?([^\s"'<>*|]+\.[a-zA-Z0-9]+)["']?/i,
	];

	for (const pattern of patterns) {
		const match = head.match(pattern);
		if (match && match[1]) {
			const name = match[1].trim();
			// تنظيف بسيط: نمنع المسارات المطلقة / traversal
			if (/[<>:"|?*]/.test(name)) return null;
			return name.replace(/^[/\\]+/, '').replace(/\.\.[/\\]/g, '');
		}
	}

	return null;
}

/**
 * Extract fenced code blocks from assistant text and emit file intents.
 *
 * PHASE FIX — قواعد الكشف الذكية:
 *   1. لو الكود فيه تعليق "file: X.tsx" → نستخدم اسم الملف ده
 *   2. لو مفيش → نستخدم الخريطة MARKDOWN_LANG_FILES
 *   3. الـ blocks القصيرة جداً (< 50 حرف) بن تجاهلها (غالباً أمثلةinline)
 *   4. الـ blocks اللي لغتها مش معروفة + قصيرة → بن تجاهلها (مش كود حقيقي)
 *   5. الـ blocks اللي لغتها معروفة + محتوى كبير → ملف في المحرر
 *
 * @returns {{ created: number }}
 */
export async function tryMarkdownFileFallback(fullResponse, ctx) {
	if (!fullResponse || typeof fullResponse !== 'string') return { created: 0 };

	const blockRe = /```([a-zA-Z0-9+#.-]*)\s*\n([\s\S]*?)```/g;
	const langCounts = new Map();
	const filesToCreate = [];
	let match;

	// عتبة الحد الأدنى لاعتبار الكود "ملف حقيقي" مش مجرد مثال inline
	const MIN_FILE_CONTENT_LENGTH = 50;

	while ((match = blockRe.exec(fullResponse)) !== null) {
		const lang = (match[1] || '').toLowerCase().trim();
		const content = match[2].trim();

		// تجاهل الـ blocks الفارغة أو القصيرة جداً
		if (content.length < 30) continue;

		// ── 1) محاولة استخراج اسم الملف من سياق الكود ──
		let filePath = _extractFileNameFromContext(content, lang);

		// ── 2) لو مفيش اسم صريح، نستخدم الخريطة ──
		if (!filePath) {
			const baseName = MARKDOWN_LANG_FILES[lang];
			if (!baseName) {
				// لغة غير معروفة + كود قصير = غالباً مثال inline، تجاهل
				if (content.length < MIN_FILE_CONTENT_LENGTH) continue;
				// لغة غير معروفة + كود طويل = نحفظه بامتداد .txt احتياطي
				filePath = 'snippet.txt';
			} else {
				filePath = baseName;
			}
		}

		// ── 3) إدارة التكرار: لو نفس اسم الملف ظهر أكتر من مرة ──
		const count = langCounts.get(filePath) || 0;
		langCounts.set(filePath, count + 1);
		if (count > 0) {
			filePath = filePath.replace(/(\.[^.]+)$/, `-${count + 1}$1`);
		}

		filesToCreate.push({ filePath, content });
	}

	if (filesToCreate.length === 0) return { created: 0 };

	let created = 0;
	for (const { filePath, content } of filesToCreate) {
		const result = await handleFileCreation(filePath, content, ctx);
		if (result.success) created++;
	}

	return { created };
}
