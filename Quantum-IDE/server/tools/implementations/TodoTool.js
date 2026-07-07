// server/tools/implementations/TodoTool.js
// ═══════════════════════════════════════════════════════════════════
// ✅ TODO TOOL — Session Task List (TodoWrite + TodoRead)
//
// Replaces the basic PlanDocumentTool with a structured in-session
// task tracker. The agent maintains a live TODO list throughout a
// multi-step task, updating statuses as work progresses.
//
// Inspired by Claude Code's TodoWrite/TodoRead — the single most
// impactful tool for complex multi-step coding tasks because it:
//   • Prevents the agent from losing track across turns
//   • Forces explicit task decomposition before starting work
//   • Lets users see agent progress in real-time
//   • Enables recovery when context is truncated
//
// Storage: in-memory per session + optional file persistence
// ═══════════════════════════════════════════════════════════════════

import path from 'path';
import { BaseTool } from '../BaseTool.js';

// ─── In-memory session store ──────────────────────────────────────────────────
// Map<sessionId, Todo[]>
const SESSION_TODOS = new Map();

// ─── Types ───────────────────────────────────────────────────────────────────

/**
 * @typedef {Object} Todo
 * @property {string} id         - unique identifier
 * @property {string} content    - task description
 * @property {'pending'|'in_progress'|'completed'|'blocked'} status
 * @property {'high'|'medium'|'low'} priority
 * @property {string} [note]     - optional detail/context
 * @property {number} updatedAt  - unix timestamp
 */

// ─── Tool Definition ─────────────────────────────────────────────────────────

export class TodoTool extends BaseTool {
	constructor() {
		super({
			name: 'todo',

			description: [
				'Manage a structured session task list to track multi-step work.',
				'',
				'Two actions:',
				'  write — Create or update the task list. Use at the START of any',
				'           multi-step task to decompose work, and after completing each',
				'           step to mark progress.',
				'  read  — Read the current task list. Use to check remaining work',
				'          or before starting a new turn.',
				'',
				'Status values:',
				'  pending     → not yet started',
				'  in_progress → currently working on (max 1 recommended)',
				'  completed   → done',
				'  blocked     → cannot proceed, needs user input',
				'',
				'Priority values: high | medium | low',
				'',
				'WHEN TO USE:',
				'  • Any task with 3+ steps',
				'  • Debugging sessions (track what you tried)',
				'  • Feature implementation across multiple files',
				'  • Before starting work: write the plan first',
				'  • After each step: update status before moving on',
				'',
				'Returns: current task list with summary stats.',
			].join('\n'),

			category: 'planning',
			capability: 'Track session tasks with structured status updates',

			whenToUse: [
				'At the start of any multi-step task — decompose before acting.',
				'After completing each step — update status to show progress.',
				'When you need to recover context after a long task.',
			].join('\n'),

			whenNotToUse: [
				'Single-step tasks that complete in one tool call.',
				'Simple questions that need no planning.',
			].join('\n'),

			parameters: {
				type: 'object',
				required: ['action'],
				properties: {
					action: {
						type: 'string',
						enum: ['write', 'read'],
						description: '"write" to update the task list, "read" to view it.',
					},
					todos: {
						type: 'array',
						description: 'Required for action="write". The complete task list (replaces current list).',
						items: {
							type: 'object',
							required: ['id', 'content', 'status'],
							properties: {
								id: {
									type: 'string',
									description: 'Unique short identifier, e.g. "1", "setup", "fix-auth".',
								},
								content: {
									type: 'string',
									description: 'Clear, actionable task description.',
								},
								status: {
									type: 'string',
									enum: ['pending', 'in_progress', 'completed', 'blocked'],
								},
								priority: {
									type: 'string',
									enum: ['high', 'medium', 'low'],
									description: 'Default: medium.',
								},
								note: {
									type: 'string',
									description: 'Optional context — why blocked, what was tried, etc.',
								},
							},
						},
					},
				},
			},

			examples: [
				// Start of a task — decompose
				'Native todo args: {\n' +
				'  "action": "write",\n' +
				'  "todos": [\n' +
				'    { "id": "1", "content": "Read current auth implementation", "status": "in_progress", "priority": "high" },\n' +
				'    { "id": "2", "content": "Fix JWT expiry bug in middleware", "status": "pending", "priority": "high" },\n' +
				'    { "id": "3", "content": "Add unit tests for auth", "status": "pending", "priority": "medium" }\n' +
				'  ]\n' +
				'} ',

				// After completing step 1
				'Native todo args: {\n' +
				'  "action": "write",\n' +
				'  "todos": [\n' +
				'    { "id": "1", "content": "Read current auth implementation", "status": "completed", "priority": "high" },\n' +
				'    { "id": "2", "content": "Fix JWT expiry bug in middleware", "status": "in_progress", "priority": "high" },\n' +
				'    { "id": "3", "content": "Add unit tests for auth", "status": "pending", "priority": "medium" }\n' +
				'  ]\n' +
				'} ',

				// Read current list
				'Native todo args: { "action": "read" } ',
			],
		});
	}

	// ─── Execute ─────────────────────────────────────────────────────────────

	async execute(params, context) {
		const action = params.action;
		const sessionId = context.sessionId || context.agentId || 'default';

		if (action === 'write') {
			return this._write(params.todos, sessionId, context);
		}
		if (action === 'read') {
			return this._read(sessionId, context);
		}

		return this._error(`Unknown action "${action}". Use "write" or "read".`);
	}

	// ─── Write ───────────────────────────────────────────────────────────────

	_write(todos, sessionId, context) {
		if (!Array.isArray(todos) || todos.length === 0) {
			return this._error('todos must be a non-empty array for action="write".');
		}

		// Validate and normalize
		const normalized = [];
		for (const todo of todos) {
			if (!todo.id || !todo.content || !todo.status) {
				return this._error(`Invalid todo item — id, content, and status are required. Got: ${JSON.stringify(todo)}`);
			}
			const validStatuses = new Set(['pending', 'in_progress', 'completed', 'blocked']);
			if (!validStatuses.has(todo.status)) {
				return this._error(`Invalid status "${todo.status}" for todo "${todo.id}". Use: pending, in_progress, completed, blocked.`);
			}
			normalized.push({
				id: String(todo.id),
				content: todo.content,
				status: todo.status,
				priority: todo.priority || 'medium',
				note: todo.note || '',
				updatedAt: Date.now(),
			});
		}

		// Warn if multiple in_progress
		const inProgress = normalized.filter(t => t.status === 'in_progress');
		const warnings = [];
		if (inProgress.length > 1) {
			warnings.push(`⚠️  ${inProgress.length} tasks are "in_progress". Focus on one at a time.`);
		}

		SESSION_TODOS.set(sessionId, normalized);

		// Persist to .quantum-todos.json (best-effort)
		this._persist(normalized, context).catch(() => {});

		// Emit SSE for UI update
		try {
			context.sendSSE?.({
				type: 'todo_updated',
				todos: normalized,
				agentId: context.agentId,
				agentName: context.agentName,
			});
		} catch { /* SSE failure is non-fatal */ }

		const stats = this._computeStats(normalized);
		const renderedList = this._renderList(normalized);

		return {
			success: true,
			todos: normalized,
			stats,
			warnings,
			output: [
				'✅ Task list updated.',
				'',
				renderedList,
				'',
				`Summary: ${stats.completed} done, ${stats.inProgress} in progress, ${stats.pending} pending` +
				(stats.blocked > 0 ? `, ${stats.blocked} blocked` : '') +
				` | ${stats.total} total`,
				...(warnings.length ? ['', ...warnings] : []),
			].join('\n'),
		};
	}

	// ─── Read ────────────────────────────────────────────────────────────────

	_read(sessionId, context) {
		let todos = SESSION_TODOS.get(sessionId);

		if (!todos || todos.length === 0) {
			return {
				success: true,
				todos: [],
				stats: { total: 0, completed: 0, pending: 0, inProgress: 0, blocked: 0 },
				output: 'No tasks in the current session. Use action="write" to create a task list.',
			};
		}

		const stats = this._computeStats(todos);
		const renderedList = this._renderList(todos);

		return {
			success: true,
			todos,
			stats,
			output: [
				'📋 Current Task List:',
				'',
				renderedList,
				'',
				`Summary: ${stats.completed}/${stats.total} completed` +
				(stats.inProgress > 0 ? `, ${stats.inProgress} in progress` : '') +
				(stats.blocked > 0 ? `, ${stats.blocked} blocked` : ''),
			].join('\n'),
		};
	}

	// ─── Persistence ─────────────────────────────────────────────────────────

	async _persist(todos, context) {
		if (!context.workspacePath) return;
		try {
			const fsP = await import('fs/promises');
			const filePath = path.join(context.workspacePath, '.quantum-todos.json');
			await fsP.writeFile(filePath, JSON.stringify({ todos, updatedAt: new Date().toISOString() }, null, 2), 'utf-8');
		} catch { /* non-fatal */ }
	}

	// ─── Rendering ───────────────────────────────────────────────────────────

	_renderList(todos) {
		const statusIcons = {
			pending: '○',
			in_progress: '◉',
			completed: '✓',
			blocked: '✗',
		};
		const priorityMarkers = { high: '!', medium: '', low: '↓' };

		// Sort: in_progress first, then by priority, then pending, then completed, then blocked
		const order = { in_progress: 0, pending: 1, completed: 2, blocked: 3 };
		const priorityOrder = { high: 0, medium: 1, low: 2 };
		const sorted = [...todos].sort((a, b) => {
			if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status];
			return priorityOrder[a.priority] - priorityOrder[b.priority];
		});

		return sorted.map(t => {
			const icon = statusIcons[t.status] ?? '?';
			const marker = priorityMarkers[t.priority] ? `[${priorityMarkers[t.priority]}]` : '';
			const note = t.note ? ` — ${t.note}` : '';
			return `  ${icon} ${t.id}. ${t.content}${marker}${note}`;
		}).join('\n');
	}

	// ─── Stats ───────────────────────────────────────────────────────────────

	_computeStats(todos) {
		return {
			total: todos.length,
			completed: todos.filter(t => t.status === 'completed').length,
			inProgress: todos.filter(t => t.status === 'in_progress').length,
			pending: todos.filter(t => t.status === 'pending').length,
			blocked: todos.filter(t => t.status === 'blocked').length,
		};
	}

	// ─── Error ───────────────────────────────────────────────────────────────

	_error(message) {
		return { success: false, output: message };
	}
}
