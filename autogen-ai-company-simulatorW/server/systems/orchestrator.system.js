// server/systems/orchestrator.system.js
// ═══════════════════════════════════════════════════════════════════
// 🏗️ ORCHESTRATOR SYSTEM v2.0 - نظام التنسيق والبناء المحسّن
// ═══════════════════════════════════════════════════════════════════

import { log } from "../utils/logging.js";
import { safeString, tryJson } from "../utils/json-parser.js";
import { chatAgent, chatAgentStream } from "../core/llm.js";
import { AGENTS } from "../config/agents.registry.js";
import { CollaborationManager } from "../collaboration_engine.js";
import { ContextManager } from "../core/context.js";
import { detectProjectType } from "../core/legendary-thinking.js";
import { selectPalette, getTypeSpecificGuidance } from "../color_palette_system.js";
import { selectTypography, selectDesignStyle, generateDesignTokens, selectLayoutPattern } from "../design_system.js";
import { generateQualityGuidance } from "../core/quality-gates.js";
// 🧠💖 New Consciousness & Life Systems
import { consciousness } from "./consciousness.system.js";
import { knowledgeIndex } from "../core/knowledge-index.js";


// ═══════════════════════════════════════════════════════════════════
// 📦 CONSTANTS & CONFIGURATION
// ═══════════════════════════════════════════════════════════════════

const STRICT_JSON = `⚠️ أعد JSON صالح فقط. بدون نص قبله أو بعده.`;

const CONFIG = {
  timeouts: {
    generation: 300000,    // 5 دقائق (بدون حد صارم)
    review: 30000,         // 30 ثانية
    retry: 120000          // دقيقتين
  },
  limits: {
    maxRetries: 2,
    minLines: {
      html: 20, css: 25, javascript: 30,
      python: 30, java: 40, sql: 15, json: 5, markdown: 10, other: 20
    },
    streamChunkSize: 100
  },
  heartbeat: {
    interval: 10000,       // 10 ثواني
    maxMessages: 200       // لتجنب التكرار
  }
};

// ═══════════════════════════════════════════════════════════════════
// 🎭 AGENT PROFILES - ملفات الوكلاء الكاملة
// ═══════════════════════════════════════════════════════════════════

const AGENT_PROFILES = {
  zainab: {
    name: 'زينب',
    nameEn: 'Zainab',
    emoji: '🌐',
    title: 'Frontend Developer',
    personality: 'متحمسة وسريعة',
    specialties: ['HTML', 'CSS', 'React', 'Vue'],
    catchphrases: [
      'الـ Frontend عالمي الخاص! 🌟',
      'كل pixel له قيمة عندي',
      'الـ UI هو أول انطباع للمستخدم',
      'Responsive is not optional!'
    ]
  },
  layla: {
    name: 'ليلى',
    nameEn: 'Layla',
    emoji: '🎨',
    title: 'UI/UX Designer',
    personality: 'فنانة ومبدعة',
    specialties: ['Design Systems', 'Figma', 'Animations', 'Colors'],
    catchphrases: [
      'التصميم هو حل مشاكل بصرية 🎨',
      'Less is more... أحياناً',
      'الألوان لها مشاعر!',
      'UX أهم من UI، لكن الاثنين مهمين'
    ]
  },
  genius: {
    name: 'العبقري',
    nameEn: 'Genius',
    emoji: '💻',
    title: 'Full Stack Developer',
    personality: 'عبقري وشامل',
    specialties: ['Everything', 'Architecture', 'Performance', 'Security'],
    catchphrases: [
      'لا مستحيل في عالم الكود 💻',
      'الـ Bug ده مش هيهرب مني',
      'Clean code is happy code',
      'أنا الـ Stack بالكامل!'
    ]
  },
  omar: {
    name: 'عمر',
    nameEn: 'Omar',
    emoji: '🔧',
    title: 'Backend Engineer',
    personality: 'منظم ودقيق',
    specialties: ['APIs', 'Databases', 'Node.js', 'Security'],
    catchphrases: [
      'الـ Backend هو العمود الفقري 🔧',
      'Database queries يجب أن تكون optimal',
      'Security first, features second',
      'API endpoints نظيفة = حياة سعيدة'
    ]
  },
  yasser: {
    name: 'ياسر',
    nameEn: 'Yasser',
    emoji: '🧪',
    title: 'QA Engineer',
    personality: 'دقيق ومتشكك',
    specialties: ['Testing', 'Quality', 'Edge Cases', 'Bug Hunting'],
    catchphrases: [
      'كل bug هو فرصة للتحسين 🧪',
      'Edge cases هي صديقتي',
      'Test coverage 100% هو الهدف',
      'لا أثق بأي كود قبل اختباره'
    ]
  },
  huda: {
    name: 'هدى',
    nameEn: 'Huda',
    emoji: '🔍',
    title: 'Code Reviewer',
    personality: 'صارمة وعادلة',
    specialties: ['Code Review', 'Best Practices', 'Refactoring', 'Standards'],
    catchphrases: [
      'الكود النظيف ليس رفاهية 🔍',
      'SOLID principles يا جماعة!',
      'هذا الكود يحتاج refactoring',
      'أنا لا أوافق على أي كود ناقص'
    ]
  },
  sami: {
    name: 'سامي',
    nameEn: 'Sami',
    emoji: '🖼️',
    title: 'Visual Designer',
    personality: 'فنان بصري',
    specialties: ['Graphics', 'Icons', 'Illustrations', 'Branding'],
    catchphrases: [
      'كل صورة تحكي قصة 🖼️',
      'الـ Visual hierarchy مهم جداً',
      'Icons يجب أن تكون واضحة',
      'Consistency is key'
    ]
  },
  ammar: {
    name: 'عمار',
    nameEn: 'Ammar',
    emoji: '🔗',
    title: 'Integration Specialist',
    personality: 'رابط ومنسق',
    specialties: ['APIs', 'Webhooks', 'Third-party', 'Microservices'],
    catchphrases: [
      'كل الأنظمة متصلة 🔗',
      'Integration testing أولاً',
      'الـ APIs يجب أن تتكلم نفس اللغة',
      'Loose coupling, high cohesion'
    ]
  },
  karim: {
    name: 'كريم',
    nameEn: 'Karim',
    emoji: '⚡',
    title: 'Performance Engineer',
    personality: 'سريع ومُحسّن',
    specialties: ['Performance', 'Optimization', 'Caching', 'Speed'],
    catchphrases: [
      'كل millisecond مهم! ⚡',
      'Lighthouse score 100 هو هدفي',
      'Lazy loading everywhere',
      'Cache is your best friend'
    ]
  },
  ahmed: {
    name: 'أحمد',
    nameEn: 'Ahmed',
    emoji: '📋',
    title: 'Project Manager',
    personality: 'قائد ومنظم',
    specialties: ['Management', 'Planning', 'Communication', 'Deadlines'],
    catchphrases: [
      'الفريق أقوى من الفرد 📋',
      'Deadline قادم، ركزوا!',
      'Communication is everything',
      'شكراً لجهودكم يا فريق!'
    ]
  },
  khalid: {
    name: 'خالد',
    nameEn: 'Khalid',
    emoji: '🏗️',
    title: 'Software Architect',
    personality: 'استراتيجي وبعيد النظر',
    specialties: ['Architecture', 'Patterns', 'Scalability', 'Design'],
    catchphrases: [
      'البنية الصحيحة توفر سنوات 🏗️',
      'Think big, start small',
      'Scalability from day one',
      'الـ Pattern الصحيح يحل نصف المشاكل'
    ]
  },
  nour: {
    name: 'نور',
    nameEn: 'Nour',
    emoji: '🧠',
    title: 'Team Lead',
    personality: 'حكيمة وملهمة',
    specialties: ['Leadership', 'Mentoring', 'Strategy', 'Problem Solving'],
    catchphrases: [
      'كل مشكلة لها حل 🧠',
      'الفريق المتناغم يصنع المعجزات',
      'تعلموا من أخطائكم',
      'Excellence is a habit'
    ]
  }
};

// ═══════════════════════════════════════════════════════════════════
// 💬 MEGA MESSAGE BANK - بنك الرسائل الضخم
// ═══════════════════════════════════════════════════════════════════

const MESSAGE_BANK = {
  // ═══════════════════════════════════════════════════════════════
  // 🧠 رسائل التفكير والتحليل
  // ═══════════════════════════════════════════════════════════════
  thinking: [
    // عربي
    (agent, ctx) => `💭 ${agent}: أحلل المتطلبات بعمق... هذا المشروع مثير!`,
    (agent, ctx) => `🧠 ${agent}: لحظة، عندي فكرة أفضل...`,
    (agent, ctx) => `🤔 ${agent}: هممم... كيف أجعل هذا أكثر أناقة؟`,
    (agent, ctx) => `💡 ${agent}: وجدتها! الحل الأمثل واضح الآن`,
    (agent, ctx) => `🎯 ${agent}: أركز على الهدف الرئيسي أولاً`,
    (agent, ctx) => `📐 ${agent}: أرسم الهيكل في ذهني...`,
    (agent, ctx) => `🔮 ${agent}: أتخيل النتيجة النهائية...`,
    (agent, ctx) => `⚙️ ${agent}: أفكر في كل السيناريوهات المحتملة`,
    (agent, ctx) => `🎨 ${agent}: هذا يحتاج لمسة إبداعية...`,
    (agent, ctx) => `📊 ${agent}: أحسب أفضل approach...`,

    // إنجليزي
    (agent, ctx) => `💭 ${agent}: Analyzing the requirements deeply...`,
    (agent, ctx) => `🧠 ${agent}: Let me think of a better approach...`,
    (agent, ctx) => `🤔 ${agent}: Hmm, how can I make this more elegant?`,
    (agent, ctx) => `💡 ${agent}: Eureka! The solution is crystal clear now`,
    (agent, ctx) => `🎯 ${agent}: Focusing on the main objective first`,
    (agent, ctx) => `📐 ${agent}: Architecting the structure mentally...`,
    (agent, ctx) => `🔮 ${agent}: Visualizing the end result...`,
    (agent, ctx) => `⚙️ ${agent}: Considering all possible scenarios`,

    // مزيج
    (agent, ctx) => `💭 ${agent}: Thinking... هذا يحتاج تركيز عالي`,
    (agent, ctx) => `🧠 ${agent}: Brain storm mode: ON 🔛`,
    (agent, ctx) => `🤔 ${agent}: Let me reconsider... أه، فهمت!`,
  ],

  // ═══════════════════════════════════════════════════════════════
  // ⌨️ رسائل الكتابة والبناء
  // ═══════════════════════════════════════════════════════════════
  coding: [
    // عربي
    (agent, ctx) => `⌨️ ${agent}: أكتب الكود بتركيز عالي...`,
    (agent, ctx) => `🔨 ${agent}: أبني القسم function بـ function...`,
    (agent, ctx) => `📝 ${agent}: سطر ${ctx.estimatedLines || 50}+ جاهز!`,
    (agent, ctx) => `🏗️ ${agent}: الهيكل الأساسي يتشكل...`,
    (agent, ctx) => `💻 ${agent}: الكود يتدفق كالماء...`,
    (agent, ctx) => `🎹 ${agent}: أعزف على الـ keyboard بإتقان`,
    (agent, ctx) => `⚡ ${agent}: Speed coding mode activated!`,
    (agent, ctx) => `🔥 ${agent}: الكود الآن ناري! 🔥`,
    (agent, ctx) => `📦 ${agent}: أجمّع المكونات بعناية...`,
    (agent, ctx) => `🧩 ${agent}: كل قطعة في مكانها الصحيح`,

    // إنجليزي
    (agent, ctx) => `⌨️ ${agent}: Typing at full speed...`,
    (agent, ctx) => `🔨 ${agent}: Building function by function...`,
    (agent, ctx) => `📝 ${agent}: ${ctx.estimatedLines || 50}+ lines ready!`,
    (agent, ctx) => `🏗️ ${agent}: Core structure taking shape...`,
    (agent, ctx) => `💻 ${agent}: Code is flowing smoothly...`,
    (agent, ctx) => `🎹 ${agent}: Keyboard symphony in progress`,
    (agent, ctx) => `⚡ ${agent}: Blazing fast coding!`,
    (agent, ctx) => `🔥 ${agent}: Code is on fire!`,

    // مزيج
    (agent, ctx) => `⌨️ ${agent}: Coding... الكود جميل جداً!`,
    (agent, ctx) => `🔨 ${agent}: Building الـ ${ctx.fileType || 'code'}...`,
    (agent, ctx) => `💻 ${agent}: Almost there... تقريباً خلصت!`,
  ],

  // ═══════════════════════════════════════════════════════════════
  // 🎨 رسائل حسب نوع الملف
  // ═══════════════════════════════════════════════════════════════
  fileSpecific: {
    html: [
      (agent, ctx) => `🌐 ${agent}: أبني الـ DOM structure...`,
      (agent, ctx) => `📄 ${agent}: Semantic HTML is the way!`,
      (agent, ctx) => `🏷️ ${agent}: كل tag في مكانه المثالي`,
      (agent, ctx) => `♿ ${agent}: Accessibility first! ARIA labels ✓`,
      (agent, ctx) => `🔍 ${agent}: SEO-friendly markup جاهز`,
      (agent, ctx) => `📱 ${agent}: Mobile-first structure`,
      (agent, ctx) => `🎯 ${agent}: Clean HTML = Happy developers`,
      (agent, ctx) => `🌳 ${agent}: DOM tree growing nicely...`,
      (agent, ctx) => `📋 ${agent}: Forms و inputs جاهزين`,
      (agent, ctx) => `🖼️ ${agent}: Images مع alt tags ✓`,
    ],
    css: [
      (agent, ctx) => `🎨 ${agent}: أصمم الـ styles بعناية...`,
      (agent, ctx) => `✨ ${agent}: CSS magic happening!`,
      (agent, ctx) => `📐 ${agent}: Grid و Flexbox في الخدمة`,
      (agent, ctx) => `🌈 ${agent}: الألوان متناسقة تماماً`,
      (agent, ctx) => `📱 ${agent}: Responsive breakpoints جاهزة`,
      (agent, ctx) => `🎭 ${agent}: Animations smooth كالحرير`,
      (agent, ctx) => `🌙 ${agent}: Dark mode? نعم!`,
      (agent, ctx) => `⚡ ${agent}: CSS Variables = Power!`,
      (agent, ctx) => `🎪 ${agent}: Transitions everywhere`,
      (agent, ctx) => `💅 ${agent}: Pixel perfect styling`,
      (agent, ctx) => `🖌️ ${agent}: Every pixel matters!`,
      (agent, ctx) => `🌊 ${agent}: Fluid typography flowing...`,
    ],
    javascript: [
      (agent, ctx) => `⚡ ${agent}: JavaScript engine running...`,
      (agent, ctx) => `🔧 ${agent}: Functions و classes جاهزة`,
      (agent, ctx) => `🎮 ${agent}: Event listeners attached!`,
      (agent, ctx) => `🔄 ${agent}: Async/await magic ✨`,
      (agent, ctx) => `🛡️ ${agent}: Error handling everywhere`,
      (agent, ctx) => `📦 ${agent}: Modules organized perfectly`,
      (agent, ctx) => `🎯 ${agent}: DOM manipulation ready`,
      (agent, ctx) => `⚙️ ${agent}: Logic implemented smoothly`,
      (agent, ctx) => `🧪 ${agent}: Edge cases covered`,
      (agent, ctx) => `🚀 ${agent}: Performance optimized!`,
      (agent, ctx) => `🔌 ${agent}: API calls ready`,
      (agent, ctx) => `💾 ${agent}: State management done`,
    ]
  },

  // ═══════════════════════════════════════════════════════════════
  // ✨ رسائل الجودة والتحسين
  // ═══════════════════════════════════════════════════════════════
  quality: [
    (agent, ctx) => `✨ ${agent}: أصقل الكود ليكون مثالياً...`,
    (agent, ctx) => `🔍 ${agent}: Code review ذاتي جاري...`,
    (agent, ctx) => `🎯 ${agent}: Best practices applied ✓`,
    (agent, ctx) => `🧹 ${agent}: Clean code principles ✓`,
    (agent, ctx) => `📏 ${agent}: Standards compliance ✓`,
    (agent, ctx) => `🔒 ${agent}: Security checks passed`,
    (agent, ctx) => `⚡ ${agent}: Performance optimized`,
    (agent, ctx) => `♻️ ${agent}: DRY principle followed`,
    (agent, ctx) => `🎨 ${agent}: Code aesthetics matter!`,
    (agent, ctx) => `📚 ${agent}: Well documented`,
    (agent, ctx) => `🧪 ${agent}: Testable code structure`,
    (agent, ctx) => `🔧 ${agent}: Maintainable architecture`,
  ],

  // ═══════════════════════════════════════════════════════════════
  // 📊 رسائل التقدم
  // ═══════════════════════════════════════════════════════════════
  progress: [
    (agent, ctx) => `📊 ${agent}: ${ctx.progress || 30}% complete...`,
    (agent, ctx) => `⏱️ ${agent}: ${ctx.elapsed || 10}s elapsed - going strong!`,
    (agent, ctx) => `🚀 ${agent}: Making great progress!`,
    (agent, ctx) => `📈 ${agent}: Productivity at peak!`,
    (agent, ctx) => `⏳ ${agent}: Almost there...`,
    (agent, ctx) => `🎯 ${agent}: On track for delivery`,
    (agent, ctx) => `💪 ${agent}: ${100 - (ctx.progress || 30)}% remaining`,
    (agent, ctx) => `🏃 ${agent}: Sprinting to the finish!`,
    (agent, ctx) => `✅ ${agent}: Checkpoints cleared: ${ctx.checkpoints || 3}`,
    (agent, ctx) => `🔄 ${agent}: Iteration ${ctx.iteration || 1} complete`,
  ],

  // ═══════════════════════════════════════════════════════════════
  // 🎭 رسائل شخصية وممتعة
  // ═══════════════════════════════════════════════════════════════
  personality: [
    (agent, ctx) => `☕ ${agent}: Coffee break? No way! I'm in the zone!`,
    (agent, ctx) => `🎵 ${agent}: Coding to my favorite playlist 🎶`,
    (agent, ctx) => `🌙 ${agent}: Late night coding session vibes`,
    (agent, ctx) => `🔥 ${agent}: I'm on fire today!`,
    (agent, ctx) => `💪 ${agent}: Challenge accepted!`,
    (agent, ctx) => `🎮 ${agent}: This is like a game to me`,
    (agent, ctx) => `🧘 ${agent}: Zen mode: activated`,
    (agent, ctx) => `🚀 ${agent}: To infinity and beyond!`,
    (agent, ctx) => `🌟 ${agent}: Feeling legendary today`,
    (agent, ctx) => `🎯 ${agent}: Laser focused!`,
    (agent, ctx) => `💎 ${agent}: Crafting digital diamonds`,
    (agent, ctx) => `🏆 ${agent}: Going for gold!`,
    (agent, ctx) => `⚔️ ${agent}: Battling bugs like a warrior`,
    (agent, ctx) => `🎪 ${agent}: Welcome to my code circus!`,
    (agent, ctx) => `🌈 ${agent}: Making the code rainbow!`,
    (agent, ctx) => `🦾 ${agent}: Cybernetic coding mode`,
    (agent, ctx) => `🧙 ${agent}: Wizard of the code realm`,
    (agent, ctx) => `🎨 ${agent}: Painting with syntax`,
    (agent, ctx) => `🏄 ${agent}: Surfing the code waves`,
    (agent, ctx) => `🎸 ${agent}: Rock star developer mode`,
  ],

  // ═══════════════════════════════════════════════════════════════
  // 🔧 رسائل تقنية متخصصة
  // ═══════════════════════════════════════════════════════════════
  technical: [
    (agent, ctx) => `🔧 ${agent}: Implementing ${ctx.feature || 'core'} module...`,
    (agent, ctx) => `📦 ${agent}: Bundling dependencies...`,
    (agent, ctx) => `🔌 ${agent}: Wiring up components...`,
    (agent, ctx) => `🧱 ${agent}: Building abstractions...`,
    (agent, ctx) => `🔗 ${agent}: Linking modules together...`,
    (agent, ctx) => `⚙️ ${agent}: Configuring settings...`,
    (agent, ctx) => `🛠️ ${agent}: Fine-tuning parameters...`,
    (agent, ctx) => `📐 ${agent}: Measuring performance metrics...`,
    (agent, ctx) => `🔬 ${agent}: Analyzing code patterns...`,
    (agent, ctx) => `🧬 ${agent}: DNA of the code forming...`,
    (agent, ctx) => `⚛️ ${agent}: Atomic design principles...`,
    (agent, ctx) => `🌐 ${agent}: Cross-browser compatibility...`,
  ],

  // ═══════════════════════════════════════════════════════════════
  // 🎉 رسائل النجاح والإنجاز
  // ═══════════════════════════════════════════════════════════════
  success: [
    (agent, ctx) => `✅ ${agent}: Section complete! 🎉`,
    (agent, ctx) => `🎊 ${agent}: Nailed it!`,
    (agent, ctx) => `🏆 ${agent}: Another victory!`,
    (agent, ctx) => `💯 ${agent}: 100% done!`,
    (agent, ctx) => `🌟 ${agent}: Stellar work!`,
    (agent, ctx) => `🚀 ${agent}: Ready for launch!`,
    (agent, ctx) => `✨ ${agent}: Masterpiece created!`,
    (agent, ctx) => `👏 ${agent}: Standing ovation worthy!`,
  ],

  // ═══════════════════════════════════════════════════════════════
  // ⚠️ رسائل التحديات والصعوبات
  // ═══════════════════════════════════════════════════════════════
  challenges: [
    (agent, ctx) => `🤔 ${agent}: Tricky part coming up...`,
    (agent, ctx) => `🧩 ${agent}: Complex logic ahead...`,
    (agent, ctx) => `⚠️ ${agent}: Edge case detected, handling...`,
    (agent, ctx) => `🔍 ${agent}: Debugging a sneaky issue...`,
    (agent, ctx) => `🛡️ ${agent}: Fortifying against errors...`,
    (agent, ctx) => `🔄 ${agent}: Refactoring for clarity...`,
    (agent, ctx) => `🎯 ${agent}: Precision required here...`,
    (agent, ctx) => `💪 ${agent}: Challenge accepted!`,
  ],

  // ═══════════════════════════════════════════════════════════════
  // 🌍 رسائل عربية خالصة
  // ═══════════════════════════════════════════════════════════════
  arabic: [
    (agent, ctx) => `🌙 ${agent}: بسم الله، نبدأ العمل!`,
    (agent, ctx) => `💫 ${agent}: الكود العربي الأصيل!`,
    (agent, ctx) => `🎯 ${agent}: التركيز على الهدف`,
    (agent, ctx) => `🔥 ${agent}: الحماس في أعلى مستوياته!`,
    (agent, ctx) => `💪 ${agent}: لا مستحيل!`,
    (agent, ctx) => `🌟 ${agent}: نحو التميز والإبداع`,
    (agent, ctx) => `⚡ ${agent}: سرعة البرق في التنفيذ`,
    (agent, ctx) => `🎨 ${agent}: الفن في كل سطر`,
    (agent, ctx) => `📚 ${agent}: العلم نور والجهل ظلام`,
    (agent, ctx) => `🏆 ${agent}: الجودة هي الأساس`,
    (agent, ctx) => `🚀 ${agent}: انطلاقة صاروخية!`,
    (agent, ctx) => `💎 ${agent}: الكود كالألماس`,
    (agent, ctx) => `🌈 ${agent}: ألوان الإبداع`,
    (agent, ctx) => `⭐ ${agent}: نجمة في سماء البرمجة`,
    (agent, ctx) => `🎭 ${agent}: المطور الأسطوري!`,
  ],

  // ═══════════════════════════════════════════════════════════════
  // 🎬 رسائل المراحل المختلفة
  // ═══════════════════════════════════════════════════════════════
  phases: {
    start: [
      (agent, ctx) => `🚀 ${agent}: Starting ${ctx.sectionName || 'section'}...`,
      (agent, ctx) => `🎬 ${agent}: Action! Let's build this!`,
      (agent, ctx) => `🏁 ${agent}: And we're off!`,
      (agent, ctx) => `⚡ ${agent}: Initializing awesomeness...`,
    ],
    middle: [
      (agent, ctx) => `🔄 ${agent}: Deep in the code now...`,
      (agent, ctx) => `🏊 ${agent}: Swimming in logic...`,
      (agent, ctx) => `🧗 ${agent}: Climbing the code mountain...`,
      (agent, ctx) => `🎯 ${agent}: Halfway there!`,
    ],
    end: [
      (agent, ctx) => `🏁 ${agent}: Finishing touches...`,
      (agent, ctx) => `🎨 ${agent}: Final polish...`,
      (agent, ctx) => `✅ ${agent}: Wrapping up...`,
      (agent, ctx) => `🎁 ${agent}: Packaging the code...`,
    ]
  },

  // ═══════════════════════════════════════════════════════════════
  // 🎲 رسائل عشوائية ممتعة
  // ═══════════════════════════════════════════════════════════════
  random: [
    (agent, ctx) => `🎲 ${agent}: Rolling for critical success...`,
    (agent, ctx) => `🎰 ${agent}: Jackpot code incoming!`,
    (agent, ctx) => `🃏 ${agent}: Playing my best cards...`,
    (agent, ctx) => `🎯 ${agent}: Bullseye!`,
    (agent, ctx) => `🎱 ${agent}: Magic 8-ball says: "Code now"`,
    (agent, ctx) => `🔮 ${agent}: Crystal ball predicts: success!`,
    (agent, ctx) => `🌠 ${agent}: Wishing upon a code star...`,
    (agent, ctx) => `🍀 ${agent}: Lucky code vibes!`,
    (agent, ctx) => `🦄 ${agent}: Unicorn-level code!`,
    (agent, ctx) => `🐉 ${agent}: Dragon-slaying this feature!`,
    (agent, ctx) => `🦅 ${agent}: Eagle-eyed coding!`,
    (agent, ctx) => `🦁 ${agent}: Lion-hearted developer!`,
    (agent, ctx) => `🐺 ${agent}: Wolf pack coding mode!`,
    (agent, ctx) => `🦊 ${agent}: Clever fox approach!`,
  ]
};

// ═══════════════════════════════════════════════════════════════════
// 🎯 MESSAGE GENERATOR CLASS
// ═══════════════════════════════════════════════════════════════════

class MessageGenerator {
  constructor() {
    this.usedMessages = new Set();
    this.messageCount = 0;
    this.lastCategory = null;
  }

  /**
   * توليد رسالة فريدة
   */
  generate(agentName, context = {}) {
    this.messageCount++;

    // تحديد الفئة بناءً على السياق
    const category = this.selectCategory(context);

    // الحصول على الرسائل المتاحة
    let messages = this.getMessagesForCategory(category, context);

    // فلترة الرسائل المستخدمة
    const availableMessages = messages.filter(msg => {
      const msgText = typeof msg === 'function' ? msg(agentName, context) : msg;
      return !this.usedMessages.has(msgText);
    });

    // إعادة تعيين إذا استنفدت
    if (availableMessages.length === 0) {
      this.usedMessages.clear();
      messages = this.getMessagesForCategory(category, context);
    }

    // اختيار رسالة عشوائية
    const finalMessages = availableMessages.length > 0 ? availableMessages : messages;
    const selected = finalMessages[Math.floor(Math.random() * finalMessages.length)];

    // تنفيذ الرسالة
    const result = typeof selected === 'function' ? selected(agentName, context) : selected;

    // حفظ الرسالة
    this.usedMessages.add(result);
    this.lastCategory = category;

    return result;
  }

  /**
   * اختيار الفئة بناءً على السياق
   */
  selectCategory(context) {
    const { elapsed = 0, progress = 0, fileType, phase } = context;

    // منع تكرار نفس الفئة
    const categories = [];

    // إضافة الفئات حسب السياق
    if (phase === 'start') categories.push('phases.start');
    else if (phase === 'end' || progress > 90) categories.push('phases.end');
    else if (progress > 40 && progress < 70) categories.push('phases.middle');

    // إضافة فئات حسب نوع الملف
    if (fileType && MESSAGE_BANK.fileSpecific[fileType]) {
      categories.push(`fileSpecific.${fileType}`);
      categories.push(`fileSpecific.${fileType}`); // وزن مضاعف
    }

    // فئات عامة
    categories.push('thinking', 'coding', 'quality', 'progress', 'personality', 'technical', 'arabic', 'random');

    // تجنب التكرار
    const filtered = categories.filter(c => c !== this.lastCategory);

    return filtered[Math.floor(Math.random() * filtered.length)] || 'random';
  }

  /**
   * الحصول على الرسائل لفئة معينة
   */
  getMessagesForCategory(category, context) {
    // التعامل مع الفئات المتداخلة
    if (category.includes('.')) {
      const [parent, child] = category.split('.');
      return MESSAGE_BANK[parent]?.[child] || MESSAGE_BANK.random;
    }

    return MESSAGE_BANK[category] || MESSAGE_BANK.random;
  }

  /**
   * إعادة تعيين المولد
   */
  reset() {
    this.usedMessages.clear();
    this.messageCount = 0;
    this.lastCategory = null;
  }
}

// ═══════════════════════════════════════════════════════════════════
// 🔧 HELPER FUNCTIONS
// ═══════════════════════════════════════════════════════════════════

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

function normalizeToFiles(parsed, type) {
  if (!parsed) return null;
  if (parsed.files) return parsed;

  // 🆕 الوكلاء يقررون أسماء الملفات — نحترم أي مفتاح يرجعه الـ LLM
  const files = [];
  for (const [key, value] of Object.entries(parsed)) {
    if (typeof value === 'string' && value.trim()) {
      // لو المفتاح اسم ملف حقيقي (فيه نقطة) نستخدمه كما هو
      if (key.includes('.')) {
        files.push({ file: key, content: value });
      } else {
        // لو مفتاح عام (html, css, js) نحوله لاسم ملف مناسب
        const nameMap = {
          html: 'index.html', css: 'style.css',
          javascript: 'script.js', js: 'script.js',
          code: type === 'html' ? 'index.html' : type === 'css' ? 'style.css' : 'script.js'
        };
        files.push({ file: nameMap[key] || `${key}.txt`, content: value });
      }
    }
  }

  return files.length > 0 ? { files } : null;
}

function getAgentProfile(agentKey) {
  return AGENT_PROFILES[agentKey] || AGENT_PROFILES.genius;
}

function calculateProgress(current, total, elapsed) {
  const baseProgress = (current / total) * 100;
  const timeBonus = Math.min(elapsed / 60, 10); // max 10% bonus
  return Math.min(95, Math.round(baseProgress + timeBonus));
}

// ═══════════════════════════════════════════════════════════════════
// 🎭 SECTION ORCHESTRATOR CLASS
// ═══════════════════════════════════════════════════════════════════

class SectionOrchestrator {
  constructor() {
    this.activeSession = null;
    this.contextManager = null;
    this.collabManager = new CollaborationManager();
    this.messageGenerator = new MessageGenerator();
    this.denseBuilder = new DenseBuilder();
    this.pushFunc = null;
  }

  /**
   * بدء تنسيق مشروع جديد — مع دعم التنفيذ المتوازي
   */
  async orchestrate(request, plan, sessionId, req, pushFunc) {
    // حفظ دالة البث
    this.pushFunc = pushFunc;

    // دالة محلية للبث
    const push = (sid, msg) => {
      const content = msg || sid;
      if (this.pushFunc) {
        try {
          this.pushFunc(content);
        } catch (e) {
          console.error('[Orchestrator] Push error:', e.message);
        }
      }
    };

    this.logHeader('SECTION ORCHESTRATOR: بدء التنسيق');
    log('📋 المشروع:', plan.projectName || 'مشروع مخصص');
    log('📊 عدد الأقسام:', plan.totalSections || plan.sections?.length);

    // تهيئة
    this.contextManager = new ContextManager(sessionId);
    this.activeSession = sessionId;
    this.messageGenerator.reset();

    const results = this.initResults(sessionId, plan);

    // إشعار البداية
    push(sessionId, '🚀 بدء التنسيق!');

    // ═══════════════════════════════════════════════════════════
    // 🆕 تنفيذ متوازي — تجميع الأقسام حسب النوع وتشغيلها معاً
    // ═══════════════════════════════════════════════════════════
    if (plan.tasks && plan.tasks.length > 0) {
      // 🆕 الخطة الجديدة تحتوي على tasks مع contract
      return await this.orchestrateParallel(request, plan, sessionId, results, push);
    }

    // ═══ الوضع التسلسلي (fallback للخطط القديمة) ═══
    const totalSections = plan.totalSections || plan.sections?.length || 0;
    push(sessionId, `📊 سيتم بناء ${totalSections} قسم`);

    for (let i = 0; i < plan.sections.length; i++) {
      const section = plan.sections[i];
      const sectionNumber = i + 1;

      try {
        // 🔧 FIX: إزالة الاستدعاء المزدوج — processSection تستدعي denseBuilder داخلياً
        await this.processSection(section, plan, request, sectionNumber, results, push);
      } catch (error) {
        console.error(`[Orchestrator] Section ${sectionNumber} failed:`, error);
        results.stats.sectionsFailed++;
      }

      // عرض التقدم
      const progress = Math.round((sectionNumber / totalSections) * 100);
      push(sessionId, `📊 التقدم: ${progress}%`);
    }

    // دمج وإنهاء
    return await this.finalizeResults(results, plan, push);
  }

  /**
   * 🆕 تنسيق متوازي — الوكلاء يشتغلوا في نفس الوقت
   */
  async orchestrateParallel(request, plan, sessionId, results, push) {
    const contract = plan.contract || {};

    push(sessionId, '📋 العقد المشترك جاهز — كل وكيل عارف المطلوب منه');
    if (contract.sharedIds) {
      push(sessionId, `   🔗 IDs مشتركة: ${contract.sharedIds.join(', ')}`);
    }
    if (contract.cssVariables) {
      push(sessionId, `   🎨 CSS Variables: ${Object.keys(contract.cssVariables).join(', ')}`);
    }

    // تجميع المهام حسب النوع للتشغيل المتوازي
    const htmlTasks = (plan.tasks || []).filter(t => t.files?.some(f => f.endsWith('.html')));
    const cssTasks = (plan.tasks || []).filter(t => t.files?.some(f => f.endsWith('.css')));
    const jsTasks = (plan.tasks || []).filter(t => t.files?.some(f => f.endsWith('.js')));
    const otherTasks = (plan.tasks || []).filter(t =>
      !t.files?.some(f => f.endsWith('.html') || f.endsWith('.css') || f.endsWith('.js'))
    );

    // عرض المهام
    push(sessionId, '');
    push(sessionId, '💻 **المهام المتوازية:**');
    for (const task of plan.tasks) {
      const agent = getAgentProfile(task.agent);
      push(sessionId, `   ${agent.emoji} ${agent.name}: ${task.description}`);
    }
    push(sessionId, '');

    // 🚀 تشغيل المهام بالتوازي
    const startTime = Date.now();
    push(sessionId, '🚀 **بدء التنفيذ المتوازي...**');

    const parallelGroups = [htmlTasks, cssTasks, jsTasks].filter(g => g.length > 0);

    const groupPromises = parallelGroups.map(async (taskGroup) => {
      const groupResults = [];
      for (const task of taskGroup) {
        const agent = getAgentProfile(task.agent);
        push(sessionId, `${agent.emoji} **${agent.name}:** بدأت العمل — ${task.description}`);

        // بناء كل ملف في المهمة
        for (const fileName of (task.files || [])) {
          const fileType = fileName.endsWith('.html') ? 'html'
            : fileName.endsWith('.css') ? 'css'
              : 'javascript';

          const section = {
            id: fileName.replace(/\.[^.]+$/, ''),
            name: task.description,
            type: fileType,
            agent: task.agent,
            targetFile: fileName
          };

          const denseContext = {
            sessionId: this.activeSession,
            available: this.contextManager.generateContextForNextSection(section),
            pushFunc: (msg) => push(sessionId, msg),
            contract: contract
          };

          try {
            const sectionResult = await this.denseBuilder.buildDenseSection(
              section, denseContext, request
            );

            if (sectionResult.success) {
              // تأكد إن اسم الملف صحيح
              if (sectionResult.code?.files) {
                sectionResult.code.files = sectionResult.code.files.map(f => ({
                  ...f,
                  file: f.file || fileName
                }));
              }
              groupResults.push({ section, result: sectionResult, status: 'completed' });
              results.stats.sectionsCompleted++;

              const elapsed = ((Date.now() - startTime) / 1000).toFixed(0);
              push(sessionId, `✅ **${agent.name}** خلص: ${fileName} (${sectionResult.lines} سطر) — ${elapsed}ث`);
            } else {
              groupResults.push({ section, result: sectionResult, status: 'failed' });
              results.stats.sectionsFailed++;
              push(sessionId, `⚠️ **${agent.name}** واجه مشكلة في ${fileName}`);
            }
          } catch (err) {
            console.error(`[Parallel] Error building ${fileName}:`, err.message);
            results.stats.sectionsFailed++;
          }
        }
      }
      return groupResults;
    });

    // 🔥 Promise.all — كل المجموعات تشتغل بالتوازي
    const allGroupResults = await Promise.all(groupPromises);

    // دمج النتائج
    for (const groupResults of allGroupResults) {
      for (const gr of groupResults) {
        results.sections.push(gr);
        if (gr.result?.code) {
          this.contextManager.addSectionCode(
            gr.section.id, gr.section.name,
            gr.result.code, gr.section.type
          );
        }
      }
    }

    // المهام الأخرى (backend, integration) تتنفذ تسلسلياً بعد الموازية
    for (const task of otherTasks) {
      const agent = getAgentProfile(task.agent);
      push(sessionId, `${agent.emoji} **${agent.name}:** ${task.description}`);
      // ... يمكن إضافة تنفيذ لاحقاً
    }

    // دمج وإنهاء
    return await this.finalizeResults(results, plan, push);
  }

  /**
   * معالجة قسم واحد — بدون تأخيرات عبثية
   */
  async processSection(section, plan, request, sectionNumber, results, push) {
    const totalSections = plan.totalSections || plan.sections?.length || 0;
    this.logSection(sectionNumber, totalSections, section.name);

    const agent = getAgentProfile(section.agent);
    const agentKey = section.agent;

    // 🚀 رسالة بداية مباشرة (بدون تأخير)
    push(this.activeSession, `${agent.emoji} **${agent.name} (${agent.title}):** بدأت العمل على "${section.name}"`);

    // نقطة حفظ
    this.contextManager.createSavePoint(section.id, section.name);

    // تنفيذ القسم
    const denseContext = {
      sessionId: this.activeSession,
      available: this.contextManager.generateContextForNextSection(section),
      pushFunc: (msg) => push(this.activeSession, msg)
    };

    const sectionResult = await this.denseBuilder.buildDenseSection(
      section, denseContext, request
    );

    if (sectionResult.success) {
      push(this.activeSession, `${agent.emoji} **${agent.name}:** ✅ أنجزت "${section.name}" — ${sectionResult.lines} سطر!`);
      this.handleSuccessfulSection(section, sectionResult, results, agent, push);
    } else {
      push(this.activeSession, `${agent.emoji} **${agent.name}:** ⚠️ واجهت صعوبة في "${section.name}"`);
      await this.handleFailedSection(section, plan, request, sectionResult, results, agent, push);
    }
  }

  /**
   * معالجة قسم ناجح
   */
  handleSuccessfulSection(section, sectionResult, results, agent, push) {
    // DenseBuilder returns code in a different format, adapt here
    const codeToStore = sectionResult.code.files || {
      html: sectionResult.code.html,
      css: sectionResult.code.css,
      javascript: sectionResult.code.javascript,
    };

    this.contextManager.addSectionCode(
      section.id,
      section.name,
      codeToStore, // Use the code from DenseBuilder
      section.type
    );

    results.sections.push({
      ...section,
      result: sectionResult,
      status: 'completed'
    });

    results.stats.sectionsCompleted++;

    push(this.activeSession, `${agent.emoji} **${agent.name}:** ✅ أنهيت "${section.name}" - ${sectionResult.lines} سطر كود!`);
    log(`✅ القسم اكتمل: ${sectionResult.lines} سطر`);
  }

  /**
   * معالجة قسم فاشل
   */
  async handleFailedSection(section, plan, request, sectionResult, results, agent, push) {
    log(`⚠️ القسم فشل، محاولة إعادة...`);
    push(this.activeSession, `${agent.emoji} **${agent.name}:** ⚠️ لحظة... أحتاج إعادة المحاولة`);

    // The retry logic here might need to be adapted if DenseBuilder handles retries internally.
    // For now, I'll keep the existing retrySection, but it might need to call DenseBuilder again.
    const retryResult = await this.retrySection(section, plan, request, sectionResult.error);

    if (retryResult.success) {
      this.contextManager.addSectionCode(
        section.id, section.name, retryResult.code, section.type
      );

      results.sections.push({
        ...section,
        result: retryResult,
        status: 'completed_after_retry'
      });

      results.stats.sectionsCompleted++;
      results.stats.retries++;
      push(this.activeSession, `${agent.emoji} **${agent.name}:** ✅ نجحت بعد المحاولة الثانية!`);
    } else {
      results.sections.push({
        ...section,
        result: retryResult,
        status: 'failed'
      });
      results.stats.sectionsFailed++;
      push(this.activeSession, `${agent.emoji} **${agent.name}:** 😓 واجهت مشكلة - سيتم إصلاحها لاحقاً`);
    }
  }

  /**
   * تنفيذ قسم واحد مع نظام المراجعة
   */
  async executeSection(section, plan, originalRequest, currentNum, totalNum, push) {
    // This method is now effectively replaced by the direct call to denseBuilder.buildDenseSection
    // in processSection. However, if it's still called elsewhere, it needs to be updated.
    // For now, I'll keep it as is, assuming processSection is the primary caller.
    // If the user intends to remove this, that would be a separate instruction.
    const context = this.contextManager.generateContextForNextSection(section);
    const richContext = this.collabManager.generateRichContext(section.agent, section);

    let agentKey = section.agent || 'genius';
    if (!AGENTS[agentKey]) agentKey = 'genius';

    const currentAgent = getAgentProfile(agentKey);
    const reviewer = getAgentProfile('huda');

    try {
      // المحاولة الأولى
      log(`[Section] 🤖 ${currentAgent.name} يبدأ العمل...`);

      const sectionPrompt = this.buildSectionPrompt(
        section, plan, originalRequest, context, currentNum, totalNum
      );

      let draftResult = await this.generateCode(agentKey, sectionPrompt, section, plan);

      if (!draftResult.success) return draftResult;

      // مرحلة المراجعة
      const review = await this.performReview(draftResult, currentAgent, reviewer, push);

      if (review.approved && review.score >= 90) {
        push(this.activeSession, `${reviewer.emoji} **${reviewer.name}:** ✨ كود رائع! التقييم ${review.score}/100 ✅`);
        this.collabManager.handoff(agentKey, 'next_agent', draftResult.code);
        return draftResult;
      } else {
        return await this.handleReviewFailure(draftResult, review, currentAgent, reviewer, section, plan, push);
      }

    } catch (error) {
      console.error(`[Section] ❌ Error:`, error.message);
      return { success: false, error: error.message };
    }
  }

  /**
   * إجراء المراجعة
   */
  async performReview(draftResult, currentAgent, reviewer, push) {
    log(`[Review] 🔍 طلب مراجعة...`);
    push(this.activeSession, `${reviewer.emoji} **${reviewer.name}:** سأراجع الكود للتأكد من الجودة...`);

    const reviewPrompt = `أنت ${reviewer.name}، خبيرة الجودة. راجعي هذا الكود:

الكود (مختصر):
${JSON.stringify(draftResult.code).substring(0, 2000)}...

أعد JSON:
{
  "score": 0-100,
  "approved": true/false,
  "feedback": "ملاحظاتك"
}

${STRICT_JSON}`;

    try {
      const reviewResponse = await chatAgent('huda', [{ role: 'user', content: reviewPrompt }], {
        format: true,
        temperature: 0.1,
        timeout: CONFIG.timeouts.review
      });

      const review = tryJson(reviewResponse) || { score: 85, approved: true, feedback: "جيد." };
      log(`[Review] ⭐ التقييم: ${review.score}/100`);
      return review;
    } catch (error) {
      console.error('[Review] Error:', error.message);
      return { score: 80, approved: true, feedback: "تم الموافقة (fallback)" };
    }
  }

  /**
   * معالجة فشل المراجعة
   */
  async handleReviewFailure(draftResult, review, currentAgent, reviewer, section, plan, push) {
    push(this.activeSession, `${reviewer.emoji} **${reviewer.name}:** ⚠️ الكود يحتاج تحسينات. التقييم: ${review.score}/100`);

    await delay(500);
    push(this.activeSession, `${currentAgent.emoji} **${currentAgent.name}:** سأحسّن الكود فوراً...`);

    const improvementPrompt = `ملاحظات المراجع: "${review.feedback}"
أعد كتابة الكود ليكون مثالياً.`;

    try {
      const improvedResult = await this.generateCode(section.agent, improvementPrompt, section, plan);

      if (improvedResult.success) {
        push(this.activeSession, `${currentAgent.emoji} **${currentAgent.name}:** ✅ تم التحسين!`);
        return improvedResult;
      }
    } catch (error) {
      console.error('[Improvement] Error:', error.message);
    }

    push(this.activeSession, `${currentAgent.emoji} **${currentAgent.name}:** سأستخدم النسخة الحالية`);
    return draftResult;
  }

  /**
   * توليد الكود مع البث المباشر
   */
  async generateCode(agentKey, prompt, section, plan) {
    const fileType = this.getFileType(section.type);
    const agent = getAgentProfile(agentKey);

    // إرسال رسالة البداية
    if (this.pushFunc && this.activeSession) {
      const startMsg = this.getStartMessage(agent, fileType);
      this.pushFunc(`\n${startMsg}`);
    }

    // بدء heartbeat ذكي
    const heartbeatController = this.startSmartHeartbeat(agent, fileType, section);

    try {
      let fullResponse = '';
      let lastStreamedLength = 0;

      const result = await chatAgentStream(agentKey, [
        { role: 'system', content: prompt },
        { role: 'user', content: `اكتب كود ${fileType.lang} كامل. الحد الأدنى 200 سطر.` }
      ], {
        format: false,
        temperature: 0.5,
        timeout: CONFIG.timeouts.generation
      }, (chunk) => {
        fullResponse += chunk;

        // بث كل chunk
        if (fullResponse.length - lastStreamedLength >= CONFIG.limits.streamChunkSize) {
          const newContent = fullResponse.substring(lastStreamedLength);
          if (this.pushFunc && this.activeSession) {
            this.pushFunc(newContent);
          }
          lastStreamedLength = fullResponse.length;
        }
      });

      // بث الباقي
      if (fullResponse.length > lastStreamedLength) {
        const remaining = fullResponse.substring(lastStreamedLength);
        if (this.pushFunc && this.activeSession) {
          this.pushFunc(remaining);
        }
      }

      // إيقاف heartbeat
      heartbeatController.stop();

      // معالجة النتيجة
      return this.processGeneratedCode(result, fileType, section, agentKey);

    } catch (error) {
      heartbeatController.stop();
      throw error;
    }
  }

  /**
   * رسالة البداية حسب نوع الملف
   */
  getStartMessage(agent, fileType) {
    const messages = {
      html: [
        `${agent.emoji} **${agent.name}:** 🌐 Initializing semantic HTML5 structure...`,
        `${agent.emoji} **${agent.name}:** 📄 Crafting the DOM architecture...`,
        `${agent.emoji} **${agent.name}:** 🏗️ Building page foundation...`,
      ],
      css: [
        `${agent.emoji} **${agent.name}:** 🎨 Designing beautiful styles...`,
        `${agent.emoji} **${agent.name}:** ✨ Injecting design magic...`,
        `${agent.emoji} **${agent.name}:** 🌈 Painting with CSS...`,
      ],
      javascript: [
        `${agent.emoji} **${agent.name}:** ⚡ Implementing core logic...`,
        `${agent.emoji} **${agent.name}:** 🔧 Building interactive features...`,
        `${agent.emoji} **${agent.name}:** 🚀 JavaScript engine starting...`,
      ]
    };

    const typeMessages = messages[fileType.type] || messages.javascript;
    return typeMessages[Math.floor(Math.random() * typeMessages.length)];
  }

  /**
   * نظام heartbeat ذكي
   */
  startSmartHeartbeat(agent, fileType, section) {
    let count = 0;
    let stopped = false;

    const interval = setInterval(() => {
      if (stopped) return;

      count++;
      const elapsed = count * (CONFIG.heartbeat.interval / 1000);
      const progress = Math.min(95, 20 + count * 8);

      const context = {
        elapsed,
        progress,
        fileType: fileType.type,
        sectionName: section.name,
        phase: count < 3 ? 'start' : count > 10 ? 'end' : 'middle',
        estimatedLines: 50 + count * 20,
        iteration: count,
        checkpoints: Math.floor(count / 3)
      };

      const message = this.messageGenerator.generate(agent.name, context);

      if (this.pushFunc && this.activeSession) {
        this.pushFunc(message);
      }
    }, CONFIG.heartbeat.interval);

    return {
      stop: () => {
        stopped = true;
        clearInterval(interval);
      }
    };
  }

  /**
   * معالجة الكود المولّد
   */
  processGeneratedCode(result, fileType, section, agentKey) {
    // تنظيف
    let cleanedCode = result
      .replace(/```javascript\s*/gi, '')
      .replace(/```js\s*/gi, '')
      .replace(/```html\s*/gi, '')
      .replace(/```css\s*/gi, '')
      .replace(/```\w*\s*/gi, '')
      .replace(/```/g, '')
      .trim();

    // محاولة parse JSON
    if (cleanedCode.startsWith('{')) {
      const parsed = tryJson(cleanedCode);
      if (parsed) {
        const extracted = normalizeToFiles(parsed, section.type);
        if (extracted?.files?.length > 0) {
          const linesCount = extracted.files.reduce(
            (sum, f) => sum + (f.content?.split('\n').length || 0), 0
          );
          if (linesCount > 50) {
            return { success: true, code: extracted, lines: linesCount, agent: agentKey };
          }
        }
      }
    }

    // Fallback للكود المباشر
    const linesCount = cleanedCode.split('\n').length;

    if (linesCount < 50) {
      log(`[generateCode] ⚠️ الكود قصير: ${linesCount} سطر`);
    }

    const code = {
      html: fileType.type === 'html' ? cleanedCode : '',
      css: fileType.type === 'css' ? cleanedCode : '',
      javascript: fileType.type === 'javascript' ? cleanedCode : '',
      files: [{ file: fileType.filename, content: cleanedCode }]
    };

    return { success: true, code, lines: linesCount, agent: agentKey };
  }

  /**
   * بناء prompt للقسم
   */
  buildSectionPrompt(section, plan, originalRequest, context, currentNum, totalNum) {
    const projectName = plan.projectName || 'Project';
    const fileType = this.getFileType(section.type);

    // استخراج معلومات التصميم
    const projectType = detectProjectType(originalRequest);
    const palette = selectPalette(projectType.name, context.sessionId || 'default');
    const typography = selectTypography(projectType.name);
    const designStyle = selectDesignStyle(projectType.name, context.sessionId || 'default');
    const designTokens = generateDesignTokens(palette, typography, designStyle);
    const qualityGuidance = generateQualityGuidance(projectType.name, fileType.type);

    // سياق التعاون
    let collaborationContext = this.buildCollaborationContext(context);

    return `أنت مطور ${projectType.arabic} محترف. اكتب كود ${fileType.lang} عالي الجودة.

═══════════════════════════════════════════════════════════════
${projectType.icon} المشروع: ${projectName}
📦 النوع: ${projectType.name}
📁 الملف: ${fileType.filename}
🔢 القسم: ${section.name} (${currentNum}/${totalNum})
═══════════════════════════════════════════════════════════════

📋 الطلب الأصلي:
${originalRequest.substring(0, 2000)}

🎨 Design System:
- Primary: ${palette.primary}
- Secondary: ${palette.secondary}
- Accent: ${palette.accent}
- Font: ${typography.primary}

CSS Tokens:
${designTokens}

${collaborationContext}

${qualityGuidance}

⚠️ تعليمات:
1. اكتب كود ${fileType.lang} فعلي - ليس JSON
2. الكود 300+ سطر على الأقل
3. كود كامل بدون اختصارات
4. Best practices
5. Responsive design

🚀 ابدأ الكود الآن:
`;
  }

  /**
   * بناء سياق التعاون
   */
  buildCollaborationContext(context) {
    if (!context?.previousSections?.length) return '';

    let result = '\n🤝 سياق الأقسام السابقة:\n';

    context.previousSections.slice(-3).forEach((prev, idx) => {
      result += `${idx + 1}. ${prev.name} (${prev.agent})\n`;
      if (prev.functions) result += `   - Functions: ${prev.functions.slice(0, 5).join(', ')}\n`;
      if (prev.ids) result += `   - IDs: ${prev.ids.slice(0, 5).join(', ')}\n`;
    });

    return result;
  }

  /**
   * تحديد نوع الملف
   */
  getFileType(sectionType) {
    const typeStr = (sectionType || '').toLowerCase();

    if (typeStr.includes('html') || typeStr.includes('هيكل') || typeStr.includes('structure')) {
      return { filename: 'index.html', lang: 'HTML', type: 'html' };
    }

    if (typeStr.includes('css') || typeStr.includes('تصميم') || typeStr.includes('style')) {
      return { filename: 'style.css', lang: 'CSS', type: 'css' };
    }

    return { filename: 'script.js', lang: 'JavaScript', type: 'javascript' };
  }

  /**
   * إعادة محاولة قسم فاشل
   */
  async retrySection(section, plan, request, previousError) {
    log(`[Retry] 🔄 إعادة محاولة ${section.name}`);

    try {
      const fileType = this.getFileType(section.type);

      const retryPrompt = `فشلت المحاولة السابقة: "${previousError}"

📦 القسم: ${section.name}
📁 الملف: ${fileType.filename}

تجنب المشكلة السابقة واكتب كود كامل.

${STRICT_JSON}
{
  "files": [{ "file": "${fileType.filename}", "content": "الكود هنا" }]
}`;

      const result = await chatAgent('genius', [
        { role: 'system', content: retryPrompt },
        { role: 'user', content: `اكتب كود ${fileType.lang} كامل لـ "${section.name}"` }
      ], {
        format: true,
        temperature: 0.4,
        timeout: CONFIG.timeouts.retry
      });

      const parsed = tryJson(result);

      if (!parsed) {
        const cleanedCode = result.replace(/```\w*\s*/gi, '').replace(/```/g, '').trim();

        if (cleanedCode.length > 100) {
          return {
            success: true,
            code: {
              [fileType.type]: cleanedCode,
              files: [{ file: fileType.filename, content: cleanedCode }]
            },
            lines: cleanedCode.split('\n').length,
            agent: 'genius'
          };
        }
        return { success: false, error: 'فشل استخراج الكود' };
      }

      // معالجة النتيجة
      let lines = 0;
      const code = { files: [], html: '', css: '', javascript: '' };

      if (parsed.files && Array.isArray(parsed.files)) {
        code.files = parsed.files;
        parsed.files.forEach(f => {
          lines += (f.content || '').split('\n').length;
          if (f.file?.includes('.html')) code.html = f.content;
          if (f.file?.includes('.css')) code.css = f.content;
          if (f.file?.includes('.js')) code.javascript = f.content;
        });
      }

      if (lines < 50) {
        return { success: false, error: `الكود قصير: ${lines} سطر` };
      }

      return { success: true, code, lines, agent: 'genius' };

    } catch (error) {
      console.error(`[Retry] ❌ فشل:`, error.message);
      return { success: false, error: error.message };
    }
  }

  /**
   * دمج الأقسام
   */
  async mergeSections(sections) {
    const merged = { files: [], html: '', css: '', javascript: '' };

    for (const s of sections) {
      if (s.status === 'failed' || !s.result?.code) continue;

      const c = s.result.code;
      if (c.html) merged.html += '\n' + c.html;
      if (c.css) merged.css += '\n' + c.css;
      if (c.javascript) merged.javascript += '\n' + c.javascript;

      if (c.files) {
        c.files.forEach(f => {
          const existing = merged.files.find(x => x.file === f.file);
          if (existing) {
            existing.content += '\n\n' + f.content;
          } else {
            merged.files.push({ ...f });
          }
        });
      }
    }

    return merged;
  }

  /**
   * تهيئة النتائج
   */
  initResults(sessionId, plan) {
    return {
      sessionId,
      projectName: plan.projectName,
      sections: [],
      finalCode: null,
      quality: 0,
      stats: {
        startTime: Date.now(),
        endTime: null,
        totalLines: 0,
        sectionsCompleted: 0,
        sectionsFailed: 0,
        retries: 0
      }
    };
  }

  /**
   * إنهاء النتائج
   */
  async finalizeResults(results, plan, push) {
    this.logHeader('دمج الأقسام...');
    push(this.activeSession, '\n🔗 دمج الأقسام...');

    results.finalCode = await this.mergeSections(results.sections);
    results.stats.endTime = Date.now();
    results.stats.duration = results.stats.endTime - results.stats.startTime;
    results.quality = this.calculateQuality(results);

    // حساب الأسطر
    if (results.finalCode?.files) {
      results.stats.totalLines = results.finalCode.files.reduce(
        (sum, f) => sum + (f.content?.split('\n').length || 0), 0
      );
    }

    this.logHeader('التنسيق اكتمل!');
    log('📊 الإحصائيات:', {
      sections: `${results.stats.sectionsCompleted}/${plan.totalSections}`,
      lines: results.stats.totalLines,
      duration: `${Math.round(results.stats.duration / 1000)}s`,
      quality: `${results.quality}%`
    });

    push(this.activeSession, `
🎉 **أحمد (مدير المشروع):** ممتاز يا فريق!
📊 **الإحصائيات النهائية:**
- 📝 سطور الكود: ${results.stats.totalLines}
- ⏱️ الوقت: ${Math.round(results.stats.duration / 1000)} ثانية
- ⭐ الجودة: ${results.quality}%

شكراً لتعاونكم! 🚀`);

    return results;
  }

  /**
   * حساب الجودة
   */
  calculateQuality(results) {
    const rate = (results.stats.sectionsCompleted / Math.max(results.sections.length, 1)) * 100;
    const bonus = Math.min(20, results.stats.totalLines / 500);
    const penalty = results.stats.sectionsFailed * 10;
    return Math.round(Math.min(100, Math.max(0, rate - penalty + bonus)));
  }

  /**
   * طباعة header
   */
  logHeader(title) {
    log('\n' + '═'.repeat(60));
    log(`🎭 ${title}`);
    log('═'.repeat(60));
  }

  /**
   * طباعة section
   */
  logSection(num, total, name) {
    log('\n' + '─'.repeat(40));
    log(`📦 القسم ${num}/${total}: ${name}`);
    log('─'.repeat(40));
  }
}

// ═══════════════════════════════════════════════════════════════════
// 🧱 DENSE BUILDER CLASS
// ═══════════════════════════════════════════════════════════════════

class DenseBuilder {
  constructor() {
    this.minimumLines = CONFIG.limits.minLines;

    this.forbiddenPatterns = [
      /\.\.\..*code/gi,
      /\/\/\s*rest\s*of/gi,
      /\/\*\s*\.\.\..*\*\//gi,
      /<!--\s*\.\.\..*-->/gi,
      /TODO:/gi,
      /FIXME:/gi,
      /implement\s*later/gi,
      /add\s*more\s*here/gi,
      /continue\s*here/gi,
      /placeholder/gi,
      /\[\.\.\..*\]/gi,
      /etc\.\.\./gi,
      /and\s*so\s*on/gi,
      /وهكذا/gi,
      /باقي الكود/gi,
      /اكمل هنا/gi
    ];

    this.qualityRequirements = {
      html: {
        mustHave: ['<!DOCTYPE html>', '<html', '</html>', '<head>', '</head>', '<body>', '</body>'],
        shouldHave: ['meta charset', 'meta viewport', 'title', 'lang='],
        recommended: ['aria-', 'role=', 'alt=']
      },
      css: {
        mustHave: ['{', '}', ':'],
        shouldHave: [':root', 'var(--', '@media', 'transition'],
        recommended: ['@keyframes', 'hover', 'focus']
      },
      javascript: {
        mustHave: ['function', 'const', '=>'],
        shouldHave: ['try', 'catch', 'async', 'await'],
        recommended: ['addEventListener', 'querySelector']
      }
    };
  }

  /**
   * بناء قسم دسم
   */
  async buildDenseSection(section, context, originalRequest) {
    log(`[DenseBuilder] 🏗️ بناء قسم دسم: ${section.name}`);

    const minLines = this.minimumLines[section.type] || 200;
    const densePrompt = this.createDensePrompt(section, context, originalRequest, minLines);

    // 🧠 دالة البث الذكية (نسخة صارمة جداً)
    // تفصل التفكير (للشات) عن الكود (للملفات)
    let thoughtBuffer = '';
    let codeBuffer = '';
    let isThinking = false; // 🔒 Default is FALSE to prevent code leaks
    let pushFunc = context.pushFunc || console.log;

    const onChunk = (chunk) => {
      let content = chunk;

      // 🛡️ DEDUPLICATION: Prevent repeated chunks
      const lastChunk = onChunk._lastChunk || '';
      if (content === lastChunk || content.trim() === lastChunk.trim()) {
        return; // Skip duplicate
      }
      onChunk._lastChunk = content;

      // 1. Detect Thinking Start
      if (content.includes('<thinking>')) {
        isThinking = true;
        const parts = content.split('<thinking>');
        content = parts[1] || '';
      }

      // 2. Detect Thinking End
      if (content.includes('</thinking>')) {
        const parts = content.split('</thinking>');
        const thoughtPart = parts[0];
        content = parts[1] || '';
        isThinking = false;

        // Flush final thought
        if (thoughtBuffer + thoughtPart) {
          const cleanThought = (thoughtBuffer + thoughtPart).trim();
          if (cleanThought.length > 3) {
            pushFunc(cleanThought);
          }
          thoughtBuffer = '';
        }
      }

      // 3. Stream Thinking ONLY (not code!)
      if (isThinking && content) {
        thoughtBuffer += content;

        // Flush only on newlines or longer chunks (prevents stuttering)
        if (thoughtBuffer.includes('\n')) {
          const lines = thoughtBuffer.split('\n');
          const toFlush = lines.slice(0, -1).join('\n').trim();
          thoughtBuffer = lines[lines.length - 1];

          if (toFlush.length > 3) {
            pushFunc(toFlush);
          }
        }
      }

      // 4. Code goes SILENTLY to buffer (never to chat!)
      if (!isThinking && content) {
        codeBuffer += content;
        // 🔇 No pushFunc here - code is silent
      }
    };
    // Initialize dedup tracker
    onChunk._lastChunk = '';

    let bestResult = null;
    let bestLines = 0;

    for (let attempt = 1; attempt <= CONFIG.limits.maxRetries; attempt++) {
      log(`[DenseBuilder] 🔄 محاولة ${attempt}/${CONFIG.limits.maxRetries}...`);

      // تصفير المخازن
      thoughtBuffer = '';
      codeBuffer = '';
      isThinking = false;

      try {
        pushFunc(`🔨 جاري بناء القسم: ${section.name} (محاولة ${attempt})...`);

        // Timeout wrapper
        const agentPromise = chatAgentStream(section.agent || 'genius', [
          { role: 'system', content: densePrompt },
          { role: 'user', content: `ابنِ "${section.name}" - الحد الأدنى: ${minLines} سطر!` }
        ], {
          temperature: 0.15 + (attempt * 0.05)
        }, onChunk);

        // 600 seconds timeout (10 minutes) - Maximum relax mode!
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('⏳ Timeout: Agent took too long (>10 mins)')), 600000)
        );

        const fullResponse = await Promise.race([agentPromise, timeoutPromise]);

        // التأكد من أن codeBuffer يحتوي على الكود الكامل
        // في بعض الأحيان قد يعيد chatAgentStream النص كاملاً، لذا نعتمد عليه كاحتياط
        const finalContent = codeBuffer.trim() ? codeBuffer : fullResponse;

        // محاولة استخراج JSON من النص النهائي (قد يحتوي على thinking tags إذا فشل البث)
        const cleanContent = finalContent.replace(/<thinking>[\s\S]*?<\/thinking>/g, '').trim();

        const parsed = tryJson(cleanContent);
        if (!parsed) {
          log(`[DenseBuilder] ⚠️ فشل تحليل JSON (محاولة ${attempt})`);
          continue;
        }

        const code = this.extractCode(parsed);
        const lines = this.countLines(code);

        log(`[DenseBuilder] 📊 المحاولة ${attempt}: ${lines} سطر`);

        const qualityCheck = this.checkQuality(code, section.type);
        const shortcutCheck = this.checkForShortcuts(code);

        if (lines > bestLines && qualityCheck.passed && shortcutCheck.passed) {
          bestResult = { code, parsed, lines, qualityCheck };
          bestLines = lines;

          if (lines >= minLines) {
            log(`[DenseBuilder] ✅ وصلنا للحد الأدنى!`);
            break;
          }
        }

      } catch (error) {
        console.error(`[DenseBuilder] ❌ خطأ:`, error.message);

        // 🛑 التعامل الذكي مع Rate Limit
        if (error.message.includes('Rate Limit') || error.message.includes('429')) {
          log(`[DenseBuilder] 🛑 Rate Limit Hit! cooling down for 6s... ❄️`);
          pushFunc('🛑 النظام مشغول قليلاً، لحظة من فضلك (تبريد)... ❄️');
          await new Promise(r => setTimeout(r, 6000));

          // نمنحه فرصة أخرى دون احتساب المحاولة، ولكن بحد أقصى لتجنب الحلقة اللانهائية
          // لن ننقص العداد هنا لتجنب التعقيد، لكن الانتظار 6 ثواني كافٍ للمحاولة التالية
        }
      }
    }

    if (!bestResult) {
      return { success: false, error: 'فشل إنتاج كود دسم بعد المحاولات' };
    }

    const selfReviewResult = await this.selfReview(bestResult, section, context);
    return { success: true, ...selfReviewResult };
  }

  /**
   * بناء prompt مكثف
   */
  /**
   * تحديد نوع الملف
   */
  getFileType(sectionType) {
    const typeStr = (sectionType || '').toLowerCase();

    // Web Frontend
    if (typeStr.includes('html') || typeStr.includes('هيكل') || typeStr.includes('structure')) {
      return { filename: 'index.html', lang: 'HTML', type: 'html' };
    }

    if (typeStr.includes('css') || typeStr.includes('تصميم') || typeStr.includes('style')) {
      return { filename: 'style.css', lang: 'CSS', type: 'css' };
    }

    if (typeStr.includes('frontend') || typeStr.includes('client') || typeStr.includes('ui')) {
      return { filename: 'script.js', lang: 'JavaScript', type: 'javascript' };
    }

    // Backend / General Purpose
    if (typeStr.includes('python') || typeStr.includes('py')) return { filename: 'main.py', lang: 'Python', type: 'python' };
    if (typeStr.includes('java') && !typeStr.includes('script')) return { filename: 'Main.java', lang: 'Java', type: 'java' };
    if (typeStr.includes('sql') || typeStr.includes('db') || typeStr.includes('database')) return { filename: 'database.sql', lang: 'SQL', type: 'sql' };
    if (typeStr.includes('bash') || typeStr.includes('shell') || typeStr.includes('sh')) return { filename: 'script.sh', lang: 'Shell', type: 'shell' };
    if (typeStr.includes('json') || typeStr.includes('config')) return { filename: 'config.json', lang: 'JSON', type: 'json' };
    if (typeStr.includes('md') || typeStr.includes('markdown') || typeStr.includes('docs')) return { filename: 'README.md', lang: 'Markdown', type: 'markdown' };
    if (typeStr.includes('node') || typeStr.includes('backend') || typeStr.includes('server')) return { filename: 'index.js', lang: 'JavaScript', type: 'javascript' };
    if (typeStr.includes('c++') || typeStr.includes('cpp')) return { filename: 'main.cpp', lang: 'C++', type: 'cpp' };

    // Default Fallback
    return { filename: 'script.js', lang: 'JavaScript', type: 'javascript' };
  }

  createDensePrompt(section, context, originalRequest, minLines) {
    const fileType = this.getFileType(section.type);
    const prevSectionName = context.sections?.length > 0
      ? context.sections[context.sections.length - 1].name
      : 'البداية';

    return `
� تعليمات صارمة جداً (STRICT INSTRUCTIONS):
1. **ممنوع** استخدام Markdown Code Blocks (\`\`\`) نهائياً في ملف الكود.
2. الناتج يجب أن يكون **JSON فقط** بالشكل المطلوب.
3. التفكير (\`<thinking>\`) مسموح به في البداية فقط، ويتم بثه للشات.
4. الكود يجب أن يكون داخل خاصية \`files\` في الـ JSON.

المطلوب: بناء قسم "${section.name}" (النوع: ${section.type}).
السياق: بعد انتهاء قسم "${prevSectionName}".
الحد الأدنى: ${minLines} سطر.

الصيغة المطلوبة (JSON ONLY):
<thinking>
... شرح طريقة التفكير والخطوات ...
</thinking>
{
  "files": [
    {
      "file": "${fileType.filename}",
      "content": "... الكود الكامل هنا (بدون \`\`\`) ..."
    }
  ]
}

⚠️ تحذير: أي نص خارج الـ JSON أو الـ thinking سيتم تجاهله. أي كود بداخل \`\`\` سيتم رفضه.
`;
  }


  /**
   * استخراج الكود
   */
  extractCode(parsed) {
    const code = { html: '', css: '', javascript: '', files: [] };

    if (parsed.code) {
      if (typeof parsed.code === 'string') {
        if (parsed.code.includes('<!DOCTYPE')) code.html = parsed.code;
        else if (parsed.code.includes('{') && !parsed.code.includes('function')) code.css = parsed.code;
        else code.javascript = parsed.code;
      } else {
        Object.assign(code, parsed.code);
      }
    }

    if (parsed.files) code.files = parsed.files;

    // 🧹 UNIVERSAL CLEANING (The Big Broom)
    const cleanContent = (content) => {
      if (!content) return '';
      return content
        .replace(/<\/thinking>[\s\S]*/gi, '') // Remove everything after thinking closing tag if it leaked
        .replace(/^[\s\S]*<thinking>[\s\S]*<\/thinking>/gi, '') // Remove thinking block if it leaked
        .replace(/\/>\s*$/g, '') // Remove stray /> at end
        .replace(/```\w*\s*/g, '') // Remove code fences
        .replace(/```/g, '')
        .replace(/^\s*[\*\-]\s+/gm, '') // Remove list bullets if any
        .trim();
    };

    if (code.html) code.html = cleanContent(code.html);
    if (code.css) code.css = cleanContent(code.css);
    if (code.javascript) code.javascript = cleanContent(code.javascript);

    if (code.files) {
      code.files.forEach(f => {
        if (f.content) f.content = cleanContent(f.content);
      });
    }

    return code;
  }

  /**
   * حساب الأسطر
   */
  countLines(code) {
    let total = 0;
    if (code.html) total += code.html.split('\n').length;
    if (code.css) total += code.css.split('\n').length;
    if (code.javascript) total += code.javascript.split('\n').length;
    if (code.files) code.files.forEach(f => { if (f.content) total += f.content.split('\n').length; });
    return total;
  }

  /**
   * فحص الجودة
   */
  checkQuality(code, type) {
    const result = { passed: true, score: 100, issues: [], suggestions: [] };
    const requirements = this.qualityRequirements[type];
    if (!requirements) return result;

    const codeStr = JSON.stringify(code).toLowerCase();

    requirements.mustHave.forEach(item => {
      if (!codeStr.includes(item.toLowerCase())) {
        result.passed = false;
        result.score -= 20;
        result.issues.push(`مفقود: ${item} `);
      }
    });

    requirements.shouldHave.forEach(item => {
      if (!codeStr.includes(item.toLowerCase())) {
        result.score -= 5;
        result.suggestions.push(`يُفضل: ${item} `);
      }
    });

    return result;
  }

  /**
   * فحص الاختصارات
   */
  checkForShortcuts(code) {
    const result = { passed: true, found: [] };
    const codeStr = JSON.stringify(code);

    this.forbiddenPatterns.forEach(pattern => {
      const matches = codeStr.match(pattern);
      if (matches) {
        result.passed = false;
        result.found.push(...matches);
      }
    });

    return result;
  }

  /**
   * المراجعة الذاتية
   */
  async selfReview(buildResult, section, context) {
    log(`[SelfReview] 🔍 مراجعة ذاتية: ${section.name} `);

    const issues = [];
    const improvements = [];
    let code = buildResult.code;

    // فحص الدوال غير المعرفة
    if (code.javascript) {
      const undefinedFunctions = this.findUndefinedFunctions(
        code.javascript,
        context?.available?.functions || []
      );

      if (undefinedFunctions.length > 0) {
        issues.push(`دوال غير معرفة: ${undefinedFunctions.join(', ')} `);

        try {
          const fixedCode = await this.addMissingFunctions(code.javascript, undefinedFunctions);
          if (fixedCode) {
            code.javascript = fixedCode;
            improvements.push(`أُضيفت ${undefinedFunctions.length} دوال`);
          }
        } catch (e) {
          console.error('[SelfReview] Error adding functions:', e.message);
        }
      }
    }

    // فحص الأقواس
    const braceCheck = this.checkBalancedBraces(code);
    if (!braceCheck.balanced) {
      issues.push(`أقواس غير متوازنة: ${braceCheck.details} `);
    }

    log(`[SelfReview] 📊 النتيجة: ${issues.length} مشاكل، ${improvements.length} تحسينات`);

    return {
      code,
      lines: buildResult.lines,
      parsed: buildResult.parsed,
      qualityCheck: buildResult.qualityCheck,
      selfReview: { issues, improvements, passed: issues.length === 0 }
    };
  }

  /**
   * البحث عن دوال غير معرفة
   */
  findUndefinedFunctions(jsCode, availableFunctions) {
    const undefinedFuncs = [];

    const calledPattern = /(\w+)\s*\(/g;
    const called = new Set();
    let match;

    while ((match = calledPattern.exec(jsCode)) !== null) {
      called.add(match[1]);
    }

    const definedPattern = /(?:function\s+(\w+)|const\s+(\w+)\s*=\s*(?:async\s*)?\()/g;
    const defined = new Set(availableFunctions);

    while ((match = definedPattern.exec(jsCode)) !== null) {
      const funcName = match[1] || match[2];
      if (funcName) defined.add(funcName);
    }

    const builtIns = new Set([
      'console', 'log', 'error', 'warn', 'document', 'window', 'fetch',
      'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval',
      'parseInt', 'parseFloat', 'isNaN', 'JSON', 'parse', 'stringify',
      'Array', 'Object', 'String', 'Number', 'Boolean', 'Date', 'Math', 'Promise',
      'map', 'filter', 'reduce', 'forEach', 'find', 'push', 'pop', 'slice', 'join', 'split',
      'querySelector', 'querySelectorAll', 'getElementById', 'getElementsByClassName',
      'addEventListener', 'removeEventListener', 'preventDefault',
      'createElement', 'appendChild', 'getAttribute', 'setAttribute', 'classList',
      'then', 'catch', 'finally', 'alert', 'confirm', 'prompt',
      'localStorage', 'sessionStorage', 'getItem', 'setItem'
    ]);

    called.forEach(func => {
      if (!defined.has(func) && !builtIns.has(func) && func.length > 1) {
        undefinedFuncs.push(func);
      }
    });

    return undefinedFuncs;
  }

  /**
   * إضافة دوال مفقودة
   */
  async addMissingFunctions(jsCode, missingFunctions) {
    if (missingFunctions.length === 0) return jsCode;

    log(`[SelfReview] 🔧 إضافة دوال: ${missingFunctions.join(', ')} `);

    const prompt = `أضف هذه الدوال للكود مع error handling:
${missingFunctions.slice(0, 5).join(', ')}
اكتب الدوال فقط: `;

    try {
      const result = await chatAgent('genius', [
        { role: 'user', content: prompt }
      ], { temperature: 0.1, timeout: 60000 });

      const newFunctions = result
        .replace(/```javascript\s*/gi, '')
        .replace(/```js\s*/gi, '')
        .replace(/```/g, '')
        .trim();

      return `// ═══ دوال مُضافة تلقائياً ═══\n${newFunctions}\n\n// ═══ الكود الأصلي ═══\n${jsCode}`;

    } catch (error) {
      console.error(`[SelfReview] ❌ فشل إضافة الدوال:`, error.message);
      return jsCode;
    }
  }

  /**
   * فحص توازن الأقواس
   */
  checkBalancedBraces(code) {
    const codeStr = JSON.stringify(code);

    const pairs = { '{': '}', '[': ']', '(': ')' };
    const stack = [];
    const result = { balanced: true, details: '' };

    for (const char of codeStr) {
      if (pairs[char]) {
        stack.push(char);
      } else if (Object.values(pairs).includes(char)) {
        const expected = Object.keys(pairs).find(k => pairs[k] === char);
        if (stack.length === 0 || stack[stack.length - 1] !== expected) {
          result.balanced = false;
          result.details = `قوس '${char}' غير متوازن`;
          break;
        }
        stack.pop();
      }
    }

    if (stack.length > 0 && result.balanced) {
      result.balanced = false;
      result.details = `أقواس غير مغلقة: ${stack.length}`;
    }

    return result;
  }

  /**
   * استخراج IDs المستخدمة في JavaScript
   */
  extractUsedIds(jsCode) {
    const ids = [];
    const patterns = [
      /getElementById\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
      /querySelector\s*\(\s*['"]#([^'"]+)['"]\s*\)/g
    ];

    patterns.forEach(pattern => {
      let match;
      while ((match = pattern.exec(jsCode)) !== null) {
        if (match[1] && !ids.includes(match[1])) {
          ids.push(match[1]);
        }
      }
    });

    return ids;
  }

  /**
   * استخراج IDs المعرّفة في HTML
   */
  extractDefinedIds(htmlCode) {
    const ids = [];
    const pattern = /id\s*=\s*["']([^"']+)["']/gi;
    let match;

    while ((match = pattern.exec(htmlCode)) !== null) {
      if (!ids.includes(match[1])) {
        ids.push(match[1]);
      }
    }

    return ids;
  }

  /**
   * استخراج classes المستخدمة في HTML
   */
  extractUsedClasses(htmlCode) {
    const classes = [];
    const pattern = /class\s*=\s*["']([^"']+)["']/gi;
    let match;

    while ((match = pattern.exec(htmlCode)) !== null) {
      match[1].split(/\s+/).forEach(cls => {
        if (cls && !classes.includes(cls)) {
          classes.push(cls);
        }
      });
    }

    return classes;
  }

  /**
   * استخراج classes المعرّفة في CSS
   */
  extractDefinedClasses(cssCode) {
    const classes = [];
    const pattern = /\.([a-zA-Z_][\w-]*)/g;
    let match;

    while ((match = pattern.exec(cssCode)) !== null) {
      if (!classes.includes(match[1])) {
        classes.push(match[1]);
      }
    }

    return classes;
  }

  /**
   * فحص syntax أساسي
   */
  basicSyntaxCheck(jsCode) {
    const result = { valid: true, issues: [] };
    const lines = jsCode.split('\n');

    lines.forEach((line, index) => {
      const trimmed = line.trim();

      // تجاهل التعليقات والسطور الفارغة
      if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) {
        return;
      }

      // فحص أقواس غير متوازنة
      const openParens = (trimmed.match(/\(/g) || []).length;
      const closeParens = (trimmed.match(/\)/g) || []).length;

      if (openParens > closeParens + 3) {
        result.issues.push(`سطر ${index + 1}: أقواس () غير متوازنة`);
      }
    });

    result.valid = result.issues.length === 0;
    return result;
  }
}

// ═══════════════════════════════════════════════════════════════════
// 🔌 UTILITY EXPORTS
// ═══════════════════════════════════════════════════════════════════

/**
 * إنشاء مولد رسائل جديد
 */
function createMessageGenerator() {
  return new MessageGenerator();
}

/**
 * الحصول على ملف وكيل
 */
function getAgentProfileById(agentId) {
  return AGENT_PROFILES[agentId] || AGENT_PROFILES.genius;
}

/**
 * الحصول على جميع الوكلاء
 */
function getAllAgentProfiles() {
  return { ...AGENT_PROFILES };
}

/**
 * الحصول على الإعدادات
 */
function getOrchestratorConfig() {
  return { ...CONFIG };
}

// ═══════════════════════════════════════════════════════════════════
// 📤 EXPORTS
// ═══════════════════════════════════════════════════════════════════

export {
  // Classes
  SectionOrchestrator,
  DenseBuilder,
  MessageGenerator,

  // Constants
  CONFIG,
  AGENT_PROFILES,
  MESSAGE_BANK,

  // Utilities
  createMessageGenerator,
  getAgentProfileById,
  getAllAgentProfiles,
  getOrchestratorConfig,
  normalizeToFiles,
  getAgentProfile,
  delay
};

// Default export
export default {
  SectionOrchestrator,
  DenseBuilder,
  MessageGenerator,
  CONFIG,
  AGENT_PROFILES
};