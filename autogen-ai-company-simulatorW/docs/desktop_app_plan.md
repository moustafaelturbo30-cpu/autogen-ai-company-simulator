# 📦 خطة تحويل المشروع إلى برنامج سطح مكتب (Desktop App Plan) - الكاملة

> **"من المتصفح إلى سطح المكتب - برنامج احترافي قابل للتثبيت والتحديث"**

هذه الخطة ستُنفذ **بعد** إكمال الخطة الأولى (Ultimate Legendary Plan) والتأكد من أن كل شيء يعمل بكامل قوته في المتصفح.

---

## 🎯 الهدف النهائي

تحويل **AutoGen AI Company Simulator** من تطبيق ويب يعمل في المتصفح إلى:
- ✅ برنامج سطح مكتب قابل للتثبيت (.exe لـ Windows، .dmg لـ macOS، .AppImage لـ Linux)
- ✅ يعمل بدون متصفح (Standalone)
- ✅ يدعم التحديثات التلقائية (Auto-Updates)
- ✅ يمكنك التعديل عليه وإصدار نسخ جديدة
- ✅ أيقونة على سطح المكتب وفي قائمة Start
- ✅ **محمي من السرقة والتعديل**

---

## 🛠️ التقنية المستخدمة: Electron

| الميزة | التفاصيل |
|--------|----------|
| **نفس الكود** | نفس React + Node.js الموجود لديك |
| **Cross-Platform** | Windows, macOS, Linux من كود واحد |
| **Native APIs** | الوصول لـ File System, Notifications, System Tray |
| **Auto-Updates** | electron-updater مجاني وقوي |
| **مستخدم من الكبار** | VS Code, Discord, Slack كلهم Electron |

---

## 📋 المراحل الست للتنفيذ

### 📌 المرحلة 1: إعداد Electron (Foundation)
**المدة المتوقعة: 2-3 ساعات**

#### 1.1 تثبيت المتطلبات:
```bash
npm install --save-dev electron electron-builder concurrently wait-on
npm install electron-updater electron-log
```

#### 1.2 إنشاء ملف Electron الرئيسي:
```
[NEW] electron/
├── main.js          # العملية الرئيسية (Main Process)
├── preload.js       # جسر الأمان بين Node و Browser
├── menu.js          # قائمة التطبيق (File, Edit, View, Help)
└── updater.js       # منطق التحديثات التلقائية
```

#### 1.3 هيكل main.js (مع معالجة الأخطاء):
```javascript
// electron/main.js
const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const { fork } = require('child_process');

let mainWindow;
let serverProcess;
let splashWindow;

// 🎨 Splash Screen أثناء التحميل
function createSplashWindow() {
  splashWindow = new BrowserWindow({
    width: 400, height: 300,
    frame: false, alwaysOnTop: true,
    transparent: true
  });
  splashWindow.loadFile('electron/splash.html');
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    show: false, // نخفيها حتى تجهز
    icon: path.join(__dirname, 'assets/icon.png'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    }
  });

  if (process.env.NODE_ENV === 'development') {
    mainWindow.loadURL('http://localhost:5173');
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  // إخفاء Splash وإظهار النافذة الرئيسية
  mainWindow.once('ready-to-show', () => {
    if (splashWindow) splashWindow.destroy();
    mainWindow.show();
  });
}

// ⚠️ معالجة أخطاء السيرفر
function startEmbeddedServer() {
  try {
    serverProcess = fork(path.join(__dirname, '../server/server.js'), [], {
      env: { ...process.env, PORT: 5000 }
    });

    serverProcess.on('error', (err) => {
      dialog.showErrorBox('خطأ في السيرفر', err.message);
    });

    serverProcess.on('exit', (code) => {
      if (code !== 0) {
        dialog.showErrorBox('توقف السيرفر', `رمز الخروج: ${code}`);
      }
    });
  } catch (err) {
    dialog.showErrorBox('فشل تشغيل السيرفر', err.message);
  }
}

app.whenReady().then(() => {
  createSplashWindow();
  startEmbeddedServer();
  createWindow();
});

app.on('window-all-closed', () => {
  if (serverProcess) serverProcess.kill();
  if (process.platform !== 'darwin') app.quit();
});
```

#### 1.4 تعديل package.json:
```json
{
  "name": "autogen-ai-simulator",
  "version": "1.0.0",
  "main": "electron/main.js",
  "author": "Your Name <your@email.com>",
  "description": "محاكي شركة الذكاء الاصطناعي",
  "scripts": {
    "electron:dev": "concurrently \"npm run dev\" \"wait-on http://localhost:5173 && electron .\"",
    "electron:build": "npm run build && electron-builder",
    "electron:build:win": "npm run build && electron-builder --win",
    "electron:build:mac": "npm run build && electron-builder --mac",
    "electron:build:linux": "npm run build && electron-builder --linux"
  },
  "build": {
    "appId": "com.yourcompany.autogen-ai",
    "productName": "AutoGen AI Simulator",
    "asar": true,
    "afterPack": "./electron/afterPack.js",
    "directories": { "output": "release" },
    "files": ["dist/**/*", "electron/**/*", "server/**/*", "node_modules/**/*", "package.json"],
    "win": { "target": ["nsis", "portable"], "icon": "electron/assets/icon.ico" },
    "mac": { "target": ["dmg", "zip"], "icon": "electron/assets/icon.icns" },
    "linux": { "target": ["AppImage", "deb"], "icon": "electron/assets/icon.png" },
    "publish": { "provider": "github", "owner": "your-github-username", "repo": "autogen-ai-simulator" }
  }
}
```

---

### 📌 المرحلة 2: نظام التحديثات التلقائية (Auto-Update)
**المدة المتوقعة: 2-3 ساعات**

```
┌──────────────────┐       ┌─────────────────┐       ┌──────────────┐
│   المستخدم       │       │  GitHub         │       │   أنت        │
│   يفتح البرنامج  │──────▶│  Releases       │◀──────│  ترفع نسخة   │
│   يظهر إشعار     │◀──────│  latest.yml     │       │  جديدة       │
└──────────────────┘       └─────────────────┘       └──────────────┘
```

#### ملف التحديثات:
```javascript
// electron/updater.js
const { autoUpdater } = require('electron-updater');

function checkForUpdates() {
  autoUpdater.checkForUpdatesAndNotify();
}

autoUpdater.on('update-available', (info) => {
  mainWindow.webContents.send('update-available', info.version);
});

autoUpdater.on('update-downloaded', () => {
  mainWindow.webContents.send('update-ready');
});

module.exports = { checkForUpdates };
```

---

### 📌 المرحلة 3: بناء ملفات التثبيت (Installers)
**المدة المتوقعة: 1-2 ساعة**

```bash
npm run electron:build:win   # Windows فقط
npm run electron:build:mac   # macOS فقط
npm run electron:build:linux # Linux فقط
npm run electron:build       # كل الأنظمة
```

**المخرجات:**
```
release/
├── AutoGen AI Simulator Setup 1.0.0.exe
├── AutoGen AI Simulator-1.0.0.dmg
├── AutoGen AI Simulator-1.0.0.AppImage
└── latest.yml
```

---

### 📌 المرحلة 4: الأمان والتوقيع (Code Signing)
**المدة المتوقعة: 2-3 ساعات**

| النظام | الشهادة | السعر |
|--------|---------|-------|
| Windows | Comodo, DigiCert | ~$70-200/سنة |
| macOS | Apple Developer Program | $99/سنة |

> **ملاحظة**: التوقيع اختياري للبدء. يمكنك التوزيع بدونه مع تحذير للمستخدمين.

---

### 📌 المرحلة 5: التوزيع والنشر (Distribution)
**المدة المتوقعة: 1-2 ساعة**

#### GitHub Actions للنشر التلقائي:
```yaml
# .github/workflows/release.yml
name: Build and Release
on:
  push:
    tags: ['v*']

jobs:
  build:
    runs-on: ${{ matrix.os }}
    strategy:
      matrix:
        os: [windows-latest, macos-latest, ubuntu-latest]
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
        with: { node-version: 18 }
      - run: npm ci
      - run: npm run electron:build
        env: { GH_TOKEN: ${{ secrets.GH_TOKEN }} }
```

#### كيفية إصدار نسخة جديدة:
```bash
# 1. تعديل الكود
# 2. تحديث version في package.json
# 3. git add . && git commit -m "Release v1.0.1"
# 4. git tag v1.0.1
# 5. git push origin main --tags
# 6. GitHub Actions يبني وينشر تلقائياً!
```

---

## 🔒 المرحلة 6: حماية الكود (Code Protection) - مهم جداً!
**المدة المتوقعة: 2-3 ساعات**

### 6.1 لماذا الحماية مهمة؟
- 🛡️ منع سرقة الكود ونسخه
- 🔐 إخفاء منطق العمل (Business Logic)
- 🚫 صعوبة التعديل على البرنامج بدون إذنك

### 6.2 طبقات الحماية:

#### الطبقة 1: Obfuscation (تشويش الكود)
```bash
npm install --save-dev javascript-obfuscator terser-webpack-plugin
```

**إعداد vite.config.ts:**
```typescript
export default defineConfig({
  build: {
    minify: 'terser',
    terserOptions: {
      compress: {
        drop_console: true,      // حذف console.log
        drop_debugger: true,     // حذف debugger
        dead_code: true
      },
      mangle: {
        toplevel: true,          // تشويش أسماء المتغيرات
        properties: { regex: /^_/ }
      },
      format: { comments: false }
    }
  }
});
```

#### الطبقة 2: ASAR Encryption (تشفير ملفات Electron)
```bash
npm install --save-dev @electron/asar asarmor
```

**ملف الحماية electron/afterPack.js:**
```javascript
const Asarmor = require('asarmor');
const path = require('path');

module.exports = async function(context) {
  const asarPath = path.join(context.appOutDir, 'resources/app.asar');
  
  console.log('🔒 Applying ASAR protection...');
  
  await Asarmor.open(asarPath).then(asar => {
    asar.patch(Asarmor.createBloatPatch(1314));     // ملفات وهمية للتضليل
    asar.patch(Asarmor.createTrashifyPatch());      // تعطيل الاستخراج
    return asar.write(asarPath);
  });
    
  console.log('✅ ASAR protection applied!');
};
```

#### الطبقة 3: Bytenode (تحويل Node.js إلى bytecode)
```bash
npm install --save-dev bytenode
```

```javascript
// تحويل server.js إلى ملف مشفر
const bytenode = require('bytenode');
bytenode.compileFile({
  filename: 'server/server.js',
  output: 'server/server.jsc'  // ملف غير قابل للقراءة
});
```

### 6.3 مستويات الحماية:

| المستوى | الأدوات | الصعوبة للمخترق | الموصى به |
|---------|---------|-----------------|-----------|
| **أساسي** | Minify + ASAR | متوسط | لا |
| **متقدم** | + Obfuscation + Bytenode | صعب جداً | ✅ نعم |
| **محترف** | + License System + VM | شبه مستحيل | للمشاريع الكبيرة |

> ⚠️ **تنبيه**: لا توجد حماية 100%. الهدف هو جعل السرقة صعبة ومكلفة بما يكفي لردع المخترقين.

---

## 📝 ملاحظات مهمة

### 1. Ollama:
```tsx
// عند بدء التطبيق، تحقق من وجود Ollama
if (!ollamaAvailable) {
  showDialog('يرجى تثبيت Ollama من ollama.ai ثم إعادة تشغيل البرنامج');
}
```

### 2. البيانات المحلية:
```javascript
const userDataPath = app.getPath('userData');
// على Windows: C:\Users\Name\AppData\Roaming\AutoGen AI Simulator
```

### 3. Offline Mode:
البرنامج سيعمل بدون إنترنت (إلا للتحديثات والـ AI models).

---

## ⏱️ الجدول الزمني الكامل

| المرحلة | المدة | الاعتمادية |
|---------|-------|------------|
| 1. إعداد Electron | 2-3 ساعات | لا يوجد |
| 2. Auto-Updates | 2-3 ساعات | المرحلة 1 |
| 3. بناء Installers | 1-2 ساعة | المرحلة 1+2 |
| 4. Code Signing | 2-3 ساعات* | المرحلة 3 |
| 5. التوزيع | 1-2 ساعة | المرحلة 3 |
| **6. حماية الكود** | **2-3 ساعات** | **المرحلة 3** |

> *Code Signing يأخذ وقت للحصول على الشهادات، لكن يمكن تخطيه مبدئياً

**الإجمالي: 10-16 ساعة عمل**

---

## 🚀 ماذا ستحصل عليه في النهاية؟

1. ✅ **ملف .exe** يمكن إرساله لأي شخص على Windows
2. ✅ **ملف .dmg** لمستخدمي Mac
3. ✅ **ملف AppImage** لمستخدمي Linux
4. ✅ **نظام تحديثات تلقائي** - المستخدمون يحصلون على التحديثات بضغطة زر
5. ✅ **صفحة GitHub Releases** احترافية لتحميل النسخ
6. ✅ **CI/CD Pipeline** - كل ما تعمل Release جديد، GitHub يبني وينشر تلقائياً
7. ✅ **كود محمي** من السرقة والتعديل

---

## 📊 ملخص الملفات الجديدة

```
electron/
├── main.js              # العملية الرئيسية
├── preload.js           # جسر الأمان
├── menu.js              # قوائم التطبيق
├── updater.js           # التحديثات التلقائية
├── afterPack.js         # حماية الكود
├── splash.html          # شاشة التحميل
├── notarize.js          # توثيق macOS (اختياري)
└── assets/
    ├── icon.ico         # Windows
    ├── icon.icns        # macOS
    └── icon.png         # Linux + App

.github/
└── workflows/
    └── release.yml      # النشر التلقائي
```

---

## 🎯 هل هذه الخطة جاهزة؟

سننتظر حتى تكتمل **الخطة الأولى** ويعمل كل شيء بشكل مثالي، ثم نبدأ هذه الخطة.

**الخطوة الحالية**: العودة للخطة الأولى والبدء بتنفيذها! 🚀
