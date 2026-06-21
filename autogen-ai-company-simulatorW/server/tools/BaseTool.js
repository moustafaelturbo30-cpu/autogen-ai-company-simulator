// server/tools/BaseTool.js
// ═══════════════════════════════════════════════════════════════════
// 🧱 BASE TOOL — Abstract base class for all ToolManager tools
// Every tool MUST extend this class and implement execute()
// ═══════════════════════════════════════════════════════════════════

export class BaseTool {
    /**
     * @param {Object} options
     * @param {string} options.name Tool name (e.g., 'run_command')
     * @param {string} options.description What the tool does
     * @param {Object} options.parameters JSON schema of parameters
     * @param {string[]} [options.examples] Example usage strings
     * @param {string} [options.category] Tool category (terminal, editor, search, etc.)
     * @param {string} [options.capability] The sense/action this tool gives the agent
     * @param {string} [options.whenToUse] Decision rule for using this tool
     * @param {string} [options.whenNotToUse] Decision rule for avoiding this tool
     * @param {boolean} [options.requiresFreshContext] Whether the tool should be used after fresh observation
     * @param {boolean} [options.mutatesWorkspace] Whether this tool changes workspace state
     * @param {boolean|string} [options.requiresApproval] Whether this tool can require user approval
     * @param {string} [options.nativeApplyBehavior] Behavior when VS Code native apply/review mode is active
     */
    constructor({
        name,
        description,
        parameters,
        examples = [],
        category = 'general',
        capability = '',
        whenToUse = '',
        whenNotToUse = '',
        requiresFreshContext = false,
        mutatesWorkspace = false,
        requiresApproval = false,
        nativeApplyBehavior = ''
    }) {
        if (!name) throw new Error('BaseTool: name is required');
        if (!description) throw new Error('BaseTool: description is required');
        this.name = name;
        this.description = description;
        this.parameters = parameters || {};
        this.examples = examples;
        this.category = category;
        this.capability = capability;
        this.whenToUse = whenToUse;
        this.whenNotToUse = whenNotToUse;
        this.requiresFreshContext = requiresFreshContext;
        this.mutatesWorkspace = mutatesWorkspace;
        this.requiresApproval = requiresApproval;
        this.nativeApplyBehavior = nativeApplyBehavior;
    }

    /**
     * Execute the tool logic — MUST be implemented by subclass
     * @param {Object} params Parsed JSON parameters from the LLM
     * @param {Object} context App context (sendSSE, streamChunk, workspacePath, etc)
     * @returns {Promise<{ success: boolean, output: string, [key: string]: any }>}
     */
    async execute(params, context) {
        throw new Error(`${this.name}: execute() must be implemented by subclass`);
    }

    /**
     * Uniform success response — use this in subclass execute() for consistency.
     * @param {string} output Human-readable result text
     * @param {Object} [extra] Additional fields to merge into the result
     * @returns {{ success: true, output: string }}
     */
    _success(output, extra = {}) {
        return { success: true, output, ...extra };
    }

    /**
     * Uniform error response — always returns { success: false, output }.
     * @param {string} message Error description
     * @returns {{ success: false, output: string }}
     */
    _error(message) {
        return { success: false, output: message };
    }

    /**
     * Generate rich prompt instruction for the system prompt
     * Used by ToolManager.getSystemPrompt() to auto-document all tools
     */
    getPromptInstruction() {
        // Build a simple example JSON with placeholder values
        const exampleParams = {};
        if (this.parameters?.properties) {
            for (const [key, schema] of Object.entries(this.parameters.properties)) {
                const isRequired = this.parameters.required?.includes(key);
                if (isRequired) {
                    // Use descriptive placeholder values
                    if (schema.type === 'string') exampleParams[key] = `<${key}>`;
                    else if (schema.type === 'number') exampleParams[key] = 1;
                    else if (schema.type === 'boolean') exampleParams[key] = true;
                    else if (schema.type === 'array') exampleParams[key] = [];
                    else exampleParams[key] = `<${key}>`;
                }
            }
        }

        // Build parameter descriptions (one line each, only required params highlighted)
        const paramDescs = [];
        if (this.parameters?.properties) {
            for (const [key, schema] of Object.entries(this.parameters.properties)) {
                const req = this.parameters.required?.includes(key) ? '★' : '○';
                paramDescs.push(`     ${req} ${key} (${schema.type}): ${schema.description || ''}`);
            }
        }

        let instruction = `**${this.name}** — ${this.description}\n`;
        instruction += `   Params:\n${paramDescs.join('\n')}\n`;
        instruction += `   Example: <tool_call name="${this.name}"> ${JSON.stringify(exampleParams)} </tool_call>\n`;

        return instruction;
    }
}
