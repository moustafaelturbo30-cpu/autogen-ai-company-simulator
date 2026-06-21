// ═══════════════════════════════════════════════════════════════
// 🎨 DESIGN SYSTEM v2.0 - Complete Design Variety Engine
// ═══════════════════════════════════════════════════════════════

/**
 * نظام Typography الشامل
 */
const TYPOGRAPHY_SYSTEMS = {
    modern_sans: {
        name: 'Modern Plus',
        primary: "'Plus Jakarta Sans', 'Inter', system-ui, sans-serif",
        secondary: "'DM Sans', 'Roboto', sans-serif",
        mono: "'JetBrains Mono', monospace",
        weights: { light: 300, regular: 400, medium: 500, semibold: 600, bold: 700, extrabold: 800 },
        sizes: {
            xs: '0.75rem', sm: '0.875rem', base: '1rem', lg: '1.125rem', xl: '1.25rem',
            '2xl': '1.5rem', '3xl': '2rem', '4xl': '2.5rem', '5xl': '3.5rem', '6xl': '4.5rem'
        },
        lineHeights: { tight: 1.2, normal: 1.6, relaxed: 1.8 }
    },

    elegant_serif: {
        name: 'Luxury Serif',
        primary: "'Playfair Display', 'Cormorant Garamond', serif",
        secondary: "'Montserrat', sans-serif",
        mono: "'Fira Code', monospace",
        weights: { light: 300, regular: 400, medium: 500, semibold: 600, bold: 700 },
        sizes: {
            xs: '0.75rem', sm: '0.875rem', base: '1rem', lg: '1.125rem', xl: '1.25rem',
            '2xl': '1.75rem', '3xl': '2.25rem', '4xl': '3rem', '5xl': '4.5rem'
        },
        lineHeights: { tight: 1.1, normal: 1.5, relaxed: 1.9 }
    },

    tech_future: {
        name: 'Future Tech',
        primary: "'Outfit', 'Space Grotesk', sans-serif",
        secondary: "'Rajdhani', sans-serif",
        mono: "'Space Mono', monospace",
        weights: { light: 300, regular: 400, medium: 500, semibold: 600, bold: 700 },
        sizes: {
            xs: '0.75rem', sm: '0.875rem', base: '1rem', lg: '1.125rem', xl: '1.5rem',
            '2xl': '2rem', '3xl': '3rem', '4xl': '4rem', '5xl': '5.5rem'
        },
        lineHeights: { tight: 1.1, normal: 1.4, relaxed: 1.6 }
    },

    creative_bold: {
        name: 'Creative Impact',
        primary: "'Clash Display', 'Syne', sans-serif",
        secondary: "'General Sans', sans-serif",
        mono: "'Azeret Mono', monospace",
        weights: { regular: 400, medium: 500, semibold: 600, bold: 700, black: 900 },
        sizes: {
            xs: '0.875rem', sm: '1rem', base: '1.125rem', lg: '1.25rem', xl: '1.5rem',
            '2xl': '2.25rem', '3xl': '3rem', '4xl': '4.5rem', '5xl': '6rem'
        },
        lineHeights: { tight: 1.0, normal: 1.3, relaxed: 1.5 }
    }
};

/**
 * أنماط التصميم (Design Styles) - UPGRADED v5.0
 */
const DESIGN_STYLES = {
    modern: {
        name: 'Clean Modern',
        description: 'Sleek, high-contrast, plenty of whitespace',
        characteristics: {
            borderRadius: '0.75rem',
            shadows: 'soft-diffused',
            spacing: 'airy',
            animations: 'sophisticated',
            layout: 'grid-asymmetric'
        },
        css: {
            borderRadius: '12px',
            boxShadow: '0 4px 20px rgba(0, 0, 0, 0.05), 0 1px 3px rgba(0, 0, 0, 0.1)',
            transition: 'all 0.4s cubic-bezier(0.25, 0.8, 0.25, 1)',
            gap: '2rem'
        }
    },

    glassmorphism: {
        name: 'Premium Glass',
        description: 'Frosted aesthetics with vibrant backdrops',
        characteristics: {
            borderRadius: '1.5rem',
            shadows: 'glassy',
            spacing: 'compact',
            animations: 'floaty',
            layout: 'layered'
        },
        css: {
            borderRadius: '24px',
            background: 'rgba(255, 255, 255, 0.65)',
            backdropFilter: 'blur(16px) saturate(180%)',
            border: '1px solid rgba(255, 255, 255, 0.5)',
            boxShadow: '0 8px 32px 0 rgba(31, 38, 135, 0.1)',
            transition: 'all 0.3s ease-out',
            gap: '1.5rem'
        }
    },

    neo_brutalism: {
        name: 'Neo Brutalism',
        description: 'Bold, high contrast, solid borders',
        characteristics: {
            borderRadius: '0.5rem',
            shadows: 'hard-offset',
            spacing: 'tight',
            animations: 'snappy',
            layout: 'modular'
        },
        css: {
            borderRadius: '6px',
            border: '2px solid #000',
            boxShadow: '4px 4px 0px 0px #000',
            transition: 'all 0.15s cubic-bezier(0, 0, 0.2, 1)',
            gap: '1.5rem'
        }
    },

    luxury: {
        name: 'Silent Luxury',
        description: 'Refined, minimal, gold/monochrome accents',
        characteristics: {
            borderRadius: '0px',
            shadows: 'none',
            spacing: 'expansive',
            animations: 'slow-fade',
            layout: 'editorial'
        },
        css: {
            borderRadius: '0px',
            boxShadow: 'none',
            border: '1px solid rgba(0,0,0,0.05)',
            transition: 'all 0.8s cubic-bezier(0.19, 1, 0.22, 1)',
            gap: '3rem'
        }
    },

    aurora: {
        name: 'Aurora Gradient',
        description: 'Dark mode with glowing gradient orbs',
        characteristics: {
            borderRadius: '2rem',
            shadows: 'glow',
            spacing: 'fluid',
            animations: 'continuous-flow',
            layout: 'fluid'
        },
        css: {
            borderRadius: '32px',
            background: 'rgba(20, 20, 20, 0.8)',
            backdropFilter: 'blur(40px)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            boxShadow: '0 0 80px rgba(100, 50, 255, 0.15)',
            transition: 'all 0.5s ease',
            gap: '2rem'
        }
    }
};

/**
 * أنماط Layout
 */
const LAYOUT_PATTERNS = {
    grid_bento: {
        name: 'Bento Grid',
        description: 'Apple-style bento box layout',
        css: `
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(350px, 1fr));
      grid-auto-rows: minmax(200px, auto);
      gap: 1.5rem;
    `
    },

    // ... rest of layouts (keeping existing ones implicitly or overwriting if full block replaced)
    grid_modern: {
        name: 'Modern Grid',
        description: 'CSS Grid with auto-fit columns',
        css: `
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
      gap: 2rem;
    `
    },

    flexbox_centered: {
        name: 'Flexbox Centered',
        description: 'Centered flex layout',
        css: `
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 1.5rem;
    `
    },

    sidebar_layout: {
        name: 'Sidebar Layout',
        description: 'Fixed sidebar with main content',
        css: `
      display: grid;
      grid-template-columns: 280px 1fr;
      gap: 2rem;
      min-height: 100vh;
    `
    },

    hero_split: {
        name: 'Hero Split',
        description: '50/50 split for hero sections',
        css: `
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 4rem;
      align-items: center;
    `
    },

    masonry: {
        name: 'Masonry',
        description: 'Pinterest-style masonry layout',
        css: `
      columns: 3 300px;
      column-gap: 1.5rem;
    `
    }
};

/**
 * Animation Presets - ENHANCED
 */
const ANIMATION_PRESETS = {
    fade_up_stagger: {
        name: 'Fade Up Stagger',
        css: `
      @keyframes fadeUp {
        from { opacity: 0; transform: translateY(30px); }
        to { opacity: 1; transform: translateY(0); }
      }
      animation: fadeUp 0.8s cubic-bezier(0.2, 0.8, 0.2, 1) forwards;
    `
    },

    scale_reveal: {
        name: 'Scale Reveal',
        css: `
      @keyframes scaleReveal {
        0% { transform: scale(0.95); opacity: 0; filter: blur(10px); }
        100% { transform: scale(1); opacity: 1; filter: blur(0); }
      }
      animation: scaleReveal 0.6s ease-out forwards;
    `
    },

    elastic_slide: {
        name: 'Elastic Slide',
        css: `
      @keyframes elasticSlide {
        0% { transform: translateX(-100%); opacity: 0; }
        60% { transform: translateX(5%); }
        100% { transform: translateX(0); opacity: 1; }
      }
      animation: elasticSlide 1s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards;
    `
    },

    shimmer: {
        name: 'Skeleton Shimmer',
        css: `
      @keyframes shimmer {
        0% { background-position: -1000px 0; }
        100% { background-position: 1000px 0; }
      }
      background: linear-gradient(to right, #f6f7f8 0%, #edeef1 20%, #f6f7f8 40%, #f6f7f8 100%);
      background-size: 1000px 100%;
      animation: shimmer 2s infinite linear;
    `
    },

    // Keeping some reliable classics
    fade_in: {
        name: 'Fade In',
        css: `animation: fadeIn 0.5s ease-out forwards; @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }`
    }
};

/**
 * Responsive Breakpoints
 */
const RESPONSIVE_BREAKPOINTS = {
    mobile: '640px',
    tablet: '768px',
    laptop: '1024px',
    desktop: '1280px',
    wide: '1536px'
};

/**
 * اختيار نظام Typography بناءً على نوع المشروع
 */
function selectTypography(projectType) {
    const typePreferences = {
        restaurant: 'elegant_serif',
        dashboard: 'modern_sans',
        portfolio: 'creative_display',
        ecommerce: 'modern_sans',
        blog: 'elegant_serif',
        game: 'tech_mono',
        landing: 'creative_display',
        website: 'modern_sans',
        application: 'modern_sans'
    };

    const selected = typePreferences[projectType] || 'modern_sans';
    return TYPOGRAPHY_SYSTEMS[selected];
}

/**
 * اختيار نمط التصميم بناءً على نوع المشروع
 */
function selectDesignStyle(projectType, sessionId) {
    const typePreferences = {
        restaurant: ['elegant', 'modern'],
        dashboard: ['modern', 'minimal', 'glassmorphism'],
        portfolio: ['elegant', 'bold', 'modern'],
        ecommerce: ['modern', 'bold'],
        blog: ['minimal', 'elegant'],
        game: ['bold', 'glassmorphism'],
        landing: ['bold', 'modern', 'glassmorphism'],
        website: ['modern', 'minimal'],
        application: ['modern', 'glassmorphism']
    };

    const seed = sessionId ? parseInt(sessionId.slice(-8), 16) : Date.now();
    const preferred = typePreferences[projectType] || ['modern'];
    const randomIndex = seed % preferred.length;
    const styleKey = preferred[randomIndex];

    return {
        key: styleKey,
        ...DESIGN_STYLES[styleKey]
    };
}

/**
 * اختيار Layout Pattern بناءً على نوع المشروع
 */
function selectLayoutPattern(projectType, sectionType) {
    const patterns = {
        restaurant: {
            menu: 'grid_modern',
            hero: 'hero_split',
            gallery: 'masonry'
        },
        dashboard: {
            main: 'sidebar_layout',
            metrics: 'grid_modern',
            charts: 'flexbox_centered'
        },
        portfolio: {
            projects: 'masonry',
            hero: 'hero_split',
            skills: 'grid_modern'
        },
        ecommerce: {
            products: 'grid_modern',
            hero: 'hero_split',
            cart: 'flexbox_centered'
        },
        blog: {
            articles: 'grid_modern',
            hero: 'flexbox_centered',
            sidebar: 'sidebar_layout'
        },
        game: {
            main: 'flexbox_centered',
            ui: 'grid_modern'
        },
        landing: {
            hero: 'hero_split',
            features: 'grid_modern',
            testimonials: 'masonry'
        },
        website: {
            hero: 'hero_split',
            content: 'grid_modern',
            footer: 'flexbox_centered'
        }
    };

    return patterns[projectType]?.[sectionType] || 'grid_modern';
}

/**
 * توليد CSS Variables للتصميم الكامل
 */
function generateDesignTokens(palette, typography, designStyle) {
    return `
/* ═══════════════════════════════════════════════════════════════
   🎨 Design Tokens - Auto-generated
   ═══════════════════════════════════════════════════════════════ */

:root {
  /* Colors */
  --color-primary: ${palette.primary};
  --color-secondary: ${palette.secondary};
  --color-accent: ${palette.accent};
  --color-text: ${palette.text};
  --color-background: ${palette.surface || '#ffffff'};

  /* Typography */
  --font-primary: ${typography.primary};
  --font-secondary: ${typography.secondary};
  --font-mono: ${typography.mono};

  --font-weight-light: ${typography.weights.light};
  --font-weight-regular: ${typography.weights.regular};
  --font-weight-medium: ${typography.weights.medium};
  --font-weight-semibold: ${typography.weights.semibold};
  --font-weight-bold: ${typography.weights.bold};

  --font-size-xs: ${typography.sizes.xs};
  --font-size-sm: ${typography.sizes.sm};
  --font-size-base: ${typography.sizes.base};
  --font-size-lg: ${typography.sizes.lg};
  --font-size-xl: ${typography.sizes.xl};
  --font-size-2xl: ${typography.sizes['2xl']};
  --font-size-3xl: ${typography.sizes['3xl']};
  --font-size-4xl: ${typography.sizes['4xl']};
  --font-size-5xl: ${typography.sizes['5xl']};

  --line-height-tight: ${typography.lineHeights.tight};
  --line-height-normal: ${typography.lineHeights.normal};
  --line-height-relaxed: ${typography.lineHeights.relaxed};

  /* Design Style */
  --border-radius: ${designStyle.css.borderRadius};
  --box-shadow: ${designStyle.css.boxShadow || 'none'};
  --transition: ${designStyle.css.transition};
  --gap: ${designStyle.css.gap};

  /* Spacing Scale */
  --space-1: 0.25rem;
  --space-2: 0.5rem;
  --space-3: 0.75rem;
  --space-4: 1rem;
  --space-5: 1.25rem;
  --space-6: 1.5rem;
  --space-8: 2rem;
  --space-10: 2.5rem;
  --space-12: 3rem;
  --space-16: 4rem;

  /* Breakpoints */
  --breakpoint-mobile: ${RESPONSIVE_BREAKPOINTS.mobile};
  --breakpoint-tablet: ${RESPONSIVE_BREAKPOINTS.tablet};
  --breakpoint-laptop: ${RESPONSIVE_BREAKPOINTS.laptop};
  --breakpoint-desktop: ${RESPONSIVE_BREAKPOINTS.desktop};
}

/* ═══════════════════════════════════════════════════════════════
   🎯 Base Styles
   ═══════════════════════════════════════════════════════════════ */

* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

body {
  font-family: var(--font-primary);
  font-size: var(--font-size-base);
  line-height: var(--line-height-normal);
  color: var(--color-text);
  background: var(--color-background);
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

h1, h2, h3, h4, h5, h6 {
  font-family: var(--font-primary);
  font-weight: var(--font-weight-bold);
  line-height: var(--line-height-tight);
}

h1 { font-size: var(--font-size-5xl); }
h2 { font-size: var(--font-size-4xl); }
h3 { font-size: var(--font-size-3xl); }
h4 { font-size: var(--font-size-2xl); }
h5 { font-size: var(--font-size-xl); }
h6 { font-size: var(--font-size-lg); }

a {
  color: var(--color-primary);
  text-decoration: none;
  transition: var(--transition);
}

a:hover {
  color: var(--color-secondary);
}

button {
  font-family: var(--font-primary);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  border: none;
  border-radius: var(--border-radius);
  transition: var(--transition);
}

img {
  max-width: 100%;
  height: auto;
  display: block;
}
`;
}

export {
    TYPOGRAPHY_SYSTEMS,
    DESIGN_STYLES,
    LAYOUT_PATTERNS,
    ANIMATION_PRESETS,
    RESPONSIVE_BREAKPOINTS,
    selectTypography,
    selectDesignStyle,
    selectLayoutPattern,
    generateDesignTokens
};

