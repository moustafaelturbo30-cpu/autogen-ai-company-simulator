// electron/agent-browser.cjs
// ═══════════════════════════════════════════════════════════════════
// 🤖 AGENT BROWSER MANAGER — Phase 2 (Electron BrowserWindow)
// ═══════════════════════════════════════════════════════════════════
// Creates an isolated, hidden BrowserWindow in the Electron main process
// that the server-side BrowserEngine can control via CDP.
//
// Design goals:
//   1. Isolation — separate window, separate webPreferences, no access to mainWindow state
//   2. Visibility control — window is loaded but hidden, only shown when agent needs it
//   3. CDP exposure — local-only (127.0.0.1, not 0.0.0.0) for server-side Playwright client
//   4. Lifecycle — clean shutdown on app quit
//
// Phase 3 plan: replace this whole file with an even tighter integration
// that uses Electron's session APIs and a hidden renderer with bidirectional IPC.
// ═══════════════════════════════════════════════════════════════════

const { app, BrowserWindow } = require('electron');
const path = require('path');

let agentWindow = null;
let isQuitting = false;

const AGENT_CDP_PORT = parseInt(process.env.AGENT_CDP_PORT || '9223', 10);

// Enable CDP on the main process BEFORE the BrowserWindow loads so the
// server-side browser-engine.js can attach via playwright.chromium.connectOverCDP().
// Must be set with the host explicitly (127.0.0.1) to avoid binding to 0.0.0.0.
function enableAgentCDP() {
    // Idempotent — only call once
    if (process.env.__AGENT_CDP_ENABLED === '1') return;
    process.env.__AGENT_CDP_ENABLED = '1';

    const host = '127.0.0.1';
    // Inspect is required for Playwright's CDP client to enumerate targets
    app.commandLine.appendSwitch('remote-debugging-address', host);
    app.commandLine.appendSwitch('remote-debugging-port', String(AGENT_CDP_PORT));
    console.log(`[AgentBrowser] 🔌 CDP enabled on ${host}:${AGENT_CDP_PORT} (Phase 2 — Playwright connectOverCDP target)`);
}

function createAgentWindow() {
    if (agentWindow && !agentWindow.isDestroyed()) {
        console.log('[AgentBrowser] ♻️ Agent window already exists, reusing');
        return agentWindow;
    }

    console.log(`[AgentBrowser] 🪟 Creating isolated BrowserWindow for agent (Phase 2)`);

    agentWindow = new BrowserWindow({
        width: 1280,
        height: 800,
        show: false,                    // Hidden — agent doesn't need to see it
        frame: false,                   // No chrome — purely programmatic
        skipTaskbar: true,              // Don't show in taskbar (Phase 2 hides it)
        webPreferences: {
            // CRITICAL isolation settings — never inherit from mainWindow
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,                                  // OS-level sandbox
            webSecurity: true,                              // enforce same-origin
            allowRunningInsecureContent: false,
            experimentalFeatures: false,
            // No preload — agent window has no renderer-side API surface
            preload: undefined,
            // Persistent partition separate from main session
            partition: 'persist:agent-window-' + Date.now(),
            // Allow CDP access via the --remote-debugging switch
            enableBlinkFeatures: '',
        }
    });

    // Initial load — about:blank is enough; agent controls URL via Playwright
    agentWindow.loadURL('about:blank').catch(err => {
        console.error('[AgentBrowser] ❌ Failed to load about:blank:', err.message);
    });

    // Lifecycle hooks
    agentWindow.on('ready-to-show', () => {
        console.log('[AgentBrowser] ✅ Agent window ready (hidden, isolated)');
    });

    agentWindow.on('closed', () => {
        console.log('[AgentBrowser] 🪟 Agent window closed');
        agentWindow = null;
    });

    return agentWindow;
}

function getAgentWindow() {
    if (agentWindow && !agentWindow.isDestroyed()) {
        return agentWindow;
    }
    return null;
}

// Verify the CDP endpoint is reachable. The server uses this for a fast-fail
// check before attempting Playwright connectOverCDP().
async function waitForCDP(timeoutMs = 5000) {
    const start = Date.now();
    const url = `http://127.0.0.1:${AGENT_CDP_PORT}/json/version`;
    while (Date.now() - start < timeoutMs) {
        try {
            const res = await fetch(url, { signal: AbortSignal.timeout(1000) });
            if (res.ok) {
                const data = await res.json();
                console.log(`[AgentBrowser] ✅ CDP responsive — Browser: ${data.Browser}, Protocol: ${data['Protocol-Version']}`);
                return true;
            }
        } catch (e) {
            // Not ready yet — retry
        }
        await new Promise(resolve => setTimeout(resolve, 100));
    }
    console.error(`[AgentBrowser] ❌ CDP did not become ready within ${timeoutMs}ms`);
    return false;
}

function getCDPEndpoint() {
    return `http://127.0.0.1:${AGENT_CDP_PORT}`;
}

function shutdownAgentBrowser() {
    isQuitting = true;
    if (agentWindow && !agentWindow.isDestroyed()) {
        try {
            agentWindow.destroy();
        } catch (e) {
            console.error('[AgentBrowser] Error destroying agent window:', e.message);
        }
        agentWindow = null;
    }
}

module.exports = {
    enableAgentCDP,
    createAgentWindow,
    getAgentWindow,
    waitForCDP,
    getCDPEndpoint,
    shutdownAgentBrowser,
    AGENT_CDP_PORT,
};
