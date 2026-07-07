// server/tools/implementations/SessionMemoryTool.js
// ═══════════════════════════════════════════════════════════════════
// 🧠 SESSION MEMORY TOOL — Store and retrieve facts across turns
//
// Wraps SessionMemory.js utility to give the agent explicit access
// to cross-turn persistent facts, observations, and decisions.
// ═══════════════════════════════════════════════════════════════════

import { BaseTool } from '../BaseTool.js';
import { remember, recall, forget, snapshot } from '../utils/SessionMemory.js';

export class SessionMemoryTool extends BaseTool {
	constructor() {
		super({
			name: 'session_memory',
			description: [
				'Store and recall facts, observations, or configurations across conversation turns.',
				'',
				'Actions:',
				'  • remember -> Store a value under a unique key. category: general | debug | config.',
				'  • recall   -> Retrieve stored value(s) by key or category.',
				'  • forget   -> Remove a stored key from memory.',
				'  • snapshot -> Get all stored memories formatted as a text block.',
				'',
				'Use this to preserve context that might otherwise be lost when the context window is truncated.',
			].join('\n'),
			category: 'planning',
			capability: 'Stateful cross-turn memory management.',
			whenToUse: 'When you discover a critical fact, config path, or API detail that you need to remember for future turns.',
			whenNotToUse: 'Do not use for temporary variables needed only within a single turn.',
			parameters: {
				type: 'object',
				required: ['action'],
				properties: {
					action: {
						type: 'string',
						enum: ['remember', 'recall', 'forget', 'snapshot'],
						description: 'The memory operation to perform.',
					},
					key: {
						type: 'string',
						description: 'Required for remember/recall/forget actions. The unique identifier for the fact.',
					},
					value: {
						type: 'string',
						description: 'Required for action="remember". The value to store.',
					},
					category: {
						type: 'string',
						enum: ['general', 'debug', 'config', 'todo'],
						description: 'Optional category tag for grouping memories (default: "general").',
					},
				},
			},
			examples: [
				'Native session_memory args: { "action": "remember", "key": "db_port", "value": "5432", "category": "config" } ',
				'Native session_memory args: { "action": "recall", "key": "db_port" } ',
				'Native session_memory args: { "action": "snapshot" } ',
			],
		});
	}

	async execute(params, context) {
		const sessionId = context.sessionId || context.agentId || 'default';
		const { action, key, value, category } = params;

		try {
			switch (action) {
				case 'remember': {
					if (!key) return this._error('Parameter "key" is required for remember action.');
					if (value === undefined) return this._error('Parameter "value" is required for remember action.');

					remember(sessionId, key, value, { category });
					return {
						success: true,
						output: `🧠 Fact remembered under key "${key}" [category: ${category || 'general'}].`,
					};
				}

				case 'recall': {
					const results = recall(sessionId, { key, category });
					if (results.length === 0) {
						return {
							success: true,
							found: false,
							output: `No memories found matching key: "${key || ''}" category: "${category || ''}".`,
						};
					}
					const list = results.map(r => `  • ${r.key}: ${r.value} (${r.category})`).join('\n');
					return {
						success: true,
						found: true,
						memories: results,
						output: `🧠 Found matching memories:\n${list}`,
					};
				}

				case 'forget': {
					if (!key) return this._error('Parameter "key" is required for forget action.');
					const deleted = forget(sessionId, key);
					return {
						success: true,
						deleted,
						output: deleted ? `🧠 Deleted memory "${key}".` : `Memory key "${key}" not found.`,
					};
				}

				case 'snapshot': {
					const text = snapshot(sessionId, { category });
					return {
						success: true,
						output: text || '🧠 Session memory is empty.',
					};
				}

				default:
					return this._error(`Unknown action: "${action}"`);
			}
		} catch (err) {
			return this._error(`Session memory operation failed: ${err.message}`);
		}
	}

	_error(message) {
		return { success: false, output: message };
	}
}
