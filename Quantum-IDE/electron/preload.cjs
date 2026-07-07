const { contextBridge, ipcRenderer } = require('electron');

// 🔌 تعريض APIs آمنة للواجهة
contextBridge.exposeInMainWorld('electron', {
    // معلومات التطبيق
    getAppPath: () => ipcRenderer.invoke('get-app-path'),

    // التحديثات
    onUpdateAvailable: (callback) => {
        ipcRenderer.on('update-available', (event, version) => callback(version));
    },
    onUpdateReady: (callback) => {
        ipcRenderer.on('update-ready', (event, version) => callback(version));
    },
    installUpdate: () => ipcRenderer.send('install-update'),

    // معرفة إذا كنا في Electron
    isElectron: true,

    // إرسال رسائل للـ main process
    send: (channel, data) => {
        const validChannels = ['install-update', 'check-updates'];
        if (validChannels.includes(channel)) {
            ipcRenderer.send(channel, data);
        }
    },

    // 🪟 Window Controls
    minimize: () => ipcRenderer.send('window-minimize'),
    maximize: () => ipcRenderer.send('window-maximize'),
    close: () => ipcRenderer.send('window-close'),
});

console.log('🔌 Electron preload script loaded');
