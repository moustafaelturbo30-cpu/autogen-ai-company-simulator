// server/core/legendary-thinking.js
// ═══════════════════════════════════════════════════════════════════════════
// 🧠 LEGENDARY THINKING ENGINE - محرك التفكير الأسطوري
// ═══════════════════════════════════════════════════════════════════════════
// يقوم بتحليل عميق، بحث، تفكير متعدد المراحل

import { log } from '../utils/logging.js';
import { chatAgent } from './llm.js';

// ═══════════════════════════════════════════════════════════════════════════
// 🔍 REQUEST ANALYZER - محلل الطلبات المتقدم
// ═══════════════════════════════════════════════════════════════════════════

/**
 * 🔍 تحليل طلب المستخدم بعمق
 * يستخرج كل المعلومات الممكنة من الطلب
 */
export function analyzeRequest(userRequest) {
    const analysis = {
        original: userRequest,
        timestamp: Date.now(),

        // نوع المشروع
        projectType: detectProjectType(userRequest),

        // مستوى التعقيد
        complexity: detectComplexity(userRequest),

        // المتطلبات الصريحة
        explicitRequirements: extractExplicitRequirements(userRequest),

        // المتطلبات الضمنية
        implicitRequirements: inferImplicitRequirements(userRequest),

        // التقنيات المطلوبة
        technologies: detectTechnologies(userRequest),

        // الميزات المطلوبة
        features: extractFeatures(userRequest),

        // قيود المشروع
        constraints: detectConstraints(userRequest),

        // أولويات
        priorities: detectPriorities(userRequest),

        // الجمهور المستهدف
        targetAudience: detectTargetAudience(userRequest)
    };

    log(`[LegendaryThinking] 🔍 تحليل الطلب: ${analysis.projectType.name} (${analysis.complexity.level})`);

    return analysis;
}

/**
 * 🎯 تحديد نوع المشروع بدقة عالية
 */
export function detectProjectType(request) {
    const lower = request.toLowerCase();

    const projectTypes = [
        // منصات معقدة
        {
            patterns: /منصة\s*(تعليم|تعلم|كورسات|دورات)|coursera|udemy|learning\s*platform/i,
            type: 'learning_platform',
            name: 'منصة تعليمية',
            complexity: 'legendary',
            requiredFeatures: ['auth', 'courses', 'videos', 'quizzes', 'certificates', 'payments', 'dashboard']
        },
        {
            patterns: /منصة\s*(تواصل|اجتماعي)|social\s*(media|network)|facebook|twitter/i,
            type: 'social_platform',
            name: 'منصة تواصل اجتماعي',
            complexity: 'legendary',
            requiredFeatures: ['auth', 'profiles', 'posts', 'comments', 'likes', 'followers', 'messaging', 'notifications']
        },
        {
            patterns: /متجر|ستور|e-?commerce|shop|online\s*store|سوق|marketplace/i,
            type: 'ecommerce',
            name: 'متجر إلكتروني',
            complexity: 'complex',
            requiredFeatures: ['auth', 'products', 'cart', 'checkout', 'payments', 'orders', 'reviews']
        },
        {
            patterns: /dashboard|لوحة\s*(تحكم|قيادة)|admin\s*panel|إدارة/i,
            type: 'dashboard',
            name: 'لوحة تحكم',
            complexity: 'complex',
            requiredFeatures: ['auth', 'charts', 'tables', 'filters', 'reports', 'settings']
        },
        {
            patterns: /crm|إدارة\s*(عملاء|علاقات)/i,
            type: 'crm',
            name: 'نظام إدارة العملاء',
            complexity: 'complex',
            requiredFeatures: ['auth', 'contacts', 'deals', 'tasks', 'calendar', 'reports']
        },

        // ألعاب
        {
            patterns: /لعبة|game|gaming|play/i,
            type: 'game',
            name: 'لعبة',
            complexity: 'complex',
            requiredFeatures: ['canvas', 'game_loop', 'sprites', 'collision', 'scoring', 'levels']
        },

        // تطبيقات
        {
            patterns: /تطبيق\s*(موبايل|جوال|هاتف)|mobile\s*app|android|ios/i,
            type: 'mobile_app',
            name: 'تطبيق موبايل',
            complexity: 'complex',
            requiredFeatures: ['responsive', 'pwa', 'offline', 'push_notifications']
        },
        {
            patterns: /تطبيق|app|application|برنامج/i,
            type: 'web_app',
            name: 'تطبيق ويب',
            complexity: 'medium',
            requiredFeatures: ['auth', 'crud', 'responsive']
        },

        // مواقع
        {
            patterns: /مدونة|blog|بلوق/i,
            type: 'blog',
            name: 'مدونة',
            complexity: 'medium',
            requiredFeatures: ['posts', 'categories', 'comments', 'search']
        },
        {
            patterns: /محفظة|portfolio|أعمالي|معرض/i,
            type: 'portfolio',
            name: 'محفظة أعمال',
            complexity: 'simple',
            requiredFeatures: ['hero', 'projects', 'about', 'contact']
        },
        {
            patterns: /landing\s*page|صفحة\s*(هبوط|تسويق)/i,
            type: 'landing_page',
            name: 'صفحة هبوط',
            complexity: 'simple',
            requiredFeatures: ['hero', 'features', 'cta', 'testimonials']
        },
        {
            patterns: /موقع|website|web\s*site|صفحة/i,
            type: 'website',
            name: 'موقع ويب',
            complexity: 'medium',
            requiredFeatures: ['responsive', 'navigation', 'pages']
        },

        // أدوات
        {
            patterns: /آلة\s*حاسبة|calculator|حاسبة/i,
            type: 'calculator',
            name: 'آلة حاسبة',
            complexity: 'simple',
            requiredFeatures: ['input', 'calculation', 'display']
        },
        {
            patterns: /api|واجهة\s*برمج|backend|خادم|server/i,
            type: 'api',
            name: 'واجهة برمجية',
            complexity: 'complex',
            requiredFeatures: ['endpoints', 'validation', 'auth', 'database']
        }
    ];

    for (const pt of projectTypes) {
        if (pt.patterns.test(lower)) {
            return pt;
        }
    }

    // افتراضي
    return {
        type: 'general',
        name: 'مشروع عام',
        complexity: 'medium',
        requiredFeatures: ['responsive', 'modern_design']
    };
}

/**
 * 📊 تحديد مستوى التعقيد
 */
export function detectComplexity(request) {
    const lower = request.toLowerCase();
    const wordCount = request.split(/\s+/).length;

    let score = 0;
    const factors = [];

    // كلمات تدل على التعقيد
    const complexityIndicators = {
        legendary: [/منصة/, /نظام\s*متكامل/, /شامل/, /كامل/, /مثل\s*(facebook|google|amazon|netflix)/i],
        complex: [/متجر/, /dashboard/, /admin/, /إدارة/, /auth/, /login/, /database/],
        medium: [/تطبيق/, /موقع/, /صفحات/, /responsive/],
        simple: [/بسيط/, /سهل/, /صغير/, /واحد/]
    };

    // فحص المؤشرات
    for (const pattern of complexityIndicators.legendary) {
        if (pattern.test(lower)) {
            score += 100;
            factors.push('منصة/نظام متكامل');
        }
    }
    for (const pattern of complexityIndicators.complex) {
        if (pattern.test(lower)) {
            score += 50;
            factors.push('ميزة معقدة');
        }
    }
    for (const pattern of complexityIndicators.medium) {
        if (pattern.test(lower)) {
            score += 20;
        }
    }
    for (const pattern of complexityIndicators.simple) {
        if (pattern.test(lower)) {
            score -= 30;
            factors.push('مؤشر بساطة');
        }
    }

    // طول الوصف يدل على تفاصيل أكثر
    if (wordCount > 50) {
        score += 30;
        factors.push('وصف مفصل');
    } else if (wordCount > 20) {
        score += 15;
    }

    // تحديد المستوى
    let level, estimatedHours, estimatedFiles, estimatedLines;

    if (score >= 150) {
        level = 'legendary';
        estimatedHours = '40-80';
        estimatedFiles = '30-50';
        estimatedLines = '10000-30000';
    } else if (score >= 80) {
        level = 'complex';
        estimatedHours = '20-40';
        estimatedFiles = '15-30';
        estimatedLines = '5000-10000';
    } else if (score >= 30) {
        level = 'medium';
        estimatedHours = '8-20';
        estimatedFiles = '5-15';
        estimatedLines = '1000-5000';
    } else {
        level = 'simple';
        estimatedHours = '2-8';
        estimatedFiles = '3-5';
        estimatedLines = '200-1000';
    }

    return {
        level,
        score,
        factors,
        estimatedHours,
        estimatedFiles,
        estimatedLines
    };
}

/**
 * 📝 استخراج المتطلبات الصريحة
 */
function extractExplicitRequirements(request) {
    const requirements = [];
    const lower = request.toLowerCase();

    // أنماط المتطلبات الصريحة
    const patterns = [
        { regex: /أريد|اريد|عايز|بدي|محتاج/g, type: 'want' },
        { regex: /يجب|لازم|ضروري|must|should/gi, type: 'must' },
        { regex: /مع\s+(\S+)/g, type: 'include' },
        { regex: /بدون\s+(\S+)/g, type: 'exclude' },
        { regex: /يحتوي|يشمل|فيه|contains|includes/gi, type: 'contains' }
    ];

    // استخراج الميزات المذكورة صراحة
    const featurePatterns = [
        { pattern: /تسجيل\s*(دخول|خروج)|login|sign\s*(in|up)/i, feature: 'authentication' },
        { pattern: /dark\s*mode|وضع\s*(داكن|ليلي)/i, feature: 'dark_mode' },
        { pattern: /متجاوب|responsive|موبايل/i, feature: 'responsive' },
        { pattern: /سلة|cart|عربة/i, feature: 'shopping_cart' },
        { pattern: /دفع|payment|checkout/i, feature: 'payments' },
        { pattern: /بحث|search/i, feature: 'search' },
        { pattern: /تعليقات|comments/i, feature: 'comments' },
        { pattern: /إشعارات|notifications/i, feature: 'notifications' },
        { pattern: /رسائل|messaging|chat/i, feature: 'messaging' },
        { pattern: /ملفات|files|upload/i, feature: 'file_upload' },
        { pattern: /خريطة|map/i, feature: 'maps' },
        { pattern: /فيديو|video/i, feature: 'video' },
        { pattern: /صوت|audio/i, feature: 'audio' },
        { pattern: /انيميشن|animation|متحرك/i, feature: 'animations' },
        { pattern: /api|واجهة\s*برمج/i, feature: 'api' },
        { pattern: /قاعدة\s*بيانات|database/i, feature: 'database' }
    ];

    for (const fp of featurePatterns) {
        if (fp.pattern.test(lower)) {
            requirements.push({
                type: 'feature',
                name: fp.feature,
                explicit: true
            });
        }
    }

    return requirements;
}

/**
 * 💡 استنتاج المتطلبات الضمنية
 */
function inferImplicitRequirements(request) {
    const implicit = [];
    const lower = request.toLowerCase();

    // قواعد الاستنتاج
    const inferenceRules = [
        {
            condition: /متجر|shop|store/i,
            infers: ['product_management', 'inventory', 'order_tracking', 'payment_integration', 'shipping']
        },
        {
            condition: /منصة\s*تعليم/i,
            infers: ['video_hosting', 'progress_tracking', 'certificates', 'quizzes', 'enrollment']
        },
        {
            condition: /تواصل\s*اجتماعي|social/i,
            infers: ['feed_algorithm', 'privacy_settings', 'blocking', 'reporting', 'media_upload']
        },
        {
            condition: /dashboard|لوحة\s*تحكم/i,
            infers: ['data_visualization', 'export_data', 'user_management', 'activity_logs']
        },
        {
            condition: /لعبة|game/i,
            infers: ['game_state', 'collision_detection', 'sound_effects', 'high_scores', 'levels']
        },
        {
            condition: /مدونة|blog/i,
            infers: ['rich_text_editor', 'categories', 'tags', 'seo', 'rss']
        }
    ];

    for (const rule of inferenceRules) {
        if (rule.condition.test(lower)) {
            for (const inf of rule.infers) {
                implicit.push({
                    type: 'inferred',
                    name: inf,
                    reason: `مستنتج من: ${rule.condition.source}`
                });
            }
        }
    }

    // دائماً نستنتج هذه لأي مشروع
    implicit.push({ type: 'standard', name: 'error_handling', reason: 'معيار جودة' });
    implicit.push({ type: 'standard', name: 'loading_states', reason: 'UX' });
    implicit.push({ type: 'standard', name: 'empty_states', reason: 'UX' });
    implicit.push({ type: 'standard', name: 'accessibility', reason: 'معيار ويب' });

    return implicit;
}

/**
 * 🔧 تحديد التقنيات المطلوبة
 */
function detectTechnologies(request) {
    const lower = request.toLowerCase();
    const techs = {
        frontend: ['HTML5', 'CSS3', 'JavaScript'],
        styling: ['CSS Variables', 'Flexbox', 'Grid'],
        features: [],
        libraries: []
    };

    // تقنيات frontend
    if (/react/i.test(lower)) techs.frontend.push('React');
    if (/vue/i.test(lower)) techs.frontend.push('Vue.js');
    if (/angular/i.test(lower)) techs.frontend.push('Angular');
    if (/typescript|ts/i.test(lower)) techs.frontend.push('TypeScript');

    // تقنيات backend
    if (/node|express/i.test(lower)) techs.backend = ['Node.js', 'Express'];
    if (/python|django|flask/i.test(lower)) techs.backend = ['Python'];
    if (/php|laravel/i.test(lower)) techs.backend = ['PHP'];

    // قواعد بيانات
    if (/mongodb|mongo/i.test(lower)) techs.database = 'MongoDB';
    if (/mysql|sql/i.test(lower)) techs.database = 'MySQL';
    if (/postgres/i.test(lower)) techs.database = 'PostgreSQL';
    if (/firebase/i.test(lower)) techs.database = 'Firebase';

    // ميزات CSS
    if (/انيميشن|animation/i.test(lower)) techs.styling.push('CSS Animations');
    if (/glass|زجاج/i.test(lower)) techs.styling.push('Glassmorphism');
    if (/gradient|تدرج/i.test(lower)) techs.styling.push('Gradients');
    if (/shadow|ظل/i.test(lower)) techs.styling.push('Box Shadows');

    return techs;
}

/**
 * ✨ استخراج الميزات المطلوبة
 */
function extractFeatures(request) {
    const features = [];
    const lower = request.toLowerCase();

    // قائمة شاملة بالميزات
    const featureDatabase = [
        // Auth & Users
        { pattern: /تسجيل|register|sign\s*up/i, name: 'registration', category: 'auth' },
        { pattern: /دخول|login|sign\s*in/i, name: 'login', category: 'auth' },
        { pattern: /نسيت.*كلمة|forgot.*password|reset/i, name: 'password_reset', category: 'auth' },
        { pattern: /ملف.*شخصي|profile/i, name: 'user_profile', category: 'auth' },
        { pattern: /صلاحيات|roles|permissions/i, name: 'role_management', category: 'auth' },

        // Content
        { pattern: /مقالات|articles|posts/i, name: 'articles', category: 'content' },
        { pattern: /صور|images|gallery/i, name: 'image_gallery', category: 'content' },
        { pattern: /فيديو|videos/i, name: 'video_player', category: 'content' },
        { pattern: /ملفات|files|documents/i, name: 'file_management', category: 'content' },

        // E-commerce
        { pattern: /منتجات|products/i, name: 'product_listing', category: 'ecommerce' },
        { pattern: /سلة|cart/i, name: 'shopping_cart', category: 'ecommerce' },
        { pattern: /دفع|payment|checkout/i, name: 'payment', category: 'ecommerce' },
        { pattern: /طلبات|orders/i, name: 'order_management', category: 'ecommerce' },
        { pattern: /شحن|shipping/i, name: 'shipping', category: 'ecommerce' },
        { pattern: /كوبون|coupon|خصم/i, name: 'coupons', category: 'ecommerce' },

        // Social
        { pattern: /متابعة|follow/i, name: 'follow_system', category: 'social' },
        { pattern: /إعجاب|like/i, name: 'likes', category: 'social' },
        { pattern: /تعليق|comment/i, name: 'comments', category: 'social' },
        { pattern: /مشاركة|share/i, name: 'sharing', category: 'social' },
        { pattern: /رسائل|messages|chat/i, name: 'messaging', category: 'social' },

        // UI/UX
        { pattern: /dark\s*mode|وضع.*داكن/i, name: 'dark_mode', category: 'ui' },
        { pattern: /متجاوب|responsive/i, name: 'responsive', category: 'ui' },
        { pattern: /انيميشن|animation/i, name: 'animations', category: 'ui' },
        { pattern: /بحث|search/i, name: 'search', category: 'ui' },
        { pattern: /فلترة|filter/i, name: 'filtering', category: 'ui' },
        { pattern: /ترتيب|sort/i, name: 'sorting', category: 'ui' },
        { pattern: /صفحات|pagination/i, name: 'pagination', category: 'ui' }
    ];

    for (const f of featureDatabase) {
        if (f.pattern.test(lower)) {
            features.push({
                name: f.name,
                category: f.category,
                priority: 'high'
            });
        }
    }

    return features;
}

/**
 * ⚠️ اكتشاف القيود
 */
function detectConstraints(request) {
    const constraints = [];
    const lower = request.toLowerCase();

    // قيود تقنية
    if (/بدون\s*(backend|خادم|سيرفر)/i.test(lower)) {
        constraints.push({ type: 'technical', constraint: 'frontend_only' });
    }
    if (/vanilla|صافي|بدون\s*framework/i.test(lower)) {
        constraints.push({ type: 'technical', constraint: 'no_frameworks' });
    }
    if (/بسيط|سهل|minimal/i.test(lower)) {
        constraints.push({ type: 'scope', constraint: 'keep_simple' });
    }

    // قيود زمنية
    if (/سريع|بسرعة|urgently/i.test(lower)) {
        constraints.push({ type: 'time', constraint: 'fast_delivery' });
    }

    return constraints;
}

/**
 * 🎯 تحديد الأولويات
 */
function detectPriorities(request) {
    const lower = request.toLowerCase();
    const priorities = [];

    if (/أهم|مهم|أولاً|priority/i.test(lower)) {
        // استخراج ما بعد "أهم شيء" مثلاً
        const match = request.match(/أهم.*?(?:هو|هي)?\s*(\S+)/i);
        if (match) {
            priorities.push({ item: match[1], level: 'critical' });
        }
    }

    // أولويات افتراضية
    priorities.push({ item: 'functionality', level: 'high' });
    priorities.push({ item: 'design', level: 'high' });
    priorities.push({ item: 'performance', level: 'medium' });

    return priorities;
}

/**
 * 👥 تحديد الجمهور المستهدف
 */
function detectTargetAudience(request) {
    const lower = request.toLowerCase();

    if (/أطفال|kids|children/i.test(lower)) return 'children';
    if (/شباب|youth|young/i.test(lower)) return 'youth';
    if (/أعمال|business|b2b/i.test(lower)) return 'business';
    if (/مطورين|developers/i.test(lower)) return 'developers';
    if (/طلاب|students/i.test(lower)) return 'students';

    return 'general';
}

// ═══════════════════════════════════════════════════════════════════════════
// 📋 MULTI-STAGE PLANNER - المخطط متعدد المراحل
// ═══════════════════════════════════════════════════════════════════════════

/**
 * 📋 إنشاء خطة بناء متعددة المراحل
 */
export function createMultiStagePlan(analysis) {
    const { projectType, complexity, features, technologies } = analysis;

    log(`[LegendaryThinking] 📋 إنشاء خطة ${complexity.level} لـ ${projectType.name}`);

    // المراحل الأساسية لكل مشروع
    const stages = [
        createAnalysisStage(analysis),
        createDesignStage(analysis),
        createStructureStage(analysis),
        ...createBuildStages(analysis),
        createIntegrationStage(analysis),
        createTestingStage(analysis),
        createOptimizationStage(analysis),
        createDeploymentStage(analysis)
    ];

    return {
        projectName: projectType.name,
        complexity: complexity.level,
        totalStages: stages.length,
        estimatedTime: complexity.estimatedHours,
        stages,
        metadata: {
            createdAt: Date.now(),
            technologies,
            features: features.map(f => f.name)
        }
    };
}

function createAnalysisStage(analysis) {
    return {
        id: 1,
        name: '🔍 التحليل والفهم',
        type: 'analysis',
        agent: 'ahmed',
        tasks: [
            'فهم المتطلبات بالكامل',
            'تحديد نطاق المشروع',
            'تحديد المخاطر المحتملة',
            'وضع معايير النجاح'
        ],
        output: 'requirements_document',
        estimatedMinutes: 5
    };
}

function createDesignStage(analysis) {
    return {
        id: 2,
        name: '🎨 التصميم',
        type: 'design',
        agent: 'layla',
        tasks: [
            'اختيار نظام الألوان',
            'تصميم الـ Typography',
            'تخطيط الـ Layout',
            'تصميم المكونات الأساسية'
        ],
        output: 'design_system',
        estimatedMinutes: 10
    };
}

function createStructureStage(analysis) {
    return {
        id: 3,
        name: '🏗️ الهيكلة',
        type: 'architecture',
        agent: 'khalid',
        tasks: [
            'تحديد بنية الملفات',
            'تصميم قاعدة البيانات',
            'تخطيط الـ API',
            'تحديد التبعيات'
        ],
        output: 'architecture_plan',
        estimatedMinutes: 8
    };
}

function createBuildStages(analysis) {
    const stages = [];
    const { projectType, features } = analysis;
    let stageId = 4;

    // مرحلة HTML الأساسية
    stages.push({
        id: stageId++,
        name: '📄 بناء HTML الأساسي',
        type: 'build',
        agent: 'zainab',
        tasks: ['إنشاء الهيكل الأساسي', 'إضافة semantic HTML', 'ربط الملفات'],
        output: 'index.html',
        estimatedMinutes: 10
    });

    // مرحلة CSS
    stages.push({
        id: stageId++,
        name: '🎨 بناء CSS',
        type: 'build',
        agent: 'layla',
        tasks: ['CSS Variables', 'Base Styles', 'Components', 'Responsive', 'Animations'],
        output: 'style.css',
        estimatedMinutes: 15
    });

    // مرحلة JavaScript
    stages.push({
        id: stageId++,
        name: '⚡ بناء JavaScript',
        type: 'build',
        agent: 'genius',
        tasks: ['State Management', 'Event Handlers', 'API Integration', 'Utilities'],
        output: 'script.js',
        estimatedMinutes: 20
    });

    // مراحل إضافية حسب الميزات
    const featureNames = features.map(f => f.name);

    if (featureNames.includes('authentication') || projectType.requiredFeatures?.includes('auth')) {
        stages.push({
            id: stageId++,
            name: '🔐 نظام المصادقة',
            type: 'feature',
            agent: 'omar',
            tasks: ['Login Form', 'Register Form', 'Session Management', 'Protected Routes'],
            output: 'auth_system',
            estimatedMinutes: 15
        });
    }

    if (featureNames.includes('shopping_cart') || projectType.requiredFeatures?.includes('cart')) {
        stages.push({
            id: stageId++,
            name: '🛒 سلة التسوق',
            type: 'feature',
            agent: 'genius',
            tasks: ['Cart State', 'Add/Remove Items', 'Quantity Management', 'Total Calculation'],
            output: 'cart_system',
            estimatedMinutes: 12
        });
    }

    if (projectType.type === 'game') {
        stages.push({
            id: stageId++,
            name: '🎮 محرك اللعبة',
            type: 'feature',
            agent: 'genius',
            tasks: ['Game Loop', 'Canvas Setup', 'Sprites', 'Collision Detection', 'Scoring'],
            output: 'game_engine',
            estimatedMinutes: 25
        });
    }

    if (projectType.type === 'dashboard') {
        stages.push({
            id: stageId++,
            name: '📊 الرسوم البيانية',
            type: 'feature',
            agent: 'genius',
            tasks: ['Chart Components', 'Data Visualization', 'Real-time Updates'],
            output: 'charts_system',
            estimatedMinutes: 15
        });
    }

    return stages;
}

function createIntegrationStage(analysis) {
    const lastBuildStageId = 6 + (analysis.features.length > 0 ? analysis.features.length : 0);
    return {
        id: lastBuildStageId + 1,
        name: '🔗 التكامل',
        type: 'integration',
        agent: 'ammar',
        tasks: [
            'ربط كل الأجزاء معاً',
            'التأكد من الـ imports',
            'إصلاح التعارضات',
            'تنسيق الكود'
        ],
        output: 'integrated_code',
        estimatedMinutes: 10
    };
}

function createTestingStage(analysis) {
    return {
        id: 98,
        name: '🧪 الاختبار',
        type: 'testing',
        agent: 'yasser',
        tasks: [
            'اختبار الوظائف',
            'اختبار الـ responsive',
            'اختبار الأداء',
            'اختبار التوافق'
        ],
        output: 'test_report',
        estimatedMinutes: 8
    };
}

function createOptimizationStage(analysis) {
    return {
        id: 99,
        name: '⚡ التحسين',
        type: 'optimization',
        agent: 'huda',
        tasks: [
            'تحسين الأداء',
            'تصغير الكود',
            'تحسين الصور',
            'إزالة الكود الميت'
        ],
        output: 'optimized_code',
        estimatedMinutes: 5
    };
}

function createDeploymentStage(analysis) {
    return {
        id: 100,
        name: '🚀 التحضير للنشر',
        type: 'deployment',
        agent: 'khalid',
        tasks: [
            'إنشاء ملفات البناء',
            'تحسينات الإنتاج',
            'إعداد الـ meta tags',
            'توليد sitemap'
        ],
        output: 'production_build',
        estimatedMinutes: 5
    };
}

// ═══════════════════════════════════════════════════════════════════════════
// 🔧 SELF-DEBUGGER - نظام الإصلاح الذاتي
// ═══════════════════════════════════════════════════════════════════════════

/**
 * 🔧 فحص وإصلاح الكود تلقائياً
 */
export function selfDebug(code, type = 'mixed') {
    const issues = [];
    const fixes = [];

    if (type === 'html' || type === 'mixed') {
        const htmlIssues = checkHTML(code.html || code);
        issues.push(...htmlIssues.issues);
        fixes.push(...htmlIssues.fixes);
    }

    if (type === 'css' || type === 'mixed') {
        const cssIssues = checkCSS(code.css || code);
        issues.push(...cssIssues.issues);
        fixes.push(...cssIssues.fixes);
    }

    if (type === 'javascript' || type === 'mixed') {
        const jsIssues = checkJavaScript(code.javascript || code);
        issues.push(...jsIssues.issues);
        fixes.push(...jsIssues.fixes);
    }

    return {
        hasIssues: issues.length > 0,
        issueCount: issues.length,
        issues,
        fixes,
        fixedCode: applyFixes(code, fixes)
    };
}

function checkHTML(html) {
    const issues = [];
    const fixes = [];

    if (!html) return { issues, fixes };

    // فحص DOCTYPE
    if (!html.includes('<!DOCTYPE html>') && !html.includes('<!doctype html>')) {
        issues.push({ type: 'missing', item: 'DOCTYPE' });
        fixes.push({ type: 'prepend', content: '<!DOCTYPE html>\n' });
    }

    // فحص lang
    if (!html.includes('lang=')) {
        issues.push({ type: 'missing', item: 'lang attribute' });
    }

    // فحص viewport
    if (!html.includes('viewport')) {
        issues.push({ type: 'missing', item: 'viewport meta' });
    }

    // فحص الـ alt للصور
    const imgWithoutAlt = html.match(/<img(?![^>]*alt)[^>]*>/gi);
    if (imgWithoutAlt) {
        issues.push({ type: 'accessibility', item: `${imgWithoutAlt.length} images without alt` });
    }

    return { issues, fixes };
}

function checkCSS(css) {
    const issues = [];
    const fixes = [];

    if (!css) return { issues, fixes };

    // فحص !important الزائدة
    const importantCount = (css.match(/!important/g) || []).length;
    if (importantCount > 10) {
        issues.push({ type: 'warning', item: `Too many !important (${importantCount})` });
    }

    // فحص الألوان الصلبة (يفضل CSS variables)
    const hardcodedColors = (css.match(/#[0-9a-f]{3,6}/gi) || []).length;
    if (hardcodedColors > 20 && !css.includes('--')) {
        issues.push({ type: 'suggestion', item: 'Consider using CSS variables for colors' });
    }

    return { issues, fixes };
}

function checkJavaScript(js) {
    const issues = [];
    const fixes = [];

    if (!js) return { issues, fixes };

    // فحص var (يفضل const/let)
    if (/\bvar\s+/g.test(js)) {
        issues.push({ type: 'modernize', item: 'Use const/let instead of var' });
    }

    // فحص console.log
    const consoleCount = (js.match(/console\.log/g) || []).length;
    if (consoleCount > 5) {
        issues.push({ type: 'cleanup', item: `${consoleCount} console.log statements` });
    }

    // فحص try-catch
    if (js.length > 500 && !js.includes('try') && !js.includes('catch')) {
        issues.push({ type: 'error_handling', item: 'No error handling found' });
    }

    // فحص async/await بدون try-catch
    if (/async\s+function|async\s*\(/.test(js) && !js.includes('try')) {
        issues.push({ type: 'error_handling', item: 'Async functions without try-catch' });
    }

    return { issues, fixes };
}

function applyFixes(code, fixes) {
    let fixed = code;

    for (const fix of fixes) {
        if (fix.type === 'prepend') {
            fixed = fix.content + fixed;
        } else if (fix.type === 'append') {
            fixed = fixed + fix.content;
        } else if (fix.type === 'replace') {
            fixed = fixed.replace(fix.find, fix.replace);
        }
    }

    return fixed;
}

// ═══════════════════════════════════════════════════════════════════════════
// 🧠 THINKING ENGINE - محرك التفكير المركزي
// ═══════════════════════════════════════════════════════════════════════════

/**
 * 🧠 التفكير العميق في مهمة
 */
export async function thinkDeeply(request, sessionId) {
    log('[LegendaryThinking] 🧠 بدء التفكير العميق...');

    const thinking = {
        request,
        sessionId,
        startTime: Date.now(),
        steps: [],
        conclusions: []
    };

    // الخطوة 1: تحليل الطلب
    thinking.steps.push({ step: 'analyzing', status: 'started' });
    const analysis = analyzeRequest(request);
    thinking.steps[0].status = 'completed';
    thinking.steps[0].result = analysis;

    // الخطوة 2: إنشاء الخطة
    thinking.steps.push({ step: 'planning', status: 'started' });
    const plan = createMultiStagePlan(analysis);
    thinking.steps[1].status = 'completed';
    thinking.steps[1].result = plan;

    // الخطوة 3: الاستنتاجات
    thinking.conclusions = [
        `المشروع: ${analysis.projectType.name}`,
        `التعقيد: ${analysis.complexity.level}`,
        `عدد المراحل: ${plan.totalStages}`,
        `الوقت المقدر: ${analysis.complexity.estimatedHours} ساعة`,
        `الملفات المتوقعة: ${analysis.complexity.estimatedFiles}`
    ];

    thinking.endTime = Date.now();
    thinking.duration = thinking.endTime - thinking.startTime;

    log(`[LegendaryThinking] ✅ اكتمل التفكير في ${thinking.duration}ms`);

    return {
        analysis,
        plan,
        thinking
    };
}

// ═══════════════════════════════════════════════════════════════════════════
// 📤 EXPORTS
// ═══════════════════════════════════════════════════════════════════════════

export default {
    analyzeRequest,
    createMultiStagePlan,
    selfDebug,
    thinkDeeply,
    detectProjectType,
    detectComplexity
};
