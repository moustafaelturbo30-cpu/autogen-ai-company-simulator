// mcp/mcp-client.js
// ═══════════════════════════════════════════════════════════════════
// 🔌 Phase C2: MCP Client — Connects to external MCP servers
// Discovers tools from external MCP providers and makes them
// available to the agent system
// ═══════════════════════════════════════════════════════════════════

import { exec } from 'child_process';
import { promisify } from 'util';
import fs from 'fs/promises';
import path from 'path';

const execAsync = promisify(exec);

class MCPClient {
	constructor() {
		this.connections = new Map(); // name → { config, tools, status }
		this.configPath = null;
	}

	/**
	 * 🚀 Initialize from .quantum/mcp.json config
	 */
	async initialize(workspacePath) {
		this.configPath = path.join(workspacePath, '.quantum', 'mcp.json');

		try {
			const configRaw = await fs.readFile(this.configPath, 'utf8');
			const config = JSON.parse(configRaw);

			if (config.servers && typeof config.servers === 'object') {
				for (const [name, serverConfig] of Object.entries(config.servers)) {
					await this.connect(name, serverConfig);
				}
			}

			console.log(`[MCP Client] 🔌 Loaded ${this.connections.size} external MCP servers`);
		} catch (e) {
			// No .quantum/mcp.json — that's fine
			console.log('[MCP Client] ℹ️ No .quantum/mcp.json found — no external MCP servers');
		}
	}

	/**
	 * 🔗 Connect to an external MCP server
	 */
	async connect(name, config) {
		try {
			console.log(`[MCP Client] 🔗 Connecting to: ${name} (${config.command || config.url})`);

			const connection = {
				name,
				config,
				tools: [],
				status: 'connecting',
				connectedAt: Date.now()
			};

			// For stdio-based MCP servers
			if (config.command) {
				// Discover tools by sending initialize + tools/list
				const tools = await this._discoverTools(name, config);
				connection.tools = tools;
				connection.status = 'connected';
				console.log(`[MCP Client] ✅ ${name}: ${tools.length} tools discovered`);
			}
			// For HTTP-based MCP servers
			else if (config.url) {
				connection.status = 'connected';
				console.log(`[MCP Client] ✅ ${name}: HTTP endpoint registered`);
			}

			this.connections.set(name, connection);
		} catch (e) {
			console.warn(`[MCP Client] ⚠️ Failed to connect to ${name}: ${e.message}`);
			this.connections.set(name, {
				name,
				config,
				tools: [],
				status: 'error',
				error: e.message
			});
		}
	}

	/**
	 * 🔧 Discover tools from a stdio MCP server
	 */
	async _discoverTools(name, config) {
		// In a full implementation, this would start the MCP server process
		// and communicate via JSON-RPC over stdio. For now, we parse the config.
		const tools = [];

		if (config.tools && Array.isArray(config.tools)) {
			for (const tool of config.tools) {
				tools.push({
					name: `${name}/${tool.name}`,
					description: tool.description || `Tool from ${name}`,
					inputSchema: tool.inputSchema || { type: 'object', properties: {} },
					source: name
				});
			}
		}

		return tools;
	}

	/**
	 * 🔧 Call a tool on an external MCP server
	 */
	async callTool(serverName, toolName, args = {}) {
		const connection = this.connections.get(serverName);
		if (!connection) {
			return { error: `Server not found: ${serverName}`, isError: true };
		}

		if (connection.status !== 'connected') {
			return { error: `Server ${serverName} is not connected (status: ${connection.status})`, isError: true };
		}

		try {
			// For stdio servers: pipe JSON-RPC call
			if (connection.config.command) {
				const input = JSON.stringify({
					jsonrpc: '2.0',
					id: Date.now(),
					method: 'tools/call',
					params: {
						name: toolName,
						arguments: args
					}
				});

				const { stdout } = await execAsync(
					`echo '${input}' | ${connection.config.command} ${(connection.config.args || []).join(' ')}`,
					{
						timeout: 30000,
						env: { ...process.env, ...(connection.config.env || {}) }
					}
				);

				try {
					const response = JSON.parse(stdout);
					return response.result || response;
				} catch {
					return { content: [{ type: 'text', text: stdout }] };
				}
			}

			// For HTTP servers: POST request
			if (connection.config.url) {
				const response = await fetch(`${connection.config.url}/tools/call`, {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ name: toolName, arguments: args })
				});
				return await response.json();
			}

			return { error: 'No transport available', isError: true };
		} catch (e) {
			return { error: e.message, isError: true };
		}
	}

	/**
	 * 📋 List all tools from all connected servers
	 */
	listAllTools() {
		const allTools = [];
		for (const [, connection] of this.connections) {
			if (connection.status === 'connected') {
				allTools.push(...connection.tools);
			}
		}
		return allTools;
	}

	/**
	 * 📊 Get connection info
	 */
	getInfo() {
		const servers = {};
		for (const [name, conn] of this.connections) {
			servers[name] = {
				status: conn.status,
				toolCount: conn.tools.length,
				tools: conn.tools.map(t => t.name),
				error: conn.error || null
			};
		}
		return {
			serverCount: this.connections.size,
			totalTools: this.listAllTools().length,
			servers
		};
	}
}

// Singleton
export const mcpClient = new MCPClient();
export default mcpClient;
