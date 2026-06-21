// ═══════════════════════════════════════════════════════════════
// 🎨 DESIGN VARIETY ENGINE - Color Palettes System
// ═══════════════════════════════════════════════════════════════

const COLOR_PALETTES = {
    // Professional & Corporate
    professional_blue: {
        name: 'Professional Blue',
        primary: '#2563eb',
        secondary: '#7c3aed',
        accent: '#0891b2',
        background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
        surface: '#ffffff',
        text: '#1f2937',
        textLight: '#6b7280'
    },

    // Warm & Inviting (restaurants, cafes)
    warm_sunset: {
        name: 'Warm Sunset',
        primary: '#ea580c',
        secondary: '#dc2626',
        accent: '#f59e0b',
        background: 'linear-gradient(135deg, #f97316 0%, #dc2626 100%)',
        surface: '#fff7ed',
        text: '#292524',
        textLight: '#78716c'
    },

    // Cool & Modern (tech, startups)
    cool_breeze: {
        name: 'Cool Breeze',
        primary: '#0891b2',
        secondary: '#0284c7',
        accent: '#06b6d4',
        background: 'linear-gradient(135deg, #06b6d4 0%, #3b82f6 100%)',
        surface: '#f0f9ff',
        text: '#0c4a6e',
        textLight: '#475569'
    },

    // Nature & Organic
    nature_fresh: {
        name: 'Nature Fresh',
        primary: '#16a34a',
        secondary: '#84cc16',
        accent: '#10b981',
        background: 'linear-gradient(135deg, #10b981 0%, #84cc16 100%)',
        surface: '#f0fdf4',
        text: '#14532d',
        textLight: '#4b5563'
    },

    // Elegant & Premium
    elegant_purple: {
        name: 'Elegant Purple',
        primary: '#8b5cf6',
        secondary: '#ec4899',
        accent: '#a855f7',
        background: 'linear-gradient(135deg, #a855f7 0%, #ec4899 100%)',
        surface: '#faf5ff',
        text: '#581c87',
        textLight: '#6b7280'
    },

    // Dark & Sophisticated
    dark_night: {
        name: 'Dark Night',
        primary: '#3b82f6',
        secondary: '#06b6d4',
        accent: '#8b5cf6',
        background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
        surface: '#1e293b',
        text: '#e2e8f0',
        textLight: '#cbd5e1'
    },

    // Minimal & Clean
    minimal_gray: {
        name: 'Minimal Gray',
        primary: '#374151',
        secondary: '#6b7280',
        accent: '#3b82f6',
        background: 'linear-gradient(135deg, #f9fafb 0%, #e5e7eb 100%)',
        surface: '#ffffff',
        text: '#111827',
        textLight: '#6b7280'
    },

    // Energetic & Bold
    energetic_red: {
        name: 'Energetic Red',
        primary: '#dc2626',
        secondary: '#f59e0b',
        accent: '#ea580c',
        background: 'linear-gradient(135deg, #ef4444 0%, #f59e0b 100%)',
        surface: '#fef2f2',
        text: '#7f1d1d',
        textLight: '#991b1b'
    }
};

/**
 * اختيار palette بناءً على نوع المشروع
 * @param {string} projectType - نوع المشروع (website, dashboard, game, etc.)
 * @param {string} sessionId - معرف الجلسة للاتساق
 * @returns {object} - الـ palette المختار
 */
function selectPalette(projectType, sessionId) {
    // استخدام sessionId كـ seed للاتساق داخل نفس المشروع
    const seed = sessionId ? parseInt(sessionId.slice(-8), 16) : Date.now();

    // تفضيلات الألوان حسب نوع المشروع
    const typePreferences = {
        restaurant: ['warm_sunset', 'nature_fresh', 'elegant_purple'],
        website: ['professional_blue', 'cool_breeze', 'minimal_gray'],
        dashboard: ['professional_blue', 'dark_night', 'minimal_gray'],
        portfolio: ['elegant_purple', 'minimal_gray', 'cool_breeze'],
        ecommerce: ['professional_blue', 'energetic_red', 'warm_sunset'],
        blog: ['minimal_gray', 'nature_fresh', 'cool_breeze'],
        game: ['energetic_red', 'dark_night', 'cool_breeze'],
        application: ['professional_blue', 'dark_night', 'cool_breeze']
    };

    const preferred = typePreferences[projectType] || Object.keys(COLOR_PALETTES);
    const randomIndex = seed % preferred.length;
    const paletteKey = preferred[randomIndex];

    return {
        key: paletteKey,
        ...COLOR_PALETTES[paletteKey]
    };
}

/**
 * كشف نوع المشروع من الطلب
 * @param {string} request - طلب المستخدم
 * @returns {object} - معلومات نوع المشروع
 */
function detectProjectType(request) {
    const req = request.toLowerCase();

    // Restaurant/Food
    if (req.includes('موقع') && (req.includes('مطعم') || req.includes('restaurant') || req.includes('cafe') || req.includes('food')))
        return {
            name: 'restaurant',
            arabic: 'مواقع مطاعم',
            icon: '🍽️',
            standards: 'Menu sections, food imagery, reservations',
            examples: 'Menu cards, gallery, contact form'
        };

    // Dashboard/Admin
    if (req.includes('dashboard') || req.includes('لوحة') || req.includes('admin') || req.includes('panel'))
        return {
            name: 'dashboard',
            arabic: 'لوحات تحكم',
            icon: '📊',
            standards: 'Data visualization, charts, tables, metrics',
            examples: 'Charts, data tables, KPI cards'
        };

    // Portfolio
    if (req.includes('portfolio') || req.includes('معرض') || req.includes('أعمال'))
        return {
            name: 'portfolio',
            arabic: 'معارض أعمال',
            icon: '💼',
            standards: 'Project showcase, animations, testimonials',
            examples: 'Project grid, case studies, about section'
        };

    // E-commerce
    if (req.includes('ecommerce') || req.includes('متجر') || req.includes('shop') || req.includes('store'))
        return {
            name: 'ecommerce',
            arabic: 'متاجر إلكترونية',
            icon: '🛒',
            standards: 'Product grid, cart, checkout, filters',
            examples: 'Product cards, shopping cart, payment'
        };

    // Blog/Content
    if (req.includes('blog') || req.includes('مدونة') || req.includes('article'))
        return {
            name: 'blog',
            arabic: 'مدونات',
            icon: '📝',
            standards: 'Content readability, typography, categories',
            examples: 'Article cards, sidebar, comments'
        };

    // Game
    if (req.includes('لعبة') || req.includes('game') || req.includes('play'))
        return {
            name: 'game',
            arabic: 'ألعاب',
            icon: '🎮',
            standards: 'Canvas, game loop, controls, scoring',
            examples: 'Game class, Player, Enemy, collision'
        };

    // Landing Page
    if (req.includes('landing') || req.includes('صفحة هبوط'))
        return {
            name: 'landing',
            arabic: 'صفحات هبوط',
            icon: '🚀',
            standards: 'Hero section, CTA, features, testimonials',
            examples: 'Hero, features grid, pricing table'
        };

    // Generic Website (default)
    if (req.includes('موقع') || req.includes('website') || req.includes('site'))
        return {
            name: 'website',
            arabic: 'مواقع',
            icon: '🌐',
            standards: 'SEO, semantic HTML, responsive design',
            examples: 'Header, nav, sections, footer'
        };

    // Default: Application
    return {
        name: 'application',
        arabic: 'تطبيقات',
        icon: '⚡',
        standards: 'User experience, functionality, accessibility',
        examples: 'Components, forms, interactions'
    };
}

/**
 * الحصول على إرشادات خاصة بنوع المشروع
 * @param {object} projectType - نوع المشروع
 * @param {object} fileType - نوع الملف
 * @returns {string} - الإرشادات
 */
function getTypeSpecificGuidance(projectType, fileType) {
    const guidance = {
        restaurant: {
            html: '- Semantic sections: header, menu, gallery, contact\n- Food imagery placeholders\n- Reservation form',
            css: '- Warm, inviting colors\n- Food-focused imagery\n- Elegant typography',
            javascript: '- Menu filtering\n- Image gallery\n- Reservation validation'
        },
        dashboard: {
            html: '- Data tables, metric cards, chart containers\n- Sidebar navigation\n- Stats overview',
            css: '- Professional, clean design\n- Card-based layout\n- Data visualization ready',
            javascript: '- Chart.js integration\n- Data filtering\n- Real-time updates simulation'
        },
        website: {
            html: '- Semantic HTML5 (header, nav, main, footer)\n- SEO-optimized structure\n- Accessibility features',
            css: '- Modern layouts (Grid/Flexbox)\n- Smooth scrolling\n- Responsive breakpoints',
            javascript: '- Progressive enhancement\n- Form validation\n- Smooth scroll navigation'
        },
        portfolio: {
            html: '- Project showcase grid\n- About section\n- Skills display',
            css: '- Creative animations\n- Image galleries\n- Unique layouts',
            javascript: '- Filter projects\n- Lightbox gallery\n- Scroll animations'
        },
        ecommerce: {
            html: '- Product grid\n- Shopping cart\n- Checkout form',
            css: '- Product cards\n- Cart UI\n- Trust badges',
            javascript: '- Add to cart\n- Cart management\n- Price calculations'
        },
        blog: {
            html: '- Article cards\n- Sidebar\n- Categories',
            css: '- Typography focus\n- Readability\n- Content hierarchy',
            javascript: '- Search functionality\n- Filter by category\n- Read more'
        },
        game: {
            html: '- Canvas element\n- Game controls\n- Score display',
            css: '- Game UI/HUD\n- Menus\n- Responsive canvas',
            javascript: '- Game class\n- Player class\n- Enemy class\n- Game loop (update, render)\n- Collision detection'
        },
        landing: {
            html: '- Hero section\n- Features grid\n- CTA buttons\n- Testimonials',
            css: '- Bold hero\n- Feature cards\n- Conversion-focused',
            javascript: '- Scroll animations\n- CTA tracking\n- Form submission'
        },
        application: {
            html: '- Component structure\n- Forms\n- Interactive elements',
            css: '- Clean UI\n- Consistent spacing\n- Modern design',
            javascript: '- Event handling\n- State management\n- User interactions'
        }
    };

    return guidance[projectType.name]?.[fileType.type] || '';
}

export {
    COLOR_PALETTES,
    selectPalette,
    detectProjectType,
    getTypeSpecificGuidance
};
