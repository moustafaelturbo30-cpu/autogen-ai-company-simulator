const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const { createAppMenu } = require('./menu.cjs');
const updater = require('./updater.cjs');
const agentBrowser = require('./agent-browser.cjs');

// 🔧 WSLg rendering fix: disable GPU acceleration to prevent blank screen on WSL
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-software-rasterizer');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('disable-features', 'UseOzonePlatform');
app.commandLine.appendSwitch('ozone-platform', 'x11');

// Phase 2: Enable CDP for agent BrowserWindow (must be set before app ready)
agentBrowser.enableAgentCDP();

let mainWindow;
let serverProcess;
let splashWindow;

// 🎨 Splash Screen أثناء التحميل
function createSplashWindow() {
    splashWindow = new BrowserWindow({
        width: 400,
        height: 300,
        frame: false,
        alwaysOnTop: true,
        transparent: true,
        webPreferences: {
            nodeIntegration: false
        }
    });
    splashWindow.loadFile(path.join(__dirname, 'splash.html'));
}

// 🔍 التحقق مما إذا كان Vite dev server شغال
function checkViteDevServer(url, timeout = 2000) {
    return new Promise(resolve => {
        const req = http.get(url, res => {
            resolve(res.statusCode === 200);
            res.resume();
        });
        req.on('error', () => resolve(false));
        req.setTimeout(timeout, () => { req.destroy(); resolve(false); });
    });
}

// 📄 إنشاء fallback HTML مضمّن عند فشل التحميل
function createFallbackHTML(errorMsg) {
    return `<!DOCTYPE html>
<html lang="ar">
<head><meta charset="UTF-8"><title>Quantum AI IDE</title>
<style>
  body { font-family: system-ui; display: flex; justify-content: center; align-items: center; height: 100vh; margin: 0; background: #1e1e1e; color: #d4d4d4; flex-direction: column; }
  h1 { color: #569cd6; } .error { color: #f44747; background: #2d2d2d; padding: 16px; border-radius: 8px; max-width: 600px; }
  code { background: #3c3c3c; padding: 2px 6px; border-radius: 4px; }
</style></head>
<body>
  <h1>🔧 Quantum AI IDE</h1>
  <div class="error"><strong>⚠️ فشل تحميل الواجهة:</strong><br><code>${errorMsg}</code></div>
  <p>تأكد من تشغيل <code>npm run dev</code> في وضع التطوير</p>
</body></html>`;
}

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1400,
        height: 900,
        show: false,
        frame: false,
        titleBarStyle: 'hidden',
        icon: path.join(__dirname, 'assets/icon.png'),
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            preload: path.join(__dirname, 'preload.cjs')
        }
    });

    // 🚨 Force-enable DevTools في كل الحالات لالتقاط الأخطاء الصامتة
    mainWindow.webContents.openDevTools();

    // محاولة تحميل Vite dev server أولاً، ثم dist/index.html، ثم fallback
    (async () => {
        const devUrl = 'http://localhost:5173';
        const prodFile = path.join(__dirname, '../dist/index.html');

        if (!app.isPackaged && await checkViteDevServer(devUrl)) {
            console.log('[Electron] Loading from Vite dev server:', devUrl);
            try {
                await mainWindow.loadURL(devUrl);
            } catch (err) {
                console.error('[Electron] Failed to load dev URL:', err);
                await loadFallback(`Vite dev server unreachable: ${err.message}`);
            }
        } else if (fs.existsSync(prodFile)) {
            console.log('[Electron] Loading from production build:', prodFile);
            try {
                await mainWindow.loadFile(prodFile);
            } catch (err) {
                console.error('[Electron] Failed to load index.html:', err);
                await loadFallback(`Production build failed: ${err.message}`);
            }
        } else {
            await loadFallback(
                `No frontend build found at dist/index.html. ` +
                `Run 'npm run build' or 'npm run dev' first.`
            );
        }
    })();

    async function loadFallback(reason) {
        console.error('[Electron] Fallback triggered:', reason);
        const fallbackHTML = createFallbackHTML(reason);
        await mainWindow.loadURL(
            `data:text/html;charset=utf-8,${encodeURIComponent(fallbackHTML)}`
        );
    }

    // 🚨 معالجة أخطاء التحميل
    mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL) => {
        console.error('[Electron] did-fail-load:', errorCode, errorDescription, validatedURL);
        if (errorCode !== -3) {
            dialog.showErrorBox('فشل تحميل الواجهة', `Error: ${errorDescription} (${errorCode})`);
        }
    });

    // 🚨 التقاط أخطاء console من renderer
    mainWindow.webContents.on('console-message', (event, level, message) => {
        if (level >= 2) {
            console.error(`[Renderer] ${message}`);
        }
    });

    // إخفاء Splash وإظهار النافذة الرئيسية
    mainWindow.once('ready-to-show', () => {
        if (splashWindow && !splashWindow.isDestroyed()) {
            splashWindow.destroy();
        }
        mainWindow.maximize();
        mainWindow.show();
        updater.setMainWindow(mainWindow);
        updater.checkForUpdates();
    });

    mainWindow.on('closed', () => {
        mainWindow = null;
    });

    // 🖱️ Window Controls
    ipcMain.on('window-minimize', () => {
        mainWindow?.minimize();
    });

    ipcMain.on('window-maximize', () => {
        if (mainWindow?.isMaximized()) {
            mainWindow.unmaximize();
        } else {
            mainWindow?.maximize();
        }
    });

    ipcMain.on('window-close', () => {
        mainWindow?.close();
    });
}

// ⚠️ تشغيل السيرفر المدمج مع معالجة الأخطاء (Fixed for packaged apps)
function startEmbeddedServer() {
    // 🔍 Debug Logger
    const logPath = path.join(app.getPath('desktop'), 'debug_server_start.txt');
    const log = (msg) => {
        try {
            require('fs').appendFileSync(logPath, `[${new Date().toISOString()}] ${msg}\n`);
        } catch (e) { }
    };

    log('--- App Attempting to Start Server ---');

    try {
        const { spawn } = require('child_process');

        // في الـ packaged app، الملفات تكون داخل app.asar
        // نحتاج نستخدم المسار الصحيح
        let serverPath;
        if (app.isPackaged) {
            // في الإنتاج: الملفات المستخرجة (Unpacked) لضمان عمل spawn
            // FIX: electron-builder puts unpacked files in app.asar.unpacked sibling to app.asar
            serverPath = path.join(process.resourcesPath, 'app.asar.unpacked', 'server', 'server.js');
        } else {
            // في التطوير: مسار عادي
            serverPath = path.join(__dirname, '../server/server.js');
        }

        log(`Calculated server path: ${serverPath}`);

        // Verify file exists
        if (app.isPackaged) {
            try {
                if (!require('fs').existsSync(serverPath)) {
                    log(`❌ ERROR: Server file NOT FOUND at: ${serverPath}`);
                } else {
                    log(`✅ File exists at path.`);
                }
            } catch (e) { log(`❌ Error checking file: ${e.message}`); }
        }

        console.log('🚀 Starting server from:', serverPath);

        // استخدام spawn بدلاً من fork لتوافق أفضل
        serverProcess = spawn(process.execPath, [serverPath], {
            env: {
                ...process.env,
                PORT: '5000',
                ELECTRON_BROWSER: String(agentBrowser.AGENT_CDP_PORT), // Phase 2: tells server where agent CDP lives
                NODE_ENV: app.isPackaged ? 'production' : 'development',
                ELECTRON_RUN_AS_NODE: '1',
                // 🔥 هام جداً: نمرر مسار مجلد بيانات المستخدم للسيرفر عشان يكتب فيه براحته بعيداً عن Program Files
                USER_DATA_PATH: app.getPath('userData'),
                // Ensure we pass through any system-level variables the user might expect
                PATH: process.env.PATH
            },
            stdio: ['pipe', 'pipe', 'pipe'],
            cwd: app.isPackaged ? process.resourcesPath : path.join(__dirname, '..'),
            windowsHide: true // 🔥 Ensure no CMD window pops up
        });

        log(`Spawn command issued. PID: ${serverProcess.pid}`);

        serverProcess.stdout.on('data', (data) => {
            log(`[STDOUT] ${data.toString().trim()}`);
            console.log('[Server]', data.toString().trim());
        });

        serverProcess.stderr.on('data', (data) => {
            log(`[STDERR] ${data.toString().trim()}`);
            console.error('[Server Error]', data.toString().trim());
        });

        serverProcess.on('error', (err) => {
            log(`❌ SPAWN ERROR: ${err.message}`);
            console.error('Server spawn error:', err);
            dialog.showErrorBox('خطأ في السيرفر', err.message);
        });

        serverProcess.on('exit', (code) => {
            log(`⚠️ Server exited with code: ${code}`);
            if (code !== 0 && code !== null) {
                console.error(`Server exited with code: ${code}`);
            }
        });

        console.log('🚀 Embedded server started with PID:', serverProcess.pid);

    } catch (err) {
        log(`❌ CATCH ERROR: ${err.message}`);
        console.error('Failed to start server:', err);
        dialog.showErrorBox('فشل تشغيل السيرفر', err.message);
    }
}

// 🚀 بدء التطبيق
app.whenReady().then(() => {
    createAppMenu();
    createSplashWindow();
    startEmbeddedServer();

    // انتظر قليلاً حتى يبدأ السيرفر
    setTimeout(async () => {
        createWindow();
        // Phase 2: spin up isolated BrowserWindow + verify CDP is reachable before any agent code tries to attach
        try {
            agentBrowser.createAgentWindow();
            const cdpOk = await agentBrowser.waitForCDP(5000);
            if (cdpOk) {
                console.log("[Electron] Agent BrowserWindow + CDP ready");
            } else {
                console.warn("[Electron] CDP not ready yet -- server will retry at first browser launch");
            }
        } catch (err) {
            console.error("[Electron] AgentBrowser setup failed (non-fatal):", err.message);
        }
    }, 2000);
});

// 🧹 التنظيف عند الإغلاق
// Phase 2: tear down agent window on app quit
agentBrowser.shutdownAgentBrowser();

app.on('window-all-closed', () => {
    if (serverProcess) {
        serverProcess.kill();
    }
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
    }
});

// 🔌 IPC handlers
ipcMain.handle('get-app-path', () => {
    return app.getPath('userData');
});
