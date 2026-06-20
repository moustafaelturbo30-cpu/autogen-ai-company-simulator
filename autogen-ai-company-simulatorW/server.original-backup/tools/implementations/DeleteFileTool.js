// server/tools/implementations/DeleteFileTool.js
// ═══════════════════════════════════════════════════════════════════
// 🗑️ DELETE FILE TOOL — Safely deletes files or empty directories
// ═══════════════════════════════════════════════════════════════════

import { BaseTool } from '../BaseTool.js';
import { sanitizeFilePath } from '../../routes/stream-tools.js';

export class DeleteFileTool extends BaseTool {
	constructor() {
		super({
			name: 'delete_file',
			description: 'Safely deletes a file or an empty directory from the workspace. Includes safety checks to prevent accidental deletion of critical project files (package.json, .env, etc.). Cannot delete non-empty directories — use run_command with "rm -rf" for that (requires user approval).',
			category: 'editor',
			capability: 'Remove a file or empty directory from the project.',
			whenToUse: 'Use when you need to remove an obsolete, temporary, or incorrect file from the project.',
			whenNotToUse: 'Do not use to delete non-empty directories. Do not use to delete files outside the workspace.',
			requiresFreshContext: true,
			mutatesWorkspace: true,
			requiresApproval: true,
			nativeApplyBehavior: 'emits an agent_deleted review intent; VS Code owns the final deletion after user review',
			parameters: {
				type: 'object',
				required: ['path'],
				properties: {
					path: {
						type: 'string',
						description: 'Relative path from the project root to the file or empty directory to delete.'
					},
					reason: {
						type: 'string',
						description: 'Optional brief reason for the deletion (shown to user in the approval card).'
					}
				}
			},
			examples: [
				'<tool_call name="delete_file"> { "path": "src/old-component.js", "reason": "Replaced by new-component.js" } </tool_call>',
				'<tool_call name="delete_file"> { "path": "temp/debug.log" } </tool_call>'
			]
		});
	}

	async execute(params, context) {
		const { sendSSE, workspacePath, agentId, agentName, nativeApply } = context;

		if (!params.path || typeof params.path !== 'string') {
			return { success: false, output: 'Missing or invalid "path" parameter.' };
		}

		// ── Safety: Protect critical files ──
		const PROTECTED_FILES = new Set([
			'package.json', 'package-lock.json', 'yarn.lock', 'pnpm-lock.yaml',
			'.env', '.env.local', '.env.production',
			'.gitignore', '.gitattributes',
			'tsconfig.json', 'jsconfig.json',
			'Dockerfile', 'docker-compose.yml', 'docker-compose.yaml',
			'Makefile', 'Procfile',
			'start.sh', 'setup.sh',
		]);

		const fileName = params.path.split(/[/\\]/).pop().toLowerCase();
		if (PROTECTED_FILES.has(fileName)) {
			return {
				success: false,
				output: `🛡️ Deletion blocked: "${fileName}" is a protected project file. If you really need to delete it, use run_command with "rm" (requires user approval).`
			};
		}

		// ── Safety: Block workspace root or parent traversal ──
		const cleanPath = params.path.replace(/\\/g, '/').trim();
		if (cleanPath === '.' || cleanPath === './' || cleanPath === '' || cleanPath === '/') {
			return { success: false, output: '🛡️ Deletion blocked: Cannot delete the workspace root.' };
		}

		let absolutePath;
		try {
			absolutePath = sanitizeFilePath(params.path, workspacePath);
		} catch (e) {
			return { success: false, output: `🛡️ ${e.message}` };
		}

		// ── Native apply mode: emit intent only ──
		if (nativeApply) {
			sendSSE({
				type: 'agent_deleted',
				path: params.path,
				file: params.path,
				reason: params.reason || '',
				agentId,
				agentName
			});
			return {
				success: true,
				output: `[native-apply] Delete intent emitted for "${params.path}".`
			};
		}

		// ── Actually delete the file ──
		try {
			const fsP = await import('fs/promises');
			const fsStat = await fsP.stat(absolutePath);

			if (fsStat.isDirectory()) {
				// Only allow deleting EMPTY directories
				const contents = await fsP.readdir(absolutePath);
				if (contents.length > 0) {
					return {
						success: false,
						output: `🛡️ Directory "${params.path}" is not empty (${contents.length} items). Use run_command with "rm -rf" for non-empty directories.`
					};
				}
				await fsP.rmdir(absolutePath);
			} else {
				await fsP.unlink(absolutePath);
			}

			// ── Emit SSE events ──
			sendSSE({
				type: 'agent_deleted',
				path: params.path,
				file: params.path,
				reason: params.reason || '',
				agentId,
				agentName
			});

			const itemType = fsStat.isDirectory() ? 'directory' : 'file';
			const reasonMsg = params.reason ? ` (Reason: ${params.reason})` : '';
			return {
				success: true,
				output: `✅ Successfully deleted ${itemType}: "${params.path}"${reasonMsg}`
			};

		} catch (err) {
			if (err.code === 'ENOENT') {
				return { success: false, output: `File not found: "${params.path}". It may have already been deleted.` };
			}
			console.error(`[DeleteFileTool] ❌ Error:`, err);
			return { success: false, output: `Failed to delete "${params.path}": ${err.message}` };
		}
	}
}
