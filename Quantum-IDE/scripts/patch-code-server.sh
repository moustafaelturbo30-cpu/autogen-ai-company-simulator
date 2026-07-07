#!/bin/bash
# ═══════════════════════════════════════════════════════════════
# 🎯 Quantum IDE — Patch Script
# Modifies pre-built code-server to become "Quantum IDE"
# Run from WSL: bash /mnt/c/Users/11/OneDrive/Desktop/autogen-ai-company-simulatorW/scripts/patch-code-server.sh
# ═══════════════════════════════════════════════════════════════

CS_DIR="$HOME/.local/lib/code-server-4.109.2-linux-amd64"
WB_DIR="$CS_DIR/lib/vscode/out/vs/code/browser/workbench"
BACKEND_URL="http://localhost:5000"

echo "⚡ Quantum IDE Patcher"
echo "━━━━━━━━━━━━━━━━━━━━━"

# Check if code-server exists
if [ ! -f "$WB_DIR/workbench.html" ]; then
    echo "❌ code-server not found at $CS_DIR"
    exit 1
fi

# ── Step 1: Backup originals ──────────────────────────────────
echo "📦 Backing up original files..."
for f in workbench.html workbench.css; do
    if [ ! -f "$WB_DIR/$f.backup" ]; then
        cp "$WB_DIR/$f" "$WB_DIR/$f.backup"
        echo "   ✅ $f backed up"
    else
        echo "   ℹ️  $f backup already exists"
    fi
done

# ── Step 2: Create custom CSS injection ───────────────────────
echo "🎨 Injecting Quantum IDE styles..."
cat > "$WB_DIR/quantum-ide.css" << 'QUANTUM_CSS'
/* ═══════════════════════════════════════════════════════════════
   ⚡ QUANTUM IDE — Custom Styles
   ═══════════════════════════════════════════════════════════════ */

/* ── Hide unwanted VS Code UI ──────────────────────────────── */
/* Welcome tab */
.editor-instance .welcomePageContainer,
.getting-started-page { display: none !important; }

/* Built-in Copilot/Chat */
.chat-widget,
[id*="workbench.panel.chat"],
[id*="copilot"],
.interactive-session { display: none !important; }

/* Layout control buttons */
.layout-actions-container { display: none !important; }

/* ── Quantum Branding ──────────────────────────────────────── */
/* Title bar text override */
.window-title::before {
    content: "⚡ Quantum IDE";
    font-weight: 600;
    letter-spacing: 0.3px;
}
.window-title .window-title-separator,
.window-title .window-title-folder,
.window-title .window-title-remote { /* keep these visible */ }

/* ── AI Chat Panel (right side) ────────────────────────────── */
#quantum-chat-panel {
    position: fixed;
    top: 0;
    right: 0;
    width: 380px;
    height: 100vh;
    background: #1e1e1e;
    border-left: 1px solid #333;
    z-index: 10000;
    display: flex;
    flex-direction: column;
    transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}
#quantum-chat-panel.collapsed {
    transform: translateX(100%);
}

/* Chat header */
#quantum-chat-panel .qc-header {
    display: flex;
    align-items: center;
    padding: 10px 14px;
    background: #252526;
    border-bottom: 1px solid #333;
    gap: 8px;
    flex-shrink: 0;
}
#quantum-chat-panel .qc-header .qc-logo {
    width: 24px; height: 24px;
    background: linear-gradient(135deg, #10b981, #059669);
    border-radius: 6px;
    display: flex; align-items: center; justify-content: center;
    font-size: 13px;
}
#quantum-chat-panel .qc-header .qc-title {
    font-size: 13px; font-weight: 600; color: #e0e0e0; flex: 1;
}
#quantum-chat-panel .qc-header button {
    background: none; border: none; color: #858585; cursor: pointer;
    padding: 4px 6px; border-radius: 4px; font-size: 13px;
}
#quantum-chat-panel .qc-header button:hover { background: #333; color: #fff; }

/* Messages area */
#quantum-chat-panel .qc-messages {
    flex: 1;
    overflow-y: auto;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 10px;
}
#quantum-chat-panel .qc-messages::-webkit-scrollbar { width: 5px; }
#quantum-chat-panel .qc-messages::-webkit-scrollbar-thumb { background: #444; border-radius: 3px; }

#quantum-chat-panel .qc-msg {
    max-width: 95%;
    padding: 10px 14px;
    border-radius: 12px;
    font-size: 13px;
    line-height: 1.5;
    word-wrap: break-word;
    white-space: pre-wrap;
}
#quantum-chat-panel .qc-msg.user {
    align-self: flex-end;
    background: linear-gradient(135deg, #0e639c, #1177bb);
    color: #fff; border-bottom-right-radius: 4px;
}
#quantum-chat-panel .qc-msg.ai {
    align-self: flex-start;
    background: #2d2d2d;
    color: #e0e0e0; border-bottom-left-radius: 4px;
}
#quantum-chat-panel .qc-msg.ai .qc-agent { font-size: 11px; font-weight: 600; color: #10b981; margin-bottom: 4px; }
#quantum-chat-panel .qc-msg code { background: #1a1a1a; padding: 2px 6px; border-radius: 4px; font-family: Consolas, monospace; font-size: 12px; }
#quantum-chat-panel .qc-msg pre { background: #1a1a1a; padding: 10px; border-radius: 6px; margin: 8px 0; overflow-x: auto; }

/* Thinking dots */
#quantum-chat-panel .qc-thinking {
    display: flex; align-items: center; gap: 8px;
    padding: 8px 14px; color: #858585; font-size: 12px;
}
#quantum-chat-panel .qc-dots span {
    display: inline-block; width: 6px; height: 6px;
    background: #10b981; border-radius: 50%;
    animation: qcPulse 1.4s ease-in-out infinite;
}
#quantum-chat-panel .qc-dots span:nth-child(2) { animation-delay: 0.2s; }
#quantum-chat-panel .qc-dots span:nth-child(3) { animation-delay: 0.4s; }
@keyframes qcPulse { 0%, 100% { opacity: 0.3; } 50% { opacity: 1; } }

/* Input area */
#quantum-chat-panel .qc-input-area {
    padding: 10px 12px;
    background: #252526;
    border-top: 1px solid #333;
    flex-shrink: 0;
}
#quantum-chat-panel .qc-input-wrap {
    display: flex; align-items: flex-end;
    background: #2d2d2d; border-radius: 10px;
    border: 1px solid #3c3c3c; overflow: hidden;
    transition: border-color 0.2s;
}
#quantum-chat-panel .qc-input-wrap:focus-within { border-color: #007acc; }
#quantum-chat-panel .qc-input-wrap textarea {
    flex: 1; background: none; border: none; color: #e0e0e0;
    font-size: 13px; font-family: inherit; padding: 10px 14px;
    resize: none; outline: none; max-height: 120px; min-height: 38px;
}
#quantum-chat-panel .qc-input-wrap textarea::placeholder { color: #666; }
#quantum-chat-panel .qc-input-wrap button {
    background: none; border: none; color: #007acc; cursor: pointer;
    padding: 8px 12px; font-size: 16px;
}
#quantum-chat-panel .qc-input-wrap button:hover { color: #10b981; }

/* Empty state */
#quantum-chat-panel .qc-empty {
    flex: 1; display: flex; flex-direction: column;
    align-items: center; justify-content: center;
    color: #666; gap: 12px; padding: 40px 20px; text-align: center;
}

/* Toggle button (floating) */
#quantum-chat-toggle {
    position: fixed;
    top: 50%;
    right: 380px;
    transform: translateY(-50%);
    width: 28px; height: 56px;
    background: #252526;
    border: 1px solid #333;
    border-right: none;
    border-radius: 6px 0 0 6px;
    color: #10b981;
    cursor: pointer;
    display: flex; align-items: center; justify-content: center;
    font-size: 14px;
    z-index: 10001;
    transition: right 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}
#quantum-chat-toggle:hover { background: #333; }
#quantum-chat-toggle.collapsed { right: 0; }

/* Adjust VS Code layout when chat is open */
body:not(.quantum-chat-collapsed) .monaco-workbench {
    width: calc(100% - 380px) !important;
}
QUANTUM_CSS

echo "   ✅ quantum-ide.css created"

# ── Step 3: Create chat JavaScript injection ──────────────────
echo "💬 Injecting AI Chat panel..."
cat > "$WB_DIR/quantum-chat.js" << 'QUANTUM_JS'
/* ═══════════════════════════════════════════════════════════════
   ⚡ QUANTUM IDE — AI Chat Panel
   Injected into code-server's workbench
   ═══════════════════════════════════════════════════════════════ */
(function() {
    'use strict';

    const BACKEND = 'http://localhost:5000';
    let isCollapsed = false;
    let isStreaming = false;
    let currentAiMsg = null;
    let sessionId = 'session-' + Date.now();

    // Wait for VS Code to finish loading
    function waitForReady(cb) {
        const check = () => {
            if (document.querySelector('.monaco-workbench')) { cb(); }
            else { setTimeout(check, 200); }
        };
        check();
    }

    waitForReady(function() {
        // ── Build Chat Panel ─────────────────────────
        const panel = document.createElement('div');
        panel.id = 'quantum-chat-panel';
        panel.innerHTML = `
            <div class="qc-header">
                <div class="qc-logo">⚡</div>
                <span class="qc-title">Quantum AI</span>
                <button onclick="document.getElementById('quantum-chat-panel').querySelector('.qc-messages').innerHTML='<div class=\\'qc-empty\\'><div style=\\'font-size:32px;opacity:0.5\\'>💬</div><div>محادثة جديدة</div></div>'" title="New">+</button>
                <button id="qc-close-btn" title="Close">✕</button>
            </div>
            <div class="qc-messages">
                <div class="qc-empty">
                    <div style="font-size:32px;opacity:0.5">💬</div>
                    <div style="font-size:13px;max-width:240px">اكتب أي حاجة وابدأ محادثة مع الذكاء الاصطناعي</div>
                </div>
            </div>
            <div class="qc-input-area">
                <div class="qc-input-wrap">
                    <textarea id="qc-input" placeholder="اكتب رسالتك..." rows="1"></textarea>
                    <button id="qc-send">➤</button>
                </div>
            </div>
        `;
        document.body.appendChild(panel);

        // ── Toggle button ────────────────────────────
        const toggle = document.createElement('div');
        toggle.id = 'quantum-chat-toggle';
        toggle.innerHTML = '💬';
        toggle.title = 'Toggle AI Chat';
        document.body.appendChild(toggle);

        // ── Event handlers ───────────────────────────
        toggle.addEventListener('click', toggleChat);
        document.getElementById('qc-close-btn').addEventListener('click', toggleChat);

        const input = document.getElementById('qc-input');
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
        });
        input.addEventListener('input', () => {
            input.style.height = '38px';
            input.style.height = Math.min(input.scrollHeight, 120) + 'px';
        });

        document.getElementById('qc-send').addEventListener('click', sendMessage);

        // Keyboard shortcut: Ctrl+Shift+L to toggle
        document.addEventListener('keydown', (e) => {
            if (e.ctrlKey && e.shiftKey && e.key === 'L') {
                e.preventDefault();
                toggleChat();
            }
        });

        function toggleChat() {
            isCollapsed = !isCollapsed;
            panel.classList.toggle('collapsed', isCollapsed);
            toggle.classList.toggle('collapsed', isCollapsed);
            document.body.classList.toggle('quantum-chat-collapsed', isCollapsed);
        }

        // ── Send message ─────────────────────────────
        function sendMessage() {
            const text = input.value.trim();
            if (!text || isStreaming) return;

            input.value = '';
            input.style.height = '38px';
            addMessage(text, 'user');
            showThinking(true);
            isStreaming = true;

            const url = BACKEND + '/api/chat/stream?message=' + encodeURIComponent(text) + '&sessionId=' + sessionId;
            const es = new EventSource(url);
            let aiText = '';

            es.onmessage = (e) => {
                try {
                    const data = JSON.parse(e.data);
                    if (data.type === 'thinking_start' || data.type === 'agent_start') {
                        showThinking(true, data.agent || 'AI');
                    }
                    if (data.type === 'chunk' || data.type === 'response_chunk') {
                        showThinking(false);
                        aiText += data.content || data.text || '';
                        updateAiMessage(aiText, data.agent);
                    }
                    if (data.type === 'done' || data.type === 'complete' || data.type === 'end') {
                        showThinking(false);
                        if (data.response && !aiText) addMessage(data.response, 'ai', data.agent);
                        finish();
                        es.close();
                    }
                    if (data.type === 'error') {
                        showThinking(false);
                        addMessage('❌ ' + (data.message || 'خطأ'), 'ai');
                        finish();
                        es.close();
                    }
                } catch (err) {
                    showThinking(false);
                    aiText += e.data;
                    updateAiMessage(aiText);
                }
            };

            es.onerror = () => {
                showThinking(false);
                if (!aiText) addMessage('⚠️ تعذر الاتصال بالسيرفر', 'ai');
                finish();
                es.close();
            };

            function finish() {
                isStreaming = false;
                currentAiMsg = null;
            }
        }

        function addMessage(text, role, agent) {
            const msgs = panel.querySelector('.qc-messages');
            const empty = msgs.querySelector('.qc-empty');
            if (empty) empty.remove();

            const div = document.createElement('div');
            div.className = 'qc-msg ' + role;
            if (role === 'ai' && agent) {
                div.innerHTML = '<div class="qc-agent">' + agent + '</div>';
            }
            const content = document.createElement('div');
            content.innerHTML = formatMsg(text);
            div.appendChild(content);
            msgs.appendChild(div);
            msgs.scrollTop = msgs.scrollHeight;
            return div;
        }

        function updateAiMessage(text, agent) {
            if (!currentAiMsg) {
                currentAiMsg = addMessage(text, 'ai', agent);
            } else {
                const c = currentAiMsg.querySelector('div:last-child');
                c.innerHTML = formatMsg(text);
                panel.querySelector('.qc-messages').scrollTop = panel.querySelector('.qc-messages').scrollHeight;
            }
        }

        function formatMsg(t) {
            return t
                .replace(/```(\w*)?\n([\s\S]*?)```/g, '<pre><code>$2</code></pre>')
                .replace(/`([^`]+)`/g, '<code>$1</code>')
                .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
                .replace(/\n/g, '<br>');
        }

        function showThinking(show, agent) {
            let el = document.getElementById('qc-thinking');
            if (show) {
                if (!el) {
                    el = document.createElement('div');
                    el.id = 'qc-thinking';
                    el.className = 'qc-thinking';
                    el.innerHTML = '<div class="qc-dots"><span></span><span></span><span></span></div><span>' + (agent || 'AI') + ' يفكر...</span>';
                    panel.querySelector('.qc-messages').appendChild(el);
                }
                panel.querySelector('.qc-messages').scrollTop = panel.querySelector('.qc-messages').scrollHeight;
            } else if (el) { el.remove(); }
        }

        console.log('[Quantum IDE] ⚡ AI Chat panel loaded');
    });
})();
QUANTUM_JS

echo "   ✅ quantum-chat.js created"

# ── Step 4: Patch workbench.html ──────────────────────────────
echo "📝 Patching workbench.html..."

# Replace title
sed -i 's|<meta name="apple-mobile-web-app-title" content="Code">|<meta name="apple-mobile-web-app-title" content="Quantum IDE">|g' "$WB_DIR/workbench.html"

# Inject our custom CSS and JS before </html>
sed -i '/<link rel="stylesheet" href="{{WORKBENCH_WEB_BASE_URL}}\/out\/vs\/code\/browser\/workbench\/workbench.css">/a \
        <link rel="stylesheet" href="{{WORKBENCH_WEB_BASE_URL}}/out/vs/code/browser/workbench/quantum-ide.css">' "$WB_DIR/workbench.html"

# Inject our chat JS at the very end (after workbench.js)
sed -i '/<\/html>/i \
        <script src="{{WORKBENCH_WEB_BASE_URL}}/out/vs/code/browser/workbench/quantum-chat.js"></script>' "$WB_DIR/workbench.html"

echo "   ✅ workbench.html patched"

# ── Step 5: Update page title in workbench.js ─────────────────
echo "🏷️  Updating title..."
if [ -f "$WB_DIR/workbench.js" ]; then
    # Try to replace "Visual Studio Code" or "Code - OSS" or "code-server" with "Quantum IDE"
    sed -i 's/code-server/Quantum IDE/g; s/Code - OSS/Quantum IDE/g' "$WB_DIR/workbench.js" 2>/dev/null || true
    echo "   ✅ Title updated in workbench.js"
fi

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "⚡ Quantum IDE patching complete!"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""
echo "🚀 Start with:"
echo "   code-server --auth none --port 8443"
echo ""
echo "🌐 Open in browser:"
echo "   http://localhost:8443"
echo ""
echo "💬 Keyboard shortcut: Ctrl+Shift+L to toggle chat"
echo ""
echo "↩️  To undo all changes:"
echo "   cp $WB_DIR/workbench.html.backup $WB_DIR/workbench.html"
echo "   cp $WB_DIR/workbench.css.backup $WB_DIR/workbench.css"
echo "   rm $WB_DIR/quantum-ide.css $WB_DIR/quantum-chat.js"
