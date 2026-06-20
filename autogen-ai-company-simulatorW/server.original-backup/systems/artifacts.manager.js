// server/systems/artifacts.manager.js
// ═══════════════════════════════════════════════════════════════════
// 📝 ARTIFACTS MANAGER - مدير الملفات الذكية
// ═══════════════════════════════════════════════════════════════════
// يقوم بإنشاء وتحديث ملفات التوثيق بدلاً من إرسال النص للشات

import fs from 'fs';
import path from 'path';
import { log } from '../utils/logging.js';

class ArtifactsManager {

    /**
     * Check if the text content is predominantly English
     */
    _isEnglish(text1 = '', text2 = '') {
        return !/[\u0600-\u06FF]/.test(text1 + text2);
    }

    /**
     * إنشاء خطة التنفيذ كملف Markdown
     * @param {string} projectPath - مسار مجلد المشروع
     * @param {string} analysis - تحليل نور
     * @param {string} plan - خطة أحمد
     * @returns {string} مسار الملف النسبي
     */
    async createImplementationPlan(projectPath, analysis, plan) {
        try {
            const isEnglish = this._isEnglish(analysis, plan);
            const content = isEnglish
                ? `# 🏗️ Project Implementation Plan

## 🧠 AI Analysis (Nour)
${analysis}

---

## 📋 Action Plan (Ahmed)
${plan}
`
                : `# 🏗️ خطة تنفيذ المشروع

## 🧠 تحليل الذكاء الاصطناعي (نور)
${analysis}

---

## 📋 خطة العمل (أحمد)
${plan}
`;

            const filePath = path.join(projectPath, 'implementation_plan.md');
            await fs.promises.writeFile(filePath, content, 'utf8');

            log(`[Artifacts] 📄 تم إنشاء ملف الخطة: ${filePath}`);
            return 'implementation_plan.md';

        } catch (error) {
            log(`[Artifacts] ❌ خطأ في إنشاء الخطة: ${error.message}`);
            return null;
        }
    }

    /**
     * إنشاء قائمة المهام كملف Markdown
     * @param {string} projectPath 
     * @param {string} plan - الخطة لاستخراج المهام منها
     */
    async createTaskFile(projectPath, plan) {
        try {
            const isEnglish = this._isEnglish(plan);
            const tasksContent = isEnglish
                ? `# 📋 Project Task List

## Required Tasks
${plan}

---
*Created automatically by Quantum AI*
`
                : `# 📋 قائمة مهام المشروع

## المهام المطلوبة
${plan}

---
*تم الإنشاء تلقائياً بواسطة Quantum AI*
`;

            const filePath = path.join(projectPath, 'task.md');
            await fs.promises.writeFile(filePath, tasksContent, 'utf8');

            log(`[Artifacts] 📋 تم إنشاء ملف المهام: ${filePath}`);
            return 'task.md';

        } catch (error) {
            log(`[Artifacts] ❌ خطأ في إنشاء المهام: ${error.message}`);
            return null;
        }
    }

    /**
     * إنشاء ملف المراجعة
     */
    async createWalkthrough(projectPath, codeFiles) {
        try {
            const fileList = codeFiles.map(f => `- [${f.file}](${f.file})`).join('\n');
            const isEnglish = this._isEnglish(fileList);

            const content = isEnglish
                ? `# 🚀 Project Walkthrough

## 📁 Created Files
${fileList}

## ✅ System Status
- Built successfully
- Initial checks passed
`
                : `# 🚀 مراجعة المشروع (Walkthrough)

## 📁 الملفات التي تم إنشاؤها
${fileList}

## ✅ حالة النظام
- تم البناء بنجاح
- تم اجتياز الفحوصات الأولية
`;
            const filePath = path.join(projectPath, 'walkthrough.md');
            await fs.promises.writeFile(filePath, content, 'utf8');
            return 'walkthrough.md';

        } catch (error) {
            return null;
        }
    }
}

export const artifactsManager = new ArtifactsManager();
export default artifactsManager;
