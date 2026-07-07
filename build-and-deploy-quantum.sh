#!/bin/bash
set -e
GREEN='\033[0;32m'; YELLOW='\033[1;33m'; CYAN='\033[0;36m'; NC='\033[0m'

echo -e "${CYAN}=======================================${NC}"
echo -e "${CYAN}  Quantum IDE -- Build and Deploy      ${NC}"
echo -e "${CYAN}=======================================${NC}"

SIMULATOR_SRC="/home/moustafa/Quantum-IDE/Quantum-IDE"
EXT_SRC="$SIMULATOR_SRC/extensions/quantum-ai-chat"
WEBVIEW_SRC="$EXT_SRC/webview-ui"
VSCODE_DIR="/home/moustafa/quantum-vscode"
VSCODE_EXT_DEST="$VSCODE_DIR/extensions/quantum-ai-chat"

export NVM_DIR="$HOME/.nvm"
if [ -f "$NVM_DIR/nvm.sh" ]; then
    source "$NVM_DIR/nvm.sh"
    nvm use 18 --silent 2>/dev/null || true
fi

echo -e "\n${YELLOW}[1/4]${NC} Building Webview UI..."
cd "$WEBVIEW_SRC"
if [ ! -d "node_modules" ]; then npm install --silent; fi
npm run build
echo -e "  ${GREEN}OK: Webview built!${NC}"

echo -e "\n${YELLOW}[2/4]${NC} Syncing extension to VS Code fork..."
EXT_REAL=$(realpath "$EXT_SRC")
DEST_REAL=$(realpath "$VSCODE_EXT_DEST" 2>/dev/null || echo "NOLINK")
if [ "$EXT_REAL" = "$DEST_REAL" ]; then
    echo -e "  ${CYAN}INFO: Symlink detected - skipping redundant copy.${NC}"
else
    mkdir -p "$VSCODE_EXT_DEST/webview-ui" "$VSCODE_EXT_DEST/media"
    cp "$EXT_SRC/extension.js" "$VSCODE_EXT_DEST/extension.js" 2>/dev/null || true
    cp "$EXT_SRC/package.json" "$VSCODE_EXT_DEST/package.json" 2>/dev/null || true
    [ -f "$EXT_SRC/diff-decorator.js" ] && cp "$EXT_SRC/diff-decorator.js" "$VSCODE_EXT_DEST/diff-decorator.js" 2>/dev/null || true
    [ -d "$EXT_SRC/media" ] && cp -r "$EXT_SRC/media/." "$VSCODE_EXT_DEST/media/" 2>/dev/null || true
    rm -rf "$VSCODE_EXT_DEST/webview-ui/dist"
    cp -r "$WEBVIEW_SRC/dist" "$VSCODE_EXT_DEST/webview-ui/dist"
fi
echo -e "  ${GREEN}OK: Extension synced!${NC}"

# Step 2.5: Only sync compiled VS Code editor code if --sync-editor flag is passed
# This is slow (copies ~500MB) and only needed when editorGroupWatermark.ts or
# other core VS Code TS files have been changed and recompiled.
if [[ "$*" == *"--sync-editor"* ]]; then
    echo -e "\n${YELLOW}[2.5/4]${NC} Syncing compiled VS Code editor code..."
    mkdir -p /home/moustafa/VSCode-win32-x64/resources/app/out
    cp -R /home/moustafa/quantum-vscode/out/. /home/moustafa/VSCode-win32-x64/resources/app/out/
    echo -e "  ${GREEN}OK: Editor code synced!${NC}"
fi

echo -e "\n${YELLOW}[3/4]${NC} Building Inno Setup installer..."
cd "$VSCODE_DIR"
node build/win32/build-installer.js
echo -e "  ${GREEN}OK: Installer built!${NC}"

echo -e "\n${GREEN}=======================================${NC}"
echo -e "${GREEN}  DONE! Installer ready at:            ${NC}"
echo -e "${GREEN}  C:\Users\moust\Quantum-Release\setup\QuantumSetup.exe ${NC}"
echo -e "${GREEN}=======================================${NC}"