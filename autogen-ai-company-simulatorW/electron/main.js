const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const { fork } = require('child_process');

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

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1400,
        height: 900,
        show: false,
        icon: path.join(__dirname, 'assets/icon.png'),
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            preload: path.join(__dirname, 'preload.js')
        }
    });

    // في وضع التطوير: تحميل من Vite dev server
    // في الإنتاج: تحميل من ملفات مبنية
    if (process.env.NODE_ENV === 'development') {
        mainWindow.loadURL('http://localhost:5173');
        mainWindow.webContents.openDevTools();
    } else {
        mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
    }

    // إخفاء Splash وإظهار النافذة الرئيسية
    mainWindow.once('ready-to-show', () => {
        if (splashWindow && !splashWindow.isDestroyed()) {
            splashWindow.destroy();
        }
        mainWindow.show();
    });

    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}

// ⚠️ تشغيل السيرفر المدمج مع معالجة الأخطاء
function startEmbeddedServer() {
    try {
        const serverPath = path.join(__dirname, '../server/server.js');

        serverProcess = fork(serverPath, [], {
            env: { ...process.env, PORT: 5000 },
            stdio: 'pipe'
        });

        serverProcess.on('error', (err) => {
            console.error('Server error:', err);
            dialog.showErrorBox('خطأ في السيرفر', err.message);
        });

        serverProcess.on('exit', (code) => {
            if (code !== 0 && code !== null) {
                console.error(`Server exited with code: ${code}`);
            }
        });

        console.log('🚀 Embedded server started');
    } catch (err) {
        console.error('Failed to start server:', err);
        dialog.showErrorBox('فشل تشغيل السيرفر', err.message);
    }
}

// 🚀 بدء التطبيق
app.whenReady().then(() => {
    createSplashWindow();
    startEmbeddedServer();

    // انتظر قليلاً حتى يبدأ السيرفر
    setTimeout(() => {
        createWindow();
    }, 2000);
});

// 🧹 التنظيف عند الإغلاق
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
