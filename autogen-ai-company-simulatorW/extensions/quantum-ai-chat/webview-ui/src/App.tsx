import React, { useEffect, useState, useCallback } from 'react';
import { CommunicationHub } from './components/chat/CommunicationHub';
import { ThemeProvider } from './context/ThemeContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import './App.css';

// ═══════════════════════════════════════════════════════════════
// 🎯 QUANTUM AI CHAT WEBVIEW — Running directly inside VS Code
// ═══════════════════════════════════════════════════════════════

declare function acquireVsCodeApi(): any;

interface ActiveFile {
  path: string;
  language: string;
  content: string;
  selection?: string;
}

function App() {
  const [vscode, setVscode] = useState<any>(null);
  const [isFolderOpen, setIsFolderOpen] = useState(false);
  const [workspaceRoot, setWorkspaceRoot] = useState<string | null>(null);
  const [activeFile, setActiveFile] = useState<ActiveFile | null>(null);

  useEffect(() => {
    try {
      if (typeof acquireVsCodeApi === 'function') {
        const api = acquireVsCodeApi();
        setVscode(api);
        (window as any).__vscodeApi = api; // 🔑 Expose for CommunicationHub auto-apply
        console.log('[Webview] Connected to VS Code API');

        // 🔗 Bridge: Forward ONLY file-creation events to VS Code
        // NOTE: editor-code-block is NOT forwarded — code blocks stay in chat

        // Files with explicit paths → create in editor
        window.addEventListener('editor-code-ready', ((e: CustomEvent) => {
          api.postMessage({ type: 'editor-code-ready', files: e.detail.files });
        }) as EventListener);

        // Master plan → show in editor tab
        window.addEventListener('editor-plan-ready', ((e: CustomEvent) => {
          api.postMessage({ type: 'editor-plan-ready', content: e.detail.content });
        }) as EventListener);

        // 📋 Plan/Task document → show in Markdown Preview
        window.addEventListener('editor-plan-document', ((e: CustomEvent) => {
          api.postMessage({ type: 'open-plan-document', docType: e.detail.docType, title: e.detail.title, content: e.detail.content });
        }) as EventListener);

        // Diagnostics → send to editor
        window.addEventListener('editor-diagnostics', ((e: CustomEvent) => {
          api.postMessage({ type: 'editor-diagnostics', diagnostics: e.detail.diagnostics });
        }) as EventListener);

        // 📥 Listen for messages FROM extension.js
        window.addEventListener('message', (event) => {
          const message = event.data;
          if (!message || !message.type) return;

          switch (message.type) {
            case 'workspace-info':
              setIsFolderOpen(!!message.hasFolders);
              setWorkspaceRoot(message.rootPath || null);
              (window as any).__workspacePath = message.rootPath || null;
              console.log('[Webview] 📂 __workspacePath SET TO:', (window as any).__workspacePath || 'NULL!');
              console.log('[Webview] Workspace:', message.hasFolders ? 'open' : 'none', '| Path:', message.rootPath);
              break;

            case 'active-file':
              if (message.path) {
                setActiveFile({
                  path: message.path,
                  language: message.language || 'plaintext',
                  content: message.content || '',
                  selection: message.selection || ''
                });
              } else {
                setActiveFile(null);
              }
              break;

            case 'workspace-files':
              if (message.files) {
                (window as any).__projectFiles = message.files;
                console.log(`[Webview] ${message.files.length} project files loaded`);
              }
              break;

            case 'open-files':
              if (message.files) {
                (window as any).__projectFiles = message.files.map((f: any) => ({
                  file: f.path,
                  language: f.language,
                  content: f.content
                }));
              }
              break;

            case 'code-context':
              console.log('[Webview] Code context received:', message.filePath);
              break;

            case 'edit-applied':
              // 📊 Forward edit result to CommunicationHub via DOM event
              window.dispatchEvent(new CustomEvent('edit-applied', {
                detail: {
                  path: message.path,
                  fileName: message.fileName,
                  success: message.success,
                  diff: message.diff,
                  error: message.error
                }
              }));
              break;

            case 'files-dropped':
              // 📎 Forward dropped files to CommunicationHub via DOM event
              window.dispatchEvent(new CustomEvent('files-dropped', {
                detail: { files: message.files }
              }));
              break;

            // 🎨 Phase 30: Inline Diff Preview events
            case 'edit-preview-shown':
              // Agent edit was shown as preview (green/red decorations) — NOT saved yet
              window.dispatchEvent(new CustomEvent('edit-preview-shown', {
                detail: { path: message.path, fileName: message.fileName, success: message.success, diff: message.diff }
              }));
              break;

            case 'diff-accepted':
              window.dispatchEvent(new CustomEvent('diff-resolved', {
                detail: { path: message.path, action: 'accepted', success: message.success }
              }));
              break;

            case 'diff-rejected':
              window.dispatchEvent(new CustomEvent('diff-resolved', {
                detail: { path: message.path, action: 'rejected', success: message.success }
              }));
              break;

            case 'diff-all-accepted':
              window.dispatchEvent(new CustomEvent('diff-resolved', {
                detail: { action: 'all-accepted', count: message.count }
              }));
              break;

            case 'diff-all-rejected':
              window.dispatchEvent(new CustomEvent('diff-resolved', {
                detail: { action: 'all-rejected', count: message.count }
              }));
              break;
          }
        });

        // 📤 Request initial state
        api.postMessage({ type: 'get-workspace-info' });
        api.postMessage({ type: 'get-active-file' });
        api.postMessage({ type: 'get-workspace-files' });
      }
    } catch (e) {
      console.warn('VS Code API not found — running outside of VS Code?');
    }
  }, []);

  const openFile = useCallback((path: string, content?: string) => {
    if (vscode) {
      vscode.postMessage({ type: 'open-file', path, content });
    }
  }, [vscode]);

  const fileSystem = vscode ? {
    writeFile: (path: string, content: string) => {
      return new Promise<void>((resolve) => {
        vscode.postMessage({ type: 'write-file', path, content });
        setTimeout(resolve, 300);
      });
    }
  } : undefined;

  const openFolder = useCallback(() => {
    if (vscode) {
      vscode.postMessage({ type: 'open-folder' });
    }
  }, [vscode]);

  return (
    <ErrorBoundary>
      <ThemeProvider>
        <div style={{
          width: '100%',
          height: '100%',
          background: '#0a0a0f',
          color: '#e0e0e0',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column'
        }}>
          <CommunicationHub
            activeAgentId="genius"
            onOpenFile={openFile}
            fileSystem={fileSystem}
            isFolderOpen={isFolderOpen}
            onOpenFolder={openFolder}
            activeFile={activeFile}
            onRefreshFiles={() => {
              if (vscode) vscode.postMessage({ type: 'get-workspace-files' });
            }}
          />
        </div>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
