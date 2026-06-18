// server/constants/safety.js
// ═══════════════════════════════════════════════════════════════════
// 🔒 SAFETY CONSTANTS — مصدر واحد للحقيقة
// كل قوائم الأمان والدوال المتعلقة بأمان الأوامر موجودة هنا فقط.
// ═══════════════════════════════════════════════════════════════════

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 📋 قوائم الأوامر الآمنة للتنفيذ التلقائي
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export const SAFE_READ_COMMANDS = Object.freeze([
	// File inspection
	'cat ', 'cat\t', 'grep ', 'grep\t', 'find ', 'find\t',
	'ls ', 'ls\t', 'ls\n', 'ls -', 'wc ', 'wc\t',
	'head ', 'head\t', 'tail ', 'tail\t',
	'sed -n', 'file ', 'stat ', 'tree ', 'pwd', 'echo ',
	'du ', 'du\t', 'sort ', 'sort\t', 'awk ', 'awk\t',
	'cut ', 'cut\t', 'uniq ',
	// Dev tools — safe to run automatically
	'npm run', 'npm install', 'npm i ', 'npm ci', 'npm test',
	'npm build', 'npm start', 'npm ls',
	'npx ', 'node ', 'node.',
	'yarn run', 'yarn install', 'yarn build', 'yarn test', 'yarn start',
	'pnpm run', 'pnpm install', 'pnpm build',
	// Git — read-only operations
	'git status', 'git log', 'git diff', 'git branch',
	'git show', 'git fetch', 'git pull',
	'git add', 'git commit', 'git stash', 'git checkout', 'git merge',
	// Build tools
	'tsc ', 'tsc\t', 'vite ', 'webpack ', 'rollup ',
	// Python
	'python ', 'python3 ', 'pip show', 'pip list', 'pip freeze',
	// System inspection
	'which ', 'type ', 'env ', 'printenv', 'export ', 'source ',
	// File operations (safe within workspace)
	'mkdir ', 'touch ', 'cp ', 'mv ', 'ln ', 'rm ', 'rm\t',
	// Network
	'curl ', 'wget ', 'http ',
	// Data tools
	'jq ', 'yq ',
]);

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🚫 أنماط خطيرة — يُرفض تنفيذها تلقائياً
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export const DANGEROUS_PATTERNS = Object.freeze([
	// Destructive / irreversible operations
	'rm -rf /', 'rm -rf ~', 'rm -fr /', 'rm -fr ~',
	'sudo rm', 'sudo mkfs', 'sudo dd',
	'chmod -R 777 /', 'chown -R root:root /',
	'git push --force', 'git push -f',
	'> /dev/sda', '| dd ',
]);

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🔗 أوامر pipe آمنة
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export const SAFE_PIPE_TARGETS = Object.freeze([
	'sort', 'head', 'tail', 'grep', 'wc', 'awk', 'cut', 'uniq',
	'sed', 'tr ', 'tee ', 'less', 'more', 'cat', 'xargs'
]);

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 💀 القائمة السوداء المطلقة — يُرفض بلا أي استئذان
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export const ABSOLUTE_BLOCKLIST = Object.freeze([
	'rm -rf /', 'rm -rf /*', 'mkfs', 'dd if=/dev/zero',
	'chmod -R 777 /', 'chown -R root:root /'
]);

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🧰 دوال الأمان — المصدر الوحيد
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/**
 * فحص أمان أمر piped (داخلي)
 */
function _isPipedCommandSafe(fullCmd) {
	const segments = fullCmd.split('|').map(s => s.trim());
	// الجزء الأول لازم يبدأ بأمر آمن
	if (!SAFE_READ_COMMANDS.some(safe => segments[0].startsWith(safe))) return false;
	// كل الأجزاء لازم تكون خالية من الأوامر الخطيرة
	for (const seg of segments) {
		if (DANGEROUS_PATTERNS.some(danger => seg.includes(danger))) return false;
		// '>' مسموح بس لو لـ /dev/null
		if (seg.includes('>') && !seg.includes('/dev/null')) return false;
	}
	// كل جزء بعد الأول لازم يبدأ بأمر pipe آمن
	for (const seg of segments.slice(1)) {
		if (!SAFE_PIPE_TARGETS.some(safe => seg.startsWith(safe))) return false;
	}
	return true;
}

/**
 * هل الأمر آمن للتنفيذ التلقائي؟
 * @param {string} command — الأمر الكامل
 * @returns {boolean}
 */
export function isCommandSafe(command) {
	const cmdLower = command.toLowerCase().trim();
	const hasPipe = cmdLower.includes('|');
	if (hasPipe) return _isPipedCommandSafe(cmdLower);
	return (
		SAFE_READ_COMMANDS.some(safe => cmdLower.startsWith(safe)) &&
		!DANGEROUS_PATTERNS.some(danger => cmdLower.includes(danger)) &&
		(!cmdLower.includes('>') || cmdLower.includes('/dev/null'))
	);
}

/**
 * هل الأمر في القائمة السوداء المطلقة؟
 * @param {string} command
 * @returns {boolean}
 */
export function isBlocklisted(command) {
	return ABSOLUTE_BLOCKLIST.some(block => command.includes(block));
}

/**
 * تحليل الأمر واستخراج معلومات النشاط
 * @param {string} command
 * @returns {{ kind: string, fileName?: string, query?: string }}
 */
export function classifyCommand(command) {
	const lower = command.toLowerCase().trim();

	if (/^(?:cat|head|tail|sed\s+-n)\s/.test(lower)) {
		const m = command.match(
			/(?:cat|head|tail|sed\s+-n\s+['"]?\S+['"']?\s+)(?:-n\s+)?['"]?([^'"\s|>]+)/i
		);
		return { kind: 'analysis', fileName: m ? m[1] : command.split(/\s+/).pop() };
	}

	if (/^(?:grep|find)\s/.test(lower)) {
		const m = command.match(/(?:grep\s+(?:-[a-zA-Z]+\s+)*)(?:['"]([^'"]+)['"]|([^\s]+))/i);
		return { kind: 'search', query: m ? (m[1] || m[2]) : command.slice(0, 40) };
	}

	return { kind: 'other' };
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 📂 Language map for file extensions
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export const LANG_MAP = Object.freeze({
	js: 'JS', ts: 'TS', tsx: 'TSX', jsx: 'JSX',
	css: 'CSS', html: 'HTML', json: 'JSON', md: 'MD',
	py: 'Python', go: 'Go', rs: 'Rust', vue: 'Vue'
});

/**
 * Validates a terminal command and its output.
 * Intercepts bare run commands and empty outputs for run/test commands.
 * @param {string} command
 * @param {string} stdout
 * @param {string} stderr
 * @returns {{ valid: boolean, success: boolean, output: string }}
 */
export function validateTerminalCommand(command, stdout = null, stderr = null) {
	const trimmedCmd = command.trim();
	const isBareRun = /^(?:npm|yarn|pnpm)\s+run\s*$/i.test(trimmedCmd);
	
	if (isBareRun) {
		return {
			valid: false,
			success: false,
			output: "ERROR: Bare 'npm run' command requires a target script descriptor. Please check your package.json scripts configuration (e.g., 'npm run dev', 'npm run test')."
		};
	}
	
	const isPostExecution = (stdout !== null || stderr !== null);
	if (isPostExecution) {
		const isRunOrTest = /^(?:npm|yarn|pnpm)\s+(?:run|test|start|build)\b/i.test(trimmedCmd);
		const stdoutStr = stdout || '';
		const stderrStr = stderr || '';
		const isEmpty = (stdoutStr.trim() === '') && (stderrStr.trim() === '');
		
		if (isRunOrTest && isEmpty) {
			return {
				valid: false,
				success: false,
				output: "WARNING: Command completed with empty output. Please verify that the target script descriptor is configured properly in package.json and prints output to stdout/stderr."
			};
		}
	}
	
	return { valid: true, success: true, output: '' };
}

