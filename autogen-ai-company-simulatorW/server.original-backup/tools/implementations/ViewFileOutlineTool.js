// server/tools/implementations/ViewFileOutlineTool.js
// ═══════════════════════════════════════════════════════════════════
// 🗺️ VIEW FILE OUTLINE TOOL — Show file structure without content
// Extracts functions, classes, exports, and imports
// ═══════════════════════════════════════════════════════════════════

import { BaseTool } from '../BaseTool.js';

export class ViewFileOutlineTool extends BaseTool {
	constructor() {
		super({
			name: 'view_file_outline',
			description: 'Show the structural outline of a file (functions, classes, exports, imports) without showing the content. ⚠️ ALWAYS use this on massive files (>500 lines) before attempting to `view_file` so you know exactly which lines to target without wasting context memory.',
			category: 'search',
			capability: 'Low-cost structural vision for large files.',
			whenToUse: 'Use before reading or editing very large files so you can target the right symbols and line ranges.',
			whenNotToUse: 'Do not use when you need exact source text; follow with view_file for the target lines.',
			parameters: {
				type: 'object',
				required: ['path'],
				properties: {
					path: {
						type: 'string',
						description: 'Relative path to the file to outline.'
					}
				}
			},
			examples: [
				'<tool_call name="view_file_outline"> { "path": "server/routes/stream.routes.js" } </tool_call>',
				'<tool_call name="view_file_outline"> { "path": "src/components/chat/CommunicationHub.tsx" } </tool_call>'
			]
		});
	}

	async execute(params, context) {
		if (!params.path || typeof params.path !== 'string') {
			return { success: false, output: 'Missing or invalid "path" parameter.' };
		}

		try {
			const pathM = await import('path');
			const fsP = await import('fs/promises');
			const absolutePath = pathM.resolve(context.workspacePath || process.cwd(), params.path);

			const content = await fsP.readFile(absolutePath, 'utf-8');
			const lines = content.split('\n');
			const totalLines = lines.length;
			const ext = params.path.split('.').pop()?.toLowerCase() || '';

			const outline = [];

			// Detect language and apply appropriate patterns
			const isJS = ['js', 'jsx', 'ts', 'tsx', 'mjs', 'cjs'].includes(ext);
			const isPython = ext === 'py';
			const isCSS = ['css', 'scss', 'less'].includes(ext);
			const isHTML = ['html', 'htm', 'vue', 'svelte'].includes(ext);

			for (let i = 0; i < lines.length; i++) {
				const line = lines[i];
				const trimmed = line.trim();
				const lineNum = i + 1;

				if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('#') || trimmed.startsWith('*')) continue;

				if (isJS) {
					// Imports
					if (trimmed.startsWith('import ')) {
						const match = trimmed.match(/import\s+(?:\{[^}]*\}|\*\s+as\s+\w+|\w+)?\s*(?:,\s*(?:\{[^}]*\}|\w+))?\s*from\s+['"]([^'"]+)['"]/);
						if (match) {
							outline.push({ line: lineNum, type: '📦', label: `import from '${match[1]}'` });
						}
					}
					// Export default
					else if (trimmed.startsWith('export default')) {
						outline.push({ line: lineNum, type: '📤', label: trimmed.substring(0, 60) });
					}
					// Export function/const
					else if (/^export\s+(async\s+)?function\s+(\w+)/.test(trimmed)) {
						const m = trimmed.match(/^export\s+(async\s+)?function\s+(\w+)/);
						outline.push({ line: lineNum, type: '🔧', label: `export function ${m[2]}()` });
					}
					else if (/^export\s+(const|let|var)\s+(\w+)/.test(trimmed)) {
						const m = trimmed.match(/^export\s+(const|let|var)\s+(\w+)/);
						outline.push({ line: lineNum, type: '📤', label: `export ${m[1]} ${m[2]}` });
					}
					else if (/^export\s+class\s+(\w+)/.test(trimmed)) {
						const m = trimmed.match(/^export\s+class\s+(\w+)/);
						outline.push({ line: lineNum, type: '🏗️', label: `export class ${m[1]}` });
					}
					// Regular function declarations
					else if (/^(async\s+)?function\s+(\w+)/.test(trimmed)) {
						const m = trimmed.match(/^(async\s+)?function\s+(\w+)/);
						outline.push({ line: lineNum, type: '🔧', label: `function ${m[2]}()` });
					}
					// Class declarations
					else if (/^class\s+(\w+)/.test(trimmed)) {
						const m = trimmed.match(/^class\s+(\w+)/);
						outline.push({ line: lineNum, type: '🏗️', label: `class ${m[1]}` });
					}
					// Const arrow functions (top-level)
					else if (/^(const|let|var)\s+(\w+)\s*=\s*(async\s*)?\(/.test(trimmed) || /^(const|let|var)\s+(\w+)\s*=\s*(async\s*)?(\w+)\s*=>/.test(trimmed)) {
						const m = trimmed.match(/^(const|let|var)\s+(\w+)/);
						if (m && line.search(/\S/) < 2) { // only top-level (indent < 2)
							outline.push({ line: lineNum, type: '🔧', label: `${m[1]} ${m[2]} = (...)` });
						}
					}
					// React components (const Xyz = ... or function Xyz)
					else if (/^(const|let)\s+([A-Z]\w+)\s*=/.test(trimmed)) {
						const m = trimmed.match(/^(const|let)\s+([A-Z]\w+)/);
						if (m) {
							outline.push({ line: lineNum, type: '⚛️', label: `component ${m[2]}` });
						}
					}
					// Class methods (indented)
					else if (/^\s+(async\s+)?(\w+)\s*\(/.test(line) && !trimmed.startsWith('if') && !trimmed.startsWith('for') && !trimmed.startsWith('while') && !trimmed.startsWith('return')) {
						const m = line.match(/^\s+(async\s+)?(\w+)\s*\(/);
						if (m && m[2] !== 'constructor' && line.search(/\S/) >= 2 && line.search(/\S/) <= 8) {
							outline.push({ line: lineNum, type: '  └─', label: `method ${m[2]}()` });
						}
					}
				}

				if (isPython) {
					if (/^(from|import)\s+/.test(trimmed)) {
						outline.push({ line: lineNum, type: '📦', label: trimmed.substring(0, 60) });
					}
					else if (/^class\s+(\w+)/.test(trimmed)) {
						const m = trimmed.match(/^class\s+(\w+)/);
						outline.push({ line: lineNum, type: '🏗️', label: `class ${m[1]}` });
					}
					else if (/^(\s*)def\s+(\w+)/.test(line)) {
						const m = line.match(/^(\s*)def\s+(\w+)/);
						const indent = m[1].length;
						const prefix = indent > 0 ? '  └─' : '🔧';
						outline.push({ line: lineNum, type: prefix, label: `${indent > 0 ? 'method' : 'def'} ${m[2]}()` });
					}
				}

				if (isCSS) {
					// CSS selectors (top-level)
					if (/^[.#@]?\w/.test(trimmed) && trimmed.includes('{')) {
						const selector = trimmed.split('{')[0].trim();
						outline.push({ line: lineNum, type: '🎨', label: selector });
					}
				}

				if (isHTML) {
					if (/^<(template|script|style|head|body|main|nav|header|footer|section|article)/.test(trimmed)) {
						const m = trimmed.match(/^<(\w+)/);
						outline.push({ line: lineNum, type: '🏷️', label: `<${m[1]}>` });
					}
				}
			}

			// Build output
			const ext2 = params.path.split('.').pop() || '';
			const LANG_MAP = { js: 'JS', ts: 'TS', tsx: 'TSX', jsx: 'JSX', css: 'CSS', html: 'HTML', json: 'JSON', py: 'Python' };
			const language = LANG_MAP[ext2] || ext2.toUpperCase();

			let output = `🗺️ Outline of ${params.path} (${language}, ${totalLines} lines, ${outline.length} symbols):\n\n`;

			if (outline.length === 0) {
				output += '(no recognizable structure found — try view_file to see raw content)';
			} else {
				for (const item of outline) {
					output += `  L${String(item.line).padStart(4)} ${item.type} ${item.label}\n`;
				}
			}

			// Emit activity
			if (context.sendSSE) {
				context.sendSSE({
					type: 'agent_analyzed',
					agentId: context.agentId,
					agentName: context.agentName,
					file: params.path,
					language,
					label: `Outline: ${params.path}`
				});
			}

			return { success: true, output };

		} catch (err) {
			if (err.code === 'ENOENT') {
				return { success: false, output: `File not found: ${params.path}` };
			}
			return { success: false, output: `Outline error: ${err.message}` };
		}
	}
}
