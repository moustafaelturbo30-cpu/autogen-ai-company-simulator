// src/types/quantum-window.d.ts
// ═══════════════════════════════════════════════════════════════════
// 🔑 Type-safe declarations for VS Code Webview injected globals
// ═══════════════════════════════════════════════════════════════════

interface VSCodeApi {
    postMessage(message: unknown): void;
    getState(): unknown;
    setState(state: unknown): void;
}

interface ProjectFile {
    file: string;
    language: string;
    content: string;
}

interface QuantumWindow extends Window {
    /** VS Code extension API — injected by acquireVsCodeApi() */
    __vscodeApi?: VSCodeApi;
    /** Backend server URL — injected by the extension host */
    __backendUrl?: string;
    /** Current workspace root path */
    __workspacePath?: string | null;
    /** All open project files (for code context) */
    __projectFiles?: ProjectFile[];
    // Browser speech APIs
    SpeechRecognition?: typeof SpeechRecognition;
    webkitSpeechRecognition?: typeof SpeechRecognition;
}

declare const window: QuantumWindow;
