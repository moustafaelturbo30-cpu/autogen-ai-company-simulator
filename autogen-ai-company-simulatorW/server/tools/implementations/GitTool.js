// server/tools/implementations/GitTool.js
// ═══════════════════════════════════════════════════════════════════
// 🔗 GIT TOOL — Git operations directly from the agent
// Wraps gitOps.js (12 safe Git CLI operations)
// ═══════════════════════════════════════════════════════════════════

import { BaseTool } from '../BaseTool.js';

export class GitTool extends BaseTool {
	constructor() {
		super({
			name: 'git',
			description: 'Execute Git operations safely. ⚠️ CRITICAL: ALWAYS use this tool instead of `run_command` for git operations! Supports: status, diff, log, add, commit, branch, checkout, stash, reset, init, quickCommit, overview. Use quickCommit to stage + commit in one call. Use overview for a quick summary of the repo state.',
			category: 'git',
			capability: 'Structured Git awareness and source-control actions.',
			whenToUse: 'Use for git status, diff, log, branch, commit, stash, or reset instead of shelling out through run_command.',
			whenNotToUse: 'Do not use destructive actions unless the user explicitly requested them and the risk is clear.',
			mutatesWorkspace: true,
			requiresApproval: 'add, commit, checkout, stash, reset, init, and quickCommit can change repository state',
			parameters: {
				type: 'object',
				required: ['action'],
				properties: {
					action: {
						type: 'string',
						description: 'Git operation: status | diff | log | add | commit | branch | checkout | stash | reset | init | quickCommit | overview'
					},
					message: {
						type: 'string',
						description: 'Commit message (for commit/quickCommit actions).'
					},
					files: {
						type: 'array',
						description: 'Files to add/stage (for add/quickCommit). Default: ["."] (all files).'
					},
					branch: {
						type: 'string',
						description: 'Branch name (for checkout/branch actions).'
					},
					createNew: {
						type: 'boolean',
						description: 'Create a new branch when checking out (default: false).'
					},
					staged: {
						type: 'boolean',
						description: 'Show staged diff (for diff action).'
					},
					file: {
						type: 'string',
						description: 'Specific file for diff/reset actions.'
					},
					hard: {
						type: 'boolean',
						description: 'Hard reset (for reset action). ⚠️ Destructive!'
					},
					count: {
						type: 'number',
						description: 'Number of log entries (for log action, default: 10).'
					}
				}
			},
			examples: [
				'<tool_call name="git"> { "action": "status" } </tool_call>',
				'<tool_call name="git"> { "action": "quickCommit", "message": "feat: add login page", "files": ["."] } </tool_call>',
				'<tool_call name="git"> { "action": "log", "count": 5 } </tool_call>',
				'<tool_call name="git"> { "action": "diff", "staged": true } </tool_call>'
			]
		});
	}

	async execute(params, context) {
		if (!params.action || typeof params.action !== 'string') {
			return { success: false, output: 'Missing or invalid "action" parameter.' };
		}

		const cwd = context.workspacePath || process.cwd();

		// Emit SSE activity event for UI card
		if (context.sendSSE) {
			context.sendSSE({
				type: 'agent_activity',
				agentId: context.agentId,
				agentName: context.agentName,
				label: `🔗 Git ${params.action}`
			});
		}

		try {
			const gitOps = await import('../../core/gitOps.js');
			let result;

			switch (params.action) {
				case 'status':
					result = await gitOps.gitStatus(cwd);
					break;

				case 'diff':
					result = await gitOps.gitDiff(cwd, {
						staged: params.staged || false,
						file: params.file || null
					});
					break;

				case 'log':
					result = await gitOps.gitLog(cwd, params.count || 10);
					break;

				case 'add':
					result = await gitOps.gitAdd(cwd, params.files || ['.']);
					break;

				case 'commit':
					if (!params.message) {
						return { success: false, output: 'Commit message is required. Provide "message" parameter.' };
					}
					result = await gitOps.gitCommit(cwd, params.message);
					break;

				case 'branch':
					result = await gitOps.gitBranch(cwd);
					break;

				case 'checkout':
					if (!params.branch) {
						return { success: false, output: 'Branch name is required. Provide "branch" parameter.' };
					}
					result = await gitOps.gitCheckout(cwd, params.branch, params.createNew || false);
					break;

				case 'stash':
					result = await gitOps.gitStash(cwd, params.pop || false);
					break;

				case 'reset':
					result = await gitOps.gitReset(cwd, {
						hard: params.hard || false,
						file: params.file || null
					});
					break;

				case 'init':
					result = await gitOps.gitInit(cwd);
					break;

				case 'quickCommit':
					if (!params.message) {
						return { success: false, output: 'Commit message is required for quickCommit.' };
					}
					result = await gitOps.gitQuickCommit(cwd, params.message, params.files || ['.']);
					break;

				case 'overview':
					result = await gitOps.gitOverview(cwd);
					break;

				default:
					return {
						success: false,
						output: `Unknown git action: "${params.action}". Valid actions: status, diff, log, add, commit, branch, checkout, stash, reset, init, quickCommit, overview`
					};
			}

			// Format output based on action type
			let output = '';
			if (result.success) {
				if (params.action === 'status') {
					output = result.summary || JSON.stringify(result, null, 2);
					if (result.files?.length > 0) {
						output += '\n\nChanged files:\n';
						result.files.forEach(f => {
							output += `  ${f.status}: ${f.file}\n`;
						});
					}
				} else if (params.action === 'log') {
					output = `📋 Last ${result.count || 0} commits:\n`;
					(result.commits || []).forEach(c => {
						output += `  ${c.hash} ${c.message}\n`;
					});
				} else if (params.action === 'diff') {
					output = result.stat || '(no changes)';
					if (result.diff) output += '\n\n' + result.diff;
					if (result.truncated) output += '\n... (diff truncated)';
				} else if (params.action === 'overview') {
					output = `🔗 Git Overview:\n`;
					output += `Branch: ${result.currentBranch}\n`;
					output += `Status: ${result.status?.summary || 'unknown'}\n`;
					if (result.recentCommits?.length > 0) {
						output += `\nRecent commits:\n`;
						result.recentCommits.forEach(c => {
							output += `  ${c.hash} ${c.message}\n`;
						});
					}
				} else {
					output = result.output || result.summary || JSON.stringify(result, null, 2);
				}
			} else {
				output = `❌ Git ${params.action} failed: ${result.error || result.output || 'Unknown error'}`;
			}

			return { success: result.success, output };

		} catch (err) {
			return { success: false, output: `Git error: ${err.message}` };
		}
	}
}
