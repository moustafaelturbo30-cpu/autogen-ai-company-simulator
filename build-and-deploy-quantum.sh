#!/bin/bash
set -e

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
RED='\033[0;31m'
NC='\033[0m'

echo -e "${CYAN}═══════════════════════════════════════${NC}"
echo -e "${CYAN}  🔨 Quantum IDE Unified Build & Deploy  ${NC}"
echo -e "${CYAN}═══════════════════════════════════════${NC}"

# 1. Load NVM and use Node 18
export NVM_DIR="$HOME/.nvm"
if [ -f "$NVM_DIR/nvm.sh" ]; then
    source "$NVM_DIR/nvm.sh"
    nvm use 18.17.1 --silent || true
fi

echo -e "\n${YELLOW}[1/5]${NC} 📦 Building Webview UI..."
cd /home/moustafa/autogen-ai-company-simulator-main/autogen-ai-company-simulatorW/extensions/quantum-ai-chat/webview-ui
if [ ! -d "node_modules" ]; then
    npm install --silent
fi
npm run build

echo -e "\n${YELLOW}[2/5]${NC} 🔄 Syncing extension folders..."
# Define source and destinations
SIMULATOR_EXT_SRC="/home/moustafa/autogen-ai-company-simulator-main/autogen-ai-company-simulatorW/extensions/quantum-ai-chat"
STAGED_EXT_DEST="/home/moustafa/autogen-ai-company-simulator-main/extensions/quantum-ai-chat"
VSCODE_EXT_DEST="/home/moustafa/quantum-vscode/extensions/quantum-ai-chat"

# Sync to Staged Ext folder
mkdir -p "$STAGED_EXT_DEST/webview-ui"
cp "$SIMULATOR_EXT_SRC/extension.js" "$STAGED_EXT_DEST/extension.js"
cp "$SIMULATOR_EXT_SRC/package.json" "$STAGED_EXT_DEST/package.json"
rm -rf "$STAGED_EXT_DEST/webview-ui/dist"
cp -r "$SIMULATOR_EXT_SRC/webview-ui/dist" "$STAGED_EXT_DEST/webview-ui/dist"

# Sync to VSCode Ext folder
mkdir -p "$VSCODE_EXT_DEST/webview-ui"
cp "$SIMULATOR_EXT_SRC/extension.js" "$VSCODE_EXT_DEST/extension.js"
cp "$SIMULATOR_EXT_SRC/package.json" "$VSCODE_EXT_DEST/package.json"
rm -rf "$VSCODE_EXT_DEST/webview-ui/dist"
cp -r "$SIMULATOR_EXT_SRC/webview-ui/dist" "$VSCODE_EXT_DEST/webview-ui/dist"

echo -e "  ${GREEN}✅ Extension synced successfully!${NC}"

echo -e "\n${YELLOW}[3/5]${NC} 🔧 Compiling VS Code TypeScript source..."
cd /home/moustafa/quantum-vscode
yarn compile
echo -e "  ${GREEN}✅ TypeScript compilation complete!${NC}"

echo -e "\n${YELLOW}[4/5]${NC} ⚙️ Compiling VS Code Setup Installer..."
node build/win32/build-installer.js

echo -e "\n${YELLOW}[5/5]${NC} 🚚 Copying installer to Windows Release directory..."
powershell.exe -Command "Copy-Item -Path '\\\\wsl.localhost\Ubuntu-24.04\home\moustafa\quantum-vscode\.build\win32-x64\user-setup\QuantumSetup.exe' -Destination 'C:\Users\moust\Quantum-Release\setup\QuantumSetup.exe' -Force"

echo -e "\n${GREEN}═══════════════════════════════════════${NC}"
echo -e "${GREEN}  🎉 Build & Deployment Completed!      ${NC}"
echo -e "${GREEN}  Installer: C:\\Users\\moust\\Quantum-Release\\setup\\QuantumSetup.exe ${NC}"
echo -e "${GREEN}═══════════════════════════════════════${NC}"
