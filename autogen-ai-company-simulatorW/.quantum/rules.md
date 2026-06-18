# 📜 Quantum AI — قواعد المشروع
# هذا الملف يخبر الوكلاء بقواعد المشروع المخصصة
# مثل .cursor/rules أو .windsurfrules

## 🌍 اللغة
- التعليقات بالعربية
- أسماء المتغيرات والدوال بالإنجليزية
- واجهة المستخدم تدعم RTL

## 🏗️ البنية
- Server: Node.js (ESM) في مجلد `server/`
- Extension: VS Code Extension في `extensions/quantum-ai-chat/`
- Frontend: Vite + React في `extensions/quantum-ai-chat/webview-ui/`

## 📏 معايير الكود
- استخدم `const` بدل `let` حيث أمكن
- لا تستخدم `var` أبداً
- كل دالة يجب أن يكون لها تعليق يشرح وظيفتها
- تجنب `any` في TypeScript
- لا تستخدم `eval()` أبداً
- لا تكتب passwords/keys في الكود

## 🔧 أدوات ممنوعة
- لا تستخدم `rm -rf /` أو أي أمر حذف خطير
- لا تعدل ملفات `.env` مباشرة
- لا تنشئ process بدون timeout

## 📚 ملاحظات المشروع
- الموديل الأساسي: kimi-k2.5:cloud
- السيرفر يعمل على port 5000
- الكودبيس كبير — استخدم `<edit>` بدل إعادة كتابة ملفات كاملة
