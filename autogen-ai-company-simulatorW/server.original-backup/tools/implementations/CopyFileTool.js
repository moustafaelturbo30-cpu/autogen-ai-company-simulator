// server/tools/implementations/CopyFileTool.js
// ═══════════════════════════════════════════════════════════════════
// 📋 COPY FILE TOOL — Safely copies files within the workspace
// ═══════════════════════════════════════════════════════════════════

import { BaseTool } from '../BaseTool.js';
import { sanitizeFilePath } from '../../routes/stream-tools.js';

export class CopyFileTool extends BaseTool {
	constructor() {
		super({
			name: 'copy_file',
			description: 'Copies a file to a new location within the workspace. Automatically creates destination directories if needed. Prevents overwriting unless explicitly allowed.',
			category: 'editor',
			capability: 'Duplicate a file to a new location within the project.',
			whenToUse: 'Use when you need to duplicate a file as a backup, template, or starting point for a variant.',
			whenNotToUse: 'Do not use to copy directories (use run_command with "cp -r"). Do not use to copy files outside the workspace.',
			requiresFreshContext: false,
			mutatesWorkspace: true,
			nativeApplyBehavior: 'emits an agent_copied review intent; VS Code owns the final copy after user review',
			parameters: {
				type: 'object',
				required: ['source', 'destination'],
				properties: {
					source: {
						type: 'string',
						description: 'Relative path of the source file from workspace root.'
					},
					destination: {
						type: 'string',
						description: 'Relative path for the copy destination from workspace root.'
					},
					overwrite: {
						type: 'boolean',
						description: 'If true, overwrite the destination if it already exists. Default: false.'
					}
				}
			},
			examples: [
				'<tool_call name="copy_file"> { "source": "config/default.json", "destination": "config/production.json" } </tool_call>',
				'<tool_call name="copy_file"> { "source": "src/Button.jsx", "destination": "src/IconButton.jsx" } </tool_call>'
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

		// ── Prevent no-op copy ──
		if (params.source === params.destination) {
			return { success: false, output: 'Source and destination are the same path. Nothing to copy.' };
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
				type: 'agent_copied',
				source: params.source,
				destination: params.destination,
				agentId,
				agentName
			});
			return {
				success: true,
				output: `[native-apply] Copy intent emitted: "${params.source}" → "${params.destination}".`
			};
		}

		try {
			const fsP = await import('fs/promises');
			const pathM = await import('path');

			// ── Check source exists and is a file ──
			let srcStat;
			try {
				srcStat = await fsP.stat(srcAbsolute);
			} catch {
				return { success: false, output: `Source not found: "${params.source}".` };
			}

			if (srcStat.isDirectory()) {
				return {
					success: false,
					output: `"${params.source}" is a directory. Use run_command with "cp -r" to copy directories.`
				};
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

			// ── Perform the copy ──
			await fsP.copyFile(srcAbsolute, destAbsolute);

			// ── Get file size for info ──
			const destStat = await fsP.stat(destAbsolute);
			const sizeKB = (destStat.size / 1024).toFixed(1);

			// ── Emit SSE events ──
			sendSSE({
				type: 'agent_copied',
				source: params.source,
				destination: params.destination,
				agentId,
				agentName
			});

			return {
				success: true,
				output: `✅ Successfully copied: "${params.source}" → "${params.destination}" (${sizeKB} KB)`
			};

		} catch (err) {
			console.error(`[CopyFileTool] ❌ Error:`, err);
			return { success: false, output: `Failed to copy: ${err.message}` };
		}
	}
}
