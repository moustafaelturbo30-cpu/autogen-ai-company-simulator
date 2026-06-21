import { AGENT_DEFINITIONS } from '../agents/AgentRegistry.js';
import { executeSafeCommand, isDangerousCommand } from './terminalIntegration.js'; // We will create this
const AGENTS = AGENT_DEFINITIONS;

const LANG_MAP = {
    js: 'JS', ts: 'TS', tsx: 'TSX', jsx: 'JSX', css: 'CSS',
    html: 'HTML', json: 'JSON', md: 'MD', py: 'Python', go: 'Go'
};

function countContentLines(content) {
    return content.length === 0 ? 0 : content.split('\n').length;
}

function languageFromPath(filePath) {
    const ext = filePath.split('.').pop() || '';
    return LANG_MAP[ext] || ext.toUpperCase();
}

export class StreamProcessor {
    constructor(res, agentsOptions, callbacks) {
        this.res = res;
        this.options = agentsOptions;
        this.callbacks = callbacks; // callbacks like: onFinish, onSaveCmd, onSaveFile, etc.

        // State Machine
        this.tagBuffer = '';
        this.isThinking = false;
        this.isInCmd = false;
        this.cmdBuffer = '';
        this.isInFile = false;
        this.fileBuffer = '';
        this.currentFilePath = '';
        this.isInWeb = false;
        this.webBuffer = '';

        this.PARTIAL_TAG_PREFIXES = [
            '<thinking', '</thinking',
            '<think', '</think',
            '<file', '</file',
            '<edit', '</edit',
            '<cmd', '</cmd',
            '<تفكير', '</تفكير',
            '<web', '</web'
        ];
    }

    streamChunk(content, type = 'response_chunk') {
        if (!content) return;
        const data = `data: ${JSON.stringify({ type, content })}\n\n`;
        this.res.write(data);
        if (this.res.flush) this.res.flush();
    }

    sendSSE(eventData) {
        const data = `data: ${JSON.stringify(eventData)}\n\n`;
        this.res.write(data);
        if (this.res.flush) this.res.flush();
    }

    async processChunk(chunk) {
        let content = this.tagBuffer + chunk;
        this.tagBuffer = '';

        // 🔧 حماية دقيقة: نبحث فقط عن partial tags حقيقية لـ thinking/file/cmd/web
        let endsWithPartial = false;
        let splitPoint = content.length;

        for (const prefix of this.PARTIAL_TAG_PREFIXES) {
            for (let len = 1; len <= prefix.length; len++) {
                const fragment = prefix.substring(0, len);
                if (content.endsWith(fragment)) {
                    endsWithPartial = true;
                    splitPoint = content.length - fragment.length;
                    break;
                }
            }
            if (endsWithPartial) break;
        }

        if (endsWithPartial) {
            this.tagBuffer = content.substring(splitPoint);
            content = content.substring(0, splitPoint);
            if (!content) return;
        }

        // --- 1. التفكير ---
        if (content.includes('<thinking>') || content.includes('<تفكير>')) {
            this.isThinking = true;
            const tag = content.includes('<thinking>') ? '<thinking>' : '<تفكير>';
            const parts = content.split(tag);

            if (parts[0]) this.streamChunk(parts[0], 'response_chunk');
            this.sendSSE({ type: 'thinking_start', agentName: this.options.agentKey });
            content = parts[1] || '';
        }

        if (content.includes('</thinking>') || content.includes('</تفكير>')) {
            const tag = content.includes('</thinking>') ? '</thinking>' : '</تفكير>';
            const parts = content.split(tag);

            if (parts[0]) this.streamChunk(parts[0], 'thinking_chunk');
            this.sendSSE({ type: 'thinking_end' });
            this.isThinking = false;

            if (parts[1]) this.streamChunk(parts[1], 'response_chunk');
            return;
        }

        // --- 2. سطر التيرمنال ---
        if (content.includes('<cmd>')) {
            const parts = content.split('<cmd>');
            if (parts[0]) this.streamChunk(parts[0], this.isThinking ? 'thinking_chunk' : 'response_chunk');
            
            this.isInCmd = true;
            this.cmdBuffer = parts[1] || '';
            
            if (this.cmdBuffer.includes('</cmd>')) {
                await this._flushCmdBuffer();
            }
            return;
        }

        if (this.isInCmd) {
            if (content.includes('</cmd>')) {
                const parts = content.split('</cmd>');
                this.cmdBuffer += parts[0];
                await this._flushCmdBuffer();
                if (parts[1]) this.streamChunk(parts[1], 'response_chunk');
            } else {
                this.cmdBuffer += content;
            }
            return;
        }

        // --- 3. إدارة الملفات ---
        if (content.match(/<file\s+path=["']([^"']+)["']\s*>/)) {
            const match = content.match(/<file\s+path=["']([^"']+)["']\s*>/);
            const tagFull = match[0];
            const parts = content.split(tagFull);
            
            if (parts[0]) this.streamChunk(parts[0], this.isThinking ? 'thinking_chunk' : 'response_chunk');
            
            this.isInFile = true;
            this.currentFilePath = match[1];
            this.fileBuffer = parts[1] || '';
            
            this.sendSSE({ type: 'file_edit_start', file: this.currentFilePath });
            
            if (this.fileBuffer.includes('</file>')) {
                await this._flushFileBuffer();
            }
            return;
        }

        if (this.isInFile) {
            if (content.includes('</file>')) {
                const parts = content.split('</file>');
                this.fileBuffer += parts[0];
                await this._flushFileBuffer();
                if (parts[1]) this.streamChunk(parts[1], 'response_chunk');
            } else {
                this.fileBuffer += content;
            }
            return;
        }

        // --- 4. التعديل الجزئي (<edit>) ---
        if (content.match(/<edit\s+path=["']([^"']+)["']\s+startLine=["']?(\d+)["']?\s+endLine=["']?(\d+)["']?\s*>/)) {
            const match = content.match(/<edit\s+path=["']([^"']+)["']\s+startLine=["']?(\d+)["']?\s+endLine=["']?(\d+)["']?\s*>/);
            const tagFull = match[0];
            const parts = content.split(tagFull);
            
            if (parts[0]) this.streamChunk(parts[0], this.isThinking ? 'thinking_chunk' : 'response_chunk');
            
            this.isInEdit = true;
            this.currentEditPath = match[1];
            this.currentEditStart = parseInt(match[2], 10);
            this.currentEditEnd = parseInt(match[3], 10);
            this.editBuffer = parts[1] || '';
            
            if (this.editBuffer.includes('</edit>')) {
                await this._flushEditBuffer();
            }
            return;
        }

        if (this.isInEdit) {
            if (content.includes('</edit>')) {
                const parts = content.split('</edit>');
                this.editBuffer += parts[0];
                await this._flushEditBuffer();
                if (parts[1]) this.streamChunk(parts[1], 'response_chunk');
            } else {
                this.editBuffer += content;
            }
            return;
        }

        // تدفق عادي
        if (content && !this.isThinking && !this.isInCmd && !this.isInFile) {
            this.streamChunk(content, 'response_chunk');
        } else if (content && this.isThinking) {
            this.streamChunk(content, 'thinking_chunk');
        }
    }

    async _flushCmdBuffer() {
        const command = this.cmdBuffer.trim();
        this.cmdBuffer = '';
        this.isInCmd = false;
        
        if (!command) return;

        // Auto execute safe commands using a utility
        const isSafe = !isDangerousCommand(command);
        if (isSafe) {
            try {
                const output = await executeSafeCommand(command, this.options.workspacePath);
                const truncated = output.length > 8000 ? output.slice(0, 8000) + '... (truncated)' : output;
                this.streamChunk(`\\n\`\`\`bash\\n$ ${command}\\n${truncated}\\n\`\`\`\\n`, 'response_chunk');
                if (this.callbacks.onSaveCmd) this.callbacks.onSaveCmd(command, truncated, true);
            } catch (execErr) {
                const err = execErr.stderr || execErr.message || 'Error executing';
                this.streamChunk(`\\n❌ Error: ${err}\\n`, 'response_chunk');
                if (this.callbacks.onSaveCmd) this.callbacks.onSaveCmd(command, err, false);
            }
        } else {
            // Dangerous -> Requires UI Approval
            const cmdId = `cmd_${Date.now()}`;
            this.sendSSE({
                type: 'terminal_request',
                command,
                cmdId,
                cwd: this.options.workspacePath || process.cwd(),
                reason: 'Command requires approval before execution.',
                agentId: this.options.agentKey
            });
            if (this.callbacks.onPendingCmd) this.callbacks.onPendingCmd(cmdId, command);
        }
    }

    async _flushFileBuffer() {
        const filePath = this.currentFilePath.trim();
        const code = this.fileBuffer;
        
        this.fileBuffer = '';
        this.currentFilePath = '';
        this.isInFile = false;

        if (!filePath) return;

        if (this.options.nativeApply) {
            this.sendSSE({
                type: 'agent_created',
                file: filePath,
                path: filePath,
                content: code,
                language: languageFromPath(filePath),
                linesAdded: countContentLines(code),
                linesRemoved: 0,
                agentId: this.options.agentKey
            });
            return;
        }

        this.sendSSE({ type: 'file_edit_complete', file: filePath, content: code });
        if (this.callbacks.onSaveFile) this.callbacks.onSaveFile(filePath, code);
    }

    async _flushEditBuffer() {
        const filePath = this.currentEditPath.trim();
        const code = this.editBuffer;
        const start = this.currentEditStart;
        const end = this.currentEditEnd;
        
        this.editBuffer = '';
        this.currentEditPath = '';
        this.currentEditStart = null;
        this.currentEditEnd = null;
        this.isInEdit = false;

        if (!filePath) return;

        if (this.options.nativeApply) {
            this.sendSSE({
                type: 'agent_edited',
                file: filePath,
                path: filePath,
                startLine: start,
                endLine: end,
                content: code,
                language: languageFromPath(filePath),
                linesAdded: countContentLines(code),
                linesRemoved: end - start + 1,
                agentId: this.options.agentKey
            });
            return;
        }

        // Let the webview know to post apply-file-edit message
        this.sendSSE({ 
            type: 'file_patch_complete', 
            file: filePath, 
            startLine: start, 
            endLine: end, 
            content: code 
        });
    }
}
