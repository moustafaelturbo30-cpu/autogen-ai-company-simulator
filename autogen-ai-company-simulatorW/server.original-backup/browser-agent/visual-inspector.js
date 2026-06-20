// server/browser-agent/visual-inspector.js
// ═══════════════════════════════════════════════════════════════════
// 🔍 VISUAL INSPECTOR — فحص بصري ذكي للصفحة
// يجري من داخل الصفحة (page.evaluate) ويكتشف مشاكل لا تظهر في Console
// مستوحى من أدوات Lighthouse, Axe, وتقنيات QA المتقدمة
// ═══════════════════════════════════════════════════════════════════

/**
 * يرجع كود JavaScript يُنفَّذ داخل الصفحة عبر page.evaluate()
 * يكتشف مشاكل بصرية ويرجع تقرير JSON
 */
export function getVisualInspectionCode() {
	return `
(function visualInspect() {
	const issues = [];
	const warnings = [];
	const metrics = {};

	// ═══════════════════════════════════════════════════════════
	// 1. 🔴 عناصر متداخلة (Overlapping Elements)
	// ═══════════════════════════════════════════════════════════
	function checkOverlapping() {
		const interactives = document.querySelectorAll('button, a, input, select, textarea, [role="button"], [onclick]');
		const rects = [];
		interactives.forEach(el => {
			const r = el.getBoundingClientRect();
			if (r.width > 0 && r.height > 0) {
				rects.push({ el, rect: r, tag: el.tagName, text: (el.textContent || '').trim().substring(0, 30) });
			}
		});
		for (let i = 0; i < rects.length; i++) {
			for (let j = i + 1; j < rects.length; j++) {
				const a = rects[i].rect, b = rects[j].rect;
				if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) {
					const overlapArea = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
						Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
					if (overlapArea > 100) {
						issues.push({
							type: 'overlap',
							severity: 'high',
							msg: 'عناصر متداخلة: "' + rects[i].text + '" و "' + rects[j].text + '"',
							details: { area: Math.round(overlapArea) }
						});
					}
				}
			}
		}
	}

	// ═══════════════════════════════════════════════════════════
	// 2. 👻 عناصر مخفية لكن موجودة (Hidden but Present)
	// ═══════════════════════════════════════════════════════════
	function checkHiddenElements() {
		const important = document.querySelectorAll('button, a[href], input, form, nav, header, footer, main, h1, h2, h3');
		important.forEach(el => {
			const style = window.getComputedStyle(el);
			const rect = el.getBoundingClientRect();
			const tag = el.tagName.toLowerCase();
			const text = (el.textContent || '').trim().substring(0, 40);

			if (style.display === 'none' && tag !== 'script' && tag !== 'style') {
				warnings.push({ type: 'hidden', severity: 'medium', msg: 'عنصر مخفي (display:none): <' + tag + '> "' + text + '"' });
			}
			if (style.visibility === 'hidden') {
				warnings.push({ type: 'invisible', severity: 'medium', msg: 'عنصر غير مرئي (visibility:hidden): <' + tag + '> "' + text + '"' });
			}
			if (style.opacity === '0') {
				warnings.push({ type: 'transparent', severity: 'medium', msg: 'عنصر شفاف (opacity:0): <' + tag + '> "' + text + '"' });
			}
			if (rect.width > 0 && rect.height > 0) {
				if (rect.right < 0 || rect.left > window.innerWidth || rect.bottom < 0 || rect.top > window.innerHeight * 3) {
					issues.push({ type: 'offscreen', severity: 'high', msg: 'عنصر خارج الشاشة: <' + tag + '> "' + text + '" في (' + Math.round(rect.left) + ',' + Math.round(rect.top) + ')' });
				}
			}
		});
	}

	// ═══════════════════════════════════════════════════════════
	// 3. 🎨 مشاكل الألوان والتباين (Color Contrast)
	// ═══════════════════════════════════════════════════════════
	function checkColorContrast() {
		const textElements = document.querySelectorAll('p, span, h1, h2, h3, h4, h5, h6, a, button, label, li, td, th, div');
		let lowContrastCount = 0;

		function luminance(r, g, b) {
			const a = [r, g, b].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
			return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
		}

		function parseColor(color) {
			const m = color.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/);
			return m ? [+m[1], +m[2], +m[3]] : null;
		}

		textElements.forEach(el => {
			if (!el.textContent.trim()) return;
			const style = window.getComputedStyle(el);
			const fg = parseColor(style.color);
			const bg = parseColor(style.backgroundColor);
			if (fg && bg && bg[0] + bg[1] + bg[2] > 0) {
				const l1 = luminance(...fg);
				const l2 = luminance(...bg);
				const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
				if (ratio < 3) {
					lowContrastCount++;
					if (lowContrastCount <= 3) {
						issues.push({
							type: 'low_contrast',
							severity: 'medium',
							msg: 'تباين ضعيف (' + ratio.toFixed(1) + ':1): "' + el.textContent.trim().substring(0, 30) + '"',
							details: { ratio: ratio.toFixed(2), fg: style.color, bg: style.backgroundColor }
						});
					}
				}
			}
		});
		metrics.lowContrastElements = lowContrastCount;
	}

	// ═══════════════════════════════════════════════════════════
	// 4. 📐 مشاكل اللايأوت (Layout Issues)
	// ═══════════════════════════════════════════════════════════
	function checkLayout() {
		// Horizontal overflow
		if (document.body.scrollWidth > window.innerWidth + 20) {
			issues.push({
				type: 'horizontal_overflow',
				severity: 'high',
				msg: 'الصفحة أعرض من الشاشة بـ ' + (document.body.scrollWidth - window.innerWidth) + 'px — سكرول أفقي غير مرغوب',
			});
		}

		// Empty containers
		const containers = document.querySelectorAll('div, section, main, article, aside');
		let emptyCount = 0;
		containers.forEach(el => {
			const rect = el.getBoundingClientRect();
			if (rect.width > 100 && rect.height < 5 && !el.querySelector('*')) {
				emptyCount++;
			}
		});
		if (emptyCount > 0) {
			warnings.push({ type: 'empty_container', severity: 'low', msg: emptyCount + ' حاويات فارغة (div/section بارتفاع 0)' });
		}

		// Text overflow/clipping
		const textEls = document.querySelectorAll('p, h1, h2, h3, h4, span, a, button, label');
		let clippedCount = 0;
		textEls.forEach(el => {
			const style = window.getComputedStyle(el);
			if (style.overflow === 'hidden' && el.scrollWidth > el.clientWidth + 5) {
				clippedCount++;
			}
		});
		if (clippedCount > 0) {
			warnings.push({ type: 'text_clipped', severity: 'medium', msg: clippedCount + ' نصوص مقصوصة (text overflow hidden)' });
		}

		// Z-index wars
		const zElements = [];
		document.querySelectorAll('*').forEach(el => {
			const z = window.getComputedStyle(el).zIndex;
			if (z !== 'auto' && parseInt(z) > 9999) {
				zElements.push({ tag: el.tagName, z: parseInt(z), text: (el.textContent || '').substring(0, 20) });
			}
		});
		if (zElements.length > 0) {
			warnings.push({
				type: 'z_index_war',
				severity: 'medium',
				msg: zElements.length + ' عناصر بـ z-index عالي جداً (>9999) — قد تسبب مشاكل تداخل',
			});
		}
	}

	// ═══════════════════════════════════════════════════════════
	// 5. ♿ مشاكل الوصولية (Accessibility)
	// ═══════════════════════════════════════════════════════════
	function checkAccessibility() {
		// Images without alt
		const imgs = document.querySelectorAll('img');
		let noAlt = 0;
		imgs.forEach(img => { if (!img.alt && !img.getAttribute('role')) noAlt++; });
		if (noAlt > 0) {
			warnings.push({ type: 'no_alt', severity: 'medium', msg: noAlt + ' صور بدون alt text' });
		}

		// Buttons/links without text
		const clickables = document.querySelectorAll('button, a[href]');
		let emptyClickables = 0;
		clickables.forEach(el => {
			if (!el.textContent.trim() && !el.getAttribute('aria-label') && !el.querySelector('img, svg')) {
				emptyClickables++;
			}
		});
		if (emptyClickables > 0) {
			issues.push({ type: 'empty_interactive', severity: 'high', msg: emptyClickables + ' أزرار/لينكات بدون نص — المستخدم مش هيعرف يضغط ايه' });
		}

		// Form inputs without labels
		const inputs = document.querySelectorAll('input:not([type="hidden"]), select, textarea');
		let noLabel = 0;
		inputs.forEach(input => {
			const id = input.id;
			const hasLabel = id && document.querySelector('label[for="' + id + '"]');
			if (!hasLabel && !input.getAttribute('aria-label') && !input.placeholder) noLabel++;
		});
		if (noLabel > 0) {
			warnings.push({ type: 'no_label', severity: 'medium', msg: noLabel + ' inputs بدون label أو placeholder' });
		}

		// Missing h1
		if (!document.querySelector('h1')) {
			warnings.push({ type: 'no_h1', severity: 'low', msg: 'مفيش <h1> في الصفحة' });
		}
	}

	// ═══════════════════════════════════════════════════════════
	// 6. 📊 مقاييس عامة (General Metrics)
	// ═══════════════════════════════════════════════════════════
	function collectMetrics() {
		metrics.totalElements = document.querySelectorAll('*').length;
		metrics.images = document.querySelectorAll('img').length;
		metrics.links = document.querySelectorAll('a[href]').length;
		metrics.buttons = document.querySelectorAll('button, [role="button"]').length;
		metrics.inputs = document.querySelectorAll('input, select, textarea').length;
		metrics.forms = document.querySelectorAll('form').length;
		metrics.pageHeight = document.body.scrollHeight;
		metrics.pageWidth = document.body.scrollWidth;
		metrics.viewportWidth = window.innerWidth;
		metrics.viewportHeight = window.innerHeight;
		metrics.title = document.title || '(no title)';
		metrics.hasFavicon = !!document.querySelector('link[rel*="icon"]');
		metrics.scripts = document.querySelectorAll('script').length;
		metrics.stylesheets = document.querySelectorAll('link[rel="stylesheet"]').length;

		// Performance
		if (window.performance) {
			const nav = performance.getEntriesByType('navigation')[0];
			if (nav) {
				metrics.loadTime = Math.round(nav.loadEventEnd - nav.startTime);
				metrics.domContentLoaded = Math.round(nav.domContentLoadedEventEnd - nav.startTime);
			}
		}

		// Font check
		const bodyFont = window.getComputedStyle(document.body).fontFamily;
		metrics.bodyFont = bodyFont;
		if (bodyFont.includes('serif') && !bodyFont.includes('sans-serif')) {
			warnings.push({ type: 'serif_font', severity: 'low', msg: 'يستخدم خط serif — يُفضل sans-serif للويب' });
		}
	}

	// Run all checks
	try { checkOverlapping(); } catch(e) {}
	try { checkHiddenElements(); } catch(e) {}
	try { checkColorContrast(); } catch(e) {}
	try { checkLayout(); } catch(e) {}
	try { checkAccessibility(); } catch(e) {}
	try { collectMetrics(); } catch(e) {}

	return {
		issues: issues,
		warnings: warnings,
		metrics: metrics,
		summary: {
			totalIssues: issues.length,
			totalWarnings: warnings.length,
			highSeverity: issues.filter(i => i.severity === 'high').length,
			score: Math.max(0, 10 - issues.length * 1.5 - warnings.length * 0.3)
		}
	};
})()
`;
}
