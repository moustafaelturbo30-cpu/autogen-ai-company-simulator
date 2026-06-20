// server/services/codeServerLauncher.js
// ═══════════════════════════════════════════════════════════════
// 🚀 Code-Server Launcher — VS Code via WSL
// Auto-starts code-server inside WSL Ubuntu on port 8443
// Writes VS Code settings to disable chat/welcome on startup
// ═══════════════════════════════════════════════════════════════

import { spawn, execSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

let codeServerProcess = null;
let isRunning = false;
const CODE_SERVER_PORT = 8443;
const IS_WSL = fs.existsSync('/proc/version') && fs.readFileSync('/proc/version', 'utf8').toLowerCase().includes('microsoft');

function runWsl(cmd) {
    if (IS_WSL) return cmd; // Already in WSL, run directly
    return `wsl -d Ubuntu -- bash -c "${cmd.replace(/"/g, '\\"')}"`;
}

// VS Code settings to inject: strips VS Code down to pure editor
const VSCODE_SETTINGS = JSON.stringify({
    // Hide menu bar (File/Edit/View...) — our TitleBar replaces it
    "window.menuBarVisibility": "hidden",
    "window.titleBarStyle": "native",
    // No welcome / startup noise
    "workbench.startupEditor": "none",
    "workbench.tips.enabled": false,
    "workbench.welcomePage.walkthroughs.openOnInstall": false,
    // Hide chat / copilot / secondary sidebar completely
    "chat.commandCenter.enabled": false,
    "chat.editor.fontFamily": "",
    "github.copilot.enable": { "*": false },
    "workbench.secondarySideBar.visible": false,
    "workbench.secondarySideBar.defaultOpen": false,
    // Hide layout controls (the extra buttons top-right)
    "workbench.layoutControl.enabled": false,
    // Activity bar: keep left side only (explorer, search, git)
    "workbench.activityBar.location": "side",
    // Theme & editor
    "workbench.colorTheme": "Default Dark Modern",
    "editor.minimap.enabled": true,
    "breadcrumbs.enabled": true,
    // Telemetry & updates off
    "telemetry.telemetryLevel": "off",
    "update.mode": "none",
    "extensions.ignoreRecommendations": true,
    // Panel at bottom (terminal, output, problems)
    "workbench.panel.defaultLocation": "bottom"
}, null, 2);

/**
 * Write VS Code settings into WSL to strip down the UI
 */
function applyVSCodeSettings() {
    try {
        // Write settings to a temp file in Windows, then copy to WSL
        const tempPath = path.join(os.tmpdir(), 'code-server-settings.json');
        fs.writeFileSync(tempPath, VSCODE_SETTINGS, 'utf-8');

        // Convert temp path to WSL path
        const wslTempPath = tempPath.replace(/\\\\/g, '/').replace(/^([A-Za-z]):/, (_, d) => `/mnt/${d.toLowerCase()}`);

        execSync(
            runWsl(`mkdir -p ~/.local/share/code-server/User && cp '${wslTempPath}' ~/.local/share/code-server/User/settings.json`),
            { stdio: 'pipe', timeout: 5000 }
        );
        console.log('[code-server] ✅ VS Code settings applied (menu/chat/welcome hidden)');
    } catch (err) {
        // Fallback: try direct heredoc
        try {
            execSync(
                `wsl -d Ubuntu -- bash -c "mkdir -p ~/.local/share/code-server/User"`,
                { stdio: 'pipe', timeout: 3000 }
            );
            console.log('[code-server] ℹ️ Settings folder created, settings may need manual apply');
        } catch { /* ignore */ }
    }
}


/**
 * Check if code-server is already running on the port
 */
async function isAlreadyRunning() {
    try {
        await fetch(`http://localhost:${CODE_SERVER_PORT}`, { signal: AbortSignal.timeout(2000) });
        return true;
    } catch {
        return false;
    }
}

/**
 * Start code-server via WSL
 */
export async function startCodeServer(workspacePath) {
    if (isRunning) {
        console.log('[code-server] Already running');
        return { success: true, port: CODE_SERVER_PORT };
    }

    // Check if already running (maybe from a previous session)
    if (await isAlreadyRunning()) {
        console.log('[code-server] ✅ Already running on port ' + CODE_SERVER_PORT);
        isRunning = true;
        return { success: true, port: CODE_SERVER_PORT };
    }

    // Apply VS Code settings silently
    applyVSCodeSettings();

    try {
        console.log(`[code-server] 🚀 Starting via WSL on port ${CODE_SERVER_PORT}...`);

        // Convert Windows path to WSL path
        let wslWorkspace = '';
        if (workspacePath) {
            wslWorkspace = workspacePath
                .replace(/\\/g, '/')
                .replace(/^([A-Za-z]):/, (_, d) => `/mnt/${d.toLowerCase()}`);
        } else {
            const cwd = process.cwd();
            wslWorkspace = cwd
                .replace(/\\/g, '/')
                .replace(/^([A-Za-z]):/, (_, d) => `/mnt/${d.toLowerCase()}`);
        }

        console.log(`[code-server] 📂 Workspace: ${wslWorkspace}`);

        // Clear cached workspace state (prevents Windows path from persisting)
        try {
            execSync(
                runWsl(`rm -f ~/.local/share/code-server/coder.json 2>/dev/null; rm -rf ~/.local/share/code-server/User/workspaceStorage 2>/dev/null`),
                { stdio: 'pipe', timeout: 5000 }
            );
        } catch { /* ignore */ }

        // Install our custom extension via symlink
        const extensionDir = path.resolve(process.cwd(), 'extensions', 'quantum-ai-chat');
        const wslExtDir = extensionDir.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (_, d) => `/mnt/${d.toLowerCase()}`);

        try {
            console.log('[code-server] 📦 Linking Quantum AI Chat extension...');
            execSync(
                runWsl(`mkdir -p ~/.local/share/code-server/extensions && rm -rf ~/.local/share/code-server/extensions/quantum-ai-chat && ln -sf '${wslExtDir}' ~/.local/share/code-server/extensions/quantum-ai-chat`),
                { stdio: 'pipe', timeout: 10000 }
            );
            console.log('[code-server] ✅ Extension linked');
        } catch (err) {
            console.log('[code-server] ⚠️ Extension link failed:', err.message);
        }

        const cmd = `~/.local/bin/code-server --auth none --port ${CODE_SERVER_PORT} --disable-telemetry --bind-addr 0.0.0.0:${CODE_SERVER_PORT} "${wslWorkspace}"`;

        if (IS_WSL) {
            codeServerProcess = spawn('bash', ['-c', cmd], {
                stdio: ['pipe', 'pipe', 'pipe']
            });
        } else {
            codeServerProcess = spawn('wsl', ['-d', 'Ubuntu', '--', 'bash', '-c', cmd], {
                stdio: ['pipe', 'pipe', 'pipe'],
                windowsHide: true,
            });
        }

        codeServerProcess.stdout.on('data', (data) => {
            const msg = data.toString().trim();
            if (msg) console.log(`[code-server] ${msg}`);
            if (msg.includes('HTTP server listening')) {
                isRunning = true;
                console.log(`[code-server] ✅ Ready at http://localhost:${CODE_SERVER_PORT}`);
            }
        });

        codeServerProcess.stderr.on('data', (data) => {
            const msg = data.toString().trim();
            if (msg) console.log(`[code-server] ${msg}`);
            if (msg.includes('HTTP server listening')) {
                isRunning = true;
                console.log(`[code-server] ✅ Ready at http://localhost:${CODE_SERVER_PORT}`);
            }
        });

        codeServerProcess.on('error', (err) => {
            console.error('[code-server] ❌ Spawn error:', err.message);
            isRunning = false;
        });

        codeServerProcess.on('exit', (code) => {
            console.log(`[code-server] ⚠️ Exited with code ${code}`);
            isRunning = false;
            codeServerProcess = null;
        });

        isRunning = true;
        return { success: true, port: CODE_SERVER_PORT };

    } catch (err) {
        console.error('[code-server] ❌ Failed to start:', err.message);
        return { success: false, error: err.message };
    }
}

/**
 * Stop code-server
 */
export function stopCodeServer() {
    if (codeServerProcess) {
        console.log('[code-server] 🛑 Stopping...');
        codeServerProcess.kill();
        codeServerProcess = null;
        isRunning = false;
    }
    try {
        execSync('wsl -d Ubuntu -- bash -c "pkill -f code-server 2>/dev/null"', { stdio: 'pipe' });
    } catch { /* ignore */ }
}

/**
 * Get status
 */
export function getCodeServerStatus() {
    return {
        running: isRunning,
        port: CODE_SERVER_PORT,
        url: `http://localhost:${CODE_SERVER_PORT}`,
        pid: codeServerProcess?.pid || null,
    };
}

/**
 * Open a specific folder in code-server
 */
export function openFolder(folderPath) {
    stopCodeServer();
    return startCodeServer(folderPath);
}

export default {
    startCodeServer,
    stopCodeServer,
    getCodeServerStatus,
    openFolder,
};
