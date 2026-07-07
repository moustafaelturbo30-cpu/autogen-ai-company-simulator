const { autoUpdater } = require('electron-updater');
const log = require('electron-log');

// إعداد الـ logging
autoUpdater.logger = log;
autoUpdater.logger.transports.file.level = 'info';

let mainWindow = null;

function setMainWindow(win) {
    mainWindow = win;
}

// التحقق من التحديثات عند بدء التطبيق
function checkForUpdates() {
    autoUpdater.checkForUpdatesAndNotify();
}

// الأحداث
autoUpdater.on('checking-for-update', () => {
    log.info('Checking for updates...');
});

autoUpdater.on('update-available', (info) => {
    log.info('Update available:', info.version);
    if (mainWindow) {
        mainWindow.webContents.send('update-available', info.version);
    }
});

autoUpdater.on('update-not-available', (info) => {
    log.info('No updates available');
});

autoUpdater.on('download-progress', (progressObj) => {
    log.info(`Download progress: ${progressObj.percent}%`);
});

autoUpdater.on('update-downloaded', (info) => {
    log.info('Update downloaded:', info.version);
    if (mainWindow) {
        mainWindow.webContents.send('update-ready', info.version);
    }
});

autoUpdater.on('error', (err) => {
    log.error('Auto-updater error:', err);
});

// تثبيت التحديث وإعادة التشغيل
function installUpdate() {
    autoUpdater.quitAndInstall();
}

module.exports = {
    checkForUpdates,
    installUpdate,
    setMainWindow
};
