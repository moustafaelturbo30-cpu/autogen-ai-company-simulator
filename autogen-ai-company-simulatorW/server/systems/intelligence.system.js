// server/systems/intelligence.system.js
// ═══════════════════════════════════════════════════════════════════
// 🧠 INTELLIGENCE SYSTEM (نظام الذكاء)
// ═══════════════════════════════════════════════════════════════════

import fs from 'fs';
import path from 'path';
import fse from 'fs-extra';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { log } from "../utils/logging.js";
import { MODELS } from "../config/models.config.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VERSION = "1.0.0";

const short = (str, len = 100) => {
  if (!str) return "";
  return str.length > len ? str.substring(0, len) + "..." : str;
};

// ⬇️⬇️⬇️ الكلاسات الأساسية ⬇️⬇️⬇️
class KnowledgeGraph {
  constructor() {
    // 🔥 FIX: Use AppData if available
    const rootDir = process.env.USER_DATA_PATH
      ? path.join(process.env.USER_DATA_PATH, 'server-data')
      : path.join(__dirname, "data");

    this.graphFile = path.join(rootDir, "knowledge_graph.json");
    this.graph = this.load();
    this.patterns = new Map();
    this.relationships = new Map();
    this.insights = [];
    this.evolution = [];
  }

  load() {
    try {
      fse.ensureDirSync(path.dirname(this.graphFile));
      if (fs.existsSync(this.graphFile)) {
        return JSON.parse(fs.readFileSync(this.graphFile, 'utf8'));
      }
    } catch (e) {
      console.error("[KnowledgeGraph] خطأ في التحميل:", e.message);
    }

    return {
      nodes: {},         // المعرفة
      edges: {},         // العلاقات
      patterns: {},      // الأنماط المكتشفة
      successes: [],     // النجاحات
      failures: [],      // الفشل
      predictions: {},   // التنبؤات
      wisdom: {},        // الحكمة المكتسبة
      created: Date.now(),
      version: VERSION
    };
  }

  save() {
    try {
      fs.writeFileSync(this.graphFile, JSON.stringify(this.graph, null, 2));
    } catch (e) {
      console.error("[KnowledgeGraph] خطأ في الحفظ:", e.message);
    }
  }

  // تعلّم من مشروع ناجح
  learnFromSuccess(project, dna, quality) {
    const nodeId = `project_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

    // إضافة عقدة معرفة جديدة
    this.graph.nodes[nodeId] = {
      type: 'success',
      timestamp: Date.now(),
      project: project.type || 'general',
      quality,
      dna: dna?.id,
      technologies: dna?.technologies || [],
      patterns: dna?.patterns || [],
      metrics: dna?.metrics || {},
      features: project.features || []
    };

    // استخراج الأنماط الناجحة
    const patterns = this.extractPatterns(project, dna);
    patterns.forEach(pattern => {
      const patternId = this.hashPattern(pattern);
      if (!this.graph.patterns[patternId]) {
        this.graph.patterns[patternId] = {
          pattern,
          count: 0,
          avgQuality: 0,
          projects: []
        };
      }

      const p = this.graph.patterns[patternId];
      p.count++;
      p.avgQuality = ((p.avgQuality * (p.count - 1)) + quality) / p.count;
      p.projects.push(nodeId);
    });

    // إضافة للنجاحات
    this.graph.successes.push({
      id: nodeId,
      timestamp: Date.now(),
      quality,
      type: project.type
    });

    // تحديث الحكمة
    this.updateWisdom('success', project.type, patterns);

    this.save();
    log(`[KnowledgeGraph] ✅ تعلّمت من نجاح: ${project.type} (${quality}%)`);
  }

  // تعلّم من فشل
  learnFromFailure(error, context) {
    const failureId = `failure_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

    this.graph.failures.push({
      id: failureId,
      timestamp: Date.now(),
      error: error.message || error,
      context: context || {},
      stack: error.stack || '',
      prevention: this.generatePrevention(error)
    });

    // تحديث الحكمة
    this.updateWisdom('failure', context?.type, error);

    this.save();
    log(`[KnowledgeGraph] ⚠️ تعلّمت من فشل: ${error.message || error}`);
  }

  // استخراج الأنماط
  extractPatterns(project, dna) {
    const patterns = [];

    // أنماط التقنيات
    if (dna?.technologies?.length) {
      patterns.push({
        type: 'tech_stack',
        value: dna.technologies.sort().join('+'),
        strength: dna.metrics?.quality || 0
      });
    }

    // أنماط البنية
    if (dna?.structure) {
      const fileTypes = Object.keys(dna.structure)
        .map(f => path.extname(f))
        .filter(Boolean);

      patterns.push({
        type: 'structure',
        value: fileTypes.sort().join(','),
        complexity: dna.metrics?.complexity || 0
      });
    }

    // أنماط الكود
    if (dna?.patterns?.length) {
      dna.patterns.forEach(p => {
        patterns.push({
          type: 'code_pattern',
          value: p,
          frequency: 1
        });
      });
    }

    return patterns;
  }

  // توليد hash للنمط
  hashPattern(pattern) {
    const str = `${pattern.type}:${pattern.value}`;
    return crypto.createHash('sha256').update(str).digest('hex').substring(0, 16);
  }

  // تحديث الحكمة المكتسبة
  updateWisdom(event, type, data) {
    // ضمان وجود wisdom دائمًا
    if (!this.graph.wisdom || typeof this.graph.wisdom !== "object") {
      this.graph.wisdom = {};
    }

    // fallback للنوع
    if (!type || typeof type !== "string") {
      type = "general";
    }

    // إنشاء wisdom[type] لو مش موجود
    if (!this.graph.wisdom[type]) {
      this.graph.wisdom[type] = {
        successes: 0,
        failures: 0,
        bestPractices: [],
        avoidPatterns: [],
        recommendations: []
      };
    }

    const wisdom = this.graph.wisdom[type];

    // هنا كمّل الكود القديم زي ما هو 🔽

    if (event === 'success') {
      wisdom.successes++;
      // استخراج أفضل الممارسات
      if (Array.isArray(data)) {
        data.forEach(pattern => {
          if (pattern.type === 'code_pattern' && !wisdom.bestPractices.includes(pattern.value)) {
            wisdom.bestPractices.push(pattern.value);
          }
        });
      }
    } else if (event === 'failure') {
      wisdom.failures++;
      // إضافة أنماط يجب تجنبها
      if (data?.message && !wisdom.avoidPatterns.includes(data.message)) {
        wisdom.avoidPatterns.push(data.message);
      }
    }

    // توليد توصيات
    this.generateRecommendations(wisdom);
  }

  // توليد توصيات ذكية
  generateRecommendations(wisdom) {
    wisdom.recommendations = [];

    if (wisdom.successes > wisdom.failures * 2) {
      wisdom.recommendations.push("✅ هذا النوع من المشاريع ناجح عموماً");
    }

    if (wisdom.bestPractices.length > 3) {
      wisdom.recommendations.push(`💡 استخدم: ${wisdom.bestPractices.slice(0, 3).join(', ')}`);
    }

    if (wisdom.avoidPatterns.length > 0) {
      wisdom.recommendations.push(`⚠️ تجنب: ${wisdom.avoidPatterns[0]}`);
    }
  }

  // توليد استراتيجية وقائية
  generatePrevention(error) {
    const preventions = {
      'ReferenceError': 'تأكد من تعريف جميع المتغيرات قبل استخدامها',
      'TypeError': 'تحقق من أنواع البيانات قبل العمليات',
      'SyntaxError': 'راجع صحة الكود وعلامات الترقيم',
      'NetworkError': 'أضف retry logic ومعالجة timeout',
      'ECONNREFUSED': 'تأكد من تشغيل الخدمات المطلوبة'
    };

    const errorType = error.name || 'UnknownError';
    return preventions[errorType] || 'أضف معالجة أخطاء شاملة';
  }

  // التنبؤ بالنتائج
  predict(projectType, technologies) {
    const wisdom = this.graph.wisdom[projectType];
    if (!wisdom) return { confidence: 0, prediction: 'غير معروف' };

    const successRate = wisdom.successes / (wisdom.successes + wisdom.failures + 1);

    return {
      confidence: Math.round(successRate * 100),
      prediction: successRate > 0.7 ? 'نجاح متوقع' : successRate > 0.4 ? 'نتيجة متوسطة' : 'صعوبات محتملة',
      recommendations: wisdom.recommendations || [],
      bestPractices: wisdom.bestPractices || [],
      warnings: wisdom.avoidPatterns || []
    };
  }

  // البحث عن أنماط مشابهة
  findSimilarPatterns(pattern) {
    const similar = [];
    const targetHash = this.hashPattern(pattern);

    Object.entries(this.graph.patterns).forEach(([hash, p]) => {
      if (hash !== targetHash && p.pattern.type === pattern.type) {
        const similarity = this.calculateSimilarity(p.pattern.value, pattern.value);
        if (similarity > 0.7) {
          similar.push({
            ...p,
            similarity
          });
        }
      }
    });

    return similar.sort((a, b) => b.similarity - a.similarity);
  }

  // حساب التشابه بين نمطين
  calculateSimilarity(str1, str2) {
    const set1 = new Set(str1.split(/\W+/));
    const set2 = new Set(str2.split(/\W+/));
    const intersection = new Set([...set1].filter(x => set2.has(x)));
    const union = new Set([...set1, ...set2]);
    return intersection.size / union.size;
  }

  // الحصول على رؤى insights
  getInsights() {
    const insights = [];

    // أكثر التقنيات نجاحاً
    const techSuccesses = {};
    this.graph.successes.forEach(s => {
      const node = this.graph.nodes[s.id];
      if (node?.technologies) {
        node.technologies.forEach(tech => {
          if (!techSuccesses[tech]) techSuccesses[tech] = 0;
          techSuccesses[tech]++;
        });
      }
    });

    const topTech = Object.entries(techSuccesses)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);

    if (topTech.length) {
      insights.push({
        type: 'top_technologies',
        title: 'التقنيات الأكثر نجاحاً',
        data: topTech.map(([tech, count]) => `${tech} (${count} مشروع)`)
      });
    }

    // معدل النجاح الإجمالي
    const totalSuccess = this.graph.successes.length;
    const totalFailure = this.graph.failures.length;
    const successRate = totalSuccess / (totalSuccess + totalFailure + 1);

    insights.push({
      type: 'success_rate',
      title: 'معدل النجاح الإجمالي',
      value: `${Math.round(successRate * 100)}%`,
      status: successRate > 0.8 ? 'excellent' : successRate > 0.6 ? 'good' : 'needs_improvement'
    });

    return insights;
  }
}

class ReasoningEngine {
  constructor() {
    this.reasoningHistory = [];
    this.maxDepth = 5; // أقصى عمق للتفكير
    this.confidenceThreshold = 0.85; // حد الثقة المطلوب

    // أنماط التفكير المختلفة
    this.thinkingPatterns = {
      analytical: {
        name: 'التحليلي',
        steps: ['تحديد المشكلة', 'جمع المعلومات', 'تحليل العلاقات', 'استنتاج الحل'],
        bestFor: ['debugging', 'optimization', 'architecture']
      },
      creative: {
        name: 'الإبداعي',
        steps: ['استكشاف الأفكار', 'ربط المفاهيم', 'توليد البدائل', 'اختيار الأفضل'],
        bestFor: ['design', 'ui', 'innovation']
      },
      systematic: {
        name: 'المنهجي',
        steps: ['تقسيم المهمة', 'ترتيب الأولويات', 'تنفيذ متسلسل', 'تجميع النتائج'],
        bestFor: ['building', 'coding', 'testing']
      },
      critical: {
        name: 'النقدي',
        steps: ['فحص الافتراضات', 'كشف الثغرات', 'تقييم البدائل', 'اتخاذ القرار'],
        bestFor: ['review', 'security', 'quality']
      },
      empathetic: {
        name: 'التعاطفي',
        steps: ['فهم المستخدم', 'تحديد الاحتياجات', 'تصميم التجربة', 'التحقق'],
        bestFor: ['ux', 'assistant', 'support']
      }
    };

    // قواعد الاستدلال
    this.inferenceRules = new Map();
    this.initializeInferenceRules();
  }

  /**
   * تهيئة قواعد الاستدلال
   */
  /**
 * تهيئة قواعد الاستدلال (محمي)
 */
  initializeInferenceRules() {
    // دالة مساعدة للفحص الآمن
    const safeCheck = (context, searchTerms) => {
      // تحويل context لـ string بأمان
      let str = '';
      if (typeof context === 'string') {
        str = context;
      } else if (context && typeof context === 'object') {
        try { str = JSON.stringify(context); } catch { str = ''; }
      } else {
        str = String(context || '');
      }
      str = str.toLowerCase();

      // فحص كل الكلمات
      if (Array.isArray(searchTerms)) {
        return searchTerms.some(term => str.includes(term.toLowerCase()));
      }
      return str.includes(String(searchTerms).toLowerCase());
    };

    // ═══════════════════════════════════════════════════════════════
    // 🎯 قواعد تحديد نوع المشروع (يجب فحصها أولاً)
    // ═══════════════════════════════════════════════════════════════

    // قاعدة: لعبة (Game)
    this.inferenceRules.set('project_type_game', {
      condition: (context) => safeCheck(context, ['لعبة', 'game', 'play', 'العب', 'لاعب', 'player', 'score', 'نقاط', 'مستوى', 'level']),
      inference: 'المشروع المطلوب هو لعبة - يحتاج منطق لعب وتفاعل',
      action: 'game_mode',
      projectType: 'game'
    });

    // قاعدة: موقع ويب (Website)
    this.inferenceRules.set('project_type_website', {
      condition: (context) => safeCheck(context, ['موقع', 'website', 'web', 'صفحة', 'page', 'landing', 'portfolio', 'blog', 'مدونة']),
      inference: 'المشروع المطلوب هو موقع ويب - يحتاج تصميم وتنسيق',
      action: 'website_mode',
      projectType: 'website'
    });

    // قاعدة: تطبيق ويب (Web App)
    this.inferenceRules.set('project_type_webapp', {
      condition: (context) => safeCheck(context, ['تطبيق ويب', 'web app', 'webapp', 'dashboard', 'لوحة تحكم', 'نظام', 'system', 'منصة', 'platform']),
      inference: 'المشروع المطلوب هو تطبيق ويب - يحتاج وظائف متقدمة',
      action: 'webapp_mode',
      projectType: 'webapp'
    });

    // قاعدة: برنامج (Desktop Program)
    this.inferenceRules.set('project_type_program', {
      condition: (context) => safeCheck(context, ['برنامج', 'program', 'software', 'أداة', 'tool', 'utility', 'تطبيق سطح المكتب', 'desktop']),
      inference: 'المشروع المطلوب هو برنامج - يحتاج واجهة وظيفية',
      action: 'program_mode',
      projectType: 'program'
    });

    // قاعدة: تطبيق موبايل (Mobile App)
    this.inferenceRules.set('project_type_mobile', {
      condition: (context) => safeCheck(context, ['تطبيق موبايل', 'mobile app', 'android', 'ios', 'هاتف', 'phone', 'جوال']),
      inference: 'المشروع المطلوب هو تطبيق موبايل - يحتاج تصميم responsive',
      action: 'mobile_mode',
      projectType: 'mobile'
    });

    // قاعدة: API/Backend
    this.inferenceRules.set('project_type_api', {
      condition: (context) => safeCheck(context, ['api', 'backend', 'server', 'خادم', 'قاعدة بيانات', 'database', 'rest', 'graphql']),
      inference: 'المشروع المطلوب هو API/Backend - يحتاج بنية خلفية',
      action: 'api_mode',
      projectType: 'api'
    });

    // ═══════════════════════════════════════════════════════════════
    // 🔧 قواعد عامة للبرمجة (تأتي بعد قواعد نوع المشروع)
    // ═══════════════════════════════════════════════════════════════

    this.inferenceRules.set('code_error', {
      condition: (context) => safeCheck(context, ['error', 'خطأ', 'مشكلة', 'bug']),
      inference: 'يحتاج تحليل stack trace وفهم السبب الجذري',
      action: 'debug_mode'
    });

    this.inferenceRules.set('new_feature', {
      condition: (context) => safeCheck(context, ['أضف', 'ابني', 'أنشئ', 'جديد', 'create', 'build', 'new']),
      inference: 'طلب بناء جديد، يحتاج تخطيط قبل التنفيذ',
      action: 'plan_first'
    });

    this.inferenceRules.set('modification', {
      condition: (context) => safeCheck(context, ['عدل', 'غير', 'بدل', 'حسّن', 'modify', 'change', 'update']),
      inference: 'تعديل على كود موجود، يجب الحفاظ على الباقي',
      action: 'preserve_mode'
    });

    this.inferenceRules.set('design_request', {
      condition: (context) => safeCheck(context, ['صمم', 'واجهة', 'شكل', 'لون', 'تصميم', 'design', 'ui', 'ux']),
      inference: 'طلب تصميم، يحتاج تفكير إبداعي',
      action: 'creative_mode'
    });

    this.inferenceRules.set('performance', {
      condition: (context) => safeCheck(context, ['بطيء', 'سريع', 'أداء', 'optimize', 'slow', 'fast', 'performance']),
      inference: 'مشكلة أداء، يحتاج تحليل وقياس',
      action: 'performance_mode'
    });

    this.inferenceRules.set('security', {
      condition: (context) => safeCheck(context, ['أمان', 'حماية', 'security', 'hack', 'protect', 'auth']),
      inference: 'قضية أمنية، يجب التعامل بحذر شديد',
      action: 'security_mode'
    });
  }
  /**
   * 🎯 التفكير العميق - الدالة الرئيسية
   * @param {string} task - المهمة المطلوبة
   * @param {Object} context - السياق الكامل
   * @param {string} agentRole - دور الوكيل
   * @returns {Object} نتيجة التفكير
   */
  async think(task, context, agentRole) {
    log(`\n[Reasoning] 🧠 بدء التفكير العميق...`);
    log(`[Reasoning] 📋 المهمة: ${task.substring(0, 100)}...`);

    const startTime = Date.now();

    const reasoning = {
      id: `reason_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      task,
      agentRole,
      startTime,
      steps: [],
      insights: [],
      decision: null,
      confidence: 0,
      pattern: null,
      depth: 0
    };

    try {
      // 1️⃣ اختيار نمط التفكير المناسب
      reasoning.pattern = this.selectThinkingPattern(task, agentRole);
      log(`[Reasoning] 🎨 نمط التفكير: ${reasoning.pattern.name}`);

      // 2️⃣ تطبيق قواعد الاستدلال
      const inferences = this.applyInferenceRules(task);
      reasoning.insights.push(...inferences);
      log(`[Reasoning] 💡 استنتاجات أولية: ${inferences.length}`);

      // 3️⃣ التفكير المتسلسل (Chain of Thought)
      for (const step of reasoning.pattern.steps) {
        reasoning.depth++;

        const stepResult = await this.executeThinkingStep(
          step,
          task,
          context,
          reasoning.steps,
          agentRole
        );

        reasoning.steps.push({
          name: step,
          result: stepResult,
          timestamp: Date.now()
        });

        // تحديث الثقة بعد كل خطوة
        reasoning.confidence = this.calculateConfidence(reasoning.steps);

        log(`[Reasoning] ✅ خطوة "${step}": ثقة ${Math.round(reasoning.confidence * 100)}%`);

        // لو وصلنا لثقة عالية، نتوقف
        if (reasoning.confidence >= this.confidenceThreshold) {
          log(`[Reasoning] 🎯 وصلنا لثقة كافية، توقف مبكر`);
          break;
        }
      }

      // 5️⃣ توليد القرار النهائي
      reasoning.decision = await this.synthesizeDecision(reasoning);

      // 6️⃣ المراجعة الذاتية
      const review = await this.selfReview(reasoning);
      reasoning.selfReview = review;

      // 7️⃣ حساب الإحصائيات
      reasoning.endTime = Date.now();
      reasoning.duration = reasoning.endTime - startTime;
      reasoning.success = reasoning.confidence >= 0.7;

      // حفظ في التاريخ
      this.reasoningHistory.push({
        id: reasoning.id,
        task: task.substring(0, 200),
        pattern: reasoning.pattern.name,
        confidence: reasoning.confidence,
        duration: reasoning.duration,
        success: reasoning.success,
        timestamp: Date.now()
      });

      // تنظيف التاريخ (آخر 100 فقط)
      if (this.reasoningHistory.length > 100) {
        this.reasoningHistory = this.reasoningHistory.slice(-100);
      }

      log(`\n[Reasoning] ✨ اكتمل في ${reasoning.duration}ms`);
      log(`[Reasoning] 📊 الثقة النهائية: ${Math.round(reasoning.confidence * 100)}%`);

      return reasoning;

    } catch (error) {
      console.error(`[Reasoning] ❌ خطأ:`, error.message);

      reasoning.error = error.message;
      reasoning.success = false;
      reasoning.endTime = Date.now();

      return reasoning;
    }
  }

  /**
   * اختيار نمط التفكير المناسب
   */
  selectThinkingPattern(task, agentRole) {
    const taskLower = task.toLowerCase();

    // بناءً على دور الوكيل
    const rolePatterns = {
      'nour': 'analytical',
      'khalid': 'systematic',
      'ahmed': 'systematic',
      'assistant': 'empathetic',
      'layla': 'creative',
      'genius': 'analytical',
      'zainab': 'creative',
      'omar': 'systematic',
      'yasser': 'critical',
      'huda': 'critical',
      'sami': 'creative'
    };

    // بناءً على المهمة
    if (/تصميم|شكل|جمال|لون|ui|ux/i.test(taskLower)) {
      return this.thinkingPatterns.creative;
    }
    if (/خطأ|مشكلة|debug|fix/i.test(taskLower)) {
      return this.thinkingPatterns.analytical;
    }
    if (/أمان|حماية|security/i.test(taskLower)) {
      return this.thinkingPatterns.critical;
    }
    if (/ابني|أنشئ|build/i.test(taskLower)) {
      return this.thinkingPatterns.systematic;
    }

    // الافتراضي بناءً على الدور
    const defaultPattern = rolePatterns[agentRole] || 'analytical';
    return this.thinkingPatterns[defaultPattern];
  }

  /**
   * تطبيق قواعد الاستدلال
   */
  applyInferenceRules(task) {
    const inferences = [];

    for (const [ruleName, rule] of this.inferenceRules) {
      if (rule.condition(task)) {
        inferences.push({
          rule: ruleName,
          inference: rule.inference,
          action: rule.action,
          projectType: rule.projectType || null  // ✅ إضافة نوع المشروع
        });
      }
    }

    return inferences;
  }

  /**
   * 🎯 تحديد نوع المشروع بدقة
   * @param {string} userRequest - طلب المستخدم
   * @returns {string} نوع المشروع (game, website, webapp, program, mobile, api, general)
   */
  detectProjectType(userRequest) {
    log(`\n[ProjectType] 🔍 تحليل نوع المشروع من الطلب...`);
    log(`[ProjectType] 📝 الطلب: "${userRequest.substring(0, 100)}..."`);

    // تطبيق قواعد الاستدلال
    const inferences = this.applyInferenceRules(userRequest);

    // البحث عن أول قاعدة تحدد نوع المشروع
    const projectTypeInference = inferences.find(inf => inf.projectType);

    if (projectTypeInference) {
      const detectedType = projectTypeInference.projectType;
      log(`[ProjectType] ✅ تم تحديد النوع: ${detectedType}`);
      log(`[ProjectType] 💡 السبب: ${projectTypeInference.inference}`);
      return detectedType;
    }

    // إذا لم نجد نوع محدد، نستخدم الافتراضي
    log(`[ProjectType] ⚠️ لم يتم تحديد نوع محدد، استخدام "general"`);
    return 'general';
  }

  /**
   * تنفيذ خطوة تفكير واحدة
   */
  async executeThinkingStep(stepName, task, context, previousSteps, agentRole) {
    const stepContext = {
      step: stepName,
      task,
      previousSteps: previousSteps.map(s => s.result),
      agentRole
    };

    // محاكاة التفكير العميق
    const result = {
      step: stepName,
      thoughts: [],
      conclusions: [],
      confidence: 0
    };

    switch (stepName) {
      case 'تحديد المشكلة':
      case 'فهم المستخدم':
        result.thoughts = this.analyzeRequest(task);
        result.conclusions = [`المشكلة الرئيسية: ${this.extractMainProblem(task)}`];
        result.confidence = 0.8;
        break;

      case 'جمع المعلومات':
      case 'استكشاف الأفكار':
        result.thoughts = this.gatherRelevantInfo(task, context);
        result.conclusions = [`معلومات متاحة: ${result.thoughts.length} نقطة`];
        result.confidence = 0.75;
        break;

      case 'تحليل العلاقات':
      case 'ربط المفاهيم':
        result.thoughts = this.analyzeRelationships(task, previousSteps);
        result.conclusions = [`علاقات مكتشفة: ${result.thoughts.length}`];
        result.confidence = 0.85;
        break;

      case 'استنتاج الحل':
      case 'اختيار الأفضل':
      case 'اتخاذ القرار':
        result.thoughts = this.generateSolutions(task, previousSteps);
        result.conclusions = [`حلول مقترحة: ${result.thoughts.length}`];
        result.confidence = 0.9;
        break;

      case 'تقسيم المهمة':
        const parts = this.divideTask(task);
        result.thoughts = parts;
        result.conclusions = [`مقسمة إلى ${parts.length} أجزاء`];
        result.confidence = 0.85;
        break;

      case 'ترتيب الأولويات':
        result.thoughts = this.prioritize(previousSteps);
        result.conclusions = ['تم ترتيب الأولويات'];
        result.confidence = 0.8;
        break;

      case 'تنفيذ متسلسل':
      case 'تصميم التجربة':
        result.thoughts = this.planExecution(task, previousSteps);
        result.conclusions = ['خطة التنفيذ جاهزة'];
        result.confidence = 0.85;
        break;

      case 'تجميع النتائج':
      case 'التحقق':
        result.thoughts = this.aggregateResults(previousSteps);
        result.conclusions = ['تم تجميع النتائج'];
        result.confidence = 0.9;
        break;

      case 'فحص الافتراضات':
        result.thoughts = this.checkAssumptions(task);
        result.conclusions = [`افتراضات محتملة: ${result.thoughts.length}`];
        result.confidence = 0.75;
        break;

      case 'كشف الثغرات':
        result.thoughts = this.findGaps(task, previousSteps);
        result.conclusions = [`ثغرات محتملة: ${result.thoughts.length}`];
        result.confidence = 0.8;
        break;

      case 'تقييم البدائل':
      case 'توليد البدائل':
        result.thoughts = this.evaluateAlternatives(task);
        result.conclusions = [`بدائل: ${result.thoughts.length}`];
        result.confidence = 0.85;
        break;

      case 'تحديد الاحتياجات':
        result.thoughts = this.identifyNeeds(task);
        result.conclusions = [`احتياجات: ${result.thoughts.length}`];
        result.confidence = 0.8;
        break;

      default:
        result.thoughts = [`معالجة: ${stepName}`];
        result.conclusions = ['تمت المعالجة'];
        result.confidence = 0.7;
    }

    return result;
  }

  /**
   * تحليل الطلب لاستخراج الأفكار
   */
  analyzeRequest(task) {
    const thoughts = [];

    // استخراج الأفعال
    const actions = task.match(/(?:ابني|صمم|أنشئ|عدل|غير|أضف|احذف|حسّن|اصلح)/gi) || [];
    if (actions.length) {
      thoughts.push(`الأفعال المطلوبة: ${actions.join(', ')}`);
    }

    // استخراج التقنيات
    const techs = task.match(/(?:react|vue|node|html|css|javascript|typescript|api|database)/gi) || [];
    if (techs.length) {
      thoughts.push(`التقنيات المذكورة: ${techs.join(', ')}`);
    }

    // استخراج الكيانات
    const entities = task.match(/(?:موقع|تطبيق|صفحة|لوحة|نظام|منصة|متجر|مدونة)/gi) || [];
    if (entities.length) {
      thoughts.push(`الكيانات: ${entities.join(', ')}`);
    }

    // تحليل المشاعر
    if (/عاجل|سريع|فوراً|الآن/i.test(task)) {
      thoughts.push('⚡ طلب عاجل');
    }
    if (/مشكلة|خطأ|لا يعمل/i.test(task)) {
      thoughts.push('⚠️ هناك مشكلة تحتاج حل');
    }

    // طول الطلب يدل على التعقيد
    const wordCount = task.split(/\s+/).length;
    if (wordCount > 50) {
      thoughts.push(`📝 طلب مفصل (${wordCount} كلمة) - يحتاج تفكيك`);
    } else if (wordCount < 10) {
      thoughts.push(`📝 طلب مختصر - قد يحتاج استيضاح`);
    }

    return thoughts;
  }

  /**
   * استخراج المشكلة الرئيسية
   */
  extractMainProblem(task) {
    // البحث عن الفعل الرئيسي والمفعول به
    const patterns = [
      /(?:أريد|عايز|أحتاج)\s+(.+?)(?:\.|،|$)/i,
      /(?:ابني|صمم|أنشئ)\s+(.+?)(?:\.|،|$)/i,
      /(?:عدل|غير|بدل)\s+(.+?)(?:\.|،|$)/i,
      /(?:المشكلة|الخطأ)\s+(?:هي|هو)?\s*(.+?)(?:\.|،|$)/i
    ];

    for (const pattern of patterns) {
      const match = task.match(pattern);
      if (match && match[1]) {
        return match[1].trim().substring(0, 100);
      }
    }

    // لو ما لقينا، نرجع أول 50 حرف
    return task.substring(0, 50) + '...';
  }

  /**
   * جمع المعلومات ذات الصلة
   */
  gatherRelevantInfo(task, context) {
    const info = [];

    // من السياق
    if (context?.projectState?.exists) {
      info.push(`مشروع موجود: نعم (${context.projectState.versionCount} نسخ)`);
    }

    if (context?.techStack?.length) {
      info.push(`التقنيات المستخدمة: ${context.techStack.join(', ')}`);
    }

    // من الطلب نفسه
    const urls = task.match(/https?:\/\/[^\s]+/gi) || [];
    if (urls.length) {
      info.push(`روابط مذكورة: ${urls.length}`);
    }

    const numbers = task.match(/\d+/g) || [];
    if (numbers.length) {
      info.push(`أرقام مذكورة: ${numbers.join(', ')}`);
    }

    return info;
  }

  /**
   * تحليل العلاقات بين المعلومات
   */
  /**
 * تحليل العلاقات بين المعلومات (محمي)
 */
  analyzeRelationships(task, previousSteps) {
    const relationships = [];

    // جمع كل الأفكار مع الحماية
    const allThoughts = previousSteps.flatMap(s => {
      const thoughts = s.result?.thoughts || [];
      return thoughts.map(t => safeString(t).toLowerCase());
    });

    const thoughtsStr = allThoughts.join(' ');

    // البحث عن أنماط (بأمان)
    if (thoughtsStr.includes('طلب عاجل') && thoughtsStr.includes('مشكلة')) {
      relationships.push('طلب عاجل لحل مشكلة → أولوية قصوى');
    }

    if (thoughtsStr.includes('مشروع موجود')) {
      relationships.push('هناك كود موجود → يجب الحفاظ عليه');
    }

    if (thoughtsStr.includes('تقنيات')) {
      relationships.push('تقنيات محددة → التزام بها');
    }

    return relationships;
  }

  /**
   * توليد الحلول
   */
  /**
  * توليد الحلول (محمي)
  */
  generateSolutions(task, previousSteps) {
    const solutions = [];

    // جمع الأفكار مع الحماية
    const allThoughts = previousSteps.flatMap(s => {
      const thoughts = s.result?.thoughts || [];
      return thoughts.map(t => safeString(t).toLowerCase());
    });

    const thoughtsStr = allThoughts.join(' ');

    // حل عام
    solutions.push({
      approach: 'الحل الأمثل',
      description: 'تطبيق أفضل الممارسات مع مراعاة السياق',
      confidence: 0.85
    });

    // حلول بديلة (بأمان)
    if (thoughtsStr.includes('عاجل')) {
      solutions.push({
        approach: 'الحل السريع',
        description: 'حل مباشر وسريع مع إمكانية التحسين لاحقاً',
        confidence: 0.7
      });
    }

    solutions.push({
      approach: 'الحل الآمن',
      description: 'نهج محافظ يضمن عدم كسر أي شيء',
      confidence: 0.9
    });

    return solutions;
  }

  /**
   * تقسيم المهمة لأجزاء
   */
  divideTask(task) {
    const parts = [];

    // تقسيم بناءً على "و" و "،"
    const segments = task.split(/[،,]|\sو\s/).filter(s => s.trim().length > 5);

    segments.forEach((segment, index) => {
      parts.push({
        id: index + 1,
        content: segment.trim(),
        priority: index === 0 ? 'high' : 'medium'
      });
    });

    return parts;
  }

  /**
   * ترتيب الأولويات
   */
  prioritize(previousSteps) {
    const priorities = [];

    const parts = previousSteps.find(s => s.name === 'تقسيم المهمة')?.result?.thoughts || [];

    // ترتيب بسيط
    parts.forEach((part, index) => {
      priorities.push({
        ...part,
        order: index + 1,
        reason: index === 0 ? 'الأهم أولاً' : 'ترتيب طبيعي'
      });
    });

    return priorities;
  }

  /**
   * تخطيط التنفيذ
   */
  planExecution(task, previousSteps) {
    return [
      { step: 1, action: 'تحليل المتطلبات', status: 'done' },
      { step: 2, action: 'تصميم الحل', status: 'pending' },
      { step: 3, action: 'التنفيذ', status: 'pending' },
      { step: 4, action: 'الاختبار', status: 'pending' },
      { step: 5, action: 'المراجعة', status: 'pending' }
    ];
  }

  /**
   * تجميع النتائج
   */
  aggregateResults(previousSteps) {
    return previousSteps.map(step => ({
      step: step.name,
      summary: step.result?.conclusions?.[0] || 'تم',
      confidence: step.result?.confidence || 0
    }));
  }

  /**
   * فحص الافتراضات
   */
  /**
  * فحص الافتراضات (محمي)
  */
  checkAssumptions(task) {
    const assumptions = [];
    const taskStr = safeString(task).toLowerCase();

    // افتراضات شائعة (بأمان)
    if (!taskStr.includes('لغة')) {
      assumptions.push('افتراض: اللغة العربية هي المطلوبة');
    }
    if (!taskStr.includes('responsive') && !taskStr.includes('متجاوب')) {
      assumptions.push('افتراض: يجب أن يكون متجاوباً مع كل الشاشات');
    }
    if (!taskStr.includes('أمان') && !taskStr.includes('security')) {
      assumptions.push('افتراض: الأمان الأساسي مطلوب');
    }

    return assumptions;
  }

  /**
   * البحث عن الثغرات
   */
  /**
 * البحث عن الثغرات (محمي)
 */
  findGaps(task, previousSteps) {
    const gaps = [];
    const taskStr = safeString(task).toLowerCase();

    // ثغرات محتملة (بأمان)
    if (!taskStr.includes('خطأ') && !taskStr.includes('error')) {
      gaps.push('غير محدد: كيفية التعامل مع الأخطاء');
    }
    if (!taskStr.includes('loading') && !taskStr.includes('تحميل')) {
      gaps.push('غير محدد: حالات التحميل');
    }

    return gaps;
  }

  /**
   * تقييم البدائل
   */
  evaluateAlternatives(task) {
    return [
      { option: 'النهج التقليدي', pros: ['مستقر', 'معروف'], cons: ['بطيء'] },
      { option: 'النهج الحديث', pros: ['سريع', 'مرن'], cons: ['قد يكون معقد'] },
      { option: 'النهج المختلط', pros: ['توازن'], cons: ['يحتاج خبرة'] }
    ];
  }

  /**
   * تحديد الاحتياجات
   */
  identifyNeeds(task) {
    const needs = [];

    if (/موقع|تطبيق|صفحة/i.test(task)) {
      needs.push('HTML structure');
      needs.push('CSS styling');
      needs.push('JavaScript functionality');
    }
    if (/api|بيانات|database/i.test(task)) {
      needs.push('Backend API');
      needs.push('Data storage');
    }
    if (/تسجيل|login|auth/i.test(task)) {
      needs.push('Authentication system');
    }

    return needs;
  }

  /**
   * حساب الثقة الإجمالية
   */
  calculateConfidence(steps) {
    if (steps.length === 0) return 0;

    const totalConfidence = steps.reduce((sum, step) => {
      return sum + (step.result?.confidence || 0);
    }, 0);

    return totalConfidence / steps.length;
  }

  /**
   * توليف القرار النهائي
   */
  async synthesizeDecision(reasoning) {
    const decision = {
      approach: 'optimal',
      confidence: reasoning.confidence,
      reasoning: [],
      actions: [],
      warnings: [],
      recommendations: []
    };

    // جمع الاستنتاجات
    reasoning.steps.forEach(step => {
      if (step.result?.conclusions) {
        decision.reasoning.push(...step.result.conclusions);
      }
    });

    // تحديد الإجراءات
    const insights = reasoning.insights || [];
    insights.forEach(insight => {
      decision.actions.push({
        action: insight.action,
        reason: insight.inference
      });
    });

    // التحذيرات
    const gaps = reasoning.steps.find(s => s.name === 'كشف الثغرات')?.result?.thoughts || [];
    decision.warnings = gaps;

    // التوصيات
    const assumptions = reasoning.steps.find(s => s.name === 'فحص الافتراضات')?.result?.thoughts || [];
    decision.recommendations = assumptions;

    return decision;
  }
}

class ProblemDecomposition {
  constructor() {
    this.decompositions = [];
    this.patterns = new Map();
    this.initializePatterns();
  }

  /**
   * تهيئة أنماط التفكيك
   */
  initializePatterns() {
    // نمط تفكيك تطبيق ويب
    this.patterns.set('web_app', {
      name: 'تطبيق ويب',
      triggers: ['موقع', 'تطبيق', 'website', 'app', 'web'],
      structure: [
        { layer: 'UI', components: ['layout', 'components', 'styling'] },
        { layer: 'Logic', components: ['state', 'handlers', 'validation'] },
        { layer: 'Data', components: ['api', 'storage', 'cache'] },
        { layer: 'Infrastructure', components: ['routing', 'auth', 'config'] }
      ]
    });

    // نمط تفكيك e-commerce
    this.patterns.set('ecommerce', {
      name: 'متجر إلكتروني',
      triggers: ['متجر', 'تجارة', 'shop', 'store', 'ecommerce', 'منتجات'],
      structure: [
        { layer: 'Catalog', components: ['products', 'categories', 'search'] },
        { layer: 'Cart', components: ['add_to_cart', 'update_cart', 'remove'] },
        { layer: 'Checkout', components: ['payment', 'shipping', 'confirmation'] },
        { layer: 'User', components: ['auth', 'profile', 'orders'] },
        { layer: 'Admin', components: ['dashboard', 'inventory', 'reports'] }
      ]
    });

    // نمط تفكيك dashboard
    this.patterns.set('dashboard', {
      name: 'لوحة تحكم',
      triggers: ['dashboard', 'لوحة', 'إدارة', 'admin', 'panel'],
      structure: [
        { layer: 'Overview', components: ['stats', 'charts', 'summary'] },
        { layer: 'Data', components: ['tables', 'filters', 'export'] },
        { layer: 'Actions', components: ['crud', 'bulk_actions', 'settings'] },
        { layer: 'Navigation', components: ['sidebar', 'header', 'breadcrumb'] }
      ]
    });

    // نمط تفكيك API
    this.patterns.set('api', {
      name: 'API',
      triggers: ['api', 'backend', 'server', 'endpoints'],
      structure: [
        { layer: 'Routes', components: ['get', 'post', 'put', 'delete'] },
        { layer: 'Controllers', components: ['validation', 'logic', 'response'] },
        { layer: 'Models', components: ['schema', 'relations', 'methods'] },
        { layer: 'Middleware', components: ['auth', 'logging', 'errors'] }
      ]
    });

    // نمط تفكيك عام
    this.patterns.set('general', {
      name: 'عام',
      triggers: [],
      structure: [
        { layer: 'Input', components: ['receive', 'parse', 'validate'] },
        { layer: 'Process', components: ['transform', 'compute', 'decide'] },
        { layer: 'Output', components: ['format', 'deliver', 'log'] }
      ]
    });
  }

  /**
   * 🧩 تفكيك مشكلة معقدة
   */
  async decompose(problem, context = {}) {
    log(`[Decompose] 🧩 تفكيك المشكلة...`);

    const decomposition = {
      id: `decomp_${Date.now()}`,
      originalProblem: problem.substring(0, 500),
      timestamp: Date.now(),
      pattern: null,
      layers: [],
      subTasks: [],
      dependencies: [],
      estimatedComplexity: 0,
      suggestedApproach: null
    };

    // 1. اكتشاف النمط المناسب
    decomposition.pattern = this.detectPattern(problem);
    log(`[Decompose] 📋 النمط: ${decomposition.pattern.name}`);

    // 2. تطبيق هيكل النمط
    decomposition.layers = this.applyPatternStructure(problem, decomposition.pattern);

    // 3. توليد المهام الفرعية
    decomposition.subTasks = this.generateSubTasks(decomposition.layers, problem);
    log(`[Decompose] 📦 المهام الفرعية: ${decomposition.subTasks.length}`);

    // 4. تحديد التبعيات
    decomposition.dependencies = this.identifyDependencies(decomposition.subTasks);

    // 5. حساب التعقيد
    decomposition.estimatedComplexity = this.estimateComplexity(decomposition);

    // 6. اقتراح النهج
    decomposition.suggestedApproach = this.suggestApproach(decomposition);

    // 7. ترتيب المهام حسب التبعيات
    decomposition.orderedTasks = this.orderByDependencies(decomposition.subTasks, decomposition.dependencies);

    // حفظ
    this.decompositions.push(decomposition);
    if (this.decompositions.length > 50) {
      this.decompositions = this.decompositions.slice(-50);
    }

    log(`[Decompose] ✅ اكتمل: ${decomposition.subTasks.length} مهمة، تعقيد ${decomposition.estimatedComplexity}/10`);

    return decomposition;
  }

  /**
   * اكتشاف النمط المناسب
   */
  detectPattern(problem) {
    const lowerProblem = problem.toLowerCase();

    for (const [key, pattern] of this.patterns) {
      if (key === 'general') continue;

      const hasMatch = pattern.triggers.some(trigger =>
        lowerProblem.includes(trigger.toLowerCase())
      );

      if (hasMatch) {
        return pattern;
      }
    }

    return this.patterns.get('general');
  }

  /**
   * تطبيق هيكل النمط
   */
  applyPatternStructure(problem, pattern) {
    return pattern.structure.map((layer, index) => ({
      id: index + 1,
      name: layer.layer,
      components: layer.components.map(comp => ({
        name: comp,
        relevance: this.calculateRelevance(comp, problem),
        required: true
      })),
      priority: index === 0 ? 'high' : index === 1 ? 'high' : 'medium'
    }));
  }

  /**
   * حساب مدى الصلة
   */
  calculateRelevance(component, problem) {
    const lowerProblem = problem.toLowerCase();
    const lowerComp = component.toLowerCase();

    // مطابقة مباشرة
    if (lowerProblem.includes(lowerComp)) {
      return 1.0;
    }

    // مطابقة جزئية
    const compWords = lowerComp.split('_');
    const matchedWords = compWords.filter(word => lowerProblem.includes(word));

    if (matchedWords.length > 0) {
      return 0.5 + (matchedWords.length / compWords.length) * 0.5;
    }

    // افتراضي
    return 0.3;
  }

  /**
   * توليد المهام الفرعية
   */
  generateSubTasks(layers, problem) {
    const subTasks = [];
    let taskId = 1;

    layers.forEach(layer => {
      layer.components.forEach(comp => {
        if (comp.relevance >= 0.3) {
          subTasks.push({
            id: taskId++,
            name: `${layer.name}:${comp.name}`,
            layer: layer.name,
            component: comp.name,
            description: this.generateTaskDescription(layer.name, comp.name, problem),
            priority: layer.priority,
            relevance: comp.relevance,
            estimatedEffort: this.estimateEffort(comp.name),
            status: 'pending',
            assignedTo: this.suggestAgent(layer.name, comp.name)
          });
        }
      });
    });

    // ترتيب حسب الأهمية
    return subTasks.sort((a, b) => {
      const priorityOrder = { high: 0, medium: 1, low: 2 };
      return (priorityOrder[a.priority] - priorityOrder[b.priority]) || (b.relevance - a.relevance);
    });
  }

  /**
   * توليد وصف المهمة
   */
  generateTaskDescription(layer, component, problem) {
    const descriptions = {
      // UI Layer
      'layout': 'تصميم الهيكل العام والتخطيط الأساسي للصفحة',
      'components': 'بناء المكونات القابلة لإعادة الاستخدام',
      'styling': 'تنسيق CSS والألوان والخطوط',

      // Logic Layer
      'state': 'إدارة حالة التطبيق والبيانات المحلية',
      'handlers': 'معالجة الأحداث والتفاعلات',
      'validation': 'التحقق من صحة المدخلات',

      // Data Layer
      'api': 'الاتصال بالخادم وجلب البيانات',
      'storage': 'تخزين البيانات محلياً',
      'cache': 'التخزين المؤقت للأداء',

      // Catalog Layer
      'products': 'عرض المنتجات بشكل جذاب',
      'categories': 'تصنيف وتنظيم المنتجات',
      'search': 'البحث والتصفية',

      // Cart Layer
      'add_to_cart': 'إضافة منتجات للسلة',
      'update_cart': 'تعديل الكميات',
      'remove': 'حذف من السلة',

      // Checkout Layer
      'payment': 'معالجة الدفع',
      'shipping': 'خيارات الشحن',
      'confirmation': 'تأكيد الطلب',

      // Dashboard Layer
      'stats': 'الإحصائيات والأرقام',
      'charts': 'الرسوم البيانية',
      'tables': 'جداول البيانات',
      'filters': 'التصفية والبحث'
    };

    return descriptions[component] || `تنفيذ ${component} في طبقة ${layer}`;
  }

  /**
   * تقدير الجهد المطلوب
   */
  estimateEffort(component) {
    const effortMap = {
      // سهل
      'layout': 2, 'styling': 2, 'filters': 2, 'breadcrumb': 1,
      // متوسط
      'components': 4, 'handlers': 4, 'tables': 4, 'charts': 5,
      // صعب
      'api': 6, 'auth': 7, 'payment': 8, 'state': 6,
      // معقد
      'search': 7, 'crud': 8, 'reports': 8
    };

    return effortMap[component] || 5;
  }

  /**
   * اقتراح الوكيل المناسب
   */
  suggestAgent(layer, component) {
    const agentMap = {
      // UI
      'UI': 'zainab',
      'Catalog': 'zainab',
      'Navigation': 'zainab',

      // Logic
      'Logic': 'genius',
      'Cart': 'genius',
      'Checkout': 'genius',

      // Data
      'Data': 'omar',
      'Infrastructure': 'omar',
      'Routes': 'omar',
      'Controllers': 'omar',
      'Models': 'omar',

      // Admin
      'Admin': 'genius',
      'Overview': 'genius',

      // General
      'Input': 'genius',
      'Process': 'genius',
      'Output': 'genius'
    };

    // تخصيص حسب المكون
    if (component === 'styling' || component === 'charts') return 'layla';
    if (component === 'auth' || component === 'payment') return 'omar';
    if (component === 'validation') return 'yasser';

    return agentMap[layer] || 'genius';
  }

  /**
   * تحديد التبعيات
   */
  identifyDependencies(subTasks) {
    const dependencies = [];

    // قواعد التبعية
    const dependencyRules = [
      { dependent: 'components', requires: ['layout'] },
      { dependent: 'styling', requires: ['layout', 'components'] },
      { dependent: 'handlers', requires: ['state'] },
      { dependent: 'api', requires: ['state'] },
      { dependent: 'search', requires: ['products'] },
      { dependent: 'add_to_cart', requires: ['products'] },
      { dependent: 'checkout', requires: ['cart'] },
      { dependent: 'payment', requires: ['checkout'] },
      { dependent: 'charts', requires: ['api'] },
      { dependent: 'tables', requires: ['api'] }
    ];

    subTasks.forEach(task => {
      const rule = dependencyRules.find(r => r.dependent === task.component);
      if (rule) {
        rule.requires.forEach(req => {
          const requiredTask = subTasks.find(t => t.component === req);
          if (requiredTask) {
            dependencies.push({
              task: task.id,
              dependsOn: requiredTask.id,
              type: 'hard'
            });
          }
        });
      }
    });

    return dependencies;
  }

  /**
   * تقدير التعقيد الإجمالي
   */
  estimateComplexity(decomposition) {
    const factors = {
      taskCount: decomposition.subTasks.length / 10,
      dependencyCount: decomposition.dependencies.length / 5,
      layerCount: decomposition.layers.length / 4,
      highPriorityCount: decomposition.subTasks.filter(t => t.priority === 'high').length / 5
    };

    const complexity = Math.min(10,
      factors.taskCount * 2 +
      factors.dependencyCount * 1.5 +
      factors.layerCount * 1 +
      factors.highPriorityCount * 1.5
    );

    return Math.round(complexity * 10) / 10;
  }

  /**
   * اقتراح النهج المناسب
   */
  suggestApproach(decomposition) {
    const complexity = decomposition.estimatedComplexity;
    const taskCount = decomposition.subTasks.length;

    if (complexity <= 3 && taskCount <= 5) {
      return {
        type: 'sequential',
        description: 'تنفيذ تسلسلي بسيط - مهمة تلو الأخرى',
        reasoning: 'المشروع بسيط ولا يحتاج تعقيد'
      };
    }

    if (complexity <= 6) {
      return {
        type: 'iterative',
        description: 'تنفيذ تكراري - بناء MVP ثم التحسين',
        reasoning: 'المشروع متوسط التعقيد، يفضل البدء بالأساسيات'
      };
    }

    return {
      type: 'parallel',
      description: 'تنفيذ متوازي - فرق متعددة تعمل معاً',
      reasoning: 'المشروع معقد ويحتاج تقسيم العمل'
    };
  }

  /**
   * ترتيب المهام حسب التبعيات
   */
  orderByDependencies(tasks, dependencies) {
    const ordered = [];
    const remaining = [...tasks];
    const completed = new Set();

    while (remaining.length > 0) {
      // إيجاد المهام التي ليس لها تبعيات غير مكتملة
      const available = remaining.filter(task => {
        const taskDeps = dependencies.filter(d => d.task === task.id);
        return taskDeps.every(dep => completed.has(dep.dependsOn));
      });

      if (available.length === 0) {
        // حلقة تبعية - نضيف الباقي
        ordered.push(...remaining);
        break;
      }

      // نضيف المتاحة بترتيب الأولوية
      available.sort((a, b) => {
        const priorityOrder = { high: 0, medium: 1, low: 2 };
        return priorityOrder[a.priority] - priorityOrder[b.priority];
      });

      const next = available[0];
      ordered.push(next);
      completed.add(next.id);
      remaining.splice(remaining.indexOf(next), 1);
    }

    return ordered;
  }

  /**
   * دمج نتائج المهام الفرعية
   */
  async mergeResults(decomposition, results) {
    const merged = {
      decompositionId: decomposition.id,
      completedTasks: results.filter(r => r.success).length,
      totalTasks: decomposition.subTasks.length,
      overallSuccess: results.every(r => r.success),
      layers: {},
      finalOutput: null
    };

    // تجميع حسب الطبقة
    decomposition.layers.forEach(layer => {
      merged.layers[layer.name] = {
        components: [],
        status: 'pending'
      };
    });

    results.forEach(result => {
      const task = decomposition.subTasks.find(t => t.id === result.taskId);
      if (task && merged.layers[task.layer]) {
        merged.layers[task.layer].components.push({
          name: task.component,
          result: result.output,
          success: result.success
        });
      }
    });

    // تحديد حالة كل طبقة
    Object.keys(merged.layers).forEach(layerName => {
      const layer = merged.layers[layerName];
      const allSuccess = layer.components.every(c => c.success);
      const anySuccess = layer.components.some(c => c.success);

      layer.status = allSuccess ? 'complete' : anySuccess ? 'partial' : 'failed';
    });

    return merged;
  }
}

class DeepCognitionManager {
  constructor() {
    this.reasoning = new ReasoningEngine();
    this.reflection = new SelfReflection();
    this.decomposition = new ProblemDecomposition();

    this.activeSessions = new Map();
    this.cognitiveLoad = 0;
    this.maxCognitiveLoad = 10;
  }

  /**
   * 🧠 تفعيل التفكير العميق لمهمة
   */
  async engageDeepThinking(task, context, agentKey) {
    log(`\n${'═'.repeat(70)}`);
    log(`🧠 DEEP COGNITION ENGAGED`);
    log(`${'═'.repeat(70)}`);
    log(`Agent: ${agentKey}`);
    log(`Task: ${task.substring(0, 100)}...`);
    log(`${'═'.repeat(70)}\n`);

    const sessionId = `cognition_${Date.now()}`;

    try {
      // التحقق من الحمل المعرفي
      if (this.cognitiveLoad >= this.maxCognitiveLoad) {
        log('[Cognition] ⚠️ الحمل المعرفي مرتفع، انتظار...');
        await this.waitForCapacity();
      }

      this.cognitiveLoad++;
      this.activeSessions.set(sessionId, {
        agentKey,
        startTime: Date.now(),
        status: 'thinking'
      });

      // 1️⃣ تفكيك المشكلة
      log('[Cognition] 🧩 تفكيك المشكلة...');
      const decompositionResult = await this.decomposition.decompose(task, context);

      // 2️⃣ التفكير العميق
      log('[Cognition] 💭 التفكير العميق...');
      const reasoningResult = await this.reasoning.think(task, context, agentKey);

      // 3️⃣ توليد الخطة النهائية
      const plan = this.synthesizePlan(decompositionResult, reasoningResult);

      // تحديث الجلسة
      this.activeSessions.get(sessionId).status = 'complete';

      log(`\n[Cognition] ✅ اكتمل التفكير العميق`);
      log(`[Cognition] 📊 الثقة: ${Math.round(reasoningResult.confidence * 100)}%`);
      log(`[Cognition] 📦 المهام: ${decompositionResult.subTasks.length}`);

      return {
        sessionId,
        success: true,
        reasoning: reasoningResult,
        decomposition: decompositionResult,
        plan,
        confidence: reasoningResult.confidence,
        cognitiveDepth: reasoningResult.depth
      };

    } catch (error) {
      console.error('[Cognition] ❌ خطأ:', error.message);

      if (this.activeSessions.has(sessionId)) {
        this.activeSessions.get(sessionId).status = 'error';
      }

      return {
        sessionId,
        success: false,
        error: error.message
      };

    } finally {
      this.cognitiveLoad--;

      // تنظيف الجلسات القديمة
      setTimeout(() => {
        this.activeSessions.delete(sessionId);
      }, 60000);
    }
  }

  /**
   * توليف الخطة النهائية
   */
  synthesizePlan(decomposition, reasoning) {
    const plan = {
      approach: reasoning.decision?.approach || 'systematic',
      confidence: reasoning.confidence,
      phases: [],
      warnings: reasoning.decision?.warnings || [],
      recommendations: reasoning.decision?.recommendations || []
    };

    // تحويل المهام المرتبة إلى مراحل
    const orderedTasks = decomposition.orderedTasks || decomposition.subTasks;

    // تقسيم لمراحل (كل 3-5 مهام = مرحلة)
    const phaseSize = 4;
    for (let i = 0; i < orderedTasks.length; i += phaseSize) {
      const phaseTasks = orderedTasks.slice(i, i + phaseSize);

      plan.phases.push({
        id: Math.floor(i / phaseSize) + 1,
        name: `المرحلة ${Math.floor(i / phaseSize) + 1}`,
        tasks: phaseTasks,
        priority: phaseTasks[0]?.priority || 'medium',
        estimatedEffort: phaseTasks.reduce((sum, t) => sum + (t.estimatedEffort || 5), 0)
      });
    }

    return plan;
  }

  /**
   * انتظار السعة
   */
  async waitForCapacity() {
    return new Promise(resolve => {
      const check = setInterval(() => {
        if (this.cognitiveLoad < this.maxCognitiveLoad) {
          clearInterval(check);
          resolve();
        }
      }, 100);
    });
  }

  /**
   * المراجعة الذاتية بعد الانتهاء
   */
  async performReflection(work, expected, actual, agentName) {
    return await this.reflection.reflect(work, expected, actual, agentName);
  }

  /**
   * الحصول على إحصائيات
   */
  getStats() {
    return {
      reasoning: this.reasoning.getStats(),
      reflection: {
        totalReflections: this.reflection.reflections.length,
        topLessons: this.reflection.getTopLessons(5)
      },
      decomposition: {
        totalDecompositions: this.decomposition.decompositions.length,
        averageComplexity: this.decomposition.decompositions.length > 0
          ? this.decomposition.decompositions.reduce((sum, d) => sum + d.estimatedComplexity, 0) / this.decomposition.decompositions.length
          : 0
      },
      currentLoad: this.cognitiveLoad,
      maxLoad: this.maxCognitiveLoad,
      activeSessions: this.activeSessions.size
    };
  }

  /**
   * الحصول على ملف وكيل
   */
  getAgentCognitiveProfile(agentName) {
    return {
      ...this.reflection.getAgentProfile(agentName),
      reasoningStats: this.reasoning.getStats()
    };
  }
}

class ExperienceBank {
  constructor() {
    // 🔥 FIX: Use AppData if available
    const rootDir = process.env.USER_DATA_PATH
      ? path.join(process.env.USER_DATA_PATH, 'server-data')
      : path.join(__dirname, "data");

    this.bankFile = path.join(rootDir, "learning", "experience_bank.json");
    this.data = {
      agents: {},     // تجارب لكل وكيل
      projects: {},   // تجارب حسب نوع المشروع
      skills: {},     // أنماط النجاح/الفشل
      stats: {
        totalExperiences: 0,
        totalSuccesses: 0,
        totalFailures: 0,
        lastUpdated: null
      },
      version: VERSION
    };

    this.maxExperiencesPerAgent = 200;
    this.maxExperiencesPerProject = 200;

    this.load();
  }

  load() {
    try {
      fse.ensureDirSync(path.dirname(this.bankFile));
      if (fs.existsSync(this.bankFile)) {
        const raw = fs.readFileSync(this.bankFile, "utf8");
        if (raw.trim()) {
          this.data = JSON.parse(raw);
        }
      }
    } catch (e) {
      console.error("[ExperienceBank] ❌ Error loading:", e.message);
    }
  }

  save() {
    try {
      this.data.stats.lastUpdated = Date.now();
      fse.ensureDirSync(path.dirname(this.bankFile));
      fs.writeFileSync(this.bankFile, JSON.stringify(this.data, null, 2));
    } catch (e) {
      console.error("[ExperienceBank] ❌ Error saving:", e.message);
    }
  }

  /**
   * ✍️ تسجيل تجربة جديدة
   */
  recordExperience({
    agentKey,
    projectType = "general",
    taskDescription,
    inputSummary,
    outputSummary,
    success,
    quality = null,
    duration = null,
    metadata = {}
  }) {
    if (!agentKey) return;

    const timestamp = Date.now();
    const exp = {
      id: `exp_${timestamp}_${Math.random().toString(36).substr(2, 6)}`,
      agentKey,
      projectType,
      task: short(taskDescription || inputSummary || "", 200),
      input: short(inputSummary || "", 400),
      output: short(outputSummary || "", 400),
      success,
      quality,
      duration,
      metadata,
      timestamp
    };

    // تخزين حسب الوكيل
    if (!this.data.agents[agentKey]) {
      this.data.agents[agentKey] = [];
    }
    this.data.agents[agentKey].push(exp);
    if (this.data.agents[agentKey].length > this.maxExperiencesPerAgent) {
      this.data.agents[agentKey] = this.data.agents[agentKey].slice(-this.maxExperiencesPerAgent);
    }

    // تخزين حسب نوع المشروع
    if (!this.data.projects[projectType]) {
      this.data.projects[projectType] = [];
    }
    this.data.projects[projectType].push(exp.id);
    if (this.data.projects[projectType].length > this.maxExperiencesPerProject) {
      this.data.projects[projectType] = this.data.projects[projectType].slice(-this.maxExperiencesPerProject);
    }

    // تحديث الإحصائيات
    this.data.stats.totalExperiences++;
    if (success) this.data.stats.totalSuccesses++;
    else this.data.stats.totalFailures++;

    // تحديث أنماط المهارات
    this.updateSkillPatterns(exp);

    return exp.id;
  }

  /**
   * 📊 تحديث أنماط المهارات بناءً على تجربة
   */
  updateSkillPatterns(exp) {
    const key = `${exp.agentKey}::${exp.projectType}`;
    if (!this.data.skills[key]) {
      this.data.skills[key] = {
        agentKey: exp.agentKey,
        projectType: exp.projectType,
        successes: 0,
        failures: 0,
        avgQuality: null,
        avgDuration: null,
        lastUpdated: Date.now()
      };
    }

    const pattern = this.data.skills[key];
    if (exp.success) pattern.successes++;
    else pattern.failures++;

    if (typeof exp.quality === "number") {
      if (pattern.avgQuality == null) pattern.avgQuality = exp.quality;
      else pattern.avgQuality = (pattern.avgQuality * 0.8) + (exp.quality * 0.2);
    }

    if (typeof exp.duration === "number") {
      if (pattern.avgDuration == null) pattern.avgDuration = exp.duration;
      else pattern.avgDuration = (pattern.avgDuration * 0.7) + (exp.duration * 0.3);
    }

    pattern.lastUpdated = Date.now();
  }

  /**
   * 🔎 الحصول على أفضل تجارب وكيل في نوع مشروع معين
   */
  getBestExperiences(agentKey, projectType = "general", limit = 5) {
    const exps = (this.data.agents[agentKey] || [])
      .filter(e => e.projectType === projectType && e.success && typeof e.quality === "number")
      .sort((a, b) => (b.quality || 0) - (a.quality || 0));

    return exps.slice(0, limit);
  }

  /**
   * 📌 الحصول على أنماط مهارات وكيل
   */
  getAgentSkillPatterns(agentKey) {
    const patterns = Object.values(this.data.skills).filter(p => p.agentKey === agentKey);
    return patterns.sort((a, b) => (b.successes + b.failures) - (a.successes + a.failures));
  }

  /**
   * 🧾 ملخص سريع لوكيل
   */
  summarizeAgent(agentKey) {
    const exps = this.data.agents[agentKey] || [];
    const patterns = this.getAgentSkillPatterns(agentKey);

    const total = exps.length;
    const successes = exps.filter(e => e.success).length;
    const failures = total - successes;

    return {
      agentKey,
      totalExperiences: total,
      successRate: total > 0 ? ((successes / total) * 100).toFixed(1) + "%" : "0%",
      failures,
      topPatterns: patterns.slice(0, 5)
    };
  }
}

// ⬆️⬆️⬆️ نهاية اللصق ⬆️⬆️⬆️


class MistakeLearningEngine {
  constructor() {
    // 🔥 FIX: Use AppData if available
    const rootDir = process.env.USER_DATA_PATH
      ? path.join(process.env.USER_DATA_PATH, 'server-data')
      : path.join(__dirname, "data");

    this.mistakesFile = path.join(rootDir, "learning", "mistakes.json");
    this.mistakes = [];
    this.patterns = [];
    this.load();
  }

  load() {
    try {
      fse.ensureDirSync(path.dirname(this.mistakesFile));
      if (fs.existsSync(this.mistakesFile)) {
        const data = JSON.parse(fs.readFileSync(this.mistakesFile, 'utf8'));
        this.mistakes = data.mistakes || [];
        this.patterns = data.patterns || [];
      }
    } catch (e) {
      console.error("[MistakeLearning] ❌ Error loading:", e.message);
    }
  }

  save() {
    try {
      fse.ensureDirSync(path.dirname(this.mistakesFile));
      fs.writeFileSync(this.mistakesFile, JSON.stringify({
        mistakes: this.mistakes,
        patterns: this.patterns,
        lastUpdated: Date.now()
      }, null, 2));
    } catch (e) {
      console.error("[MistakeLearning] ❌ Error saving:", e.message);
    }
  }

  /**
   * تسجيل خطأ جديد
   */
  async learnFromMistake(agentId, context, error, correction) {
    const mistake = {
      id: `err_${Date.now()}`,
      agentId,
      context: short(JSON.stringify(context), 500),
      error: error,
      correction: correction,
      timestamp: Date.now()
    };

    this.mistakes.push(mistake);

    // محاولة استخلاص نمط
    await this.analyzePattern(mistake);

    this.save();
    return mistake.id;
  }

  /**
   * تحليل نمط الخطأ
   */
  async analyzePattern(mistake) {
    // إذا تكرر الخطأ أكثر من 3 مرات
    const similarMistakes = this.mistakes.filter(m =>
      m.agentId === mistake.agentId &&
      (m.error.includes(mistake.error) || mistake.error.includes(m.error))
    );

    if (similarMistakes.length >= 3) {
      const pattern = {
        id: `pat_${Date.now()}`,
        agentId: mistake.agentId,
        errorSignature: mistake.error,
        frequency: similarMistakes.length,
        preventionStrategy: `Detected repeated error: ${short(mistake.error, 50)}. Ensure validation before execution.`
      };

      // تحديث أو إضافة النمط
      const existingIndex = this.patterns.findIndex(p => p.agentId === pattern.agentId && p.errorSignature === pattern.errorSignature);
      if (existingIndex >= 0) {
        this.patterns[existingIndex].frequency++;
      } else {
        this.patterns.push(pattern);
        log(`[MistakeLearning] ⚠️ New error pattern detected for ${mistake.agentId}`);
      }
    }
  }

  /**
   * التحقق من الأخطاء المحتملة قبل التنفيذ
   */
  checkPotentialMistakes(agentId, taskDescription) {
    const agentPatterns = this.patterns.filter(p => p.agentId === agentId);
    const warnings = [];

    agentPatterns.forEach(pattern => {
      if (pattern.frequency > 5) {
        warnings.push(`⚠️ WARNING: You have frequently made this error: "${pattern.errorSignature}". Please be careful.`);
      }
    });

    return warnings;
  }
}

export {
  KnowledgeGraph,
  ReasoningEngine,
  ProblemDecomposition,
  DeepCognitionManager,
  ExperienceBank,
  MistakeLearningEngine
};

