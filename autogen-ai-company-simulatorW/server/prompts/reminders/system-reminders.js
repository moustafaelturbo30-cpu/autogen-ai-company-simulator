// server/prompts/reminders/system-reminders.js
// ═══════════════════════════════════════════════════════════════════
// 🔔 SYSTEM REMINDERS — Dynamic Context-Aware Reminders
// Inspired by Claude Code (~40 system reminders injected per context)
// ═══════════════════════════════════════════════════════════════════

/**
 * Build dynamic reminders based on current context.
 * Each reminder activates only when its condition is met.
 *
 * @param {Object} opts - Context options
 * @param {Array} opts.projectFiles - Open files [{file, content, size}]
 * @param {string} opts.intent - User intent (chat, build, modify, debug, ...)
 * @param {string} opts.agentKey - Current agent key
 * @param {number} opts.messageCount - Message count in current conversation
 * @param {string} opts.workspacePath - Project path
 * @returns {string} - Assembled reminders (empty if none needed)
 */
export function buildSystemReminders(opts = {}) {
	const {
		projectFiles = [],
		intent = 'chat',
		agentKey = 'genius',
		messageCount = 0,
		workspacePath = ''
	} = opts;

	const reminders = [];

	// 1. Large files — use <edit> instead of <file>
	const largeFiles = projectFiles.filter(f => {
		const lines = (f.content || '').split('\n').length;
		return lines > 200;
	});
	if (largeFiles.length > 0) {
		const fileNames = largeFiles.map(f => f.file).join(', ');
		reminders.push(
			`Large files attached (${fileNames}): Use <edit> to modify specific lines only. ` +
			`Do NOT rewrite the entire file with <file> — it wastes tokens and may break existing code.`
		);
	}

	// 2. Config files — don't modify without confirmation
	const CONFIG_FILES = ['package.json', 'tsconfig.json', 'tsconfig.app.json', 'vite.config.ts',
		'vite.config.js', '.env', '.env.local', 'next.config.js', 'next.config.mjs',
		'webpack.config.js', 'eslint.config.js', '.eslintrc.json', 'tailwind.config.js'];

	const configFiles = projectFiles.filter(f =>
		CONFIG_FILES.some(cfg => (f.file || '').toLowerCase().endsWith(cfg))
	);
	if (configFiles.length > 0) {
		reminders.push(
			`Config files open (${configFiles.map(f => f.file).join(', ')}): ` +
			`Do NOT modify unless the user explicitly asked. ` +
			`A bad config change can break the entire build or dev environment.`
		);
	}

	// 3. CSS files — don't break existing styles
	const cssFiles = projectFiles.filter(f =>
		(f.file || '').match(/\.(css|scss|less|styled)$/i)
	);
	if (cssFiles.length > 0) {
		reminders.push(
			`CSS files open: Don't replace existing selectors without understanding their impact. ` +
			`Make sure any class you remove or rename isn't used elsewhere. Use <edit> for specific rules.`
		);
	}

	// 4. Many files — focus on the most relevant
	if (projectFiles.length > 4) {
		reminders.push(
			`Multiple files open (${projectFiles.length}): Focus on the file most relevant to the user's request. ` +
			`Don't try to modify all files at once.`
		);
	}

	// 5. Long conversation — summarize before continuing
	if (messageCount > 15) {
		reminders.push(
			`Long conversation (${messageCount} messages): Summarize what's been accomplished in 2-3 points before continuing. ` +
			`This helps the user stay on the same page and reduces confusion.`
		);
	}

	// 6. Debug mode — find root cause
	if (intent === 'debug') {
		reminders.push(
			`Debug mode: Search for the root cause, not symptoms. ` +
			`Read the full stack trace. Trace data flow from the error point upward. ` +
			`Max 3 fix attempts — then explain the issue clearly.`
		);
	}

	// 7. Build mode — plan before starting
	if (intent === 'build') {
		reminders.push(
			`Build mode: For large projects (4+ files), ` +
			`start by listing the required files and creation order. ` +
			`Foundation files first (utils, types, config) then components then assembly.`
		);
	}

	// 8. Modify with no files — read first
	if (intent === 'modify' && projectFiles.length === 0) {
		reminders.push(
			`User wants to modify but no files are attached in context! ` +
			`Read the file first: <cmd>cat -n path/to/file.js</cmd> ` +
			`→ You'll get the file with line numbers (1: ..., 2: ...) ` +
			`→ Use those numbers in <edit startLine="X" endLine="Y">`
		);
	}

	// 8.5. Workspace available — remind about capabilities
	if (workspacePath && (intent === 'modify' || intent === 'debug' || intent === 'build')) {
		reminders.push(
			`Full project available at: ${workspacePath} ` +
			`→ Read any file: <cmd>cat -n path/to/file</cmd> ` +
			`→ Search anything: <cmd>grep -rn "keyword" src/</cmd> ` +
			`→ Browse structure: <cmd>find . -name "*.tsx" -not -path "*/node_modules/*"</cmd>`
		);
	}

	// 9. Test files — don't break tests
	const testFiles = projectFiles.filter(f =>
		(f.file || '').match(/\.(test|spec)\.(js|ts|jsx|tsx)$/i)
	);
	if (testFiles.length > 0) {
		reminders.push(
			`Test files open: If modifying production code, make sure tests still pass. ` +
			`If you break a test → fix it alongside the change, not after.`
		);
	}

	// No reminders — return empty (save tokens)
	if (reminders.length === 0) return '';

	return `<system_reminders>
Contextual reminders (${reminders.length}):
${reminders.map((r, i) => `  ${i + 1}. ${r}`).join('\n')}
</system_reminders>
`;
}
