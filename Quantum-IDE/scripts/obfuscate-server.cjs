// scripts/obfuscate-server.cjs
// ═══════════════════════════════════════════════════════════════════
// 🛡️ SERVER OBFUSCATOR — تحصين كود السيرفر ضد الهندسة العكسية
// ───────────────────────────────────────────────────────────────────
// الهدف: تحويل كل ملفات server/*.js لنسخة مشفّرة (متوازنة) تمنع
//        قراءة المنطق والأسماء، مع الحفاظ على تشغيل الكود 100%.
//
// الإعدادات (BALANCED MODE):
//   • identifier-rename      → تدمير أسماء المتغيرات والدوال
//   • string-array           → تبخيس الـ strings (مفاتيح، برومبتات)
//   • compact-format         → ضغط الكود لسطر واحد
//   • control-flow partial   → تشفير معتدل للـ logic (بسرعة كاملة)
//
// ما لا يُحمّص (exclude):
//   - الملفات غير .js (exe, blob, json, .env, logs, images)
//   - مجلد server.original-backup (النسخة الأصلية)
//   - مجلد server/data (بيانات تشغيل، مش كود)
//   - مجلد server/node_modules (إن وُجد)
//   - ملف الـ loader نفسه إن وُجد
// ═══════════════════════════════════════════════════════════════════

const fs = require('fs');
const path = require('path');

// ربط الـ global modules (javascript-obfuscator مثبّت global على ويندوز)
const globalNodeModules = process.env.NODE_PATH ||
    'C:\\Users\\moust\\AppData\\Roaming\\npm\\node_modules';
try {
    require('module').globalPaths.push(globalNodeModules);
} catch { /* non-critical */ }

let JavaScriptObfuscator;
try {
    JavaScriptObfuscator = require('javascript-obfuscator');
} catch (e) {
    console.error('❌ javascript-obfuscator غير متاح.');
    console.error('   ثبّته بـ: npm install -g javascript-obfuscator');
    console.error('   ثم شغّل: NODE_PATH="' + globalNodeModules + '" node scripts/obfuscate-server.cjs');
    process.exit(1);
}

// ─── الإعدادات (BALANCED — متوازن) ──────────────────────────────────
// متطلوب: مفيش تباطؤ محسوس + أقصى حماية ممكنة ضمن القيد ده.
// ملاحظة: تجنّب selfDefending و controlFlowFlattening 1 (بيبطّئوا كتير)
const OBFUSCATOR_OPTIONS = {
    compact: true,                          // ضغط لسطر واحد
    simplify: true,                         // تبسيط الـ AST أولاً
    identifierNamesGenerator: 'hexadecimal', // a,b → _0x1a2b
    renameGlobals: false,                   // ممنوع: بيكسر ESM imports
    renameProperties: false,                // ممنوع: بيكسر property access
    stringArray: true,                      // تبخيس الـ strings
    stringArrayRotate: true,
    stringArrayShuffle: true,
    stringArrayThreshold: 0.75,             // 75% من الـ strings تتبخّس
    stringArrayEncoding: ['base64'],        // ترميز base64 (سريع فكه)
    stringArrayWrappersCount: 1,
    splitStrings: true,                     // تقطيع الـ strings الطويلة
    splitStringsChunkLength: 10,
    transformObjectKeys: false,             // ممنوع: بيكسر بعض الـ destructuring
    deadCodeInjection: false,               // ممنوع: بيزيد الحجم بلا داعي
    controlFlowFlattening: false,           // متوقف عمداً (بيبطّئ السيرفر)
    disableConsoleOutput: false,            // إبقاء الـ console.log للدبايج
    ignoreImports: true,                    // ✅ حماية أساسية للـ ESM imports
    target: 'node',                         // بيشتغل على Node.js (السيرفر)
    // الحفاظ على source maps معطّل (مش عايزين نكشف الكود الأصلي)
    sourceMap: false,
    // ملاحظة: لا نمرّر sourceMapMode إطلاقاً — قيمته الافتراضية تُدار
    // داخلياً بواسطة المكتبة، وتمرير undefined يُفشل الـ validation.
};

// ─── المسارات ──────────────────────────────────────────────────────
const PROJECT_ROOT = path.resolve(__dirname, '..');
const SERVER_DIR = path.join(PROJECT_ROOT, 'server');

// مجلدات/ملفات لا تُحمّص أبداً (أسباب تقنية أو أمنية)
const EXCLUDE_DIRS = new Set([
    'original-backup',
    'node_modules',
    'data',                 // بيانات تشغيل (chat_history, sessions, ...)
    'outputs',              // مخرجات المستخدم
    'agent-memories',
    'checkpoints',
    'consciousness',
    'knowledge',
    'learning',
    'memories',
    'semantic-memory',
    'sessions',
    'shared-mind',
    'uploads',
    'browser-recordings',
    'plugins',              // plugins تجريبية قد تحتاج نص واضح
    'tests',
]);

// امتدادات لا تُحمّص (ليست JavaScript أصلاً)
const EXCLUDE_EXTENSIONS = new Set([
    '.json', '.md', '.txt', '.env', '.log', '.bak',
    '.exe', '.blob', '.png', '.jpg', '.jpeg', '.svg', '.ico',
    '.html', '.css', '.woff', '.woff2', '.ttf', '.crt', '.pem',
]);

// ─── عدّادات للتقرير ───────────────────────────────────────────────
const stats = {
    obfuscated: 0,
    skipped: 0,
    errors: 0,
    totalBytesBefore: 0,
    totalBytesAfter: 0,
    skippedFiles: [],
    errorFiles: [],
};

// ─── الأمان: نسخ احتياطي قبل التحميص (إذا لم يوجد) ──────────────────
function ensureBackup() {
    const backupDir = path.join(SERVER_DIR, 'original-backup');
    // النسخة الرئيسية موجودة بالفعل (server.original-backup في جذر المشروع)
    // لكن نضيف علامة داخل server/ كمان للوضوح.
    if (!fs.existsSync(backupDir + '.README.md') && !fs.existsSync(path.join(SERVER_DIR, '.OBFUSCATED'))) {
        // فقط نضع علامة تحذير
    }
}

// ─── فحص: هل الملف مناسب للتحميص؟ ───────────────────────────────────
function shouldObfuscate(filePath, relPath) {
    const ext = path.extname(filePath).toLowerCase();

    // ليس JavaScript → تخطّي
    if (!EXCLUDE_EXTENSIONS.has(ext) && ext !== '.js' && ext !== '.mjs' && ext !== '.cjs') {
        return { ok: false, reason: 'non-JS extension' };
    }
    if (EXCLUDE_EXTENSIONS.has(ext)) {
        return { ok: false, reason: 'excluded extension' };
    }

    // ملفات محددة لا تُحمّص (loaders, entry wrappers)
    const baseName = path.basename(filePath);
    if (baseName === 'obfuscate-server.cjs') {
        return { ok: false, reason: 'self (obfuscator script)' };
    }

    return { ok: true };
}

// ─── التحميص الفعلي لملف واحد ───────────────────────────────────────
function obfuscateFile(filePath, relPath) {
    let originalCode;
    try {
        originalCode = fs.readFileSync(filePath, 'utf8');
    } catch (e) {
        stats.errors++;
        stats.errorFiles.push({ file: relPath, error: `read failed: ${e.message}` });
        return;
    }

    // ملفات فارغة أو شبه فارغة → تخطّي
    if (originalCode.trim().length < 10) {
        stats.skipped++;
        stats.skippedFiles.push({ file: relPath, reason: 'too small' });
        return;
    }

    stats.totalBytesBefore += originalCode.length;

    try {
        const result = JavaScriptObfuscator.obfuscate(originalCode, {
            ...OBFUSCATOR_OPTIONS,
            inputFileName: path.basename(filePath),
        });

        const obfuscatedCode = result.getObfuscatedCode();

        // كتابة الملف المحمّص مكان الأصلي (النسخة الأصلية محفوظة في backup)
        fs.writeFileSync(filePath, obfuscatedCode, 'utf8');

        stats.totalBytesAfter += obfuscatedCode.length;
        stats.obfuscated++;
    } catch (e) {
        stats.errors++;
        stats.errorFiles.push({ file: relPath, error: e.message });
        // لا نترك الملف في حالة نصف مكتوبة — الأصلي لا يزال سليماً (لم نكتب بعد)
    }
}

// ─── المسح المتكرر للسيرفر ──────────────────────────────────────────
function walkDir(dir, relBase = '') {
    let entries;
    try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (e) {
        console.error(`⚠️ تعذّر قراءة المجلد: ${dir} (${e.message})`);
        return;
    }

    for (const entry of entries) {
        const full = path.join(dir, entry.name);
        const rel = relBase ? path.join(relBase, entry.name) : entry.name;

        if (entry.isDirectory()) {
            if (EXCLUDE_DIRS.has(entry.name)) {
                stats.skipped++;
                continue;
            }
            walkDir(full, rel);
        } else if (entry.isFile()) {
            const check = shouldObfuscate(full, rel);
            if (!check.ok) {
                stats.skipped++;
                continue;
            }
            obfuscateFile(full, rel);
        }
    }
}

// ─── علامة مرئية للتحقق ─────────────────────────────────────────────
function writeMarker() {
    const markerPath = path.join(SERVER_DIR, '.OBFUSCATED');
    const content = [
        '⚠️  هذا المجلد محمّص (obfuscated) بكود مشفّر.',
        `التاريخ: ${new Date().toISOString()}`,
        `النسخة الأصلية: server.original-backup/ (في جذر المشروع)`,
        `الوضع: BALANCED (متوازن — بدون تباطؤ)`,
        '',
        'لا تُحرّر الملفات هنا يدوياً. لتعديل الكود:',
        '  1. عدّل في server.original-backup/',
        '  2. شغّل: node scripts/obfuscate-server.cjs',
        ''
    ].join('\n');
    fs.writeFileSync(markerPath, content, 'utf8');
}

// ─── التقرير النهائي ────────────────────────────────────────────────
function printReport() {
    const ratio = stats.totalBytesBefore > 0
        ? ((stats.totalBytesAfter / stats.totalBytesBefore) * 100).toFixed(1)
        : '0';
    const kbBefore = (stats.totalBytesBefore / 1024).toFixed(1);
    const kbAfter = (stats.totalBytesAfter / 1024).toFixed(1);

    console.log('');
    console.log('═══════════════════════════════════════════════════');
    console.log('🛡️  Server Obfuscation — Complete');
    console.log('═══════════════════════════════════════════════════');
    console.log(`   ✅ Obfuscated : ${stats.obfuscated} ملف`);
    console.log(`   ⏭️  Skipped    : ${stats.skipped} ملف (data/json/exe/logs)`);
    console.log(`   ❌ Errors     : ${stats.errors}`);
    console.log(`   📦 Size       : ${kbBefore} KB → ${kbAfter} KB (${ratio}%)`);
    console.log('═══════════════════════════════════════════════════');

    if (stats.errorFiles.length > 0) {
        console.log('\n⚠️ ملفات فشل تحميصها (ظلّت أصلية):');
        for (const e of stats.errorFiles.slice(0, 10)) {
            console.log(`   - ${e.file}: ${e.error}`);
        }
        if (stats.errorFiles.length > 10) {
            console.log(`   ... و ${stats.errorFiles.length - 10} أخرى`);
        }
    }

    console.log('\n✅ النسخة الأصلية محفوظة في: server.original-backup/');
    console.log('   للتراجع: rm -rf server && mv server.original-backup server\n');
}

// ─── التحقق قبل البدء ───────────────────────────────────────────────
function preflightCheck() {
    if (!fs.existsSync(SERVER_DIR)) {
        console.error(`❌ مجلد السيرفر غير موجود: ${SERVER_DIR}`);
        process.exit(1);
    }

    const backupDir = path.join(PROJECT_ROOT, 'server.original-backup');
    if (!fs.existsSync(backupDir)) {
        console.error('❌ النسخة الاحتياطية غير موجودة (server.original-backup/).');
        console.error('   شغّل أولاً: cp -r server server.original-backup');
        console.error('   التحميص محظور بدون نسخة احتياطية.');
        process.exit(1);
    }

    // منع التحميص المزدوج (لو المجلد محمّص بالفعل)
    const marker = path.join(SERVER_DIR, '.OBFUSCATED');
    if (fs.existsSync(marker)) {
        console.error('⚠️  هذا المجلد محمّص بالفعل (.OBFUSCATED موجود).');
        console.error('   لتجديد التحميص:');
        console.error('   1. rm -rf server');
        console.error('   2. cp -r server.original-backup server');
        console.error('   3. node scripts/obfuscate-server.cjs');
        process.exit(1);
    }
}

// ─── نقطة الدخول ────────────────────────────────────────────────────
function main() {
    console.log('🛡️  بدء تحميص السيرفر (BALANCED mode)...');
    preflightCheck();
    ensureBackup();
    walkDir(SERVER_DIR);
    writeMarker();
    printReport();
}

main();
