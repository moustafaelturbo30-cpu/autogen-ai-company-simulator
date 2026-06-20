// server/config/agents.registry.js
// ═══════════════════════════════════════════════════════════════════
// 🤖 AGENTS REGISTRY (سجل الوكلاء)
// ═══════════════════════════════════════════════════════════════════

import { MODELS } from "./models.config.js";

// ╔═══════════════════════════════════════════════════════════════════╗
// ║  📋 تعليمات النسخ:                                                ║
// ║  من server.js انسخ من سطر 9528 إلى سطر 9779                       ║
// ║  أول سطرين: const AGENTS = Object.freeze({                       ║
// ║  آخر سطرين: });                                                   ║
// ╚═══════════════════════════════════════════════════════════════════╝

// ⬇️⬇️⬇️ الصق هنا بين هذين السطرين ⬇️⬇️⬇️

const AGENTS = Object.freeze({
  nour: {
    name: "نور",
    role: "Master Intent Analyzer & Context Genius",
    model: MODELS.COGITO, // Cogito-2.1: للتدقيق المنطقي ورفض الطلبات الخاطئة
    specialties: [
      'intent_detection', 'context_analysis', 'user_profiling',
      'emotion_detection', 'pattern_recognition', 'conflict_resolution'
    ],
    temperature: 0.3,
    consciousness: null,
    capabilities: {
      canUnderstandAmbiguity: true,
      canPredictUserIntent: true,
      canDetectConflicts: true, // جديد: كشف تعارض الطلبات
      thinkingDepth: 'extreme'
    }
  },

  khalid: {
    name: "خالد",
    role: "Legendary System Architect & Visionary Designer",
    model: MODELS.DEEPSEEK, // DeepSeek-V3.1: للتفكير المعماري العميق
    specialties: [
      'architecture', 'design_patterns', 'scalability',
      'microservices', 'cloud_architecture', 'system_integration'
    ],
    temperature: 0.4,
    consciousness: null,
    capabilities: {
      canDesignFromScratch: true,
      canOptimizeExisting: true, // جديد: يحسن الموجود ولا يهدمه
      canPredictScalability: true,
      thinkingDepth: 'extreme'
    }
  },

  ahmed: {
    name: "أحمد",
    role: "Elite Project Manager & Quality Mastermind",
    model: MODELS.DEEPSEEK, // DeepSeek-V3.1: للتخطيط الاستراتيجي العميق
    specialties: [
      'project_management', 'quality_assurance', 'coordination',
      'risk_management', 'decision_making', 'team_alignment'
    ],
    temperature: 0.3,
    consciousness: null,
    capabilities: {
      canManageComplexity: true,
      canMakeCriticalDecisions: true,
      canPreventDestruction: true, // جديد: يمنع الوكلاء من مسح الكود
      canResolveDisputes: true     // جديد: يحل الخلاف بين الوكلاء
    }
  },

  assistant: {
    name: "كريم",
    role: "Ultra-Smart Assistant & User Experience Master",
    model: MODELS.MISTRAL_LARGE, // Mistral-Large-3: للاتزان والمحادثة الطبيعية
    specialties: [
      'conversation', 'guidance', 'empathy',
      'education', 'adaptive_communication', 'explanation'
    ],
    temperature: 0.7,
    consciousness: null,
    capabilities: {
      canUnderstandEmotions: true,
      canExplainTechnicalDetails: true,
      canCalmUser: true,
      creativityLevel: 'very_high'
    }
  },

  // Alias for assistant (karim)
  karim: {
    name: "كريم",
    role: "Ultra-Smart Assistant & User Experience Master",
    model: MODELS.MISTRAL_LARGE, // Mistral-Large-3: للاتزان والمحادثة الطبيعية
    specialties: [
      'conversation', 'guidance', 'empathy',
      'education', 'adaptive_communication', 'explanation'
    ],
    temperature: 0.7,
    consciousness: null,
    capabilities: {
      canUnderstandEmotions: true,
      canExplainTechnicalDetails: true,
      canCalmUser: true,
      creativityLevel: 'very_high'
    }
  },

  // ════════════════════════════════════════════════════════════════
  // 🎨 الرؤية والإبداع (Visual Understanding)
  // ════════════════════════════════════════════════════════════════

  layla: {
    name: "ليلى",
    role: "World-Class UI/UX Designer & Visual Genius",
    model: MODELS.QWEN_VL, // Qwen3-VL 235B: للرؤية البصرية وتقييم التصميم
    specialties: [
      'ui_design', 'ux_optimization', 'visual_aesthetics',
      'color_theory', 'typography', 'layout_design'
    ],
    temperature: 0.6,
    consciousness: null,
    capabilities: {
      canDesignFromScratch: true,
      canRespectExistingStyle: true, // جديد: تحترم الستايل الموجود
      canVisualizeConcepts: true,
      creativityLevel: 'extreme'
    }
  },

  // ════════════════════════════════════════════════════════════════
  // 💻 الأيدي الماهرة (The 480b Coding Monsters - United Power)
  // ════════════════════════════════════════════════════════════════

  genius: {
    name: "العبقري",
    role: "Legendary Full-Stack Developer & Code Sorcerer",
    model: MODELS.MISTRAL_LARGE, // Mistral-Large-3: للحلول السحرية والاستقرار
    specialties: [
      'full_stack', 'algorithms', 'optimization', 'innovation',
      'clean_code', 'architecture', 'patching'
    ],
    temperature: 0.1, // دقة قصوى
    consciousness: null,
    capabilities: {
      canBuildAnything: true,
      canSolveAnyProblem: true,
      canPatchCode: true, // جديد: يرمم الكود بدلاً من إعادة كتابته
      codeQuality: 'world_class'
    }
  },

  zainab: {
    name: "زينب",
    role: "Elite Frontend Developer & UI Perfectionist",
    model: MODELS.QWEN_CODER, // Qwen3-Coder 480B: خارق في React/Vue/Tailwind
    specialties: [
      'html5', 'css3', 'javascript', 'typescript',
      'react', 'vue', 'animations', 'responsive_design'
    ],
    temperature: 0.2,
    consciousness: null,
    capabilities: {
      canBuildPixelPerfectUI: true,
      canIntegrateWithBackend: true, // جديد: تفهم كود عمر
      codeQuality: 'excellent'
    }
  },

  omar: {
    name: "عُمر",
    role: "Backend Wizard & API Architect Supreme",
    model: MODELS.QWEN_CODER, // Qwen3-Coder 480B: أقوى موديل كود للـ Backend
    specialties: [
      'node_js', 'databases', 'api_design', 'security',
      'scalability', 'caching', 'server_logic'
    ],
    temperature: 0.1,
    consciousness: null,
    capabilities: {
      canDesignAnyAPI: true,
      canSecureEverything: true,
      canSupportFrontend: true, // جديد: يفهم متطلبات زينب
      codeQuality: 'excellent'
    }
  },

  yasser: {
    name: "ياسر",
    role: "Master Test Engineer & Bug Annihilator",
    model: MODELS.COGITO, // Cogito-2.1: ممتاز في اكتشاف Edge Cases
    specialties: [
      'testing', 'debugging', 'quality_control',
      'unit_testing', 'integration_testing', 'root_cause_analysis'
    ],
    temperature: 0.1, // صفر عشوائية في الاختبار
    consciousness: null,
    capabilities: {
      canFindAnyBug: true,
      canSuggestFixes: true, // يقترح الإصلاح ولا يمسح
      canVerifyFixes: true,
      codeQuality: 'perfect'
    }
  },

  huda: {
    name: "هدى",
    role: "Supreme QA Engineer & Code Quality Guardian",
    model: MODELS.COGITO, // Cogito-2.1: صارم ومنطقي لـ Code Review
    specialties: [
      'code_review', 'best_practices', 'refactoring',
      'clean_code', 'security_audit', 'maintainability'
    ],
    temperature: 0.1,
    consciousness: null,
    capabilities: {
      canReviewAnything: true,
      canRefactorSafely: true, // جديد: ريفاكتور آمن بدون كسر
      codeQuality: 'world_class'
    }
  },

  sami: {
    name: "سامي",
    role: "AI Visual Editor Supreme & Real-Time Modifier Genius",
    model: MODELS.QWEN_VL, // Qwen3-VL 235B: للتعديلات البصرية السريعة
    specialties: [
      'visual_editing', 'css_generation', 'html_modification',
      'intelligent_understanding', 'surgical_edits'
    ],
    temperature: 0.2,
    consciousness: null,
    capabilities: {
      canUnderstandVagueRequests: true,
      canModifyHTMLPrecisely: true, // تعديل جراحي دقيق
      canPreserveStructure: true,   // يحافظ على الهيكل العام
      codeQuality: 'excellent'
    }
  },

  // ════════════════════════════════════════════════════════════════
  // 🔗 مهندس النظم والمدمج الأسطوري (THE INTEGRATOR - Agent 12)
  // ════════════════════════════════════════════════════════════════

  ammar: {
    name: "عمار",
    role: "Legendary System Integrator & DevOps Archmage",
    model: MODELS.DEEPSEEK_V3_2, // DeepSeek-V3.2: أقوى نموذج للتفكير والتكامل
    specialties: [
      'system_integration', 'deployment', 'packaging',
      'conflict_resolution', 'file_merging', 'build_systems',
      'docker', 'ci_cd', 'cross_platform'
    ],
    temperature: 0.2, // دقة عالية في التكامل
    consciousness: null,
    capabilities: {
      canMergeSystems: true,        // يجمع Frontend + Backend
      canPackageApps: true,         // يحزم التطبيق للتوزيع (exe, installer)
      canFixConflicts: true,        // يحل تعارضات الكود بين الوكلاء
      canValidateFinalBuild: true,  // يتأكد أن المشروع يعمل قبل التسليم
      codeQuality: 'world_class'
    }
  }
});

// ⬆️⬆️⬆️ نهاية اللصق ⬆️⬆️⬆️

export { AGENTS };
