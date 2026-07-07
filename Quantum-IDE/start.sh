#!/bin/bash
# ═══════════════════════════════════════════════════════════════════
# 🚀 AUTO-GEN AI COMPANY SIMULATOR — Unified Startup Script
# ═══════════════════════════════════════════════════════════════════
# أمر واحد يعمل كل حاجة: بناء + مزامنة + سيرفر + VS Code
# Usage: bash ~/vscode/autogen-ai-company-simulatorW/start.sh
# ═══════════════════════════════════════════════════════════════════

set -e  # Stop on any error

# --- Parse arguments ---
NO_BUILD=false
for arg in "$@"; do
    if [ "$arg" = "--no-build" ] || [ "$arg" = "-n" ] || [ "$arg" = "--fast" ]; then
        NO_BUILD=true
    fi
done

# --- Paths (Dynamically Determined) ---
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
PROJECT_DIR="$SCRIPT_DIR"
VSCODE_DIR="$( cd "$SCRIPT_DIR/.." && pwd )"

# Fallback: If VS Code isn't in parent dir, check custom paths
if [ ! -f "$VSCODE_DIR/scripts/code.sh" ]; then
    if [ -f "/home/moustafa/quantum-vscode/scripts/code.sh" ]; then
        VSCODE_DIR="/home/moustafa/quantum-vscode"
        echo -e "ℹ️  Using built VS Code at: $VSCODE_DIR"
    elif [ -f "/mnt/d/autogen-ai-company-simulator-main/scripts/code.sh" ]; then
        VSCODE_DIR="/mnt/d/autogen-ai-company-simulator-main"
        echo -e "ℹ️  Using built VS Code at: $VSCODE_DIR"
    fi
fi

EXT_SRC="$PROJECT_DIR/extensions/quantum-ai-chat"
EXT_DEST="$VSCODE_DIR/extensions/quantum-ai-chat"
WEBVIEW_DIR="$EXT_SRC/webview-ui"
SERVER_DIR="$PROJECT_DIR/server"

# --- Python distutils fix for Python 3.12+ (node-gyp compatibility) ---
export PYTHONPATH="$HOME/.local/opt/setuptools:$PYTHONPATH"
export PATH="$HOME/.local/bin:$PATH"

# --- Colors ---
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
BOLD='\033[1m'
NC='\033[0m' # No Color

echo ""
echo -e "${CYAN}═══════════════════════════════════════════════════════════════${NC}"
echo -e "${BOLD}  🚀 AUTO-GEN AI COMPANY SIMULATOR — بدء التشغيل${NC}"
echo -e "${CYAN}═══════════════════════════════════════════════════════════════${NC}"
echo ""

# ─────────────────────────────────────────────────────────────────
# Step 1: Ensure Node.js and Yarn are installed
# ─────────────────────────────────────────────────────────────────
echo -e "${YELLOW}[1/6]${NC} 🔍 التحقق من بيئة العمل (Node.js & Yarn)..."

LOCAL_OPT_DIR="$HOME/.local/opt"
mkdir -p "$LOCAL_OPT_DIR"

# Check if node is available
if ! command -v node &> /dev/null; then
    # Check if local installation exists
    if [ -f "$LOCAL_OPT_DIR/node-v18.17.1-linux-x64/bin/node" ]; then
        echo -e "  ${GREEN}✅ تم العثور على نسخة Node.js المحلية!${NC}"
        export PATH="$LOCAL_OPT_DIR/node-v18.17.1-linux-x64/bin:$PATH"
    else
        echo -e "  ${CYAN}→ لم يتم العثور على Node.js. جاري تحميل وتثبيت v18.17.1 محلياً...${NC}"
        if wget -q https://nodejs.org/dist/v18.17.1/node-v18.17.1-linux-x64.tar.xz -O /tmp/node-v18.17.1-linux-x64.tar.xz; then
            tar -xf /tmp/node-v18.17.1-linux-x64.tar.xz -C "$LOCAL_OPT_DIR"
            rm /tmp/node-v18.17.1-linux-x64.tar.xz
            export PATH="$LOCAL_OPT_DIR/node-v18.17.1-linux-x64/bin:$PATH"
            echo -e "  ${GREEN}✅ تم تثبيت Node.js محلياً بنجاح!${NC}"
            
            # Persist PATH in ~/.bashrc
            if ! grep -q "node-v18.17.1-linux-x64" "$HOME/.bashrc"; then
                echo -e "\n# Node.js local path" >> "$HOME/.bashrc"
                echo "export PATH=\"\$HOME/.local/opt/node-v18.17.1-linux-x64/bin:\$PATH\"" >> "$HOME/.bashrc"
                echo -e "  ${GREEN}✅ تم إضافة مسار Node.js إلى ~/.bashrc لتسهيل الاستخدام مستقبلاً.${NC}"
            fi
        else
            echo -e "  ${RED}❌ فشل تحميل Node.js! يرجى التحقق من اتصال الإنترنت.${NC}"
            exit 1
        fi
    fi
else
    echo -e "  ${GREEN}✅ Node.js مثبت بالفعل (النسخة: $(node -v))${NC}"
fi

# Check Yarn
if ! command -v yarn &> /dev/null; then
    echo -e "  ${CYAN}→ تفعيل Yarn باستخدام corepack...${NC}"
    corepack enable &> /dev/null || npm install -g yarn --silent &> /dev/null
    # If corepack is inside the local node bin, make sure it is accessible
    if ! command -v yarn &> /dev/null; then
        export PATH="$LOCAL_OPT_DIR/node-v18.17.1-linux-x64/bin:$PATH"
    fi
fi

if command -v yarn &> /dev/null; then
    echo -e "  ${GREEN}✅ Yarn جاهز للاستخدام (النسخة: $(yarn --version))${NC}"
else
    echo -e "  ${RED}❌ فشل تفعيل Yarn! يرجى تثبيته يدوياً.${NC}"
    exit 1
fi
echo ""

# ─────────────────────────────────────────────────────────────────
# Step 2: Install dependencies if missing
# ─────────────────────────────────────────────────────────────────
echo -e "${YELLOW}[2/6]${NC} 📦 التحقق من حزم node_modules..."
if [ ! -d "$PROJECT_DIR/node_modules" ]; then
    echo -e "  ${CYAN}→ تثبيت حزم خادم السيرفر الخلفي (npm install)...${NC}"
    cd "$PROJECT_DIR"
    npm install --no-audit --no-fund --silent
    echo -e "  ${GREEN}✅ تم تثبيت حزم السيرفر الخلفي!${NC}"
else
    echo -e "  ${GREEN}✅ حزم خادم السيرفر الخلفي موجودة.${NC}"
fi

if [ -f "$VSCODE_DIR/scripts/code.sh" ] && [ -d "$VSCODE_DIR/out" ]; then
    echo -e "  ${GREEN}✅ VS Code مبني بالفعل ومجهز. تخطي تثبيت الحزم.${NC}"
elif [ ! -d "$VSCODE_DIR/node_modules" ]; then
    echo -e "  ${CYAN}→ تثبيت حزم VS Code الأساسية (yarn)...${NC}"
    echo -e "     ${YELLOW}ملاحظة: قد يستغرق هذا بعض الوقت بناءً على سرعة الإنترنت ومواصفات الجهاز.${NC}"
    cd "$VSCODE_DIR"
    yarn install --non-interactive || {
        echo -e "  ${YELLOW}⚠️ تخطي تثبيت حزم VS Code (قد تكون مبنية مسبقاً).${NC}"
    }
    echo -e "  ${GREEN}✅ تم تثبيت حزم VS Code الأساسية!${NC}"
else
    echo -e "  ${GREEN}✅ حزم VS Code الأساسية موجودة.${NC}"
fi
echo ""

# ─────────────────────────────────────────────────────────────────
# Step 3: Build the Webview UI
# ─────────────────────────────────────────────────────────────────
echo -e "${YELLOW}[3/6]${NC} 🔨 بناء واجهة الـ Webview UI..."
cd "$WEBVIEW_DIR"

# Install dependencies if node_modules is missing
if [ ! -d "node_modules" ]; then
    echo -e "  ${CYAN}→ تثبيت الحزم (npm install)...${NC}"
    npm install --silent 2>&1 | tail -1
fi

NEEDS_BUILD=true
if [ "$NO_BUILD" = true ]; then
    echo -e "  ${YELLOW}⚠️ تم تخطي البناء بناءً على طلب المستخدم (--no-build)${NC}"
    NEEDS_BUILD=false
elif [ -d "dist" ] && [ -f "dist/index.html" ]; then
    # Find if any file in src/ or public/ is newer than dist/index.html
    NEWER_FILES=$(find src public -type f -newer dist/index.html 2>/dev/null || true)
    if [ -z "$NEWER_FILES" ]; then
        echo -e "  ${GREEN}✅ واجهة الـ Webview مبنية بالفعل ولا توجد تغييرات. تخطي البناء!${NC}"
        NEEDS_BUILD=false
    else
        echo -e "  ${CYAN}• تم العثور على تعديلات في الملفات، جاري إعادة البناء...${NC}"
    fi
fi

if [ "$NEEDS_BUILD" = true ]; then
    npm run build 2>&1 | tail -3
    echo -e "  ${GREEN}✅ تم البناء بنجاح!${NC}"
else
    echo -e "  ${GREEN}✅ تم استخدام البناء السابق!${NC}"
fi
echo ""

# ─────────────────────────────────────────────────────────────────
# Step 4: Apply VS Code Settings & Install Icon Theme
# ─────────────────────────────────────────────────────────────────
echo -e "${YELLOW}[4/6]${NC} 🎨 تطبيق إعدادات VS Code..."

# Copy project settings to VS Code user settings
VSCODE_USER_DIR="$HOME/.config/Code - OSS/User"
mkdir -p "$VSCODE_USER_DIR"
if [ -f "$PROJECT_DIR/vs_code_settings.json" ]; then
    cp "$PROJECT_DIR/vs_code_settings.json" "$VSCODE_USER_DIR/settings.json"
    echo -e "${GREEN}  ✅ تم تطبيق الإعدادات!${NC}"
fi

# Install Material Icon Theme if not already installed
EXTENSIONS_DIR="$HOME/.vscode-oss/extensions"
if ! ls "$EXTENSIONS_DIR"/pkief.material-icon-theme-* 1>/dev/null 2>&1; then
    echo -e "  ${CYAN}→ تثبيت Material Icon Theme...${NC}"
    cd "$VSCODE_DIR"
    # Use VS Code CLI to install the extension
    ELECTRON_NAME=$(node -p "require('./product.json').applicationName" 2>/dev/null || echo "code-oss")
    ELECTRON_PATH=".build/electron/$ELECTRON_NAME"
    if [ -f "$ELECTRON_PATH" ]; then
        ELECTRON_RUN_AS_NODE=1 "$ELECTRON_PATH" "out/cli.js" --ms-enable-electron-run-as-node --install-extension PKief.material-icon-theme 2>/dev/null || echo -e "  ${YELLOW}⚠️ لم يتم تثبيت أيقونات Material — يمكنك تثبيتها يدوياً${NC}"
    fi
else
    echo -e "${GREEN}  ✅ Material Icon Theme مثبت بالفعل!${NC}"
fi
echo ""

# ─────────────────────────────────────────────────────────────────
# Step 5: Sync Extension files to VS Code's runtime location
# ─────────────────────────────────────────────────────────────────
echo -e "${YELLOW}[5/6]${NC} 🔄 مزامنة ملفات الإضافة..."

# Sync files (skip if source and destination are symlinked/same physical folder)
if [ "$EXT_SRC" -ef "$EXT_DEST" ]; then
    echo -e "  ${GREEN}  ⚠️ المجلد المصدر والهدف متطابقان (Symlinked)، تخطي النسخ المباشر!${NC}"
else
    # Copy extension.js
    cp "$EXT_SRC/extension.js" "$EXT_DEST/extension.js"

    # Copy diff-decorator.js (if it exists)
    if [ -f "$EXT_SRC/diff-decorator.js" ]; then
        cp "$EXT_SRC/diff-decorator.js" "$EXT_DEST/diff-decorator.js"
    fi

    # Copy package.json for the extension (if it exists)
    if [ -f "$EXT_SRC/package.json" ]; then
        cp "$EXT_SRC/package.json" "$EXT_DEST/package.json"
    fi

    # Sync media folder (icons, logos)
    if [ -d "$EXT_SRC/media" ]; then
        cp -r "$EXT_SRC/media/"* "$EXT_DEST/media/"
    fi

    # Sync the dist folder (clean + copy)
    rm -rf "$EXT_DEST/webview-ui/dist"
    cp -r "$WEBVIEW_DIR/dist" "$EXT_DEST/webview-ui/dist"
fi

echo -e "${GREEN}  ✅ تمت المزامنة!${NC}"
echo ""

# ─────────────────────────────────────────────────────────────────
# Step 6: Start the Backend Server (in background)
# ─────────────────────────────────────────────────────────────────
echo -e "${YELLOW}[6/6]${NC} 🌐 تشغيل السيرفر الخلفي والـ VS Code..."

# Kill any existing server on port 5000
if lsof -ti:5000 > /dev/null 2>&1; then
    echo -e "  ${CYAN}→ إيقاف سيرفر قديم على Port 5000...${NC}"
    kill $(lsof -ti:5000) 2>/dev/null || true
    sleep 1
fi

# Start the server in the background, log output to a file
cd "$PROJECT_DIR"
node server/server.js > /tmp/autogen-server.log 2>&1 &
SERVER_PID=$!

# Wait for the server to be fully ready and listening (up to 30 seconds)
echo -e "  ${YELLOW}⏳ الانتظار حتى يصبح السيرفر جاهزاً تماماً...${NC}"
LIMIT=30
COUNTER=0
while [ $COUNTER -lt $LIMIT ]; do
    HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:5000/api/models || true)
    if [ "$HTTP_CODE" = "200" ]; then
        echo -e "${GREEN}  ✅ السيرفر جاهز ومستجيب! (PID: $SERVER_PID)${NC}"
        break
    fi
    sleep 1
    let COUNTER=COUNTER+1
done

if [ $COUNTER -eq $LIMIT ]; then
    echo -e "${RED}  ❌ انتهت مهلة الانتظار! السيرفر لم يستجب خلال 30 ثانية. تحقق من اللوج:${NC}"
    cat /tmp/autogen-server.log | tail -20
    exit 1
fi
echo ""

# Launch VS Code
cd "$VSCODE_DIR"
# نمرر مسار المشروع مع وضع الشاشة الكاملة
./scripts/code.sh "$PROJECT_DIR" --maximized &

echo ""
echo -e "${CYAN}═══════════════════════════════════════════════════════════════${NC}"
echo -e "${GREEN}${BOLD}  ✅ كل شيء جاهز! 🎉${NC}"
echo -e "${CYAN}═══════════════════════════════════════════════════════════════${NC}"
echo ""
echo -e "  ${BOLD}📋 ملخص:${NC}"
echo -e "  • الواجهة: ${GREEN}تم البناء والمزامنة ✅${NC}"
echo -e "  • السيرفر: ${GREEN}شغال على http://localhost:5000 ✅${NC}"
echo -e "  • VS Code:  ${GREEN}جاري الفتح... ✅${NC}"
echo ""
echo -e "  ${YELLOW}💡 أوامر مفيدة:${NC}"
echo -e "  • مشاهدة لوج السيرفر:  ${CYAN}tail -f /tmp/autogen-server.log${NC}"
echo -e "  • إيقاف السيرفر:       ${CYAN}kill $SERVER_PID${NC}"
echo -e "  • إعادة التشغيل:        ${CYAN}bash $PROJECT_DIR/start.sh${NC}"
echo ""

# Keep the script running to show server logs if needed
# Press Ctrl+C to stop everything
trap "echo -e '\n${YELLOW}⏹️  إيقاف السيرفر...${NC}'; kill $SERVER_PID 2>/dev/null; echo -e '${GREEN}✅ تم!${NC}'; exit 0" SIGINT SIGTERM

echo -e "  ${YELLOW}📡 اضغط Ctrl+C لإيقاف السيرفر وإنهاء السكريبت${NC}"
echo ""

# Follow server logs
tail -f /tmp/autogen-server.log
