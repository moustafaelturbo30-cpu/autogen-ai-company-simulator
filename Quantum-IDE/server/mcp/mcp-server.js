// server/mcp/mcp-server.js
// ═══════════════════════════════════════════════════════════════════
// 🔌 Phase C: MCP Server — Exposes project tools via MCP protocol
// Implements Model Context Protocol for external tool integration
// ═══════════════════════════════════════════════════════════════════

import fs from 'fs/promises';
import path from 'path';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

/**
 * MCP Server — provides tools/resources/prompts via the MCP protocol
 * Can be used by any MCP client (Claude, Cursor, external clients)
 */
class MCPServer {
	constructor() {
		this.name = 'quantum-ai-chat';
		this.version = '1.0.0';
		this.workspacePath = null;
		this._tools = new Map();
		this._resources = new Map();
		this._prompts = new Map();

		// Register built-in tools
		this._registerBuiltInTools();
	}

	/**
	 * 🚀 Initialize with workspace path
	 */
	initialize(workspacePath) {
		this.workspacePath = workspacePath;
		console.log(`[MCP Server] 🔌 Initialized for: ${workspacePath}`);
	}

	/**
	 * 📋 List available tools
	 */
	listTools() {
		return [...this._tools.values()].map(t => ({
			name: t.name,
			description: t.description,
			inputSchema: t.inputSchema
		}));
	}

	/**
	 * 🔧 Call a tool by name
	 */
	async callTool(name, args = {}) {
		const tool = this._tools.get(name);
		if (!tool) {
			return { error: `Tool not found: ${name}`, isError: true };
		}

		try {
			const result = await tool.handler(args);
			return { content: [{ type: 'text', text: typeof result === 'string' ? result : JSON.stringify(result, null, 2) }] };
		} catch (e) {
			return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
		}
	}

	/**
	 * 📚 List resources
	 */
	listResources() {
		return [...this._resources.values()].map(r => ({
			uri: r.uri,
			name: r.name,
			description: r.description,
			mimeType: r.mimeType
		}));
	}

	/**
	 * 📄 Read a resource
	 */
	async readResource(uri) {
		const resource = this._resources.get(uri);
		if (!resource) {
			return { error: `Resource not found: ${uri}` };
		}
		return await resource.handler(uri);
	}

	// ═══════════════════════════════════════════════════════════════════
	// 🔧 Built-in Tools Registration
	// ═══════════════════════════════════════════════════════════════════

	_registerBuiltInTools() {
		// 📂 read_file
		this._tools.set('read_file', {
			name: 'read_file',
			description: 'Read the contents of a file from the project workspace',
			inputSchema: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'File path (relative to workspace or absolute)' }
				},
				required: ['path']
			},
			handler: async (args) => {
				const filePath = this._resolvePath(args.path);
				const content = await fs.readFile(filePath, 'utf8');
				return content;
			}
		});

		// ✏️ write_file
		this._tools.set('write_file', {
			name: 'write_file',
			description: 'Write content to a file in the project workspace',
			inputSchema: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'File path (relative to workspace or absolute)' },
					content: { type: 'string', description: 'Content to write' }
				},
				required: ['path', 'content']
			},
			handler: async (args) => {
				const filePath = this._resolvePath(args.path);
				await fs.mkdir(path.dirname(filePath), { recursive: true });
				await fs.writeFile(filePath, args.content, 'utf8');
				return `File written: ${filePath}`;
			}
		});

		// 📁 list_directory
		this._tools.set('list_directory', {
			name: 'list_directory',
			description: 'List files and directories in a given path',
			inputSchema: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Directory path (relative or absolute)' },
					recursive: { type: 'boolean', description: 'List recursively (default: false)' }
				},
				required: ['path']
			},
			handler: async (args) => {
				const dirPath = this._resolvePath(args.path);
				const entries = await fs.readdir(dirPath, { withFileTypes: true });
				return entries.map(e => ({
					name: e.name,
					type: e.isDirectory() ? 'directory' : 'file'
				}));
			}
		});

		// 🔍 search_codebase
		this._tools.set('search_codebase', {
			name: 'search_codebase',
			description: 'Search the codebase using semantic search (Neural + BM25 + TF-IDF)',
			inputSchema: {
				type: 'object',
				properties: {
					query: { type: 'string', description: 'Natural language search query' },
					topK: { type: 'number', description: 'Number of results (default: 5)' }
				},
				required: ['query']
			},
			handler: async (args) => {
				try {
					const { codebaseIntelligence } = await import('../codebase-indexer/codebase-intelligence.js');
					const results = await codebaseIntelligence.search(args.query, args.topK || 5);
					return results.map(r => ({
						file: r.file,
						score: r.score,
						lines: `L${r.startLine}-L${r.endLine}`,
						content: r.content.substring(0, 300)
					}));
				} catch (e) {
					return `Search unavailable: ${e.message}`;
				}
			}
		});

		// 🖥️ run_command
		this._tools.set('run_command', {
			name: 'run_command',
			description: 'Execute a shell command in the workspace directory',
			inputSchema: {
				type: 'object',
				properties: {
					command: { type: 'string', description: 'Shell command to execute' },
					cwd: { type: 'string', description: 'Working directory (default: workspace root)' }
				},
				required: ['command']
			},
			handler: async (args) => {
				const cwd = args.cwd ? this._resolvePath(args.cwd) : this.workspacePath;
				const { stdout, stderr } = await execAsync(args.command, {
					cwd,
					timeout: 30000,
					maxBuffer: 1024 * 1024
				});
				return { stdout: stdout.substring(0, 5000), stderr: stderr.substring(0, 2000) };
			}
		});

		// 🔀 git_status
		this._tools.set('git_status', {
			name: 'git_status',
			description: 'Get the current git status of the workspace',
			inputSchema: {
				type: 'object',
				properties: {}
			},
			handler: async () => {
				try {
					const { stdout } = await execAsync('git status --porcelain', { cwd: this.workspacePath });
					const { stdout: branch } = await execAsync('git branch --show-current', { cwd: this.workspacePath });
					return {
						branch: branch.trim(),
						changes: stdout.split('\n').filter(Boolean).map(line => ({
							status: line.substring(0, 2).trim(),
							file: line.substring(3)
						}))
					};
				} catch (e) {
					return `Git not available: ${e.message}`;
				}
			}
		});

		// 📊 git_diff
		this._tools.set('git_diff', {
			name: 'git_diff',
			description: 'Get git diff for staged or unstaged changes',
			inputSchema: {
				type: 'object',
				properties: {
					staged: { type: 'boolean', description: 'Show staged changes (default: false)' },
					file: { type: 'string', description: 'Specific file to diff' }
				}
			},
			handler: async (args) => {
				const staged = args.staged ? '--cached' : '';
				const file = args.file || '';
				const { stdout } = await execAsync(`git diff ${staged} ${file}`, {
					cwd: this.workspacePath,
					maxBuffer: 5 * 1024 * 1024
				});
				return stdout.substring(0, 10000);
			}
		});

		// 🔍 grep_search
		this._tools.set('grep_search', {
			name: 'grep_search',
			description: 'Search for a text pattern in the codebase using grep',
			inputSchema: {
				type: 'object',
				properties: {
					pattern: { type: 'string', description: 'Pattern to search for' },
					include: { type: 'string', description: 'Glob pattern for files to include (e.g., "*.js")' },
					caseInsensitive: { type: 'boolean', description: 'Case insensitive search' }
				},
				required: ['pattern']
			},
			handler: async (args) => {
				const flags = args.caseInsensitive ? '-rni' : '-rn';
				const include = args.include ? `--include='${args.include}'` : '';
				try {
					const { stdout } = await execAsync(
						`grep ${flags} ${include} '${args.pattern}' . 2>/dev/null | head -50`,
						{ cwd: this.workspacePath, maxBuffer: 1024 * 1024 }
					);
					return stdout.substring(0, 5000);
				} catch (e) {
					return 'No matches found';
				}
			}
		});

		console.log(`[MCP Server] 🔧 Registered ${this._tools.size} built-in tools`);
	}

	/**
	 * 📁 Resolve path relative to workspace
	 */
	_resolvePath(inputPath) {
		if (path.isAbsolute(inputPath)) {
			return inputPath;
		}
		return path.join(this.workspacePath || process.cwd(), inputPath);
	}

	/**
	 * 🔌 Register external tool (for plugin system)
	 */
	registerTool(name, description, inputSchema, handler) {
		this._tools.set(name, { name, description, inputSchema, handler });
		console.log(`[MCP Server] 🔌 External tool registered: ${name}`);
	}

	/**
	 * 📊 Get server info
	 */
	getInfo() {
		return {
			name: this.name,
			version: this.version,
			workspacePath: this.workspacePath,
			toolCount: this._tools.size,
			tools: this.listTools().map(t => t.name),
			resourceCount: this._resources.size,
			promptCount: this._prompts.size
		};
	}
}

// Singleton
export const mcpServer = new MCPServer();
export default mcpServer;
