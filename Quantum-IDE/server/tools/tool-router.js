// server/tools/tool-router.js
// ═══════════════════════════════════════════════════════════════════
// 🔀 DYNAMIC TOOL ROUTER — Reduce tool exposure to optimize model accuracy
// ═══════════════════════════════════════════════════════════════════

import { log } from '../utils/logging.js';

/**
 * Map detected intents to specific tool subsets.
 * This keeps the exposed tools clean and optimized per-turn.
 */
const INTENT_TOOL_MAP = {
	// General chatting, conceptual teaching, or concept explanations
	chat: [
		'codebase_search', 'read_file', 'list_dir', 'web_search'
	],
	teach: [
		'read_file', 'list_dir', 'web_search'
	],
	explain: [
		'codebase_search', 'read_file', 'web_search'
	],
	// Planning and designing
	plan: [
		'read_file', 'list_dir', 'codebase_search', 'plan_document', 'todo_tool', 'web_search'
	],
	design: [
		'read_file', 'edit_file', 'write_to_file', 'list_dir', 'browser_tool', 'web_search'
	],
	// Backend, Frontend development, and modifying existing code
	modify: [
		'read_file', 'write_to_file', 'edit_file', 'multi_edit', 'bash', 'grep_search',
		'list_dir', 'find_by_name', 'file_diff'
	],
	api: [
		'read_file', 'write_to_file', 'edit_file', 'multi_edit', 'bash', 'grep_search',
		'list_dir', 'file_diff'
	],
	frontend: [
		'read_file', 'write_to_file', 'edit_file', 'multi_edit', 'bash', 'grep_search',
		'list_dir', 'browser_tool', 'file_diff'
	],
	// Project building
	build: [
		'bash', 'write_to_file', 'list_dir', 'read_file', 'copy_file', 'grep_search'
	],
	// Debugging, testing, and reviewing code
	debug: [
		'bash', 'read_file', 'grep_search', 'edit_file', 'multi_edit', 'list_dir',
		'codebase_search', 'view_file_outline'
	],
	test: [
		'bash', 'read_file', 'write_to_file', 'edit_file', 'list_dir'
	],
	review: [
		'read_file', 'codebase_search', 'grep_search', 'view_file_outline', 'file_diff'
	],
	security: [
		'read_file', 'grep_search', 'codebase_search', 'bash'
	],
	// Web searches
	search: [
		'codebase_search', 'grep_search', 'web_search', 'read_url', 'find_by_name'
	]
};

/**
 * Filter available tools based on user intent.
 * 
 * @param {string} intent - The classified intent
 * @param {import('./ToolManager.js').ToolManager} toolManager - The tool manager instance
 * @returns {object[]} Filtered OpenAI tool schemas
 */
export function getToolsForIntent(intent, toolManager) {
	if (!toolManager) return [];

	const lowerIntent = String(intent || 'chat').toLowerCase();
	const allowedNames = INTENT_TOOL_MAP[lowerIntent] || INTENT_TOOL_MAP.chat;

	// Always allow session memory and git snapshot as core utility tools
	const coreUtilities = ['session_memory', 'git_tool'];
	const fullAllowedSet = new Set([...allowedNames, ...coreUtilities]);

	const allOpenAITools = toolManager.getOpenAITools();
	const filtered = allOpenAITools.filter(tool => {
		// Use lowercase names for exact matching
		const toolName = tool.function?.name;
		return fullAllowedSet.has(toolName);
	});

	log(`[ToolRouter] 🔀 Filtered tools for intent "${lowerIntent}": ${filtered.map(t => t.function.name).join(', ')}`);
	return filtered;
}
