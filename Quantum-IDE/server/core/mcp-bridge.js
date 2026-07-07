// server/core/mcp-bridge.js
// ═══════════════════════════════════════════════════════════════════
// 🔌 MCP BRIDGE — Full Model Context Protocol implementation
// Manages persistent child processes for stdio MCP servers,
// speaks JSON-RPC 2.0 over stdin/stdout, and merges external
// tools into the Quantum IDE tool registry at session start.
//
// Config file: .quantum/mcp.json in the project root.
// Example config:
//   {
//     "servers": {
//       "my-db": {
//         "command": "node",
//         "args": ["./my-mcp-server.js"],
//         "env": { "DB_URL": "postgres://..." }
//       },
//       "remote-api": {
//         "url": "http://localhost:9000"
//       }
//     }
//   }
// ═══════════════════════════════════════════════════════════════════

import { spawn } from 'child_process';
import { createInterface } from 'readline';
import fs from 'fs';
import path from 'path';
import { log } from '../utils/logging.js';

// ═══════════════════════════════════════════════════════════════════
// 1. StdioMCPProcess — Manages a single persistent MCP server process
// ═══════════════════════════════════════════════════════════════════

class StdioMCPProcess {
	constructor(name, config) {
		this.name     = name;
		this.config   = config;
		this.proc     = null;
		this.rl       = null;
		this.pending  = new Map();   // id → { resolve, reject, timer }
		this.tools    = [];
		this.status   = 'idle';
		this._idCounter = 0;
	}

	// ── Start the process ────────────────────────────────────────────
	async start() {
		const { command, args = [], env = {} } = this.config;
		this.status = 'starting';

		try {
			this.proc = spawn(command, args, {
				env:   { ...process.env, ...env },
				stdio: ['pipe', 'pipe', 'pipe'],
			});

			this.proc.on('error', (e) => {
				log(`[MCP:${this.name}] ❌ Process error: ${e.message}`);
				this.status = 'error';
			});

			this.proc.on('exit', (code) => {
				log(`[MCP:${this.name}] 💀 Process exited (code ${code})`);
				this.status = 'dead';
				// Reject all pending calls
				for (const [, p] of this.pending) {
					p.reject(new Error(`MCP server ${this.name} exited`));
					clearTimeout(p.timer);
				}
				this.pending.clear();
			});

			// Parse NDJSON from stdout line by line
			this.rl = createInterface({ input: this.proc.stdout, crlfDelay: Infinity });
			this.rl.on('line', (line) => this._handleLine(line));

			// Log stderr without crashing
			this.proc.stderr?.on('data', (d) => {
				log(`[MCP:${this.name}] stderr: ${d.toString().trim().slice(0, 200)}`);
			});

			// Initialize handshake (MCP protocol)
			const initResult = await this._call('initialize', {
				protocolVersion: '2024-11-05',
				capabilities:    {},
				clientInfo:      { name: 'quantum-ide', version: '1.0.0' },
			}, 8000);

			log(`[MCP:${this.name}] ✅ Initialized: ${JSON.stringify(initResult?.serverInfo || {})}`);

			// Discover tools
			await this._notify('notifications/initialized', {});
			const toolsResult = await this._call('tools/list', {}, 8000);
			this.tools = (toolsResult?.tools || []).map(t => ({
				...t,
				// Prefix tool name with server name for uniqueness
				name:   `${this.name}__${t.name}`,
				_mcpServer: this.name,
				_mcpTool:   t.name,
			}));

			this.status = 'connected';
			log(`[MCP:${this.name}] 🔧 ${this.tools.length} tools available`);
			return true;
		} catch (e) {
			log(`[MCP:${this.name}] ⚠️ Start failed: ${e.message}`);
			this.status = 'error';
			return false;
		}
	}

	// ── Call a method and wait for response ──────────────────────────
	_call(method, params, timeoutMs = 15000) {
		return new Promise((resolve, reject) => {
			const id = ++this._idCounter;
			const msg = JSON.stringify({ jsonrpc: '2.0', id, method, params });

			const timer = setTimeout(() => {
				this.pending.delete(id);
				reject(new Error(`[MCP:${this.name}] Timeout waiting for ${method}`));
			}, timeoutMs);

			this.pending.set(id, { resolve, reject, timer });

			try {
				this.proc.stdin.write(msg + '\n');
			} catch (e) {
				this.pending.delete(id);
				clearTimeout(timer);
				reject(e);
			}
		});
	}

	// ── Send a notification (no response expected) ───────────────────
	_notify(method, params) {
		try {
			const msg = JSON.stringify({ jsonrpc: '2.0', method, params });
			this.proc.stdin.write(msg + '\n');
		} catch { /* non-fatal */ }
	}

	// ── Handle incoming JSON-RPC lines ───────────────────────────────
	_handleLine(line) {
		if (!line.trim()) return;
		try {
			const msg = JSON.parse(line);
			if (msg.id && this.pending.has(msg.id)) {
				const { resolve, reject, timer } = this.pending.get(msg.id);
				this.pending.delete(msg.id);
				clearTimeout(timer);
				if (msg.error) reject(new Error(msg.error.message || 'MCP error'));
				else resolve(msg.result);
			}
		} catch { /* ignore malformed lines */ }
	}

	// ── Call a tool ──────────────────────────────────────────────────
	async callTool(mcpToolName, args = {}) {
		if (this.status !== 'connected') {
			return { isError: true, content: [{ type: 'text', text: `MCP server ${this.name} not connected` }] };
		}
		try {
			const result = await this._call('tools/call', { name: mcpToolName, arguments: args }, 30000);
			return result;
		} catch (e) {
			return { isError: true, content: [{ type: 'text', text: e.message }] };
		}
	}

	// ── Stop the process ─────────────────────────────────────────────
	stop() {
		this.rl?.close();
		try { this.proc?.stdin?.end(); } catch { /* ok */ }
		try { this.proc?.kill(); } catch { /* ok */ }
		this.status = 'stopped';
	}
}

// ═══════════════════════════════════════════════════════════════════
// 2. HTTP MCP Server — Simple REST-based MCP
// ═══════════════════════════════════════════════════════════════════

class HttpMCPServer {
	constructor(name, config) {
		this.name   = name;
		this.config = config;
		this.tools  = [];
		this.status = 'idle';
	}

	async start() {
		try {
			const resp = await fetch(`${this.config.url}/tools/list`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body:   JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
				signal: AbortSignal.timeout(8000),
			});
			const data = await resp.json();
			this.tools = (data?.result?.tools || []).map(t => ({
				...t,
				name:       `${this.name}__${t.name}`,
				_mcpServer: this.name,
				_mcpTool:   t.name,
			}));
			this.status = 'connected';
			log(`[MCP:${this.name}] ✅ HTTP connected — ${this.tools.length} tools`);
			return true;
		} catch (e) {
			log(`[MCP:${this.name}] ⚠️ HTTP connect failed: ${e.message}`);
			this.status = 'error';
			return false;
		}
	}

	async callTool(mcpToolName, args = {}) {
		try {
			const resp = await fetch(`${this.config.url}/tools/call`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body:   JSON.stringify({ name: mcpToolName, arguments: args }),
				signal: AbortSignal.timeout(30000),
			});
			return await resp.json();
		} catch (e) {
			return { isError: true, content: [{ type: 'text', text: e.message }] };
		}
	}

	stop() { this.status = 'stopped'; }
}

// ═══════════════════════════════════════════════════════════════════
// 3. MCPBridge — Orchestrates all MCP server connections
// ═══════════════════════════════════════════════════════════════════

class MCPBridge {
	constructor() {
		this.servers = new Map();  // serverName → StdioMCPProcess | HttpMCPServer
	}

	// ── Initialize from .quantum/mcp.json ────────────────────────────
	async initialize(workspacePath) {
		if (!workspacePath) return;

		const configPaths = [
			path.join(workspacePath, '.quantum', 'mcp.json'),
			path.join(workspacePath, 'quantum-mcp.json'),
		];

		let config = null;
		for (const p of configPaths) {
			try {
				if (fs.existsSync(p)) {
					config = JSON.parse(fs.readFileSync(p, 'utf-8'));
					log(`[MCPBridge] 📋 Config loaded from: ${p}`);
					break;
				}
			} catch (e) {
				log(`[MCPBridge] ⚠️ Failed to parse ${p}: ${e.message}`);
			}
		}

		if (!config?.servers) {
			log('[MCPBridge] ℹ️ No MCP config found — external MCP servers disabled');
			return;
		}

		const startPromises = [];
		for (const [name, serverConfig] of Object.entries(config.servers)) {
			if (serverConfig.disabled) continue;
			startPromises.push(this._connectServer(name, serverConfig));
		}

		await Promise.allSettled(startPromises);
		const connected = [...this.servers.values()].filter(s => s.status === 'connected').length;
		log(`[MCPBridge] 🔌 ${connected}/${this.servers.size} MCP servers connected`);
	}

	async _connectServer(name, config) {
		let server;
		if (config.url) {
			server = new HttpMCPServer(name, config);
		} else if (config.command) {
			server = new StdioMCPProcess(name, config);
		} else {
			log(`[MCPBridge] ⚠️ Server "${name}" has no command or url — skipped`);
			return;
		}

		this.servers.set(name, server);
		await server.start();
	}

	// ── Get all tools from all connected servers ──────────────────────
	getAllTools() {
		const tools = [];
		for (const server of this.servers.values()) {
			if (server.status === 'connected') tools.push(...server.tools);
		}
		return tools;
	}

	// ── Execute an MCP tool by its prefixed name ──────────────────────
	async executeTool(prefixedName, args) {
		// Format: "serverName__toolName"
		const sep = prefixedName.indexOf('__');
		if (sep === -1) return { success: false, output: `Invalid MCP tool name: ${prefixedName}` };

		const serverName  = prefixedName.slice(0, sep);
		const mcpToolName = prefixedName.slice(sep + 2);
		const server = this.servers.get(serverName);

		if (!server) return { success: false, output: `MCP server not found: ${serverName}` };

		const result = await server.callTool(mcpToolName, args);

		if (result?.isError) {
			const errText = result.content?.map(c => c.text).join('\n') || 'Unknown error';
			return { success: false, output: `MCP error: ${errText}` };
		}

		// Normalize result to { success, output }
		const content = result?.content || result;
		if (Array.isArray(content)) {
			return { success: true, output: content.map(c => c.text || JSON.stringify(c)).join('\n') };
		}
		return { success: true, output: typeof content === 'string' ? content : JSON.stringify(content) };
	}

	// ── Status report ────────────────────────────────────────────────
	getStatus() {
		const result = {};
		for (const [name, s] of this.servers) {
			result[name] = { status: s.status, tools: s.tools.length };
		}
		return result;
	}

	// ── Shutdown all servers ─────────────────────────────────────────
	async shutdown() {
		for (const server of this.servers.values()) server.stop();
		this.servers.clear();
		log('[MCPBridge] 🔌 All MCP servers stopped');
	}
}

// Singleton
export const mcpBridge = new MCPBridge();
export default mcpBridge;
