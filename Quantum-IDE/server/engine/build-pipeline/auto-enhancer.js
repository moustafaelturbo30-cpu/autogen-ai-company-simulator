class AutoEnhancer {
	constructor() {
		this.enhancementHistory = [];

		// قائمة التحسينات المتاحة
		this.availableEnhancements = {
			accessibility: {
				name: 'Accessibility',
				description: 'إضافة aria-labels, roles, alt texts',
				priority: 'high',
				enabled: true
			},
			seo: {
				name: 'SEO',
				description: 'إضافة meta tags, semantic HTML, structured data',
				priority: 'high',
				enabled: true
			},
			errorHandling: {
				name: 'Error Handling',
				description: 'إضافة try/catch, error messages, fallbacks',
				priority: 'critical',
				enabled: true
			},
			animations: {
				name: 'Animations',
				description: 'إضافة transitions, hover effects, micro-interactions',
				priority: 'medium',
				enabled: true
			},
			darkMode: {
				name: 'Dark Mode',
				description: 'دعم الوضع الداكن',
				priority: 'medium',
				enabled: true
			},
			responsive: {
				name: 'Responsive',
				description: 'تحسين التجاوب مع كل الشاشات',
				priority: 'high',
				enabled: true
			},
			performance: {
				name: 'Performance',
				description: 'تحسين الأداء وسرعة التحميل',
				priority: 'medium',
				enabled: true
			},
			loading: {
				name: 'Loading States',
				description: 'إضافة حالات التحميل والـ spinners',
				priority: 'medium',
				enabled: true
			},
			comments: {
				name: 'Documentation',
				description: 'إضافة تعليقات توضيحية',
				priority: 'low',
				enabled: true
			}
		};
	}

	/**
	 * تحسين المشروع الكامل
	 */
	async enhance(code, sessionId, options = {}) {
		log('\n' + '═'.repeat(70));
		log('✨ AUTO ENHANCER: بدء التحسينات');
		log('═'.repeat(70) + '\n');

		push(sessionId, '✨ بدء التحسينات التلقائية...');

		const enhancement = {
			timestamp: Date.now(),
			originalCode: JSON.parse(JSON.stringify(code)),
			enhancedCode: JSON.parse(JSON.stringify(code)),
			appliedEnhancements: [],
			stats: {
				linesAdded: 0,
				featuresAdded: 0
			}
		};

		// استخراج الكود
		let html = this.extractHTML(code);
		let css = this.extractCSS(code);
		let js = this.extractJS(code);

		// 1. تحسين HTML (Accessibility + SEO)
		if (html && this.availableEnhancements.accessibility.enabled) {
			log('[Enhancer] ♿ تحسين Accessibility...');
			push(sessionId, '♿ تحسين Accessibility...');

			const a11yResult = this.enhanceAccessibility(html);
			html = a11yResult.html;
			enhancement.appliedEnhancements.push({
				type: 'accessibility',
				changes: a11yResult.changes
			});
		}

		if (html && this.availableEnhancements.seo.enabled) {
			log('[Enhancer] 🔍 تحسين SEO...');
			push(sessionId, '🔍 تحسين SEO...');

			const seoResult = this.enhanceSEO(html);
			html = seoResult.html;
			enhancement.appliedEnhancements.push({
				type: 'seo',
				changes: seoResult.changes
			});
		}

		// 2. تحسين CSS (Animations + Dark Mode + Responsive)
		if (css && this.availableEnhancements.animations.enabled) {
			log('[Enhancer] 🎬 إضافة Animations...');
			push(sessionId, '🎬 إضافة Animations...');

			const animResult = this.enhanceAnimations(css);
			css = animResult.css;
			enhancement.appliedEnhancements.push({
				type: 'animations',
				changes: animResult.changes
			});
		}

		if (css && this.availableEnhancements.darkMode.enabled) {
			log('[Enhancer] 🌙 إضافة Dark Mode...');
			push(sessionId, '🌙 إضافة Dark Mode...');

			const darkResult = this.enhanceDarkMode(css, html);
			css = darkResult.css;
			if (darkResult.html) html = darkResult.html;
			enhancement.appliedEnhancements.push({
				type: 'darkMode',
				changes: darkResult.changes
			});
		}

		if (css && this.availableEnhancements.responsive.enabled) {
			log('[Enhancer] 📱 تحسين Responsive...');
			push(sessionId, '📱 تحسين Responsive...');

			const respResult = this.enhanceResponsive(css);
			css = respResult.css;
			enhancement.appliedEnhancements.push({
				type: 'responsive',
				changes: respResult.changes
			});
		}

		// 3. تحسين JavaScript (Error Handling + Loading States)
		if (js && this.availableEnhancements.errorHandling.enabled) {
			log('[Enhancer] 🛡️ تحسين Error Handling...');
			push(sessionId, '🛡️ تحسين Error Handling...');

			const errorResult = this.enhanceErrorHandling(js);
			js = errorResult.js;
			enhancement.appliedEnhancements.push({
				type: 'errorHandling',
				changes: errorResult.changes
			});
		}

		if (js && this.availableEnhancements.loading.enabled) {
			log('[Enhancer] ⏳ إضافة Loading States...');
			push(sessionId, '⏳ إضافة Loading States...');

			const loadResult = this.enhanceLoadingStates(js, html, css);
			js = loadResult.js;
			if (loadResult.css) css = loadResult.css;
			enhancement.appliedEnhancements.push({
				type: 'loading',
				changes: loadResult.changes
			});
		}

		// 4. إضافة التعليقات
		if (this.availableEnhancements.comments.enabled) {
			log('[Enhancer] 📝 إضافة التوثيق...');

			const docResult = this.enhanceDocumentation(html, css, js);
			html = docResult.html;
			css = docResult.css;
			js = docResult.js;
			enhancement.appliedEnhancements.push({
				type: 'documentation',
				changes: docResult.changes
			});
		}

		// تحديث الكود المُحسّن
		enhancement.enhancedCode = this.updateCode(code, html, css, js);

		// حساب الإحصائيات
		const originalLines = this.countLines(enhancement.originalCode);
		const enhancedLines = this.countLines(enhancement.enhancedCode);
		enhancement.stats.linesAdded = enhancedLines - originalLines;
		enhancement.stats.featuresAdded = enhancement.appliedEnhancements.length;

		// حفظ التحسين
		this.enhancementHistory.push(enhancement);

		log('\n[Enhancer] ✅ اكتملت التحسينات!');
		log(`  - أسطر مُضافة: ${enhancement.stats.linesAdded}`);
		log(`  - ميزات مُضافة: ${enhancement.stats.featuresAdded}`);

		push(sessionId, `✅ تم إضافة ${enhancement.stats.featuresAdded} تحسينات!`);

		return enhancement;
	}

	// ═══════════════════════════════════════════════════════════════
	// 🔧 دوال التحسين
	// ═══════════════════════════════════════════════════════════════

	/**
	 * تحسين Accessibility
	 */
	enhanceAccessibility(html) {
		const changes = [];

		// إضافة alt للصور
		html = html.replace(/<img(?![^>]*alt=)([^>]*)>/gi, (match, attrs) => {
			changes.push('Added alt to image');
			return `<img${attrs} alt="صورة">`;
		});

		// إضافة aria-label للأزرار بدون نص
		html = html.replace(/<button([^>]*)>\s*(<[^>]+>)\s*<\/button>/gi, (match, attrs, content) => {
			if (!attrs.includes('aria-label')) {
				changes.push('Added aria-label to button');
				return `<button${attrs} aria-label="زر">${content}</button>`;
			}
			return match;
		});

		// إضافة role للـ navigation
		html = html.replace(/<nav(?![^>]*role=)([^>]*)>/gi, (match, attrs) => {
			changes.push('Added role to nav');
			return `<nav${attrs} role="navigation">`;
		});

		// إضافة role للـ main
		html = html.replace(/<main(?![^>]*role=)([^>]*)>/gi, (match, attrs) => {
			changes.push('Added role to main');
			return `<main${attrs} role="main">`;
		});

		// إضافة lang للـ html إذا مفقود
		if (/<html(?![^>]*lang=)/i.test(html)) {
			html = html.replace(/<html([^>]*)>/i, '<html$1 lang="ar" dir="rtl">');
			changes.push('Added lang attribute');
		}

		// إضافة tabindex للعناصر التفاعلية
		html = html.replace(/<div([^>]*)(onclick|@click)([^>]*)>/gi, (match, before, event, after) => {
			if (!match.includes('tabindex')) {
				changes.push('Added tabindex to clickable div');
				return `<div${before}${event}${after} tabindex="0" role="button">`;
			}
			return match;
		});

		return { html, changes };
	}

	/**
	 * تحسين SEO
	 */
	enhanceSEO(html) {
		const changes = [];

		// إضافة meta description إذا مفقود
		if (!/<meta[^>]*name=["']description["']/i.test(html)) {
			const metaDesc = '<meta name="description" content="موقع ويب متميز">';
			html = html.replace('</head>', `  ${metaDesc}\n</head>`);
			changes.push('Added meta description');
		}

		// إضافة meta keywords إذا مفقود
		if (!/<meta[^>]*name=["']keywords["']/i.test(html)) {
			const metaKey = '<meta name="keywords" content="موقع, ويب, تصميم">';
			html = html.replace('</head>', `  ${metaKey}\n</head>`);
			changes.push('Added meta keywords');
		}

		// إضافة Open Graph tags
		if (!/<meta[^>]*property=["']og:/i.test(html)) {
			const ogTags = `
  <meta property="og:type" content="website">
  <meta property="og:title" content="موقعي">
  <meta property="og:description" content="موقع ويب متميز">`;
			html = html.replace('</head>', `${ogTags}\n</head>`);
			changes.push('Added Open Graph tags');
		}

		// إضافة canonical URL
		if (!/<link[^>]*rel=["']canonical["']/i.test(html)) {
			const canonical = '<link rel="canonical" href="">';
			html = html.replace('</head>', `  ${canonical}\n</head>`);
			changes.push('Added canonical link');
		}

		// التأكد من وجود h1 واحد فقط
		const h1Count = (html.match(/<h1/gi) || []).length;
		if (h1Count === 0) {
			changes.push('Warning: No h1 found');
		} else if (h1Count > 1) {
			changes.push('Warning: Multiple h1 tags found');
		}

		return { html, changes };
	}

	/**
	 * تحسين Animations
	 */
	enhanceAnimations(css) {
		const changes = [];

		// إضافة animations أساسية إذا غير موجودة
		if (!css.includes('@keyframes')) {
			const animations = `
/* ═══ Animations Added by AutoEnhancer ═══ */
@keyframes fadeIn {
  from { opacity: 0; transform: translateY(10px); }
  to { opacity: 1; transform: translateY(0); }
}

@keyframes slideIn {
  from { opacity: 0; transform: translateX(-20px); }
  to { opacity: 1; transform: translateX(0); }
}

@keyframes pulse {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.05); }
}

@keyframes float {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-10px); }
}

@keyframes shimmer {
  0% { background-position: -200% 0; }
  100% { background-position: 200% 0; }
}
`;
			css = animations + css;
			changes.push('Added keyframe animations');
		}

		// إضافة transition للعناصر التفاعلية
		if (!css.includes('transition')) {
			const transitions = `
/* ═══ Transitions Added by AutoEnhancer ═══ */
a, button, input, textarea, select, .interactive {
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

a:hover, button:hover {
  transform: translateY(-2px);
}

button:active {
  transform: translateY(0) scale(0.98);
}

input:focus, textarea:focus, select:focus {
  outline: none;
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.3);
}
`;
			css += transitions;
			changes.push('Added transitions');
		}

		// إضافة hover effects
		if (!css.includes(':hover')) {
			const hovers = `
/* ═══ Hover Effects Added by AutoEnhancer ═══ */
.card:hover, .box:hover, [class*="card"]:hover {
  transform: translateY(-5px);
  box-shadow: 0 20px 40px rgba(0, 0, 0, 0.15);
}

img:hover {
  transform: scale(1.02);
}
`;
			css += hovers;
			changes.push('Added hover effects');
		}

		return { css, changes };
	}

	/**
	 * إضافة Dark Mode
	 */
	enhanceDarkMode(css, html) {
		const changes = [];

		// إضافة CSS variables للألوان
		if (!css.includes('--color-') && !css.includes('prefers-color-scheme')) {
			const darkModeCSS = `
/* ═══ Dark Mode Support Added by AutoEnhancer ═══ */
:root {
  --bg-primary: #ffffff;
  --bg-secondary: #f3f4f6;
  --text-primary: #1f2937;
  --text-secondary: #6b7280;
  --border-color: #e5e7eb;
  --accent-color: #3b82f6;
  --shadow-color: rgba(0, 0, 0, 0.1);
}

@media (prefers-color-scheme: dark) {
  :root {
    --bg-primary: #1f2937;
    --bg-secondary: #111827;
    --text-primary: #f9fafb;
    --text-secondary: #9ca3af;
    --border-color: #374151;
    --accent-color: #60a5fa;
    --shadow-color: rgba(0, 0, 0, 0.3);
  }
}

[data-theme="dark"] {
  --bg-primary: #1f2937;
  --bg-secondary: #111827;
  --text-primary: #f9fafb;
  --text-secondary: #9ca3af;
  --border-color: #374151;
  --accent-color: #60a5fa;
  --shadow-color: rgba(0, 0, 0, 0.3);
}

body {
  background-color: var(--bg-primary);
  color: var(--text-primary);
  transition: background-color 0.3s ease, color 0.3s ease;
}
`;
			css = darkModeCSS + css;
			changes.push('Added dark mode support');
		}

		return { css, html, changes };
	}

	/**
	 * تحسين Responsive
	 */
	enhanceResponsive(css) {
		const changes = [];

		// إضافة media queries إذا غير موجودة
		if (!css.includes('@media')) {
			const responsiveCSS = `
/* ═══ Responsive Design Added by AutoEnhancer ═══ */
@media (max-width: 1024px) {
  .container {
    padding-left: 1.5rem;
    padding-right: 1.5rem;
  }

  .grid {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (max-width: 768px) {
  html {
    font-size: 14px;
  }

  .container {
    padding-left: 1rem;
    padding-right: 1rem;
  }

  .grid {
    grid-template-columns: 1fr;
  }

  .flex-col-mobile {
    flex-direction: column;
  }

  .hide-mobile {
    display: none;
  }
}

@media (max-width: 480px) {
  html {
    font-size: 13px;
  }

  h1 { font-size: 1.75rem; }
  h2 { font-size: 1.5rem; }
  h3 { font-size: 1.25rem; }

  button, .btn {
    width: 100%;
  }
}

/* Touch-friendly */
@media (hover: none) {
  button, a, .interactive {
    min-height: 44px;
    min-width: 44px;
  }
}
`;
			css += responsiveCSS;
			changes.push('Added responsive media queries');
		}

		return { css, changes };
	}

	/**
	 * تحسين Error Handling
	 */
	enhanceErrorHandling(js) {
		const changes = [];

		// إضافة global error handler إذا غير موجود
		if (!js.includes('window.onerror') && !js.includes('addEventListener') && !js.includes('error')) {
			const errorHandler = `
// ═══ Global Error Handler Added by AutoEnhancer ═══
window.onerror = function(message, source, lineno, colno, error) {
  console.error('Error:', message, 'at', source, lineno);
  // يمكن إرسال الخطأ لسيرفر التتبع هنا
  return false;
};

window.addEventListener('unhandledrejection', function(event) {
  console.error('Unhandled Promise Rejection:', event.reason);
});

`;
			js = errorHandler + js;
			changes.push('Added global error handler');
		}

		// تغليف الدوال بـ try-catch (للدوال بدون try-catch)
		// هذا معقد جداً، سنكتفي بإضافة helper function
		if (!js.includes('safeExecute')) {
			const safeExecute = `
// ═══ Safe Execution Helper Added by AutoEnhancer ═══
function safeExecute(fn, fallback = null, errorMessage = 'An error occurred') {
  try {
    return fn();
  } catch (error) {
    console.error(errorMessage, error);
    return fallback;
  }
}

async function safeAsync(asyncFn, fallback = null, errorMessage = 'Async error') {
  try {
    return await asyncFn();
  } catch (error) {
    console.error(errorMessage, error);
    return fallback;
  }
}

`;
			js = safeExecute + js;
			changes.push('Added safe execution helpers');
		}

		return { js, changes };
	}

	/**
	 * إضافة Loading States
	 */
	enhanceLoadingStates(js, html, css) {
		const changes = [];

		// إضافة CSS للـ loading
		let loadingCSS = '';
		if (!css.includes('loading') && !css.includes('spinner')) {
			loadingCSS = `
/* ═══ Loading States Added by AutoEnhancer ═══ */
.loading {
  position: relative;
  pointer-events: none;
  opacity: 0.7;
}

.loading::after {
  content: '';
  position: absolute;
  top: 50%;
  left: 50%;
  width: 24px;
  height: 24px;
  margin: -12px 0 0 -12px;
  border: 3px solid var(--accent-color, #3b82f6);
  border-top-color: transparent;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.skeleton {
  background: linear-gradient(90deg, #f0f0f0 25%, #e0e0e0 50%, #f0f0f0 75%);
  background-size: 200% 100%;
  animation: shimmer 1.5s infinite;
}

.btn-loading {
  position: relative;
  color: transparent !important;
}

.btn-loading::after {
  content: '';
  position: absolute;
  width: 16px;
  height: 16px;
  top: 50%;
  left: 50%;
  margin: -8px 0 0 -8px;
  border: 2px solid currentColor;
  border-top-color: transparent;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
}
`;
			changes.push('Added loading CSS');
		}

		// إضافة loading functions للـ JS
		if (!js.includes('showLoading') && !js.includes('hideLoading')) {
			const loadingJS = `
// ═══ Loading State Helpers Added by AutoEnhancer ═══
function showLoading(element) {
  if (typeof element === 'string') {
    element = document.querySelector(element);
  }
  if (element) {
    element.classList.add('loading');
    element.setAttribute('aria-busy', 'true');
  }
}

function hideLoading(element) {
  if (typeof element === 'string') {
    element = document.querySelector(element);
  }
  if (element) {
    element.classList.remove('loading');
    element.setAttribute('aria-busy', 'false');
  }
}

function setButtonLoading(button, isLoading) {
  if (typeof button === 'string') {
    button = document.querySelector(button);
  }
  if (button) {
    button.disabled = isLoading;
    button.classList.toggle('btn-loading', isLoading);
  }
}

`;
			js = loadingJS + js;
			changes.push('Added loading state helpers');
		}

		return {
			js,
			css: css + loadingCSS,
			changes
		};
	}

	/**
	 * إضافة التوثيق
	 */
	enhanceDocumentation(html, css, js) {
		const changes = [];
		const timestamp = new Date().toLocaleString('ar-EG');

		// إضافة header comment للـ HTML
		if (html && !html.includes('AutoEnhancer') && !html.includes('Generated')) {
			const htmlHeader = `<!--
  ═══════════════════════════════════════════════════════════════
  🚀 Generated by AutoGen AI System
  📅 ${timestamp}
  ✨ Enhanced by AutoEnhancer
  ═══════════════════════════════════════════════════════════════
-->\n`;
			html = htmlHeader + html;
			changes.push('Added HTML documentation header');
		}

		// إضافة header comment للـ CSS
		if (css && !css.includes('AutoEnhancer') && !css.includes('Generated')) {
			const cssHeader = `/*
 * ═══════════════════════════════════════════════════════════════
 * 🎨 Stylesheet - Generated by AutoGen AI System
 * 📅 ${timestamp}
 * ✨ Enhanced by AutoEnhancer
 * ═══════════════════════════════════════════════════════════════
 */\n`;
			css = cssHeader + css;
			changes.push('Added CSS documentation header');
		}

		// إضافة header comment للـ JS
		if (js && !js.includes('AutoEnhancer') && !js.includes('Generated')) {
			const jsHeader = `/**
 * ═══════════════════════════════════════════════════════════════
 * ⚡ JavaScript - Generated by AutoGen AI System
 * 📅 ${timestamp}
 * ✨ Enhanced by AutoEnhancer
 * ═══════════════════════════════════════════════════════════════
 */\n`;
			js = jsHeader + js;
			changes.push('Added JS documentation header');
		}

		return { html, css, js, changes };
	}

	// ═══════════════════════════════════════════════════════════════
	// 🛠️ Helper Functions
	// ═══════════════════════════════════════════════════════════════

	extractHTML(code) {
		if (code.html) return code.html;
		if (code.files) {
			const htmlFile = code.files.find(f => f.file?.endsWith('.html'));
			return htmlFile?.content || '';
		}
		return '';
	}

	extractCSS(code) {
		if (code.css) return code.css;
		if (code.files) {
			const cssFile = code.files.find(f => f.file?.endsWith('.css'));
			return cssFile?.content || '';
		}
		return '';
	}

	extractJS(code) {
		if (code.javascript) return code.javascript;
		if (code.files) {
			const jsFile = code.files.find(f => f.file?.endsWith('.js'));
			return jsFile?.content || '';
		}
		return '';
	}

	updateCode(originalCode, html, css, js) {
		const code = JSON.parse(JSON.stringify(originalCode));

		if (code.html) code.html = html;
		if (code.css) code.css = css;
		if (code.javascript) code.javascript = js;

		if (code.files) {
			code.files.forEach(f => {
				if (f.file?.endsWith('.html')) f.content = html;
				if (f.file?.endsWith('.css')) f.content = css;
				if (f.file?.endsWith('.js')) f.content = js;
			});
		}

		return code;
	}

	countLines(code) {
		let total = 0;
		if (code.html) total += code.html.split('\n').length;
		if (code.css) total += code.css.split('\n').length;
		if (code.javascript) total += code.javascript.split('\n').length;
		if (code.files) {
			code.files.forEach(f => {
				if (f.content) total += f.content.split('\n').length;
			});
		}
		return total;
	}
}

// ═══════════════════════════════════════════════════════════════════
// 🔗 FINAL FUSION (الدمج النهائي - يوحّد كل شيء!)
// ═══════════════════════════════════════════════════════════════════

/**
 * 🔗 FinalFusion - يدمج كل الأقسام في مشروع واحد متكامل
 * يزيل التكرار، يوحد الأنماط، يرتب الملفات
 */

export { AutoEnhancer };
