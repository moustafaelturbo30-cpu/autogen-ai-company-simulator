// server/core/production-templates.js
// ═══════════════════════════════════════════════════════════════════════════
// 🏭 PRODUCTION TEMPLATES - قوالب كود جاهزة للإنتاج
// ═══════════════════════════════════════════════════════════════════════════

import { log } from '../utils/logging.js';

// ═══════════════════════════════════════════════════════════════════════════
// 🎨 CSS TEMPLATES
// ═══════════════════════════════════════════════════════════════════════════

export const CSS_RESET = `/* 🔄 Modern CSS Reset */
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
html { scroll-behavior: smooth; font-size: 16px; }
body { min-height: 100vh; line-height: 1.6; -webkit-font-smoothing: antialiased; }
img, picture, video, canvas, svg { display: block; max-width: 100%; }
input, button, textarea, select { font: inherit; }
p, h1, h2, h3, h4, h5, h6 { overflow-wrap: break-word; }
a { text-decoration: none; color: inherit; }
ul, ol { list-style: none; }
`;

export const CSS_VARIABLES_TEMPLATE = (colors) => `
/* 🎨 Design System Variables */
:root {
  /* Colors */
  --color-primary: ${colors?.primary || '#6366f1'};
  --color-primary-hover: ${colors?.primaryHover || '#4f46e5'};
  --color-secondary: ${colors?.secondary || '#8b5cf6'};
  --color-accent: ${colors?.accent || '#f59e0b'};
  --color-background: ${colors?.background || '#0f172a'};
  --color-surface: ${colors?.surface || '#1e293b'};
  --color-surface-hover: ${colors?.surfaceHover || '#334155'};
  --color-text: ${colors?.text || '#f8fafc'};
  --color-text-muted: ${colors?.textMuted || '#94a3b8'};
  --color-border: ${colors?.border || '#334155'};
  --color-success: #10b981;
  --color-warning: #f59e0b;
  --color-error: #ef4444;
  
  /* Typography */
  --font-primary: 'Inter', 'Segoe UI', system-ui, sans-serif;
  --font-arabic: 'Cairo', 'Tajawal', sans-serif;
  --font-mono: 'JetBrains Mono', 'Fira Code', monospace;
  
  /* Spacing */
  --space-xs: 0.25rem;
  --space-sm: 0.5rem;
  --space-md: 1rem;
  --space-lg: 1.5rem;
  --space-xl: 2rem;
  --space-2xl: 3rem;
  --space-3xl: 4rem;
  
  /* Border Radius */
  --radius-sm: 0.375rem;
  --radius-md: 0.5rem;
  --radius-lg: 0.75rem;
  --radius-xl: 1rem;
  --radius-2xl: 1.5rem;
  --radius-full: 9999px;
  
  /* Shadows */
  --shadow-sm: 0 1px 2px rgba(0,0,0,0.1);
  --shadow-md: 0 4px 6px -1px rgba(0,0,0,0.1);
  --shadow-lg: 0 10px 15px -3px rgba(0,0,0,0.2);
  --shadow-xl: 0 20px 25px -5px rgba(0,0,0,0.3);
  --shadow-glow: 0 0 20px rgba(99, 102, 241, 0.3);
  
  /* Transitions */
  --transition-fast: 150ms ease;
  --transition-normal: 300ms ease;
  --transition-slow: 500ms ease;
  
  /* Z-Index */
  --z-dropdown: 100;
  --z-sticky: 200;
  --z-modal: 300;
  --z-toast: 400;
}
`;

export const CSS_UTILITIES = `
/* 📦 Utility Classes */
.container { width: 100%; max-width: 1280px; margin: 0 auto; padding: 0 var(--space-lg); }
.flex { display: flex; }
.flex-col { flex-direction: column; }
.items-center { align-items: center; }
.justify-center { justify-content: center; }
.justify-between { justify-content: space-between; }
.gap-sm { gap: var(--space-sm); }
.gap-md { gap: var(--space-md); }
.gap-lg { gap: var(--space-lg); }
.grid { display: grid; }
.grid-cols-2 { grid-template-columns: repeat(2, 1fr); }
.grid-cols-3 { grid-template-columns: repeat(3, 1fr); }
.grid-cols-4 { grid-template-columns: repeat(4, 1fr); }
.text-center { text-align: center; }
.text-muted { color: var(--color-text-muted); }
.font-bold { font-weight: 700; }
.hidden { display: none; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); border: 0; }

/* 🎬 Animations */
@keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
@keyframes fadeInUp { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }
@keyframes slideInLeft { from { opacity: 0; transform: translateX(-20px); } to { opacity: 1; transform: translateX(0); } }
@keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
@keyframes spin { to { transform: rotate(360deg); } }
@keyframes bounce { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-10px); } }

.animate-fadeIn { animation: fadeIn 0.5s ease forwards; }
.animate-fadeInUp { animation: fadeInUp 0.5s ease forwards; }
.animate-pulse { animation: pulse 2s infinite; }
.animate-spin { animation: spin 1s linear infinite; }
`;

export const CSS_COMPONENTS = `
/* 🧩 Component Styles */

/* Buttons */
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-sm);
  padding: var(--space-sm) var(--space-lg);
  border-radius: var(--radius-lg);
  font-weight: 600;
  cursor: pointer;
  border: none;
  transition: all var(--transition-normal);
}
.btn-primary {
  background: linear-gradient(135deg, var(--color-primary), var(--color-secondary));
  color: white;
  box-shadow: var(--shadow-md);
}
.btn-primary:hover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-lg), var(--shadow-glow);
}
.btn-secondary {
  background: var(--color-surface);
  color: var(--color-text);
  border: 1px solid var(--color-border);
}
.btn-secondary:hover {
  background: var(--color-surface-hover);
}
.btn-ghost {
  background: transparent;
  color: var(--color-text);
}
.btn-ghost:hover {
  background: var(--color-surface);
}

/* Cards */
.card {
  background: var(--color-surface);
  border-radius: var(--radius-xl);
  padding: var(--space-xl);
  border: 1px solid var(--color-border);
  transition: all var(--transition-normal);
}
.card:hover {
  transform: translateY(-4px);
  box-shadow: var(--shadow-xl);
  border-color: var(--color-primary);
}
.card-glass {
  background: rgba(255, 255, 255, 0.05);
  backdrop-filter: blur(10px);
  border: 1px solid rgba(255, 255, 255, 0.1);
}

/* Inputs */
.input {
  width: 100%;
  padding: var(--space-md);
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  color: var(--color-text);
  transition: all var(--transition-fast);
}
.input:focus {
  outline: none;
  border-color: var(--color-primary);
  box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.2);
}
.input::placeholder {
  color: var(--color-text-muted);
}

/* Badge */
.badge {
  display: inline-flex;
  align-items: center;
  padding: var(--space-xs) var(--space-sm);
  border-radius: var(--radius-full);
  font-size: 0.75rem;
  font-weight: 600;
}
.badge-primary { background: var(--color-primary); color: white; }
.badge-success { background: var(--color-success); color: white; }
.badge-warning { background: var(--color-warning); color: black; }
.badge-error { background: var(--color-error); color: white; }

/* Avatar */
.avatar {
  width: 40px;
  height: 40px;
  border-radius: var(--radius-full);
  object-fit: cover;
  border: 2px solid var(--color-border);
}
.avatar-lg { width: 64px; height: 64px; }
.avatar-xl { width: 96px; height: 96px; }

/* Loading */
.loading {
  width: 24px;
  height: 24px;
  border: 3px solid var(--color-border);
  border-top-color: var(--color-primary);
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

/* Toast */
.toast {
  position: fixed;
  bottom: var(--space-lg);
  right: var(--space-lg);
  padding: var(--space-md) var(--space-xl);
  background: var(--color-surface);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-xl);
  animation: slideInLeft 0.3s ease;
  z-index: var(--z-toast);
}

/* Modal */
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.7);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: var(--z-modal);
}
.modal {
  background: var(--color-surface);
  border-radius: var(--radius-xl);
  padding: var(--space-2xl);
  max-width: 500px;
  width: 90%;
  animation: fadeInUp 0.3s ease;
}
`;

export const CSS_RESPONSIVE = `
/* 📱 Responsive Breakpoints */
@media (max-width: 640px) {
  .container { padding: 0 var(--space-md); }
  .grid-cols-2, .grid-cols-3, .grid-cols-4 { grid-template-columns: 1fr; }
  .hide-mobile { display: none; }
}
@media (max-width: 768px) {
  html { font-size: 14px; }
  .hide-tablet { display: none; }
}
@media (min-width: 1024px) {
  .show-mobile-only { display: none; }
}
`;

// ═══════════════════════════════════════════════════════════════════════════
// 📄 HTML TEMPLATES
// ═══════════════════════════════════════════════════════════════════════════

export const HTML_HEAD_TEMPLATE = (title, description) => `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="description" content="${description || 'مشروع عربي احترافي'}">
  <meta name="theme-color" content="#6366f1">
  <title>${title || 'مشروع جديد'}</title>
  
  <!-- Fonts -->
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
  
  <!-- Styles -->
  <link rel="stylesheet" href="style.css">
</head>
<body>
`;

export const HTML_FOOTER_TEMPLATE = `
  <!-- Scripts -->
  <script src="script.js"></script>
</body>
</html>`;

// ═══════════════════════════════════════════════════════════════════════════
// ⚡ JAVASCRIPT TEMPLATES
// ═══════════════════════════════════════════════════════════════════════════

export const JS_APP_TEMPLATE = `// 🚀 App Core
'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// 📦 STATE MANAGEMENT
// ═══════════════════════════════════════════════════════════════════════════

const state = {
  isLoading: false,
  error: null,
  data: null
};

const listeners = new Set();

function setState(newState) {
  Object.assign(state, newState);
  listeners.forEach(fn => fn(state));
}

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// ═══════════════════════════════════════════════════════════════════════════
// 🔧 UTILITIES
// ═══════════════════════════════════════════════════════════════════════════

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => document.querySelectorAll(selector);

function debounce(fn, delay = 300) {
  let timeout;
  return (...args) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => fn(...args), delay);
  };
}

function formatNumber(num) {
  return new Intl.NumberFormat('ar-SA').format(num);
}

function formatDate(date) {
  return new Intl.DateTimeFormat('ar-SA', { 
    year: 'numeric', month: 'long', day: 'numeric' 
  }).format(new Date(date));
}

function showToast(message, type = 'info') {
  const toast = document.createElement('div');
  toast.className = \`toast toast-\${type}\`;
  toast.textContent = message;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 3000);
}

// ═══════════════════════════════════════════════════════════════════════════
// 🌐 API HELPERS
// ═══════════════════════════════════════════════════════════════════════════

async function fetchData(url, options = {}) {
  setState({ isLoading: true, error: null });
  
  try {
    const response = await fetch(url, {
      headers: { 'Content-Type': 'application/json' },
      ...options
    });
    
    if (!response.ok) throw new Error(\`HTTP \${response.status}\`);
    
    const data = await response.json();
    setState({ data, isLoading: false });
    return data;
  } catch (error) {
    setState({ error: error.message, isLoading: false });
    showToast(error.message, 'error');
    throw error;
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// 🎬 DOM HELPERS
// ═══════════════════════════════════════════════════════════════════════════

function createElement(tag, attrs = {}, children = []) {
  const el = document.createElement(tag);
  Object.entries(attrs).forEach(([key, value]) => {
    if (key === 'className') el.className = value;
    else if (key === 'onclick') el.onclick = value;
    else el.setAttribute(key, value);
  });
  children.forEach(child => {
    if (typeof child === 'string') el.appendChild(document.createTextNode(child));
    else el.appendChild(child);
  });
  return el;
}

function render(container, element) {
  if (typeof container === 'string') container = $(container);
  container.innerHTML = '';
  container.appendChild(element);
}

// ═══════════════════════════════════════════════════════════════════════════
// 🚀 INITIALIZATION
// ═══════════════════════════════════════════════════════════════════════════

document.addEventListener('DOMContentLoaded', () => {
  console.log('🚀 App initialized!');
  init();
});

function init() {
  // Add your initialization logic here
}
`;

// ═══════════════════════════════════════════════════════════════════════════
// 🏪 PROJECT TYPE TEMPLATES
// ═══════════════════════════════════════════════════════════════════════════

export const PROJECT_TEMPLATES = {
    ecommerce: {
        name: 'متجر إلكتروني',
        components: ['header', 'hero', 'products', 'cart', 'footer'],
        features: ['cart', 'checkout', 'search', 'filters']
    },
    dashboard: {
        name: 'لوحة تحكم',
        components: ['sidebar', 'header', 'stats', 'charts', 'table'],
        features: ['charts', 'tables', 'filters', 'export']
    },
    landing: {
        name: 'صفحة هبوط',
        components: ['hero', 'features', 'testimonials', 'pricing', 'cta', 'footer'],
        features: ['smooth_scroll', 'animations', 'form']
    },
    portfolio: {
        name: 'معرض أعمال',
        components: ['hero', 'about', 'projects', 'skills', 'contact'],
        features: ['gallery', 'animations', 'form']
    },
    blog: {
        name: 'مدونة',
        components: ['header', 'posts', 'sidebar', 'footer'],
        features: ['search', 'categories', 'pagination']
    }
};

// ═══════════════════════════════════════════════════════════════════════════
// 🎯 COMPONENT TEMPLATES
// ═══════════════════════════════════════════════════════════════════════════

export const COMPONENT_TEMPLATES = {
    header: {
        html: `<header class="header">
  <div class="container flex items-center justify-between">
    <a href="/" class="logo">
      <span class="logo-icon">🚀</span>
      <span class="logo-text">العلامة التجارية</span>
    </a>
    <nav class="nav hide-mobile">
      <a href="#" class="nav-link">الرئيسية</a>
      <a href="#features" class="nav-link">المميزات</a>
      <a href="#about" class="nav-link">من نحن</a>
      <a href="#contact" class="nav-link">تواصل معنا</a>
    </nav>
    <div class="header-actions">
      <button class="btn btn-primary">ابدأ الآن</button>
      <button class="menu-toggle show-mobile-only" aria-label="القائمة">☰</button>
    </div>
  </div>
</header>`,
        css: `.header {
  position: sticky;
  top: 0;
  background: rgba(15, 23, 42, 0.9);
  backdrop-filter: blur(10px);
  border-bottom: 1px solid var(--color-border);
  padding: var(--space-md) 0;
  z-index: var(--z-sticky);
}
.logo { display: flex; align-items: center; gap: var(--space-sm); font-weight: 700; font-size: 1.25rem; }
.logo-icon { font-size: 1.5rem; }
.nav { display: flex; gap: var(--space-xl); }
.nav-link { color: var(--color-text-muted); transition: color var(--transition-fast); }
.nav-link:hover { color: var(--color-primary); }
.header-actions { display: flex; align-items: center; gap: var(--space-md); }
.menu-toggle { font-size: 1.5rem; background: none; border: none; color: var(--color-text); cursor: pointer; }`
    },

    hero: {
        html: `<section class="hero">
  <div class="container">
    <div class="hero-content">
      <span class="hero-badge badge badge-primary">✨ جديد</span>
      <h1 class="hero-title">
        أنشئ مشاريع مذهلة
        <span class="gradient-text">بسرعة فائقة</span>
      </h1>
      <p class="hero-description">
        منصة متكاملة لبناء تطبيقات الويب الحديثة بأحدث التقنيات وأفضل الممارسات
      </p>
      <div class="hero-actions">
        <button class="btn btn-primary btn-lg">ابدأ مجاناً</button>
        <button class="btn btn-secondary btn-lg">شاهد العرض</button>
      </div>
      <div class="hero-stats">
        <div class="stat">
          <span class="stat-value">10K+</span>
          <span class="stat-label">مستخدم</span>
        </div>
        <div class="stat">
          <span class="stat-value">500+</span>
          <span class="stat-label">مشروع</span>
        </div>
        <div class="stat">
          <span class="stat-value">99%</span>
          <span class="stat-label">رضا</span>
        </div>
      </div>
    </div>
  </div>
</section>`,
        css: `.hero {
  min-height: 80vh;
  display: flex;
  align-items: center;
  background: radial-gradient(ellipse at top, rgba(99, 102, 241, 0.15) 0%, transparent 50%);
  padding: var(--space-3xl) 0;
}
.hero-content { max-width: 800px; text-align: center; margin: 0 auto; }
.hero-badge { margin-bottom: var(--space-lg); }
.hero-title { font-size: clamp(2.5rem, 5vw, 4rem); font-weight: 800; line-height: 1.1; margin-bottom: var(--space-lg); }
.gradient-text { background: linear-gradient(135deg, var(--color-primary), var(--color-secondary)); -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-clip: text; }
.hero-description { font-size: 1.25rem; color: var(--color-text-muted); margin-bottom: var(--space-xl); max-width: 600px; margin-left: auto; margin-right: auto; }
.hero-actions { display: flex; gap: var(--space-md); justify-content: center; flex-wrap: wrap; margin-bottom: var(--space-2xl); }
.btn-lg { padding: var(--space-md) var(--space-2xl); font-size: 1.1rem; }
.hero-stats { display: flex; gap: var(--space-2xl); justify-content: center; }
.stat { text-align: center; }
.stat-value { display: block; font-size: 2rem; font-weight: 700; color: var(--color-primary); }
.stat-label { font-size: 0.875rem; color: var(--color-text-muted); }`
    },

    features: {
        html: `<section id="features" class="features">
  <div class="container">
    <div class="section-header">
      <span class="section-badge badge badge-primary">المميزات</span>
      <h2 class="section-title">كل ما تحتاجه في مكان واحد</h2>
      <p class="section-description">مجموعة شاملة من الأدوات والميزات لتسريع عملك</p>
    </div>
    <div class="features-grid">
      <div class="feature-card card">
        <div class="feature-icon">⚡</div>
        <h3 class="feature-title">سرعة فائقة</h3>
        <p class="feature-description">أداء محسّن لتجربة مستخدم سلسة</p>
      </div>
      <div class="feature-card card">
        <div class="feature-icon">🎨</div>
        <h3 class="feature-title">تصميم مرن</h3>
        <p class="feature-description">قابل للتخصيص بالكامل حسب احتياجاتك</p>
      </div>
      <div class="feature-card card">
        <div class="feature-icon">🔒</div>
        <h3 class="feature-title">أمان متقدم</h3>
        <p class="feature-description">حماية بياناتك بأحدث التقنيات</p>
      </div>
      <div class="feature-card card">
        <div class="feature-icon">📱</div>
        <h3 class="feature-title">متجاوب</h3>
        <p class="feature-description">يعمل على جميع الأجهزة بشكل مثالي</p>
      </div>
    </div>
  </div>
</section>`,
        css: `.features { padding: var(--space-3xl) 0; }
.section-header { text-align: center; margin-bottom: var(--space-3xl); }
.section-badge { margin-bottom: var(--space-md); }
.section-title { font-size: 2.5rem; font-weight: 700; margin-bottom: var(--space-md); }
.section-description { color: var(--color-text-muted); font-size: 1.125rem; max-width: 600px; margin: 0 auto; }
.features-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: var(--space-xl); }
.feature-card { text-align: center; }
.feature-icon { font-size: 3rem; margin-bottom: var(--space-md); }
.feature-title { font-size: 1.25rem; font-weight: 600; margin-bottom: var(--space-sm); }
.feature-description { color: var(--color-text-muted); }`
    },

    footer: {
        html: `<footer class="footer">
  <div class="container">
    <div class="footer-grid">
      <div class="footer-brand">
        <a href="/" class="logo">
          <span class="logo-icon">🚀</span>
          <span class="logo-text">العلامة التجارية</span>
        </a>
        <p class="footer-description">نبني مستقبل الويب العربي</p>
      </div>
      <div class="footer-links">
        <h4>روابط سريعة</h4>
        <a href="#">الرئيسية</a>
        <a href="#">من نحن</a>
        <a href="#">الخدمات</a>
        <a href="#">تواصل معنا</a>
      </div>
      <div class="footer-links">
        <h4>الدعم</h4>
        <a href="#">الأسئلة الشائعة</a>
        <a href="#">المستندات</a>
        <a href="#">سياسة الخصوصية</a>
      </div>
    </div>
    <div class="footer-bottom">
      <p>&copy; 2024 جميع الحقوق محفوظة</p>
    </div>
  </div>
</footer>`,
        css: `.footer { background: var(--color-surface); padding: var(--space-3xl) 0 var(--space-lg); margin-top: var(--space-3xl); border-top: 1px solid var(--color-border); }
.footer-grid { display: grid; grid-template-columns: 2fr 1fr 1fr; gap: var(--space-2xl); margin-bottom: var(--space-2xl); }
@media (max-width: 768px) { .footer-grid { grid-template-columns: 1fr; text-align: center; } }
.footer-brand .logo { justify-content: start; margin-bottom: var(--space-md); }
@media (max-width: 768px) { .footer-brand .logo { justify-content: center; } }
.footer-description { color: var(--color-text-muted); }
.footer-links h4 { font-weight: 600; margin-bottom: var(--space-md); }
.footer-links a { display: block; color: var(--color-text-muted); margin-bottom: var(--space-sm); transition: color var(--transition-fast); }
.footer-links a:hover { color: var(--color-primary); }
.footer-bottom { text-align: center; padding-top: var(--space-lg); border-top: 1px solid var(--color-border); color: var(--color-text-muted); font-size: 0.875rem; }`
    }
};

// ═══════════════════════════════════════════════════════════════════════════
// 🔧 TEMPLATE GENERATOR
// ═══════════════════════════════════════════════════════════════════════════

/**
 * توليد كود كامل من القوالب
 */
export function generateFromTemplate(projectType, options = {}) {
    const template = PROJECT_TEMPLATES[projectType];
    if (!template) {
        log(`[Templates] ⚠️ Template not found: ${projectType}, using landing`);
        return generateFromTemplate('landing', options);
    }

    const { title, description, colors } = options;

    // Generate HTML
    let html = HTML_HEAD_TEMPLATE(title || template.name, description);
    template.components.forEach(comp => {
        if (COMPONENT_TEMPLATES[comp]) {
            html += COMPONENT_TEMPLATES[comp].html + '\n';
        }
    });
    html += HTML_FOOTER_TEMPLATE;

    // Generate CSS
    let css = CSS_RESET;
    css += CSS_VARIABLES_TEMPLATE(colors);
    css += CSS_UTILITIES;
    css += CSS_COMPONENTS;
    template.components.forEach(comp => {
        if (COMPONENT_TEMPLATES[comp]) {
            css += COMPONENT_TEMPLATES[comp].css + '\n';
        }
    });
    css += CSS_RESPONSIVE;

    // Generate JS
    const js = JS_APP_TEMPLATE;

    return {
        html,
        css,
        js,
        files: [
            { file: 'index.html', content: html },
            { file: 'style.css', content: css },
            { file: 'script.js', content: js }
        ]
    };
}

export default {
    generateFromTemplate,
    PROJECT_TEMPLATES,
    COMPONENT_TEMPLATES,
    CSS_RESET,
    CSS_VARIABLES_TEMPLATE,
    CSS_UTILITIES,
    CSS_COMPONENTS,
    CSS_RESPONSIVE,
    HTML_HEAD_TEMPLATE,
    JS_APP_TEMPLATE
};
