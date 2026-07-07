# AGENTS.md — هوية المشروع وقواعد العمل
<!-- هذا الملف يُقرأ تلقائياً من الذاكرة الدلالية في كل جلسة -->

## معلومات المشروع
- **الاسم:** Quantum AI IDE
- **النوع:** VS Code Extension + Node.js Backend
- **البيئة:** WSL/Linux (Ubuntu 24.04)
- **مدير الحزم:** npm
- **Shell:** /bin/bash

## التقنيات المستخدمة
- **Backend:** Node.js ESM, Express.js
- **Frontend:** VS Code Webview API, Vite
- **LLM:** Anthropic Claude / Google Gemini (متعدد)
- **التخزين:** JSON flat-file (chat_history.json)

## هيكل الملفات المهمة
```
server/
  routes/stream.routes.js    ← ReAct loop الرئيسي — الأهم
  agents/AgentRegistry.js    ← تعريف كل الوكلاء
  core/llm.js                ← منطق الاتصال بالـ LLM
  prompts/builder.js         ← بناء الـ system prompt
  tools/ToolManager.js       ← إدارة الأدوات
  utils/environment.js       ← كشف بيئة التنفيذ (WSL/Linux/Windows)
  utils/error-recovery.js    ← تشخيص الأخطاء وإصلاحها
  monitoring/agent-metrics.js ← قياس أداء الوكلاء
  memory/semantic-memory.js  ← الذاكرة الدلالية للمشروع
```

## قواعد العمل (إلزامية)

### ✅ دايماً
- اقرأ الملف بـ `view_file` قبل أي تعديل
- استخدم `bash` وأوامر Linux — ليس Windows
- تحقق من نتيجة كل تعديل بأمر
- احتفظ بكل الكومنتس الموجودة في الكود

### ❌ ممنوع
- استخدام أوامر Windows (dir, type, copy) في WSL
- حذف أو تعديل ملفات `.bak` بدون إذن
- تجاوز `MAX_REACT_ITERATIONS = 1000` (كانت 5 سابقاً)
- كتابة كود بدون قراءة الملف الحالي أولاً

### ⚠️ انتبه
- الـ self-check محدود بـ `MAX_SELF_CHECKS = 1` — لا تكرره
- الـ verify محدود بـ `MAX_VERIFY_ATTEMPTS = 2`
- البورت الافتراضي للسيرفر: 3000

## الوكلاء الأساسيون
| الوكيل | الدور |
|--------|-------|
| genius | Full Stack — المنفذ الرئيسي |
| nour   | المدير العام والمنسق |
| ahmed  | مدير المشروع والتخطيط |
| layla  | مصممة UI/UX |
| yasser | ضمان الجودة والاختبار |
| omar   | Backend developer |
| zainab | Frontend/React developer |

## ملاحظات مهمة من المطور
<!-- اكتب هنا أي ملاحظات تريد الوكيل يتذكرها دايماً -->
- الـ Phase 50 أضاف: environment detection, self-check limit, semantic memory, metrics
- كل التعديلات الجديدة تحتاج تحافظ على الكومنتس الموجودة

## Build Command
- **الأمر الوحيد لبناء الـ .exe:**
  ```
  wsl -d Ubuntu-24.04 -e bash -c "/home/moustafa/Quantum-IDE/build-and-deploy-quantum.sh"
  ```
  يُشغّل من PowerShell. يبني installer في `C:\Users\moust\Quantum-Release\setup\QuantumSetup.exe`.
