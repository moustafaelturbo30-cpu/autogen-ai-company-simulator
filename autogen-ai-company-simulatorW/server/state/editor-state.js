// server/state/editor-state.js
// ═══════════════════════════════════════════════════════════════════
// 🖊️ Shared Editor State — singleton to avoid circular imports
// Imported by both server.js (writer) and llm.js (reader)
// ═══════════════════════════════════════════════════════════════════

export const editorState = {
	openFile: null,
	cursorLine: 0,
	selectedText: '',
	terminalOutput: ''
};
