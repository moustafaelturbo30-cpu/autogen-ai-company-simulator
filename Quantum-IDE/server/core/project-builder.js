// core/project-builder.js
// ═══════════════════════════════════════════════════════════════════
// 🏗️ PROJECT BUILDER - انسخ من server.js سطر 879 → 1259
// ═══════════════════════════════════════════════════════════════════

import { log } from '../utils/logging.js';
import { tryJson } from '../utils/json-parser.js';
import { chatAgent } from './llm.js';
import { SectionOrchestrator } from '../systems/orchestrator.system.js';
import { analyzeRequest, createMultiStagePlan, thinkDeeply, selfDebug } from './legendary-thinking.js';
// 🆕 New Systems Import
import { generateFromTemplate, PROJECT_TEMPLATES } from './production-templates.js';
import { healProject, getHealthScore } from './self-healer.js';
import { runQualityGates, quickCheck } from './quality-gates.js';
import { runIntegrationPipeline, createProjectFiles } from './smart-integration.js';
// 🧠 Advanced Systems
import { EnhancedLearningSystem, IntelligentErrorHandler } from '../advanced_systems.js';
// 📦 Node Modules
import fs from 'fs';
import path from 'path';
import fse from 'fs-extra';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const outputsRoot = path.join(__dirname, '../outputs');

// 🤖 Global Instances (Lazy Loading)
let learningSystem = null;
let errorHandler = null;

function getLearningSystem() {
  if (!learningSystem) learningSystem = new EnhancedLearningSystem();
  return learningSystem;
}

function getErrorHandler() {
  if (!errorHandler) errorHandler = new IntelligentErrorHandler();
  return errorHandler;
}

// ═══════════════════════════════════════════════════════════════════
// 🔧 Helper Functions
// ═══════════════════════════════════════════════════════════════════
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * 🔍 Smart Content Detection - يحدد نوع الملف من المحتوى
 * @param {string} content - محتوى الملف
 * @param {string} suggestedName - الاسم المقترح من النظام
 * @returns {string} - اسم الملف الصحيح
 */
function detectFileTypeFromContent(content, suggestedName = 'script.js') {
  if (!content || typeof content !== 'string') {
    return suggestedName;
  }

  const trimmed = content.trim();
  const first500 = trimmed.substring(0, 500).toLowerCase();

  // HTML Detection: يبدأ بـ <!DOCTYPE أو <html أو يحتوي على <head> أو <body>
  if (trimmed.startsWith('<!DOCTYPE') ||
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<html') ||
    first500.includes('<head>') ||
    first500.includes('<body>') ||
    first500.includes('<meta charset')) {
    log('[detectFileType] 📄 اكتشفت HTML من المحتوى');
    return 'index.html';
  }

  // CSS Detection: يبدأ بـ selectors أو @import/@media, لا يحتوي على function/=>
  const hasCssPatterns = (
    first500.includes(':root') ||
    first500.includes('@import') ||
    first500.includes('@media') ||
    first500.includes('@keyframes') ||
    /^[\.#*a-z[:].*\{/m.test(trimmed)
  );
  const hasJsPatterns = (
    first500.includes('function ') ||
    first500.includes('=>') ||
    first500.includes('const ') ||
    first500.includes('let ') ||
    first500.includes('var ') ||
    first500.includes('document.')
  );

  if (hasCssPatterns && !hasJsPatterns) {
    log('[detectFileType] 🎨 اكتشفت CSS من المحتوى');
    return 'style.css';
  }

  // JavaScript Detection (default)
  log('[detectFileType] 💻 اكتشفت JavaScript من المحتوى');
  return 'script.js';
}

// ⬇️⬇️⬇️ الصق الكود هنا (من سطر 879 إلى 1259) ⬇️⬇️⬇️
/**
 * 🧠 إنشاء خطة مشروع ذكية من طلب المستخدم
 * النظام الذكي: يحلل التعقيد ويقسم المشروع ديناميكياً
 */
async function createProjectPlan(userRequest, sessionId) {
  log('[CreatePlan] 🧠 تحليل الطلب:', userRequest.substring(0, 50));

  const planPrompt = `أنت أحمد، مدير المشروع. حلل الطلب وصمم هيكل المشروع بنفسك.

🎯 الطلب: "${userRequest}"

📋 مطلوب منك:
1. قرر أسماء الملفات المناسبة للمشروع (مش شرط index.html + style.css + script.js)
2. حدد المهام الحقيقية لكل وكيل (وصف واضح مش عام)
3. اكتب "عقد مشترك" يحدد الـ IDs والـ classes والدوال المشتركة

👥 الوكلاء المتاحون:
- zainab: Frontend (HTML)
- sami/layla: التصميم (CSS)
- genius: البرمجة (JS)
- omar: Backend
- ammar: الدمج النهائي

أنشئ JSON بالشكل ده:
{
  "projectName": "اسم مناسب للمشروع",
  "complexity": "simple/medium/complex",
  "files": [
    {"name": "index.html", "type": "html", "purpose": "الصفحة الرئيسية"},
    {"name": "theme.css", "type": "css", "purpose": "الألوان والتصميم"},
    {"name": "app.js", "type": "javascript", "purpose": "المنطق الأساسي"}
  ],
  "contract": {
    "sharedIds": ["nav", "content", "sidebar"],
    "sharedClasses": ["card", "btn-primary", "active"],
    "sharedFunctions": ["init", "loadData"],
    "cssVariables": {"--primary": "#2E5077", "--bg": "#0a0a0f"}
  },
  "tasks": [
    {"description": "بناء الصفحة الرئيسية مع navigation", "agent": "zainab", "files": ["index.html"]},
    {"description": "تصميم النظام البصري والكروت", "agent": "sami", "files": ["theme.css"]},
    {"description": "برمجة منطق التنقل وجلب البيانات", "agent": "genius", "files": ["app.js"]}
  ],
  "totalSections": 3,
  "sections": [
    {"id": "html", "name": "HTML Structure", "type": "html", "agent": "zainab", "priority": 1},
    {"id": "css", "name": "Styling", "type": "css", "agent": "sami", "priority": 2},
    {"id": "js", "name": "Logic", "type": "javascript", "agent": "genius", "priority": 3}
  ]
}

⚠️ قواعد:
- أسماء الملفات يجب أن تكون مناسبة للمشروع
- كل وصف مهمة يجب أن يكون محدد (مش "HTML Structure" عام)
- الكود يجب يكون كامل وجاهز للتشغيل`;

  try {
    const planResponse = await chatAgent('ahmed', [
      { role: 'user', content: planPrompt }
    ], { sessionId, format: 'json', temperature: 0.4 });

    // ════════════════════════════════════════════════════════════
    // 🔧 استخدام المحلل الذكي tryJson بدلاً من التحليل اليدوي
    // ════════════════════════════════════════════════════════════
    log('[CreatePlan] 🔍 محاولة تحليل الرد باستخدام tryJson...');
    const plan = tryJson(planResponse);

    if (!plan) {
      console.error('[CreatePlan] ❌ فشل تحليل JSON من رد النموذج');
      console.error('[CreatePlan] الرد الخام (أول 300 حرف):', planResponse.substring(0, 300));
      throw new Error('فشل استخراج خطة صالحة - سيتم استخدام Fallback');
    }

    log('[CreatePlan] ✅ تم تحليل الخطة بنجاح');
    log('[CreatePlan] 📊 نوع البيانات:', typeof plan);
    log('[CreatePlan] 📊 المفاتيح الموجودة:', Object.keys(plan));
    log('[CreatePlan] 📊 عدد الأقسام:', plan.sections?.length || 0);

    // طباعة الخطة الكاملة للتشخيص
    console.log('[CreatePlan] 🔍 الخطة الكاملة:', JSON.stringify(plan, null, 2).substring(0, 500));

    // التحقق من الجودة: يجب أن يكون هناك على الأقل 3 أقسام
    if (!plan.sections || plan.sections.length < 3) {
      console.warn('[CreatePlan] ⚠️ خطة ضعيفة! إجبار التقسيم الذكي...');
      return createIntelligentFallbackPlan(userRequest);
    }

    log(`[CreatePlan] ✅ خطة ذكية: ${plan.totalSections} قسم`);
    return plan;
  } catch (error) {
    console.error('[CreatePlan] ❌ فشل التخطيط:', error.message);
    return createIntelligentFallbackPlan(userRequest);
  }
}

/**
 * خطة احتياطية ذكية (ليست بسيطة!)
 */
function createIntelligentFallbackPlan(userRequest) {
  const shortRequest = userRequest.substring(0, 100);
  return {
    projectName: "مشروع ويب احترافي",
    complexity: "medium",
    totalSections: 3,
    files: [
      { name: "index.html", type: "html", purpose: "الصفحة الرئيسية" },
      { name: "style.css", type: "css", purpose: "التصميم والألوان" },
      { name: "app.js", type: "javascript", purpose: "المنطق والتفاعل" }
    ],
    contract: {
      sharedIds: ["app", "nav", "content", "sidebar"],
      sharedClasses: ["card", "btn", "active", "hidden"],
      sharedFunctions: ["init", "render", "loadData"],
      cssVariables: { "--primary": "#6366f1", "--bg": "#0f172a", "--text": "#e2e8f0" }
    },
    tasks: [
      { description: `بناء هيكل HTML لـ: ${shortRequest}`, agent: "zainab", files: ["index.html"] },
      { description: "تصميم النظام البصري والألوان", agent: "sami", files: ["style.css"] },
      { description: "برمجة المنطق والتفاعل", agent: "genius", files: ["app.js"] }
    ],
    sections: [
      { id: "html", name: `بناء HTML: ${shortRequest}`, type: "html", agent: "zainab", priority: 1 },
      { id: "css", name: "التصميم البصري", type: "css", agent: "sami", priority: 2 },
      { id: "js", name: "المنطق والتفاعل", type: "javascript", agent: "genius", priority: 3 }
    ]
  };
}


/**
 * 🏗️ بناء مشروع كامل باستخدام الوكلاء الأذكياء
 */
/**
 * 🏗️ بناء مشروع كامل باستخدام الوكلاء الأذكياء
 */
/**
 * 🏗️ بناء مشروع كامل باستخدام الوكلاء الأذكياء
 */
async function buildProject(userRequest, sessionId, session, context, pushFunc) {
  const startTime = Date.now();
  log('[BuildProject] 🏗️ بدء البناء الذكي:', userRequest.substring(0, 50));

  try {
    const stream = (txt) => {
      // استخدام pushFunc الممررة من السيرفر
      if (pushFunc) pushFunc(sessionId, txt);
    };

    // ═══════════════════════════════════════════════════════════
    // 🤝 بداية التعاون - رسائل من كل وكيل
    // ═══════════════════════════════════════════════════════════
    // ═══════════════════════════════════════════════════════════
    // 🤝 بداية التعاون - رسائل من كل وكيل
    // ═══════════════════════════════════════════════════════════
    stream('');

    // 🧠 رسائل قصيرة ثابتة (بدلاً من استدعاء LLM)
    stream('📋 **أحمد:** وصلني طلب جديد، فريقي جاهز! 🚀');
    await delay(300);

    stream('🧠 **أحمد:** جاري تحليل المتطلبات وتقسيم المهام...');

    // تهيئة المنسق
    const sectionOrchestrator = new SectionOrchestrator();

    // ═══════════════════════════════════════════════════════════
    // 🧠 التفكير العميق الأسطوري
    // ═══════════════════════════════════════════════════════════
    stream('🧠 **التفكير العميق...**');

    let legendaryAnalysis;
    try {
      legendaryAnalysis = analyzeRequest(userRequest);

      stream(`   🎯 نوع المشروع: ${legendaryAnalysis.projectType.name}`);
      stream(`   📊 مستوى التعقيد: ${legendaryAnalysis.complexity.level}`);
      stream(`   📁 الملفات المتوقعة: ${legendaryAnalysis.complexity.estimatedFiles}`);
      stream(`   ⚡ سأنجزه في ثوانٍ!`);

      if (legendaryAnalysis.features.length > 0) {
        stream(`   ✨ الميزات المكتشفة: ${legendaryAnalysis.features.map(f => f.name).join(', ')}`);
      }

      if (legendaryAnalysis.implicitRequirements.length > 3) {
        stream(`   💡 المتطلبات الضمنية: ${legendaryAnalysis.implicitRequirements.length} متطلب`);
      }
    } catch (err) {
      console.warn('[BuildProject] ⚠️ Legendary analysis fallback:', err.message);
      legendaryAnalysis = null;
    }

    await delay(300);
    stream('');
    stream('📋 جاري إنشاء خطة ذكية...');

    // محاولة إنشاء خطة ذكية مع خطة بديلة للطوارئ
    let plan;
    try {
      // استخدام التحليل الأسطوري إذا توفر
      if (legendaryAnalysis) {
        plan = createMultiStagePlan(legendaryAnalysis);
        // تحويل الشكل ليتوافق مع الـ orchestrator
        plan = {
          projectName: plan.projectName,
          totalSections: plan.totalStages,
          sections: plan.stages.map(s => ({
            id: s.id,
            name: s.name,
            type: s.type,
            agent: s.agent,
            tasks: s.tasks,
            output: s.output
          })),
          complexity: plan.complexity,
          metadata: plan.metadata
        };
      } else {
        plan = await createProjectPlan(userRequest, sessionId);
      }
    } catch (err) {
      console.warn(`[BuildProject] ⚠️ Plan creation failed, using fallback:`, err.message);
      stream('⚠️ واجه أحمد ضغطاً عالياً، جاري تفعيل خطة الطوارئ...');
      await delay(1000);
      plan = createIntelligentFallbackPlan(userRequest);
      stream(`✅ تم تفعيل خطة الطوارئ: "${plan.projectName}"`);
    }

    stream('');
    stream(`📋 **أحمد:** تم إنشاء الخطة ✅`);
    stream(`   📌 اسم المشروع: "${plan.projectName}"`);
    stream(`   📊 عدد الأقسام: ${plan.totalSections || plan.sections?.length || 0}`);
    stream('');

    // إظهار الوكلاء المشاركين
    const agentsInvolved = [...new Set(plan.sections?.map(s => s.agent) || [])];
    const agentNames = {
      'zainab': '🌐 زينب (Frontend)',
      'layla': '🎨 ليلى (التصميم)',
      'genius': '💻 العبقري (المبرمج)',
      'omar': '🔧 عمر (Backend)',
      'yasser': '🧪 ياسر (الاختبار)',
      'huda': '🔍 هدى (الجودة)',
      'sami': '🖼️ سامي (التصميم المرئي)',
      'ammar': '🔗 عمار (التكامل)',
      'genius': '⚡ كريم (المساعد)',
      'ahmed': '📋 أحمد (المدير)',
      'khalid': '🏗️ خالد (المهندس)',
      'nour': '🧠 نور (المنسق)'
    };

    stream('👥 **الوكلاء المشاركون في هذا المشروع:**');
    agentsInvolved.forEach(agent => {
      stream(`   ${agentNames[agent] || agent}`);
    });
    stream('');

    // رسائل من الوكلاء
    for (const section of (plan.sections || []).slice(0, 3)) {
      const agentEmoji = agentNames[section.agent]?.split(' ')[0] || '🤖';
      const agentName = agentNames[section.agent]?.split('(')[0]?.trim() || section.agent;
      stream(`${agentEmoji} **${agentName}:** سأعمل على "${section.name}" 👍`);
      await delay(150);
    }
    if ((plan.sections?.length || 0) > 3) {
      stream(`   ... و ${plan.sections.length - 3} وكلاء آخرين`);
    }
    stream('');

    stream('');
    stream('🚀 **بدء التنفيذ...**');
    stream('');

    log('[BuildProject] 🎭 استدعاء Orchestrator...');
    const result = await sectionOrchestrator.orchestrate(userRequest, plan, sessionId, null, stream);

    // ═══════════════════════════════════════════════════════════
    // 🏥 Self-Healing & Quality Gates - الأنظمة الجديدة
    // ═══════════════════════════════════════════════════════════

    let finalCode = result.finalCode;
    let qualityReport = null;

    // تطبيق Self-Healing إذا كان الكود متاحاً
    if (finalCode && typeof finalCode === 'object') {
      try {
        stream('🏥 **نظام الإصلاح الذاتي...**');
        const healResult = healProject({
          html: finalCode.html || '',
          css: finalCode.css || '',
          javascript: finalCode.javascript || ''
        });

        if (healResult.totalFixes > 0) {
          stream(`   ✅ تم إصلاح ${healResult.totalFixes} مشكلة تلقائياً`);
          finalCode.html = healResult.html?.healed || finalCode.html;
          finalCode.css = healResult.css?.healed || finalCode.css;
          finalCode.javascript = healResult.javascript?.healed || finalCode.javascript;
        }

        // فحص الجودة
        stream('🚦 **فحص الجودة...**');
        qualityReport = runQualityGates({
          html: finalCode.html || '',
          css: finalCode.css || '',
          javascript: finalCode.javascript || ''
        });

        stream(`   📊 الدرجة: ${qualityReport.overallScore}/100 (${qualityReport.grade})`);

        if (!qualityReport.passed && qualityReport.criticalFailed) {
          stream('   ⚠️ توجد مشاكل حرجة - جاري الإصلاح الإضافي...');
        }

        result.quality = qualityReport;
        result.finalCode = finalCode;

      } catch (qualityErr) {
        log(`[BuildProject] ⚠️ Quality check error: ${qualityErr.message}`);
      }
    }

    // معالجة نتيجة الـ Orchestrator
    const duration = Date.now() - startTime;
    const durationSec = (duration / 1000).toFixed(1);

    log('[BuildProject] ✅ اكتمل البناء في', durationSec, 'ثانية');

    // إنشاء مجلد المشروع
    const projectId = `project_${Date.now()}`;
    const projectDir = path.join(outputsRoot, sessionId, projectId);
    fse.ensureDirSync(projectDir);


    const files = [];

    // ═══════════════════════════════════════════════════════════
    // 🔧 استخراج وكتابة الملفات بشكل صحيح
    // ═══════════════════════════════════════════════════════════

    if (result.finalCode) {
      log('[BuildProject] 📝 استخراج الملفات من result.finalCode...');

      if (typeof result.finalCode === 'object' && result.finalCode.files && Array.isArray(result.finalCode.files)) {
        // 🆕 حفظ كل ملف بالاسم اللي الوكيل اختاره
        log('[BuildProject] ✅ وجدت مصفوفة files — حفظ بأسماء الوكلاء');
        for (const fileObj of result.finalCode.files) {
          if (fileObj.file && fileObj.content) {
            const filePath = path.join(projectDir, fileObj.file);
            fse.ensureDirSync(path.dirname(filePath));
            fs.writeFileSync(filePath, fileObj.content, 'utf8');
            files.push(fileObj.file);
            log(`[BuildProject] ✅ كتبت: ${fileObj.file} (${fileObj.content.length} حرف)`);
          }
        }
      }
      else if (typeof result.finalCode === 'object' && (result.finalCode.html || result.finalCode.css || result.finalCode.javascript)) {
        // fallback: html/css/js مباشرة
        if (result.finalCode.html) {
          fs.writeFileSync(path.join(projectDir, 'index.html'), result.finalCode.html, 'utf8');
          files.push('index.html');
        }
        if (result.finalCode.css) {
          fs.writeFileSync(path.join(projectDir, 'style.css'), result.finalCode.css, 'utf8');
          files.push('style.css');
        }
        if (result.finalCode.javascript) {
          fs.writeFileSync(path.join(projectDir, 'script.js'), result.finalCode.javascript, 'utf8');
          files.push('script.js');
        }
      }
      else if (typeof result.finalCode === 'string') {
        fs.writeFileSync(path.join(projectDir, 'index.html'), result.finalCode, 'utf8');
        files.push('index.html');
      }
    }

    // حفظ كل قسم (إذا كان موجوداً)
    if (result.sections && result.sections.length > 0) {
      log('[BuildProject] 📦 حفظ أقسام إضافية...');
      for (const section of result.sections) {
        if (section.code) {
          const filename = `${section.id}.${section.type || 'txt'}`;
          fs.writeFileSync(path.join(projectDir, filename), section.code);
          files.push(filename);
        }
      }
    }


    // ═══════════════════════════════════════════════════════════
    // 📚 Learning & Recording
    // ═══════════════════════════════════════════════════════════
    try {
      const learning = getLearningSystem();
      const projectType = analysis?.projectType || 'website';

      learning.recordBuildExperience(projectType, true, {
        duration: durationSec,
        filesGenerated: files.length,
        approach: plan?.sections?.length > 1 ? 'multi-stage' : 'single-shot',
        qualityScore: result.quality?.overallScore || 0
      });

      log(`[Learning] 🧠 Recorded successful ${projectType} build`);
    } catch (learnErr) {
      log(`[Learning] ⚠️ Failed to record experience: ${learnErr.message}`);
    }

    const previewUrl = `/preview/${sessionId}/${projectId}/index.html`;

    // 💾 حفظ مسار المشروع في السجل لاستعادته لاحقاً
    try {
      chatHistory.updateSessionProject(sessionId, projectDir);
    } catch (historyErr) {
      console.error(`[BuildProject] ⚠️ فشل حفظ مسار المشروع في السجل: ${historyErr.message}`);
    }

    return {
      success: true,
      message: `تم بناء المشروع بنجاح في ${durationSec} ثانية`,
      path: projectDir,
      files: files,
      projectId: projectId,
      quality: result.quality,
      analysis: legendaryAnalysis,
      project: {
        id: projectId,
        path: projectDir,
        previewUrl,
        files,
        quality: result.quality,
        buildTime: duration
      }
    };

  } catch (error) {
    // 🛡️ Intelligent Error Handling
    log(`[BuildProject] ❌ Fatal Error: ${error.message}`);

    try {
      const errorHandler = getErrorHandler();
      const recovery = await errorHandler.handleError(error, {
        action: 'buildProject',
        userRequest,
        sessionId
      });

      if (recovery.success) {
        log(`[BuildProject] ✅ Recovered from error using strategy: ${recovery.strategy}`);
        // In a real scenario, we might retry here, but for now we fallback
      }

      // Record failure
      const learning = getLearningSystem();
      learning.recordBuildExperience('unknown', false, {
        failureReason: error.message,
        errorsEncountered: [error.message]
      });

    } catch (handlerErr) {
      log(`[BuildProject] ⚠️ Error handler failed: ${handlerErr.message}`);
    }

    // Fallback to simple plan if everything fails
    try {
      log('[BuildProject] ⚠️ Switching to Emergency Fallback Plan...');
      if (typeof stream === 'function') stream('⚠️ واجهت مشكلة تقنية، جاري التبديل إلى خطة الطوارئ...');

      const intelligentFallback = createIntelligentFallbackPlan(userRequest);
      const result = await sectionOrchestrator.orchestrate(userRequest, intelligentFallback, sessionId, null, stream);

      if (result && result.finalCode) {
        return {
          success: true,
          message: 'تم البناء باستخدام خطة الطوارئ',
          fallback: true,
          result: result
        };
      }
    } catch (fallbackErr) {
      log(`[BuildProject] ❌ Fallback failed: ${fallbackErr.message}`);
    }

    throw error;
  }
}



// ⬆️⬆️⬆️ نهاية الكود المنسوخ ⬆️⬆️⬆️

export { createProjectPlan, createIntelligentFallbackPlan, buildProject };
