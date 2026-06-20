// server/tools/implementations/RenameMoveTool.js
// ═══════════════════════════════════════════════════════════════════
// 📦 RENAME / MOVE TOOL — Safely renames or moves files within workspace
// ═══════════════════════════════════════════════════════════════════

import { BaseTool } from '../BaseTool.js';
import { sanitizeFilePath } from '../../routes/stream-tools.js';

export class RenameMoveTool extends BaseTool {
	constructor() {
		super({
			name: 'rename_file',
			description: 'Renames or moves a file/directory within the workspace. Automatically creates destination directories if they don\'t exist. Prevents overwriting existing files unless explicitly allowed.',
			category: 'editor',
			capability: 'Rename or move a file/directory to a new location within the project.',
			whenToUse: 'Use when you need to rename a file, change its extension, or move it to a different directory within the project.',
			whenNotToUse: 'Do not use to copy files (use copy_file). Do not use to move files outside the workspace.',
			requiresFreshContext: true,
			mutatesWorkspace: true,
			requiresApproval: true,
			nativeApplyBehavior: 'emits an agent_renamed review intent; VS Code owns the final rename after user review',
			parameters: {
				type: 'object',
				required: ['source', 'destination'],
				properties: {
					source: {
						type: 'string',
						description: 'Current relative path of the file/directory from workspace root.'
					},
					destination: {
						type: 'string',
						description: 'New relative path for the file/directory from workspace root.'
					},
					overwrite: {
						type: 'boolean',
						description: 'If true, overwrite the destination if it already exists. Default: false.'
					}
				}
			},
			examples: [
				'<tool_call name="rename_file"> { "source": "src/old-name.js", "destination": "src/new-name.js" } </tool_call>',
				'<tool_call name="rename_file"> { "source": "utils/helper.js", "destination": "lib/helpers/utils.js" } </tool_call>',
				'<tool_call name="rename_file"> { "source": "temp.txt", "destination": "backup.txt", "overwrite": true } </tool_call>'
			]
		});
	}

	async execute(params, context) {
		const { sendSSE, workspacePath, agentId, agentName, nativeApply } = context;

		if (!params.source || typeof params.source !== 'string') {
			return { success: false, output: 'Missing or invalid "source" parameter.' };
		}
		if (!params.destination || typeof params.destination !== 'string') {
			return { success: false, output: 'Missing or invalid "destination" parameter.' };
		}

		// ── Prevent no-op renames ──
		if (params.source === params.destination) {
			return { success: false, output: 'Source and destination are the same path. Nothing to do.' };
		}

		let srcAbsolute, destAbsolute;
		try {
			srcAbsolute = sanitizeFilePath(params.source, workspacePath);
			destAbsolute = sanitizeFilePath(params.destination, workspacePath);
		} catch (e) {
			return { success: false, output: `🛡️ ${e.message}` };
		}

		// ── Native apply mode: emit intent only ──
		if (nativeApply) {
			sendSSE({
				type: 'agent_renamed',
				source: params.source,
				destination: params.destination,
				agentId,
				agentName
			});
			return {
				success: true,
				output: `[native-apply] Rename intent emitted: "${params.source}" → "${params.destination}".`
			};
		}

		try {
			const fsP = await import('fs/promises');
			const pathM = await import('path');

			// ── Check source exists ──
			try {
				await fsP.access(srcAbsolute);
			} catch {
				return { success: false, output: `Source not found: "${params.source}".` };
			}

			// ── Check destination doesn't exist (unless overwrite = true) ──
			if (!params.overwrite) {
				try {
					await fsP.access(destAbsolute);
					return {
						success: false,
						output: `Destination already exists: "${params.destination}". Set "overwrite": true to replace it.`
					};
				} catch {
					// Good — destination doesn't exist
				}
			}

			// ── Create destination directory if needed ──
			const destDir = pathM.dirname(destAbsolute);
			await fsP.mkdir(destDir, { recursive: true });

			// ── Perform the rename/move ──
			await fsP.rename(srcAbsolute, destAbsolute);

			// ── Emit SSE events ──
			sendSSE({
				type: 'agent_renamed',
				source: params.source,
				destination: params.destination,
				agentId,
				agentName
			});

			return {
				success: true,
				output: `✅ Successfully renamed/moved: "${params.source}" → "${params.destination}"`
			};

		} catch (err) {
			console.error(`[RenameMoveTool] ❌ Error:`, err);

			// Handle cross-device rename (mv across filesystems)
			if (err.code === 'EXDEV') {
				return {
					success: false,
					output: `Cannot move across filesystems. Use run_command with "mv" for cross-device moves.`
				};
			}
			return { success: false, output: `Failed to rename/move: ${err.message}` };
		}
	}
}
