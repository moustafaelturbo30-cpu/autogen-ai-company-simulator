class FinalFusion {
	constructor() {
		this.fusionHistory = [];
	}

	/**
	 * دمج كل الأقسام في مشروع واحد
	 */
	async fuse(sectionsResult, contextManager, sessionId) {
		log('\n' + '═'.repeat(70));
		log('🔗 FINAL FUSION: دمج كل الأقسام');
		log('═'.repeat(70) + '\n');

		push(sessionId, '🔗 بدء الدمج النهائي...');

		const fusion = {
			timestamp: Date.now(),
			inputSections: sectionsResult.sections?.length || 0,
			outputFiles: [],
			stats: {
				duplicatesRemoved: 0,
				linesOptimized: 0,
				filesCreated: 0
			}
		};

		// 1. جمع كل الكود من الأقسام
		log('[Fusion] 📦 جمع الكود من كل الأقسام...');
		const collected = this.collectAllCode(sectionsResult);

		// 2. إزالة التكرارات
		log('[Fusion] 🧹 إزالة التكرارات...');
		const deduplicated = this.removeDuplicates(collected);
		fusion.stats.duplicatesRemoved = deduplicated.removed;

		// 3. توحيد الأنماط
		log('[Fusion] 🎨 توحيد الأنماط...');
		const unified = this.unifyStyles(deduplicated.code);

		// 4. ترتيب الملفات
		log('[Fusion] 📁 ترتيب الملفات...');
		const organized = this.organizeFiles(unified);

		// 5. إنشاء الملفات النهائية
		log('[Fusion] 📝 إنشاء الملفات النهائية...');
		const finalFiles = this.createFinalFiles(organized);
		fusion.outputFiles = finalFiles;
		fusion.stats.filesCreated = finalFiles.length;

		// 6. حساب الأسطر المُحسّنة
		const originalLines = this.countTotalLines(collected);
		const finalLines = this.countTotalLines({ files: finalFiles });
		fusion.stats.linesOptimized = originalLines - finalLines;

		// حفظ الدمج
		this.fusionHistory.push(fusion);

		log('\n[Fusion] ✅ اكتمل الدمج!');
		log(`  - ملفات: ${fusion.stats.filesCreated}`);
		log(`  - تكرارات محذوفة: ${fusion.stats.duplicatesRemoved}`);
		log(`  - أسطر محسّنة: ${fusion.stats.linesOptimized}`);

		push(sessionId, `✅ تم الدمج: ${fusion.stats.filesCreated} ملفات`);

		return {
			success: true,
			files: finalFiles,
			stats: fusion.stats
		};
	}

	/**
 * جمع كل الكود من الأقسام (محسّن)
 */
	collectAllCode(sectionsResult) {
		const collected = {
			html: [],
			css: [],
			javascript: [],
			other: []
		};

		if (sectionsResult.sections) {
			sectionsResult.sections.forEach(section => {
				// التأكد من أن القسم نجح
				if (section.status === 'failed') return;

				const code = section.result?.code;
				if (!code) return;

				// جمع HTML
				if (code.html && code.html.trim().length > 0) {
					collected.html.push({ section: section.name, content: code.html });
				}

				// جمع CSS
				if (code.css && code.css.trim().length > 0) {
					collected.css.push({ section: section.name, content: code.css });
				}

				// جمع JS
				if (code.javascript && code.javascript.trim().length > 0) {
					collected.javascript.push({ section: section.name, content: code.javascript });
				}

				// جمع الملفات (الأهم!)
				if (code.files && Array.isArray(code.files)) {
					code.files.forEach(file => {
						if (!file.content || file.content.trim().length === 0) return;

						const ext = file.file?.split('.').pop()?.toLowerCase();

						// تجنب التكرار إذا كان المحتوى موجود بالفعل في html/css/js properties
						if (ext === 'html' && code.html?.includes(file.content)) return;
						if (ext === 'css' && code.css?.includes(file.content)) return;
						if (ext === 'js' && code.javascript?.includes(file.content)) return;

						if (ext === 'html') collected.html.push({ section: section.name, file: file.file, content: file.content });
						else if (ext === 'css') collected.css.push({ section: section.name, file: file.file, content: file.content });
						else if (ext === 'js') collected.javascript.push({ section: section.name, file: file.file, content: file.content });
						else collected.other.push({ section: section.name, file: file.file, content: file.content });
					});
				}
			});
		}

		log('[Fusion] 📊 تم جمع:', {
			html: collected.html.length + ' blocks',
			css: collected.css.length + ' blocks',
			js: collected.javascript.length + ' blocks'
		});

		return collected;
	}

	/**
	 * إزالة التكرارات
	 */
	removeDuplicates(collected) {
		let removed = 0;

		// إزالة التكرارات في CSS
		const seenCSS = new Set();
		collected.css = collected.css.filter(item => {
			const hash = this.simpleHash(item.content);
			if (seenCSS.has(hash)) {
				removed++;
				return false;
			}
			seenCSS.add(hash);
			return true;
		});

		// إزالة التكرارات في JS
		const seenJS = new Set();
		collected.javascript = collected.javascript.filter(item => {
			const hash = this.simpleHash(item.content);
			if (seenJS.has(hash)) {
				removed++;
				return false;
			}
			seenJS.add(hash);
			return true;
		});

		return { code: collected, removed };
	}

	/**
	 * توحيد الأنماط
	 */
	unifyStyles(collected) {
		// توحيد CSS variables
		if (collected.css.length > 1) {
			const allCSS = collected.css.map(c => c.content).join('\n');

			// استخراج CSS variables المكررة
			const variables = new Map();
			const varPattern = /(--[\w-]+)\s*:\s*([^;]+);/g;
			let match;

			while ((match = varPattern.exec(allCSS)) !== null) {
				const [, name, value] = match;
				if (!variables.has(name)) {
					variables.set(name, value);
				}
			}

			// إنشاء :root موحد
			if (variables.size > 0) {
				let unifiedRoot = ':root {\n';
				variables.forEach((value, name) => {
					unifiedRoot += `  ${name}: ${value.trim()};\n`;
				});
				unifiedRoot += '}\n\n';

				// إضافة للبداية وإزالة من الباقي
				collected.css.unshift({ section: 'unified-variables', content: unifiedRoot });

				collected.css = collected.css.map(item => {
					if (item.section !== 'unified-variables') {
						// إزالة :root المكررة
						item.content = item.content.replace(/:root\s*{[^}]*}/g, '/* variables moved to root */');
					}
					return item;
				});
			}
		}

		return collected;
	}

	/**
	 * ترتيب الملفات
	 */
	organizeFiles(collected) {
		return {
			html: collected.html,
			css: collected.css,
			javascript: collected.javascript,
			other: collected.other
		};
	}

	/**
 * إنشاء الملفات النهائية (مُصحح)
 */
	createFinalFiles(organized) {
		const files = [];

		// 1. HTML - ملف index.html
		if (organized.html.length > 0) {
			// تجميع كل الـ HTML
			let fullHTML = organized.html.map(h => h.content).join('\n');

			// إزالة كتل الماركداون مثل ```json ... ``` لو النموذج أعادها
			fullHTML = fullHTML.replace(/```[\s\S]*?```/g, '').trim();

			// التأكد من الهيكل السليم
			if (!fullHTML.includes('<!DOCTYPE html>')) {
				fullHTML = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>المشروع</title>
    <link rel="stylesheet" href="style.css">
</head>
<body>
    ${fullHTML}
    <script src="script.js"></script>
</body>
</html>`;
			} else {
				// التأكد من وجود الروابط
				if (!fullHTML.includes('style.css')) {
					fullHTML = fullHTML.replace('</head>', '    <link rel="stylesheet" href="style.css">\n</head>');
				}
				if (!fullHTML.includes('script.js')) {
					fullHTML = fullHTML.replace('</body>', '    <script src="script.js"></script>\n</body>');
				}
			}

			files.push({
				file: 'index.html',
				content: this.cleanHTML(fullHTML),
				type: 'html'
			});
		} else {
			// ⚠️ لا يوجد HTML blocks، لكن ربما يوجد CSS/JS → إنشاء index.html افتراضي
			const fallbackHTML = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>المطعم العربي</title>
    <link rel="stylesheet" href="style.css">
</head>
<body>
    <main class="min-h-screen flex flex-col items-center justify-center bg-gray-50">
        <div class="max-w-3xl w-full bg-white/90 backdrop-blur-lg shadow-2xl rounded-2xl p-8 border border-gray-200">
            <h1 class="text-3xl font-bold text-amber-700 mb-4 text-center">موقع المطعم العربي</h1>
            <p class="text-gray-700 text-center mb-6">
                تم بناء هذا الموقع برمجياً باستخدام نظام الوكلاء الذكي.
                يمكن أن يتضمن المظهر الكامل والوظائف في ملف <code>script.js</code> و <code>style.css</code>.
            </p>
            <p class="text-center text-sm text-gray-500">
                إذا لم يظهر محتوى الواجهة كما تتوقع، يمكننا ضبط الـ Prompt لتحسين HTML بدلاً من وصف نظم داخلية.
            </p>
        </div>
    </main>
    <script src="script.js"></script>
</body>
</html>`;

			files.push({
				file: 'index.html',
				content: this.cleanHTML(fallbackHTML),
				type: 'html'
			});
		}

		// 2. CSS - ملف style.css
		if (organized.css.length > 0) {
			const cssContent = organized.css
				.map(c => `/* ═══ ${c.section || 'Section'} ═══ */\n${c.content}`)
				.join('\n\n');

			files.push({
				file: 'style.css',
				content: this.cleanCSS(cssContent),
				type: 'css'
			});
		}

		// 3. JavaScript - ملف script.js
		if (organized.javascript.length > 0) {
			const jsContent = organized.javascript
				.map(j => `// ═══ ${j.section || 'Section'} ═══\n${j.content}`)
				.join('\n\n');

			files.push({
				file: 'script.js',
				content: this.cleanJS(jsContent),
				type: 'javascript'
			});
		}

		return files;
	}

	/**
	 * تنظيف HTML
	 */
	cleanHTML(html) {
		if (!html) return '';

		// إزالة التعليقات الفارغة
		html = html.replace(/<!--\s*-->/g, '');

		// إزالة الأسطر الفارغة المتكررة
		html = html.replace(/\n{3,}/g, '\n\n');

		// التأكد من وجود DOCTYPE
		if (!html.includes('<!DOCTYPE')) {
			html = '<!DOCTYPE html>\n' + html;
		}

		return html.trim();
	}

	/**
	 * تنظيف CSS
	 */
	cleanCSS(css) {
		if (!css) return '';

		// إزالة التعليقات الفارغة
		css = css.replace(/\/\*\s*\*\//g, '');

		// إزالة القواعد الفارغة
		css = css.replace(/[^{}]+{\s*}/g, '');

		// إزالة الأسطر الفارغة المتكررة
		css = css.replace(/\n{3,}/g, '\n\n');

		return css.trim();
	}

	/**
	 * تنظيف JavaScript
	 */
	cleanJS(js) {
		if (!js) return '';

		// إزالة التعليقات الفارغة
		js = js.replace(/\/\/\s*\n/g, '\n');

		// إزالة الأسطر الفارغة المتكررة
		js = js.replace(/\n{3,}/g, '\n\n');

		// إضافة 'use strict' إذا غير موجود
		if (!js.includes('use strict')) {
			js = "'use strict';\n\n" + js;
		}

		return js.trim();
	}

	/**
	 * حساب إجمالي الأسطر
	 */
	countTotalLines(data) {
		let total = 0;

		if (data.html) {
			if (Array.isArray(data.html)) {
				data.html.forEach(h => { total += (h.content || '').split('\n').length; });
			} else {
				total += data.html.split('\n').length;
			}
		}

		if (data.css) {
			if (Array.isArray(data.css)) {
				data.css.forEach(c => { total += (c.content || '').split('\n').length; });
			} else {
				total += data.css.split('\n').length;
			}
		}

		if (data.javascript) {
			if (Array.isArray(data.javascript)) {
				data.javascript.forEach(j => { total += (j.content || '').split('\n').length; });
			} else {
				total += data.javascript.split('\n').length;
			}
		}

		if (data.files) {
			data.files.forEach(f => {
				total += (f.content || '').split('\n').length;
			});
		}

		return total;
	}

	/**
	 * Hash بسيط للمقارنة
	 */
	simpleHash(str) {
		if (!str) return '';
		let hash = 0;
		for (let i = 0; i < str.length; i++) {
			const char = str.charCodeAt(i);
			hash = ((hash << 5) - hash) + char;
			hash = hash & hash;
		}
		return hash.toString(36);
	}
}





// ═══════════════════════════════════════════════════════════════════
// 🪞 Mirror Dimension (البعد المرآة)
// ═══════════════════════════════════════════════════════════════════

export { FinalFusion };
