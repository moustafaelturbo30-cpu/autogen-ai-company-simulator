// components/chat/data/chatService.ts
// ═════════════════════════════════════════════════════════════════
// PHASE 57: This module was imported by TerminalCard.tsx but missing from the
// repository, which broke the entire webview build. Recreated as a thin HTTP
// client for the Quantum backend (Express server on 127.0.0.1:5000).
// ═════════════════════════════════════════════════════════════════

const SERVER_URL: string =
    (window as any).__quantumServerUrl || 'http://127.0.0.1:5000';

export interface TerminalApprovalResult {
    success: boolean;
    output?: string;
    error?: string;
}

export const ChatService = {
    /**
     * Approve or reject a pending terminal command shown in a TerminalCard.
     * On approval the backend resolves the agent's waiting promise — command
     * output then flows back through the normal SSE stream (cmd_output events).
     */
    async approveTerminal(cmdId: string, approved: boolean): Promise<TerminalApprovalResult> {
        try {
            const res = await fetch(`${SERVER_URL}/api/terminal/approve`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ cmdId, approved })
            });
            if (!res.ok) {
                let detail = `HTTP ${res.status}`;
                try {
                    const body = await res.json();
                    if (body?.error) detail = body.error;
                } catch { /* non-JSON error body */ }
                return { success: false, error: detail };
            }
            return await res.json();
        } catch (err: any) {
            return { success: false, error: err?.message || 'Network error contacting Quantum backend' };
        }
    }
};

export default ChatService;
