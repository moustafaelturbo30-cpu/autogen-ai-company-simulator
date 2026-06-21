// core/flow-awareness.js
// ═══════════════════════════════════════════════════════════════════
// 🌊 Phase D: Flow Awareness Engine
// Tracks user's workflow context: clipboard, terminal, edits, intent
// Builds ambient context to inject into agent prompts
// ═══════════════════════════════════════════════════════════════════

const MAX_HISTORY = 20;

class FlowAwareness {
	constructor() {
		this.sessions = new Map(); // sessionId -> sessionData
	}

	_getSession(sid) {
		const sessionKey = sid || 'default-session';
		if (!this.sessions.has(sessionKey)) {
			this.sessions.set(sessionKey, {
				clipboardHistory: [],
				terminalHistory: [],
				editHistory: [],
				visitedFiles: [],
				inferredIntent: null,
				intentConfidence: 0
			});
		}
		return this.sessions.get(sessionKey);
	}

	/**
	 * 📋 Track clipboard content
	 */
	trackClipboard(text, sid) {
		if (!text || text.length < 3) return;
		const s = this._getSession(sid);
		// Avoid duplicates
		if (s.clipboardHistory[0]?.text === text) return;
		s.clipboardHistory.unshift({ text: text.substring(0, 500), timestamp: Date.now() });
		if (s.clipboardHistory.length > MAX_HISTORY) s.clipboardHistory.pop();
	}

	/**
	 * 🖥️ Track terminal command execution
	 */
	trackTerminal(command, output, exitCode, sid) {
		const s = this._getSession(sid);
		s.terminalHistory.unshift({
			command,
			output: (output || '').substring(0, 300),
			exitCode,
			timestamp: Date.now()
		});
		if (s.terminalHistory.length > MAX_HISTORY) s.terminalHistory.pop();

		// Infer intent from terminal
		this._inferFromTerminal(command, output, exitCode, s);
	}

	/**
	 * ✏️ Track file edits
	 */
	trackEdit(filePath, linesChanged, sid) {
		const s = this._getSession(sid);
		s.editHistory.unshift({
			file: filePath?.split('/').pop() || filePath,
			fullPath: filePath,
			linesChanged,
			timestamp: Date.now()
		});
		if (s.editHistory.length > MAX_HISTORY) s.editHistory.pop();

		// Infer intent from edits
		this._inferFromEdits(filePath, s);
	}

	/**
	 * 📂 Track visited files
	 */
	trackFileVisit(filePath, sid) {
		const s = this._getSession(sid);
		const name = filePath?.split('/').pop() || filePath;
		// Don't duplicate consecutive visits to same file
		if (s.visitedFiles[0]?.file === name) return;
		s.visitedFiles.unshift({ file: name, fullPath: filePath, timestamp: Date.now() });
		if (s.visitedFiles.length > MAX_HISTORY) s.visitedFiles.pop();
	}

	/**
	 * 🧠 Infer user intent from terminal activity
	 */
	_inferFromTerminal(command, output, exitCode, s) {
		const cmd = (command || '').toLowerCase();
		const out = (output || '').toLowerCase();

		if (exitCode !== 0 && exitCode !== undefined) {
			// Error in terminal → likely debugging
			s.inferredIntent = 'debugging';
			s.intentConfidence = 0.8;
			return;
		}

		if (cmd.includes('test') || cmd.includes('jest') || cmd.includes('vitest') || cmd.includes('mocha')) {
			s.inferredIntent = out.includes('fail') ? 'debugging' : 'testing';
			s.intentConfidence = 0.9;
		} else if (cmd.includes('npm install') || cmd.includes('yarn add') || cmd.includes('pnpm add')) {
			s.inferredIntent = 'building';
			s.intentConfidence = 0.7;
		} else if (cmd.includes('git') && (cmd.includes('commit') || cmd.includes('push'))) {
			s.inferredIntent = 'shipping';
			s.intentConfidence = 0.8;
		} else if (cmd.includes('lint') || cmd.includes('eslint') || cmd.includes('prettier')) {
			s.inferredIntent = 'refactoring';
			s.intentConfidence = 0.7;
		}
	}

	/**
	 * 🧠 Infer user intent from file edit patterns
	 */
	_inferFromEdits(filePath, s) {
		if (!filePath) return;
		const ext = filePath.split('.').pop()?.toLowerCase();

		if (['css', 'scss', 'less', 'styled'].some(e => filePath.includes(e))) {
			s.inferredIntent = 'styling';
			s.intentConfidence = 0.8;
		} else if (['test', 'spec', '__tests__'].some(s => filePath.includes(s))) {
			s.inferredIntent = 'testing';
			s.intentConfidence = 0.8;
		} else if (ext === 'md' || ext === 'txt') {
			s.inferredIntent = 'documenting';
			s.intentConfidence = 0.6;
		}

		// Check recent edit frequency — lots of edits = likely building
		const recentEdits = s.editHistory.filter(e => (Date.now() - e.timestamp) < 5 * 60 * 1000);
		if (recentEdits.length > 5 && !s.inferredIntent) {
			s.inferredIntent = 'building';
			s.intentConfidence = 0.6;
		}
	}

	/**
	 * 📊 Build comprehensive flow context for agent prompts
	 */
	buildFlowContext(sid) {
		const s = this._getSession(sid);
		const parts = [];

		// Intent
		if (s.inferredIntent) {
			parts.push(`🎯 Inferred Intent: ${s.inferredIntent} (${Math.round(s.intentConfidence * 100)}% confidence)`);
		}

		// Recent clipboard
		if (s.clipboardHistory.length > 0) {
			const clip = s.clipboardHistory[0];
			const ago = this._timeAgo(clip.timestamp);
			parts.push(`📋 Last Clipboard (${ago}): ${clip.text.substring(0, 100)}${clip.text.length > 100 ? '...' : ''}`);
		}

		// Recent terminal
		if (s.terminalHistory.length > 0) {
			const term = s.terminalHistory[0];
			const status = term.exitCode === 0 ? '✅' : '❌';
			parts.push(`🖥️ Last Terminal: ${status} ${term.command} ${term.exitCode !== 0 ? `(exit: ${term.exitCode})` : ''}`);
			if (term.exitCode !== 0 && term.output) {
				parts.push(`   Error: ${term.output.substring(0, 150)}`);
			}
		}

		// Recently edited files
		const recentEdits = s.editHistory.slice(0, 3);
		if (recentEdits.length > 0) {
			parts.push(`✏️ Recently Edited: ${recentEdits.map(e => `${e.file} (${this._timeAgo(e.timestamp)})`).join(', ')}`);
		}

		// Recently visited files
		const recentVisits = s.visitedFiles.slice(0, 5);
		if (recentVisits.length > 0) {
			parts.push(`📂 Recently Visited: ${recentVisits.map(e => e.file).join(', ')}`);
		}

		if (parts.length === 0) return '';
		return '\n\n🌊 ═══ Flow Context ═══\n' + parts.join('\n') + '\n═══ End Flow ═══\n';
	}

	/**
	 * ⏰ Helper: time ago string
	 */
	_timeAgo(timestamp) {
		const seconds = Math.round((Date.now() - timestamp) / 1000);
		if (seconds < 60) return `${seconds}s ago`;
		if (seconds < 3600) return `${Math.round(seconds / 60)}m ago`;
		return `${Math.round(seconds / 3600)}h ago`;
	}

	/**
	 * 🔄 Reset intent (e.g., after user starts a new conversation)
	 */
	resetIntent(sid) {
		const s = this._getSession(sid);
		s.inferredIntent = null;
		s.intentConfidence = 0;
	}
}

// Singleton
export const flowAwareness = new FlowAwareness();
export default flowAwareness;
