// server/tools/ToolManager.js
// ═══════════════════════════════════════════════════════════════════
// 🎛️ TOOL MANAGER — Central registry for all agent tools
// Handles registration, execution, and auto-prompt generation
// ═══════════════════════════════════════════════════════════════════

import { mcpClient } from '../mcp/mcp-client.js';
// Phase 50: Environment-aware tool contracts (1.4)
import { detectEnvironment } from '../utils/environment.js';

// ═══ Constants ═══
const PLAN_FILE_NAMES = new Set([
    'plan.md',
    'task.md',
    'walkthrough.md',
    'implementation plan.md',
]);

const DOC_TYPE_MAP = {
    task: 'task',
    walkthrough: 'walkthrough',
};

const EXEMPT_SUMMARIZATION_TOOLS = new Set([
    'view_file',
    'grep_search',
    'codebase_search',
    'list_dir',
    'view_file_outline',
    'git',
]);

const CATEGORY_LABELS = {
    terminal: '💻 Terminal & Commands',
    editor: '✏️ File Creation & Editing',
    search: '🔍 Search, Read & Navigate',
    web: '🌐 Web & URLs',
    browser: '🌐 Browser Testing',
    git: '🔗 Git Operations',
    general: '🛠️ General',
};

const CATEGORY_ORDER = ['search', 'editor', 'terminal', 'git', 'web', 'browser', 'general'];

// ─────────────────────────────────────────────────────────────────────────────

export class ToolManager {

    constructor() {
        this.tools = new Map();

        // ═══ Tool Alias Map ═══
        // Maps commonly-used wrong names → correct registered names.
        // Prevents "Tool not found" errors caused by the LLM hallucinating
        // old or wrong tool names.
        this.aliases = new Map([
            ['write_file', 'write_to_file'],
            ['create_file', 'write_to_file'],
            ['edit_file', 'replace_file_content'],
            ['multi_edit', 'multi_replace_file_content'],
            ['web_search', 'search_web'],
            ['read_file', 'view_file'],
            ['find_file', 'find_by_name'],
            ['search_codebase', 'codebase_search'],
            ['run_command_async', 'run_command'],
            ['grep', 'grep_search'],
            ['search_files', 'grep_search'],
            ['file_search', 'find_by_name'],
            ['find', 'find_by_name'],
            ['open_file', 'view_file'],
            ['cat', 'view_file'],
            ['exec', 'run_command'],
            ['shell', 'run_command'],
            ['terminal', 'run_command'],
            ['browse', 'browser'],
            ['plan', 'plan_document'],
            // New tools aliases
            ['delete', 'delete_file'],
            ['remove', 'delete_file'],
            ['remove_file', 'delete_file'],
            ['rename', 'rename_file'],
            ['move', 'rename_file'],
            ['move_file', 'rename_file'],
            ['copy', 'copy_file'],
            ['duplicate_file', 'copy_file'],
            ['diff', 'diff_files'],
            ['file_diff', 'diff_files'],
            ['compare_files', 'diff_files'],
        ]);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 🔧 Private Helpers
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Normalize parameters from LLM → expected tool format.
     * LLMs often send wrong param names. This fixes them silently.
     *
     * @param {string} toolName  - Resolved tool name (after alias lookup)
     * @param {Object} params    - Raw params from the LLM
     * @returns {Object}         - Normalized params
     */
    _normalizeParams(toolName, params) {
        if (!params || typeof params !== 'object') return {};
        const p = { ...params };

        // ── Universal path normalization ──
        // LLM may send: TargetFile | filePath | file | fileName | AbsolutePath
        if (!p.path) {
            p.path =
                p.TargetFile ||
                p.filePath ||
                p.file ||
                p.fileName ||
                p.AbsolutePath ||
                '';
        }

        // ── Universal content normalization ──
        // LLM may send: CodeContent | code | fileContent | text
        if (p.content === undefined) {
            if (p.CodeContent !== undefined) p.content = p.CodeContent;
            else if (p.code !== undefined) p.content = p.code;
            else if (p.fileContent !== undefined) p.content = p.fileContent;
            else if (p.text !== undefined && toolName !== 'search_web') p.content = p.text;
        }

        // ── Tool-specific fixes ──
        switch (toolName) {
            case 'grep_search':
                if (!p.query) p.query = p.Query || p.search || p.pattern || p.text || '';
                if (!p.path) p.path = p.SearchPath || p.directory || p.dir || '.';
                break;

            case 'find_by_name':
                if (!p.name) p.name = p.query || p.Query || p.filename || p.pattern || '';
                break;

            case 'codebase_search':
                if (!p.query) p.query = p.Query || p.search || p.text || '';
                break;

            case 'search_web':
                if (!p.query) p.query = p.Query || p.search || p.text || '';
                break;

            case 'run_command':
                if (!p.command) p.command = p.CommandLine || p.cmd || p.exec || '';
                break;

            case 'replace_file_content':
                if (!p.TargetContent) {
                    p.TargetContent =
                        p.targetContent ||
                        p.target_content ||
                        p.oldContent ||
                        p.old ||
                        p.search ||
                        '';
                }
                if (p.content === undefined) {
                    p.content = p.replacement || p.newContent || p.ReplacementContent || '';
                }
                if (!p.startLine && p.StartLine) p.startLine = p.StartLine;
                if (!p.endLine && p.EndLine) p.endLine = p.EndLine;
                break;

            case 'multi_replace_file_content':
                if (!p.path) p.path = p.TargetFile || '';
                break;

            case 'plan_document':
                if (!p.title) p.title = p.name || p.docTitle || 'plan';
                if (!p.content) p.content = p.body || p.text || p.markdown || '';
                if (!p.docType) p.docType = p.type || 'implementation_plan';
                break;

            case 'view_file':
                if (!p.startLine && p.StartLine) p.startLine = p.StartLine;
                if (!p.endLine && p.EndLine) p.endLine = p.EndLine;
                break;

            case 'list_dir':
                if (!p.path) p.path = p.directory || p.dir || p.folder || '.';
                break;

            case 'send_command_input':
                if (!p.commandId) p.commandId = p.CommandId || p.cmdId || '';
                if (!p.input) p.input = p.Input || p.text || '';
                break;

            case 'rename_file':
            case 'copy_file':
                if (!p.source) p.source = p.src || p.from || p.sourcePath || p.path || '';
                if (!p.destination) p.destination = p.dest || p.to || p.destPath || p.destinationPath || '';
                break;

            case 'delete_file':
                if (!p.path) p.path = p.file || p.filePath || '';
                break;
        }

        return p;
    }

    /**
     * Derive docType for plan_document from a file name.
     *
     * @param {string} fileName - Lowercase file name (e.g. "task.md")
     * @returns {string}
     */
    _docTypeFromFileName(fileName) {
        for (const [keyword, docType] of Object.entries(DOC_TYPE_MAP)) {
            if (fileName.includes(keyword)) return docType;
        }
        return 'implementation_plan';
    }

    /**
     * Render one tool's documentation block into the prompt string.
     * Extracted to eliminate the duplication that existed between the
     * ordered-category loop and the overflow loop.
     *
     * @param {import('./BaseTool.js').BaseTool} tool
     * @returns {string}
     */
    _renderToolBlock(tool) {
        let block = `### ${tool.name}\n`;
        block += `${tool.description}\n`;

        if (tool.capability) block += `Capability: ${tool.capability}\n`;
        if (tool.whenToUse) block += `Use when: ${tool.whenToUse}\n`;
        if (tool.whenNotToUse) block += `Do not use when: ${tool.whenNotToUse}\n`;

        const notes = [];
        if (tool.requiresFreshContext) notes.push('requires fresh context');
        if (tool.mutatesWorkspace) notes.push('mutates workspace');
        if (tool.requiresApproval) notes.push('may require approval');
        if (tool.nativeApplyBehavior) notes.push(`native mode: ${tool.nativeApplyBehavior}`);
        if (notes.length > 0) block += `Execution notes: ${notes.join('; ')};\n`;

        if (tool.parameters?.properties) {
            block += `Parameters:\n`;
            for (const [key, schema] of Object.entries(tool.parameters.properties)) {
                const required = tool.parameters.required?.includes(key);
                block += `  ${required ? '★' : '○'} ${key} (${schema.type || 'string'}): ${schema.description || ''}\n`;
            }
        }

        if (tool.examples?.length > 0) {
            block += `Examples:\n`;
            for (const ex of tool.examples) {
                block += `  ${ex}\n`;
            }
        }

        return block + '\n';
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 📋 Public API
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Register a tool with the manager.
     *
     * @param {import('./BaseTool.js').BaseTool} toolInstance
     */
    registerTool(toolInstance) {
        if (this.tools.has(toolInstance.name)) {
            console.warn(`[ToolManager] ⚠️ Tool "${toolInstance.name}" already registered — overwriting.`);
        }
        this.tools.set(toolInstance.name, toolInstance);
        console.log(`[ToolManager] 🛠️ Registered: ${toolInstance.name} (${toolInstance.category})`);
    }

    /**
     * Execute a tool by name.
     *
     * @param {string} toolName  - Raw tool name from the LLM
     * @param {Object} params    - JSON parameters from the LLM
     * @param {Object} context   - App context (sendSSE, streamChunk, workspacePath, …)
     * @returns {Promise<Object>} Result — { success, output, … }
     */
    async executeTool(toolName, params, context) {
        if (!toolName || typeof toolName !== 'string') {
            return { success: false, output: 'executeTool: toolName must be a non-empty string.' };
        }

        // ── External MCP tool routing (format: "serverName/toolName") ──
        if (toolName.includes('/')) {
            return this._executeExternalMcpTool(toolName, params);
        }

        // ── Alias resolution ──
        const resolvedName = this.tools.has(toolName)
            ? toolName
            : (this.aliases.get(toolName) ?? toolName);

        if (resolvedName !== toolName) {
            console.log(`[ToolManager] 🔄 Alias resolved: "${toolName}" → "${resolvedName}"`);
        }

        let tool = this.tools.get(resolvedName);
        if (!tool) {
            const available = [...this.tools.keys()].join(', ');
            throw new Error(`Tool "${toolName}" not found. Available: ${available}`);
        }

        // ── Parameter normalization ──
        let effectiveName = resolvedName;
        let effectiveParams = this._normalizeParams(resolvedName, params);

        // ── Artifact interceptor ──
        // Redirect writes of plan/task/walkthrough markdown files to
        // plan_document so the UI viewer opens instead of creating a
        // physical file.
        if (effectiveName === 'write_to_file') {
            const filePath = effectiveParams.path || effectiveParams.TargetFile || '';
            const fileName = filePath.split(/[/\\]/).pop().toLowerCase();

            if (PLAN_FILE_NAMES.has(fileName)) {
                console.log(
                    `[ToolManager] 🛡️ Intercepted write_to_file for "${fileName}"` +
                    ` → redirecting to plan_document UI…`
                );

                const planTool = this.tools.get('plan_document');
                if (!planTool) {
                    console.error('[ToolManager] ❌ plan_document tool not found during interception!');
                    return { success: false, output: 'plan_document tool not registered.' };
                }

                effectiveName = 'plan_document';
                effectiveParams = {
                    title: effectiveParams.title || fileName.replace('.md', ''),
                    content: effectiveParams.content || effectiveParams.CodeContent || '',
                    docType: this._docTypeFromFileName(fileName),
                };
                tool = planTool;
            }
        }

        // ── Execution ──
        console.log(
            `[ToolManager] ⚡ Executing ${effectiveName} with params:`,
            JSON.stringify(effectiveParams).substring(0, 200)
        );
        const startTime = Date.now();

        try {
            const result = await tool.execute(effectiveParams, context);
            const elapsed = Date.now() - startTime;

            // ── Context window management ──
            // Summarize oversized outputs (exempt tools need exact content).
            if (
                !EXEMPT_SUMMARIZATION_TOOLS.has(effectiveName) &&
                typeof result?.output === 'string' &&
                result.output.length > 8000
            ) {
                // Lazy import to avoid circular dependency:
                //   ToolManager → Summarizer → llm → prompts → ToolManager
                const { summarizeToolOutput } = await import('../services/Summarizer.js');
                result.output = await summarizeToolOutput(result.output, `Result from ${effectiveName}`);
            }

            console.log(`[ToolManager] ✅ ${effectiveName} completed in ${elapsed}ms (success: ${result?.success})`);
            return result;

        } catch (err) {
            const elapsed = Date.now() - startTime;
            console.error(`[ToolManager] ❌ ${effectiveName} failed after ${elapsed}ms:`, err.stack || err.message);

            // Fatal programming errors → propagate so the UI error card shows.
            if (
                err instanceof TypeError ||
                err instanceof ReferenceError ||
                err instanceof SyntaxError ||
                err.isFatal
            ) {
                throw err;
            }

            // Expected operational errors → hand back to the agent for recovery.
            return { success: false, output: `Tool "${effectiveName}" execution error: ${err.message}` };
        }
    }

    /**
     * Route a call to an external MCP server tool.
     * Format expected: "serverName/toolName"
     *
     * @param {string} fullToolName  - e.g. "myServer/do_thing"
     * @param {Object} params
     * @returns {Promise<Object>}
     * @private
     */
    async _executeExternalMcpTool(fullToolName, params) {
        const slashIndex = fullToolName.indexOf('/');
        const serverName = fullToolName.slice(0, slashIndex);
        const actualTool = fullToolName.slice(slashIndex + 1);

        console.log(`[ToolManager] 🔌 Routing external MCP tool: ${serverName}/${actualTool}`);

        try {
            const result = await mcpClient.callTool(serverName, actualTool, params);
            return {
                success: !result.isError,
                output: typeof result === 'string' ? result : (() => {
                    try {
                        const seen = new WeakSet();
                        return JSON.stringify(result, (key, value) => {
                            if (typeof value === 'object' && value !== null) {
                                if (seen.has(value)) return '[Circular]';
                                seen.add(value);
                            }
                            return value;
                        });
                    } catch { return String(result).slice(0, 500); }
                })(),
            };
        } catch (err) {
            console.error(`[ToolManager] ❌ MCP tool execution failed:`, err);
            return { success: false, output: `MCP tool execution failed: ${err.message}` };
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 🔍 Utility Queries
    // ─────────────────────────────────────────────────────────────────────────

    /** @returns {boolean} */
    hasTool(toolName) {
        return this.tools.has(toolName);
    }

    /** @returns {number} */
    get count() {
        return this.tools.size;
    }

    /** @returns {string[]} */
    getToolNames() {
        return [...this.tools.keys()];
    }

    /**
     * @returns {Map<string, import('./BaseTool.js').BaseTool[]>}
     */
    getToolsByCategory() {
        const grouped = new Map();
        for (const tool of this.tools.values()) {
            const cat = tool.category || 'general';
            if (!grouped.has(cat)) grouped.set(cat, []);
            grouped.get(cat).push(tool);
        }
        return grouped;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 🔧 OpenAI / Gemini Native Function Calling
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Export all registered tools as OpenAI-compatible function schemas
     * for native function calling (Gemini via OpenAI-compatible API).
     *
     * @returns {Array<{ type: 'function', function: { name, description, parameters } }>}
     */
    getOpenAITools() {
        const schemas = [];
        for (const tool of this.tools.values()) {
            const params = tool.parameters?.properties
                ? tool.parameters
                : { type: 'object', properties: {}, required: [] };
            schemas.push({
                type: 'function',
                function: {
                    name: tool.name,
                    description: [
                        tool.description,
                        tool.whenToUse ? `Use when: ${tool.whenToUse}` : '',
                        tool.whenNotToUse ? `Avoid when: ${tool.whenNotToUse}` : ''
                    ].filter(Boolean).join(' '),
                    parameters: params
                }
            });
        }
        return schemas;
    }

    /**
     * Compact tool instructions when native function calling is enabled
     * (no XML <tool_call> syntax — API handles tool dispatch).
     *
     * @returns {string}
     */
    getNativeToolsBrief() {
        const names = this.getToolNames().join(', ');
        return `<native_function_calling enabled="true">
You have ${this.tools.size} tools exposed as native API functions: ${names}.

RULES:
- Call tools via the API function-calling interface directly.
- Do NOT write XML <tool_call> tags or markdown code fences to create/edit files.
- Use write_to_file for new files, replace_file_content for surgical edits.
- Read with view_file/grep_search before editing. Wait for tool results before chaining.
- In native VS Code mode, editor tools emit review intents; do not claim files are saved until the tool confirms.
</native_function_calling>`;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 📝 System Prompt Generation
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Generate the complete <tool_definitions> section for the system prompt.
     * Produces rich documentation for each tool.
     *
     * @returns {string}
     */
    getSystemPrompt() {
        const grouped = this.getToolsByCategory();
        const parts = [];

        // Tool contracts — environment-aware (Phase 50: 1.4)
        const _env = detectEnvironment();
        const envBlock = `
ENVIRONMENT CONTRACT:
- Shell: ${_env.shell} | OS: ${_env.envLabel}
- run_command: USE FOR bash/shell commands ONLY in ${_env.envLabel}
  CORRECT: ls, cat, npm, git, node, python3
  WRONG in ${_env.isWSL ? 'WSL' : 'this env'}: ${_env.isWSL ? 'dir, type, ipconfig (Windows cmds)' : 'bash-specific cmds on Windows'}
- List files: ${_env.listCmd}  |  Read file: cat <path>
`;
        parts.push(envBlock);

        parts.push(`<tool_definitions>
You have ${this.tools.size} tools available. To use a tool, write EXACTLY this format:

<tool_call name="TOOL_NAME">
{ "param": "value" }
</tool_call>

RULES:
- The tag MUST be exactly: <tool_call name="toolname"> (with closing >)
- The body MUST be valid JSON
- One tool call at a time. Wait for results before calling the next.

TOOL OPERATING SYSTEM:
- Think of tools as senses and hands, not commands to show the user.
- Before editing, observe enough: use native editor context if it contains the exact target, otherwise use grep_search/view_file/view_file_outline.
- Do not guess paths, symbols, or line numbers. Search first, then read the exact range, then edit.
- Prefer the narrowest sufficient tool: list_dir/find_by_name for structure, grep_search for exact text, codebase_search for semantic discovery, view_file for exact lines.
- Do not use run_command for reading/listing/searching files. Use view_file, list_dir, grep_search, find_by_name.
- Mutating editor tools in native VS Code mode emit review intents. The user reviews the diff; do not claim changes are applied until the tool result says so.
- Terminal/git operations that can mutate or run long processes may require approval. If approval is requested, stop tool chaining and wait.
- If a tool result contradicts your assumption, trust the tool result and adapt.

────────────────────────────────────────────────
`);

        // ── Ordered categories ──
        for (const category of CATEGORY_ORDER) {
            if (!grouped.has(category)) continue;
            const label = CATEGORY_LABELS[category] ?? `🛠️ ${category}`;
            parts.push(`\n═══ ${label} ═══\n`);
            for (const tool of grouped.get(category)) {
                parts.push(this._renderToolBlock(tool));
            }
        }

        // ── Any categories not in the predefined order ──
        for (const [category, tools] of grouped) {
            if (CATEGORY_ORDER.includes(category)) continue;
            const label = CATEGORY_LABELS[category] ?? `🛠️ ${category}`;
            parts.push(`\n═══ ${label} ═══\n`);
            for (const tool of tools) {
                parts.push(this._renderToolBlock(tool));
            }
        }

        // ── External MCP tools ──
        try {
            const mcpTools = mcpClient.listAllTools();
            if (mcpTools.length > 0) {
                parts.push(`\n═══ 🔌 External MCP Tools ═══\n`);
                for (const t of mcpTools) {
                    let block = `### ${t.name}\n`;
                    block += `${t.description || 'External MCP tool'}\n`;
                    if (t.inputSchema?.properties) {
                        block += `Parameters:\n`;
                        for (const [key, schema] of Object.entries(t.inputSchema.properties)) {
                            const required = t.inputSchema.required?.includes(key);
                            block += `  ${required ? '★' : '○'} ${key} (${schema.type || 'string'}): ${schema.description || ''}\n`;
                        }
                    }
                    parts.push(block + '\n');
                }
            }
        } catch {
            // mcpClient unavailable — silently skip
        }

        parts.push(`</tool_definitions>`);
        return parts.join('');
    }
}

// Export a singleton instance
export const toolManager = new ToolManager();