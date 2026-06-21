// core/hooks.js
// ═══════════════════════════════════════════════════════════════════
// ⚡ Phase E: Event-Driven Hook System
// Registers handlers for file-save, git-commit, test-fail, etc.
// Enables proactive AI behaviors (auto-lint, auto-review, auto-fix)
// ═══════════════════════════════════════════════════════════════════

class HookSystem {
	constructor() {
		this.hooks = new Map();  // event → [{ handler, description, enabled }]
		this.history = [];       // last 50 triggered events
		this._maxHistory = 50;
	}

	/**
	 * 📝 Register a hook handler
	 */
	register(event, handler, description = '') {
		if (!this.hooks.has(event)) this.hooks.set(event, []);
		this.hooks.get(event).push({
			handler,
			description,
			enabled: true,
			triggerCount: 0
		});
		console.log(`[Hooks] ✅ Registered: ${event} → ${description || 'anonymous'}`);
	}

	/**
	 * ⚡ Trigger an event
	 */
	async trigger(event, context = {}) {
		const handlers = this.hooks.get(event) || [];
		const enabledHandlers = handlers.filter(h => h.enabled);

		if (enabledHandlers.length === 0) return;

		console.log(`[Hooks] ⚡ Triggering: ${event} (${enabledHandlers.length} handlers)`);

		const results = [];
		for (const h of enabledHandlers) {
			try {
				const result = await h.handler(context);
				h.triggerCount++;
				results.push({ description: h.description, success: true, result });
			} catch (e) {
				console.warn(`[Hooks] ⚠️ Handler failed for ${event}/${h.description}: ${e.message}`);
				results.push({ description: h.description, success: false, error: e.message });
			}
		}

		// Log to history
		this.history.unshift({
			event,
			timestamp: Date.now(),
			handlersRun: enabledHandlers.length,
			results
		});
		if (this.history.length > this._maxHistory) this.history.pop();

		return results;
	}

	/**
	 * 🔇 Enable/disable a specific hook
	 */
	setEnabled(event, description, enabled) {
		const handlers = this.hooks.get(event) || [];
		const handler = handlers.find(h => h.description === description);
		if (handler) {
			handler.enabled = enabled;
			console.log(`[Hooks] ${enabled ? '✅' : '🔇'} ${event}/${description}`);
		}
	}

	/**
	 * 📊 Get registered hooks info
	 */
	getInfo() {
		const info = {};
		for (const [event, handlers] of this.hooks) {
			info[event] = handlers.map(h => ({
				description: h.description,
				enabled: h.enabled,
				triggerCount: h.triggerCount
			}));
		}
		return { hooks: info, historyCount: this.history.length };
	}
}

// Singleton
export const hooks = new HookSystem();

// ═══════════════════════════════════════════════════════════════════
// 📋 Register default hooks
// ═══════════════════════════════════════════════════════════════════

// 🔁 Auto-reindex on file save
hooks.register('file-saved', async (ctx) => {
	// This gets called from server.js when extension sends index-file request
	// ctx: { filePath, workspacePath }
	console.log(`[Hooks] 🔄 Auto-reindex triggered for: ${ctx.filePath?.split('/').pop()}`);
	// Actual reindexing is handled by the /api/codebase/index-file endpoint
}, 'auto-reindex');

// 🧪 Auto-detect test failures
hooks.register('terminal-result', async (ctx) => {
	// ctx: { command, output, exitCode }
	if (ctx.exitCode !== 0) {
		const isTestFail = /test|jest|vitest|mocha|pytest/i.test(ctx.command);
		if (isTestFail) {
			console.log(`[Hooks] 🧪 Test failure detected! Command: ${ctx.command}`);
			return { action: 'suggest-fix', testOutput: ctx.output };
		}
	}
}, 'test-failure-detector');

// 📊 Track terminal commands for Flow Awareness
hooks.register('terminal-result', async (ctx) => {
	// Imports are dynamic to avoid circular deps
	try {
		const { flowAwareness } = await import('./flow-awareness.js');
		flowAwareness.trackTerminal(ctx.command, ctx.output, ctx.exitCode, ctx.sessionId || ctx.sid);
	} catch (e) { /* flow-awareness not loaded yet */ }
}, 'flow-awareness-tracker');

export default hooks;
