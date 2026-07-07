// server/utils/tool-mappings.js
// ═══════════════════════════════════════════════════════════════════
// 🔧 Tool Pending and Done Mappings
// Shareable constants and functions for SSE agent activity events
// ═══════════════════════════════════════════════════════════════════

export const EVT = Object.freeze({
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

// ═══════════════════════════════════════════════════════════════════
// 🛡️ Tools that emit their OWN semantic SSE events internally.
// For these, we send a generic 'agent_activity' pending event
// to PREVENT duplicate events appearing in the UI.
// ═══════════════════════════════════════════════════════════════════
export const SELF_EMITTING_TOOLS = new Set([
	'view_file',          // ReadFileTool.js emits agent_analyzed
	'view_file_outline',  // ViewFileOutlineTool.js emits agent_analyzed
	'grep_search',        // GrepSearchTool.js emits agent_searched
	'codebase_search',    // CodebaseSearchTool.js emits agent_searched
	'find_by_name',       // FindByNameTool.js emits agent_searched
	'web_search',         // WebSearchTool.js emits agent_web_search
	'search_web',         // WebSearchTool.js emits agent_web_search
	'read_url_content',   // ReadUrlTool.js emits agent_web_search
	'multi_edit',         // MultiEditTool.js emits agent_edited
	'multi_replace_file_content', // MultiEditTool.js emits agent_edited
	'delete_file',        // DeleteFileTool.js
	'rename_file',        // RenameMoveTool.js
	'copy_file',          // CopyFileTool.js
	'diff_files',         // FileDiffTool.js
	'plan_document',      // PlanDocumentTool.js
]);

// Map toolName to user-friendly pending event
// 🔧 FIX: Self-emitting tools now get generic 'agent_activity' as pending type
//    to prevent duplicate semantic events (e.g. double agent_analyzed for index.html)
export const toolPendingMap = {
	view_file: { type: EVT.AGENT_ACTIVITY, label: 'Reading file' },
	view_file_outline: { type: EVT.AGENT_ACTIVITY, label: 'Analyzing file outline' },
	web_search: { type: EVT.AGENT_ACTIVITY, label: 'Searching web' },
	search_web: { type: EVT.AGENT_ACTIVITY, label: 'Searching web' },
	read_url_content: { type: EVT.AGENT_ACTIVITY, label: 'Reading URL' },
	grep_search: { type: EVT.AGENT_ACTIVITY, label: 'Searching code' },
	codebase_search: { type: EVT.AGENT_ACTIVITY, label: 'Searching codebase' },
	find_by_name: { type: EVT.AGENT_ACTIVITY, label: 'Finding file' },
	list_dir: { type: EVT.AGENT_ACTIVITY, label: 'Scanning directory' },
	write_file: { type: EVT.AGENT_CREATED, label: 'Creating file' },
	write_to_file: { type: EVT.AGENT_CREATED, label: 'Creating file' },
	edit_file: { type: EVT.AGENT_EDITED, label: 'Editing file' },
	replace_file_content: { type: EVT.AGENT_EDITED, label: 'Editing file' },
	multi_edit: { type: EVT.AGENT_ACTIVITY, label: 'Applying edits' },
	multi_replace_file_content: { type: EVT.AGENT_ACTIVITY, label: 'Applying edits' },
	delete_file: { type: EVT.AGENT_ACTIVITY, label: 'Deleting file' },
	rename_file: { type: EVT.AGENT_ACTIVITY, label: 'Renaming file' },
	copy_file: { type: EVT.AGENT_ACTIVITY, label: 'Copying file' },
	diff_files: { type: EVT.AGENT_ACTIVITY, label: 'Comparing files' },
	plan_document: { type: EVT.AGENT_ACTIVITY, label: 'Planning document' },
	bash:                  { type: EVT.CMD_OUTPUT, label: 'Running command' },
	run_command:           { type: EVT.CMD_OUTPUT, label: 'Running command' }, // alias for bash
	run_command_async:     { type: EVT.CMD_OUTPUT, label: 'Starting command' }, // alias for bash
	sh:                    { type: EVT.CMD_OUTPUT, label: 'Running command' }, // alias for bash
};

// Map toolName to completion/done event metadata
export const toolDoneMap = {
	write_file: (params) => {
		const filePath = params.path || params.file || params.TargetFile || '';
		return {
			type: EVT.AGENT_CREATED,
			label: 'Created',
			file: filePath,
			language: filePath.split('.').pop()?.toUpperCase() || ''
		};
	},
	write_to_file: (params) => {
		const filePath = params.path || params.file || params.TargetFile || '';
		return {
			type: EVT.AGENT_CREATED,
			label: 'Created',
			file: filePath,
			language: filePath.split('.').pop()?.toUpperCase() || ''
		};
	},
	edit_file: (params) => {
		const filePath = params.path || params.file || params.TargetFile || '';
		return {
			type: EVT.AGENT_EDITED,
			label: 'Edited',
			file: filePath,
			language: filePath.split('.').pop()?.toUpperCase() || ''
		};
	},
	replace_file_content: (params) => {
		const filePath = params.path || params.file || params.TargetFile || '';
		return {
			type: EVT.AGENT_EDITED,
			label: 'Edited',
			file: filePath,
			language: filePath.split('.').pop()?.toUpperCase() || ''
		};
	},
	multi_edit: (params) => {
		const filePath = params.path || params.file || params.TargetFile || '';
		return {
			type: EVT.AGENT_EDITED,
			label: 'Edited',
			file: filePath,
			language: filePath.split('.').pop()?.toUpperCase() || ''
		};
	},
	multi_replace_file_content: (params) => {
		const filePath = params.path || params.file || params.TargetFile || '';
		return {
			type: EVT.AGENT_EDITED,
			label: 'Edited',
			file: filePath,
			language: filePath.split('.').pop()?.toUpperCase() || ''
		};
	},
	list_dir: (params) => ({
		type: EVT.AGENT_ANALYZED,
		label: 'Scanned folder',
		file: params.path || params.file || params.DirectoryPath || '.',
		language: 'FOLDER'
	}),
};
