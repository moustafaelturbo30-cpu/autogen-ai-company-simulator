#!/bin/bash
# ============================================
# deploy.sh — Build & Deploy Quantum AI Chat
# Usage: ./deploy.sh
# ============================================

SOURCE="/home/user/vscode/autogen-ai-company-simulatorW/extensions/quantum-ai-chat"
TARGET="/home/user/vscode/extensions/quantum-ai-chat"

echo "🔨 Building webview-ui..."
cd "$SOURCE/webview-ui" && npm run build

if [ $? -ne 0 ]; then
    echo "❌ Build failed! Aborting deploy."
    exit 1
fi

echo "📦 Deploying to VS Code extensions..."
rm -rf "$TARGET"
cp -r "$SOURCE" "$TARGET"

echo "✅ Deploy complete! Do 'Developer: Reload Window' in VS Code."
