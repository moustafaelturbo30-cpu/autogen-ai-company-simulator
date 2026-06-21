// ═══════════════════════════════════════════════════════════════
// ⭐ QUALITY & STANDARDS ENGINE v2.0
// ═══════════════════════════════════════════════════════════════

/**
 * معايير الجودة حسب نوع المشروع
 */
const QUALITY_STANDARDS = {
    restaurant: {
        accessibility: {
            required: ['alt-text-images', 'aria-labels', 'semantic-html', 'keyboard-nav', 'skip-links'],
            wcag_level: 'AAA',
            focus_indicators: true,
            color_contrast: 7
        },
        seo: {
            required: ['meta-description', 'title-tag', 'h1-tag', 'structured-data-rich', 'geo-tags'],
            schema_org: ['Restaurant', 'Menu', 'MenuItem', 'PostalAddress'],
            open_graph: true,
            sitemap: true
        },
        performance: {
            max_image_size: '150kb',
            lazy_loading: true,
            critical_css: true,
            max_bundle_size: '300kb'
        },
        best_practices: ['Mobile-first Menu', 'One-click Call', 'Map Integration', 'Reservation Form']
    },

    dashboard: {
        accessibility: {
            required: ['aria-live-regions', 'keyboard-nav', 'screen-reader-optimized', 'focus-trapping'],
            wcag_level: 'AAA',
            focus_indicators: true,
            color_contrast: 7
        },
        seo: {
            required: ['title-tag', 'meta-description'],
            schema_org: ['SoftwareApplication'],
            open_graph: false,
            sitemap: false
        },
        performance: {
            max_image_size: '80kb',
            lazy_loading: true,
            critical_css: true,
            max_bundle_size: '200kb',
            code_splitting: true,
            memoization: true
        },
        best_practices: ['Dark Mode Toggle', 'Data Skeletals', 'Real-time WebSockets', 'Responsive Charts']
    },

    portfolio: {
        accessibility: {
            required: ['alt-text-rich', 'aria-labels', 'semantic-html', 'keyboard-nav'],
            wcag_level: 'AA',
            focus_indicators: true,
            color_contrast: 4.5
        },
        seo: {
            required: ['meta-description', 'title-tag', 'h1-tag', 'structured-data', 'og-image-expert'],
            schema_org: ['Person', 'CreativeWork', 'Portfolio'],
            open_graph: true,
            sitemap: true
        },
        performance: {
            max_image_size: '250kb',
            lazy_loading: true,
            critical_css: true,
            max_bundle_size: '350kb',
            image_optimization: true
        },
        best_practices: ['Case Study Deep-dive', 'Downloadable Resume', 'Social Proof', 'Interactive Gallery']
    },

    ecommerce: {
        accessibility: {
            required: ['alt-text-product', 'aria-labels', 'semantic-html', 'keyboard-checkout', 'form-error-handling'],
            wcag_level: 'AA',
            focus_indicators: true,
            color_contrast: 4.5
        },
        seo: {
            required: ['meta-description-clickbait', 'title-tag-optimized', 'h1-tag', 'product-schema-rich'],
            schema_org: ['Product', 'Offer', 'AggregateRating', 'MerchantReturnPolicy'],
            open_graph: true,
            sitemap: true
        },
        performance: {
            max_image_size: '100kb',
            lazy_loading: true,
            critical_css: true,
            max_bundle_size: '300kb',
            cdn: true
        },
        best_practices: ['Trust Badges', 'Urgency Signals', 'Guest Checkout', 'Related Products AI']
    },

    blog: {
        accessibility: {
            required: ['alt-text-images', 'semantic-html', 'readable-fonts', 'proper-headings', 'table-of-contents'],
            wcag_level: 'AAA',
            focus_indicators: true,
            color_contrast: 4.5
        },
        seo: {
            required: ['meta-description', 'title-tag', 'h1-tag', 'structured-data', 'canonical-url', 'author-schema'],
            schema_org: ['Article', 'BlogPosting', 'BreadcrumbList'],
            open_graph: true,
            sitemap: true
        },
        performance: {
            max_image_size: '150kb',
            lazy_loading: true,
            critical_css: true,
            max_bundle_size: '250kb'
        },
        best_practices: ['Reading Time', 'Share Buttons', 'Newsletter Signup', 'Related Posts']
    },

    game: {
        accessibility: {
            required: ['keyboard-controls', 'pause-functionality', 'adjustable-difficulty', 'color-blind-mode'],
            wcag_level: 'A',
            focus_indicators: true,
            color_contrast: 3
        },
        seo: {
            required: ['title-tag', 'meta-description'],
            schema_org: ['Game', 'VideoGame'],
            open_graph: true,
            sitemap: false
        },
        performance: {
            max_image_size: '500kb',
            lazy_loading: false,
            critical_css: false,
            max_bundle_size: '1.5mb',
            fps_target: 60,
            webgl_optimized: true
        },
        best_practices: ['Tutorial Level', 'Local Storage Save', 'Sound Toggle', 'High Score Leaderboard']
    },

    landing: {
        accessibility: {
            required: ['alt-text-images', 'aria-labels', 'semantic-html', 'form-labels'],
            wcag_level: 'AA',
            focus_indicators: true,
            color_contrast: 4.5
        },
        seo: {
            required: ['meta-description-persuasive', 'title-tag-converting', 'h1-tag', 'structured-data', 'og-image'],
            schema_org: ['WebPage', 'Organization', 'Service'],
            open_graph: true,
            sitemap: false
        },
        performance: {
            max_image_size: '150kb',
            lazy_loading: true,
            critical_css: true,
            max_bundle_size: '250kb',
            above_fold_optimization: true
        },
        best_practices: ['Sticky CTA', 'Social Proof Carousel', 'FAQ Section', 'Benefit-driven Headlines']
    },

    website: {
        accessibility: {
            required: ['alt-text-images', 'aria-labels', 'semantic-html', 'keyboard-nav'],
            wcag_level: 'AAA',
            focus_indicators: true,
            color_contrast: 4.5
        },
        seo: {
            required: ['meta-description', 'title-tag', 'h1-tag', 'structured-data-local'],
            schema_org: ['WebSite', 'Organization', 'LocalBusiness'],
            open_graph: true,
            sitemap: true
        },
        performance: {
            max_image_size: '180kb',
            lazy_loading: true,
            critical_css: true,
            max_bundle_size: '300kb'
        },
        best_practices: ['Clear Value Prop', 'Contact Map', 'About Us Story', 'Fast & Secure']
    },

    complex_system: {
        accessibility: {
            required: ['keyboard-nav', 'aria-live-regions', 'focus-management'],
            wcag_level: 'AA',
            focus_indicators: true,
            color_contrast: 4.5
        },
        seo: {
            required: ['title-tag'],
            schema_org: ['SoftwareApplication'],
            open_graph: false,
            sitemap: false
        },
        performance: {
            max_image_size: '1mb',
            lazy_loading: true,
            critical_css: false,
            max_bundle_size: '5mb', // Allowed larger bundle
            code_splitting: true,
            worker_threads: true // Encourage threading
        },
        best_practices: [
            'Modular Architecture',
            'Comprehensive Documentation',
            'Unit & Integration Tests',
            'Secure API Design',
            'Error Logging System',
            'Input Validation',
            'Scalable Database Schema'
        ]
    }
};

/**
 * قواعد جودة الكود
 */
const CODE_QUALITY_RULES = {
    html: {
        required: [
            'DOCTYPE declaration',
            'lang attribute',
            'meta charset',
            'meta viewport',
            'semantic elements',
            'unique IDs',
            'valid nesting'
        ],
        forbidden: [
            'inline styles (excessive)',
            'deprecated tags (font, center)',
            'empty elements',
            'duplicate IDs'
        ],
        best_practices: [
            'Use semantic HTML5 elements',
            'Add alt text to all images',
            'Use proper heading hierarchy',
            'Include ARIA labels where needed',
            'Validate HTML structure'
        ]
    },

    css: {
        required: [
            'mobile-first approach',
            'CSS variables for colors',
            'consistent naming',
            'organized structure'
        ],
        forbidden: [
            'important overuse',
            'inline styles',
            'magic numbers',
            'browser-specific hacks'
        ],
        best_practices: [
            'Use CSS Grid/Flexbox for layouts',
            'Implement responsive breakpoints',
            'Use CSS variables for theming',
            'Add smooth transitions',
            'Optimize for performance',
            'Use BEM or similar methodology'
        ]
    },

    javascript: {
        required: [
            'ES6+ syntax',
            'error handling',
            'input validation',
            'event delegation',
            'proper scoping'
        ],
        forbidden: [
            'eval()',
            'with statement',
            'global variables (excessive)',
            'synchronous XHR',
            'document.write()'
        ],
        best_practices: [
            'Use const/let instead of var',
            'Implement error boundaries',
            'Add loading states',
            'Debounce/throttle events',
            'Use async/await',
            'Add JSDoc comments',
            'Follow DRY principle'
        ]
    }
};

/**
 * معايير الأداء
 */
const PERFORMANCE_STANDARDS = {
    metrics: {
        first_contentful_paint: '1.8s',
        largest_contentful_paint: '2.5s',
        time_to_interactive: '3.8s',
        cumulative_layout_shift: '0.1',
        first_input_delay: '100ms'
    },

    optimizations: {
        images: [
            'Use WebP format',
            'Implement lazy loading',
            'Add responsive images (srcset)',
            'Compress images',
            'Use appropriate dimensions'
        ],
        css: [
            'Minify CSS',
            'Remove unused CSS',
            'Inline critical CSS',
            'Use CSS containment',
            'Avoid @import'
        ],
        javascript: [
            'Code splitting',
            'Tree shaking',
            'Minification',
            'Defer non-critical scripts',
            'Use service workers'
        ],
        fonts: [
            'Use font-display: swap',
            'Preload critical fonts',
            'Subset fonts',
            'Use system fonts when possible'
        ]
    }
};

/**
 * معايير الأمان
 */
const SECURITY_STANDARDS = {
    headers: [
        'Content-Security-Policy',
        'X-Frame-Options',
        'X-Content-Type-Options',
        'Referrer-Policy',
        'Permissions-Policy'
    ],

    input_validation: [
        'Sanitize all user inputs',
        'Validate on client and server',
        'Use parameterized queries',
        'Implement CSRF protection',
        'Add rate limiting'
    ],

    authentication: [
        'Use HTTPS only',
        'Implement secure password hashing',
        'Add 2FA support',
        'Use secure session management',
        'Implement proper logout'
    ]
};

/**
 * توليد تعليمات الجودة للوكلاء
 */
function generateQualityGuidance(projectType, fileType) {
    const standards = QUALITY_STANDARDS[projectType] || QUALITY_STANDARDS.website;
    const codeRules = CODE_QUALITY_RULES[fileType] || {};

    let guidance = `\n📐 معايير الجودة لـ ${projectType}:\n\n`;

    // Accessibility
    if (standards.accessibility) {
        guidance += `**♿ Accessibility (WCAG ${standards.accessibility.wcag_level}):**\n`;
        guidance += `- Required: ${standards.accessibility.required.join(', ')}\n`;
        guidance += `- Color Contrast: ${standards.accessibility.color_contrast}:1 minimum\n`;
        if (standards.accessibility.focus_indicators) {
            guidance += `- Focus indicators: Required for all interactive elements\n`;
        }
        guidance += `\n`;
    }

    // SEO
    if (standards.seo && fileType === 'html') {
        guidance += `**🔍 SEO Requirements:**\n`;
        guidance += `- Required tags: ${standards.seo.required.join(', ')}\n`;
        if (standards.seo.schema_org.length > 0) {
            guidance += `- Schema.org types: ${standards.seo.schema_org.join(', ')}\n`;
        }
        guidance += `\n`;
    }

    // Performance
    if (standards.performance) {
        guidance += `**⚡ Performance:**\n`;
        if (standards.performance.max_image_size) {
            guidance += `- Max image size: ${standards.performance.max_image_size}\n`;
        }
        if (standards.performance.lazy_loading) {
            guidance += `- Implement lazy loading for images\n`;
        }
        if (standards.performance.max_bundle_size) {
            guidance += `- Max bundle size: ${standards.performance.max_bundle_size}\n`;
        }
        guidance += `\n`;
    }

    // Best Practices
    if (standards.best_practices) {
        guidance += `**✅ Best Practices:**\n`;
        standards.best_practices.slice(0, 5).forEach(practice => {
            guidance += `- ${practice}\n`;
        });
        guidance += `\n`;
    }

    // Code Quality Rules
    if (codeRules.best_practices) {
        guidance += `**💎 ${fileType.toUpperCase()} Quality:**\n`;
        codeRules.best_practices.slice(0, 5).forEach(rule => {
            guidance += `- ${rule}\n`;
        });
    }

    return guidance;
}

/**
 * توليد checklist للمراجعة
 */
function generateQualityChecklist(projectType) {
    const standards = QUALITY_STANDARDS[projectType] || QUALITY_STANDARDS.website;

    return {
        accessibility: standards.accessibility.required,
        seo: standards.seo.required,
        performance: Object.keys(standards.performance),
        best_practices: standards.best_practices
    };
}

export {
    QUALITY_STANDARDS,
    CODE_QUALITY_RULES,
    PERFORMANCE_STANDARDS,
    SECURITY_STANDARDS,
    generateQualityGuidance,
    generateQualityChecklist
};

