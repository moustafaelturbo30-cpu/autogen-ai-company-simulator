import { log } from '../utils/logging.js';

export function setupProjectRoutes(app, { 
    outputsRoot, 
    path, 
    fs, 
    fse, 
    loadDB, 
    saveDB, 
    push, 
    chatAgent, 
    tryJson,
    generateIntelligentChanges,
    zipDir,
    listFilesRec
}) {
// ═══════════════════════════════════════════════════════════════════
// 📥 Download Endpoint
// ═══════════════════════════════════════════════════════════════════
app.get("/api/download/:filename", (req, res) => {
	const filename = safePath(req.params.filename);
	const filePath = path.join(outputsRoot, filename);

	if (!fs.existsSync(filePath)) {
		return res.status(404).json({ success: false, message: "File not found" });
	}

	res.download(filePath, filename, (err) => {
		if (err) {
			console.error('[Download] Error:', err.message);
			if (!res.headersSent) {
				res.status(500).json({ success: false, message: "Download failed" });
			}
		}
	});
});

// ═══════════════════════════════════════════════════════════════════
// 🎨 AI VISUAL EDITOR v2.0 (GUARANTEED AI EXECUTION)
// ═══════════════════════════════════════════════════════════════════
app.post("/api/fix-element", async (req, res) => {
	log('\n' + '═'.repeat(70));
	log('🎨 AI VISUAL EDITOR CALLED!');
	log('═'.repeat(70));

	try {
		const { sessionId, elements, request } = req.body || {};

		if (!sessionId || !elements || !request) {
			return res.status(400).json({ success: false, message: "Missing data" });
		}

		log('📋 Request:', request);
		log('🎯 Elements:', elements.length);
		log('🔍 First element:', elements[0]);

		const db = loadDB();
		const session = db.sessions[sessionId];
		if (!session) return res.status(404).json({ success: false, message: "Session not found" });

		// Get project path (with auto-recovery)
		const lastVersionObj = session.project?.versions?.slice(-1)[0];
		if (!lastVersionObj) return res.status(404).json({ success: false, message: "No versions" });

		let currentVersion = lastVersionObj.version;
		let projectPath = path.join(outputsRoot, sessionId, 'v' + currentVersion);

		while (!fs.existsSync(projectPath) && currentVersion > 0) {
			currentVersion--;
			projectPath = path.join(outputsRoot, sessionId, 'v' + currentVersion);
		}

		if (!fs.existsSync(projectPath)) {
			return res.status(404).json({ success: false, message: "Project files missing" });
		}

		log(`✅ Base version: v${currentVersion}`);

		// ═════════════════════════════════════════════════════════════
		// 🧠 STEP 1: استدعاء سامي (GUARANTEED AI CALL)
		// ═════════════════════════════════════════════════════════════
		log('\n🧠 CALLING SAMI AI...');
		push(sessionId, '🧠 سامي يحلل الطلب بذكاء...');

		const elementsInfo = elements.map(el => ({
			tag: el.tagName,
			text: el.textContent?.substring(0, 100),
			selector: el.selector,
			id: el.id,
			classes: el.className
		}));

		const aiPrompt = `أنت سامي، خبير التعديل البصري الذكي.

المستخدم اختار ${elements.length} عنصر وطلب:
"${request}"

العناصر المحددة:
${JSON.stringify(elementsInfo, null, 2)}

مهمتك: حلل الطلب وأعد JSON **بدون markdown** يحتوي على التعديلات الكاملة.

${STRICT_JSON}

أعد فقط JSON صالح:
{
  "understood": "شرح بالعربي لما فهمته",
  "changes": {
    "html": {
      "action": "replace_text|none",
      "newText": "النص الجديد (لو replace_text)"
    },
    "css": {
      "selector": ".class أو #id أو tagName",
      "rules": {
        "color": "#hex",
        "fontSize": "24px",
        "fontWeight": "bold",
        "padding": "15px",
        "margin": "10px 0",
        "boxShadow": "0 10px 30px rgba(0,0,0,0.2)",
        "background": "linear-gradient(...)",
        "transform": "scale(1.05)",
        "transition": "all 0.3s ease",
        "borderRadius": "12px"
      }
    }
  },
  "reasoning": "ليه اخترت هذه التعديلات",
  "improvements": ["تحسينات إضافية"]
}`;

		let aiResponse;
		let aiParsed = null;
		let usedFallback = false;

		// محاولة 1: استدعاء AI
		try {
			log('🔄 Attempt 1: Calling Sami AI...');

			aiResponse = await chatAgent('sami', [
				{ role: 'user', content: aiPrompt }
			], {
				format: true, // طلب JSON
				temperature: 0.3,
				timeout: 90000
			});

			log('✅ AI Response received:', aiResponse.substring(0, 200));
			log('📏 Response length:', aiResponse.length);

			// محاولة parse
			aiParsed = tryJson(aiResponse);

			if (!aiParsed) {
				console.warn('⚠️ tryJson failed, trying manual extraction...');

				// محاولة استخراج يدوي
				const jsonMatch = aiResponse.match(/\{[\s\S]*"changes"[\s\S]*\}/);
				if (jsonMatch) {
					try {
						aiParsed = JSON.parse(jsonMatch[0]);
						log('✅ Manual extraction successful!');
					} catch (e) {
						console.error('❌ Manual extraction failed:', e.message);
					}
				}
			}

		} catch (aiError) {
			console.error('❌ AI FAILED:', aiError.message);
		}

		// لو AI فشل تماماً، استخدم fallback ذكي
		if (!aiParsed || !aiParsed.changes) {
			console.warn('⚠️ AI FAILED - Using intelligent fallback...');
			usedFallback = true;
			push(sessionId, '⚠️ AI غير متاح، استخدام النظام الذكي البديل...');

			aiParsed = {
				understood: `تعديل: ${request}`,
				changes: generateIntelligentChanges(request, elements),
				reasoning: 'AI غير متاح، تم استخدام النظام الذكي البديل',
				improvements: []
			};
		}

		log('\n📊 FINAL PARSED RESULT:');
		log(JSON.stringify(aiParsed, null, 2));

		if (usedFallback) {
			log('🔄 Used: Intelligent Fallback');
		} else {
			log('✅ Used: Sami AI (Success!)');
		}

		push(sessionId, `✅ فهمت: ${aiParsed.understood || request}`);

		// ═════════════════════════════════════════════════════════════
		// 📦 STEP 2: Create new version
		// ═════════════════════════════════════════════════════════════
		const nextVersion = lastVersionObj.version + 1;
		const newPath = path.join(outputsRoot, sessionId, 'v' + nextVersion);

		await fse.copy(projectPath, newPath);
		log(`📦 Created v${nextVersion}`);

		push(sessionId, '📦 إنشاء نسخة جديدة...');

		const files = listFilesRec(newPath);
		const htmlFiles = files.filter(f => f.endsWith('.html'));
		const cssFiles = files.filter(f => f.endsWith('.css'));

		let htmlChanged = false;
		let cssAdded = false;

		// ═════════════════════════════════════════════════════════════
		// 🔧 STEP 3: Apply HTML changes (محسّن!)
		// ═════════════════════════════════════════════════════════════
		if (aiParsed.changes?.html?.action === 'replace_text' && aiParsed.changes.html.newText) {
			log('📝 Applying HTML changes...');

			for (const htmlFile of htmlFiles) {
				const htmlPath = path.join(newPath, htmlFile);
				let html = fs.readFileSync(htmlPath, 'utf8');
				const originalHtml = html;

				for (const el of elements) {
					const oldText = el.textContent?.trim();
					if (oldText && oldText.length > 0) {
						const newText = aiParsed.changes.html.newText;

						log(`🔄 Replacing: "${oldText}" → "${newText}"`);

						// ✅ طريقة 1: البحث المباشر مع تجاهل المسافات
						const escapedOld = oldText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
						const flexiblePattern = new RegExp(
							'>\\s*' + escapedOld.split('').join('\\s*') + '\\s*<',
							'g'
						);

						if (flexiblePattern.test(html)) {
							html = html.replace(flexiblePattern, '>' + newText + '<');
							log('✅ Method 1: Flexible regex worked');
						} else {
							// ✅ طريقة 2: البحث عن النص داخل أي tag
							const tagPatterns = [
								new RegExp(`(<${el.tagName?.toLowerCase() || 'h3'}[^>]*>)([^<]*${escapedOld}[^<]*)(</`, 'gi'),
								new RegExp(`(<[^>]*>)\\s*${escapedOld}\\s*(</[^>]*>)`, 'gi'),
								new RegExp(escapedOld, 'g')
							];

							for (const pattern of tagPatterns) {
								if (pattern.test(html)) {
									html = html.replace(pattern, (match, ...groups) => {
										if (groups.length >= 2 && typeof groups[1] === 'string') {
											return groups[0] + newText + groups[2];
										}
										return match.replace(oldText, newText);
									});
									log('✅ Method 2: Tag pattern worked');
									break;
								}
							}

							// ✅ طريقة 3: استبدال مباشر (آخر حل)
							if (html === originalHtml && html.includes(oldText)) {
								html = html.split(oldText).join(newText);
								log('✅ Method 3: Direct split/join worked');
							}
						}
					}
				}

				if (html !== originalHtml) {
					fs.writeFileSync(htmlPath, html, 'utf8');
					htmlChanged = true;
					log('✅ HTML file saved with changes');
				} else {
					log('⚠️ HTML: No changes detected (text not found)');
				}
			}
		}

		// ═════════════════════════════════════════════════════════════
		// 🎨 STEP 4: Apply CSS changes (محسّن مع keyframes!)
		// ═════════════════════════════════════════════════════════════
		if (aiParsed.changes?.css?.rules && Object.keys(aiParsed.changes.css.rules).length > 0) {
			log('🎨 Applying CSS changes...');
			log('Rules:', JSON.stringify(aiParsed.changes.css.rules, null, 2));

			let cssRules = '\n\n/* ═══════════════════════════════════════ */\n';
			cssRules += '/* AI Visual Editor - ' + new Date().toLocaleString('ar-EG') + ' */\n';
			cssRules += '/* Request: ' + request.replace(/\n/g, ' ').substring(0, 50) + ' */\n';
			cssRules += '/* ═══════════════════════════════════════ */\n\n';

			// ✅ كشف وإضافة keyframes تلقائياً
			const rules = aiParsed.changes.css.rules;
			const animationValue = rules.animation || rules.Animation || '';

			if (animationValue) {
				// استخراج اسم الـ animation
				const animationName = animationValue.split(' ')[0].replace('!important', '').trim();

				if (animationName && animationName !== 'none') {
					log('🎬 Detected animation:', animationName);

					// إضافة keyframes شائعة
					const keyframesMap = {
						'float': `@keyframes float {
  0%, 100% { transform: translateY(0px); }
  50% { transform: translateY(-10px); }
}`,
						'pulse': `@keyframes pulse {
  0%, 100% { transform: scale(1); opacity: 1; }
  50% { transform: scale(1.05); opacity: 0.8; }
}`,
						'shake': `@keyframes shake {
  0%, 100% { transform: translateX(0); }
  25% { transform: translateX(-5px); }
  75% { transform: translateX(5px); }
}`,
						'bounce': `@keyframes bounce {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-20px); }
}`,
						'glow': `@keyframes glow {
  0%, 100% { box-shadow: 0 0 5px currentColor; }
  50% { box-shadow: 0 0 20px currentColor, 0 0 30px currentColor; }
}`,
						'spin': `@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}`,
						'fadeIn': `@keyframes fadeIn {
  from { opacity: 0; }
  to { opacity: 1; }
}`,
						'slideIn': `@keyframes slideIn {
  from { transform: translateX(-100%); opacity: 0; }
  to { transform: translateX(0); opacity: 1; }
}`,
						'swing': `@keyframes swing {
  0%, 100% { transform: rotate(0deg); }
  25% { transform: rotate(5deg); }
  75% { transform: rotate(-5deg); }
}`,
						'heartbeat': `@keyframes heartbeat {
  0%, 100% { transform: scale(1); }
  25% { transform: scale(1.1); }
  50% { transform: scale(1); }
  75% { transform: scale(1.1); }
}`
					};

					// أضف الـ keyframes لو موجود
					if (keyframesMap[animationName]) {
						cssRules += keyframesMap[animationName] + '\n\n';
						log('✅ Added keyframes for:', animationName);
					} else {
						// إنشاء keyframes افتراضي للـ floating
						cssRules += `@keyframes ${animationName} {
  0%, 100% { transform: translateY(0px); }
  50% { transform: translateY(-10px); }
}\n\n`;
						log('✅ Created default keyframes for:', animationName);
					}
				}
			}

			// إضافة الـ CSS rules
			for (const el of elements) {
				const selector = aiParsed.changes.css.selector || el.selector || el.tagName?.toLowerCase() || 'div';

				log(`📝 Generating CSS for: ${selector}`);

				cssRules += selector + ' {\n';

				for (const [prop, value] of Object.entries(rules)) {
					const kebabProp = prop.replace(/([A-Z])/g, '-$1').toLowerCase();

					// ✅ إزالة !important المكرر
					let cleanValue = String(value).replace(/\s*!important\s*/gi, '').trim();

					cssRules += `  ${kebabProp}: ${cleanValue} !important;\n`;
				}

				cssRules += '}\n\n';

				// ✅ إضافة hover effect تلقائي
				cssRules += selector + ':hover {\n';
				cssRules += '  transform: scale(1.02) !important;\n';
				cssRules += '  filter: brightness(1.1) !important;\n';
				cssRules += '}\n\n';
			}

			log('📄 Generated CSS:\n', cssRules);

			// Write CSS
			let targetCSS = cssFiles.length > 0 ? cssFiles[0] : 'ai-visual-editor.css';
			let cssPath = path.join(newPath, targetCSS);

			if (!cssFiles.length && htmlFiles.length > 0) {
				log('📝 Creating new CSS file and linking...');
				const htmlPath = path.join(newPath, htmlFiles[0]);
				let html = fs.readFileSync(htmlPath, 'utf8');
				if (!html.includes(targetCSS)) {
					html = html.replace('</head>', `  <link rel="stylesheet" href="${targetCSS}">\n</head>`);
					fs.writeFileSync(htmlPath, html, 'utf8');
				}
			}

			if (fs.existsSync(cssPath)) {
				fs.appendFileSync(cssPath, cssRules, 'utf8');
			} else {
				fs.writeFileSync(cssPath, cssRules, 'utf8');
			}

			cssAdded = true;
			log('✅ CSS applied to:', targetCSS);
		} else {
			console.warn('⚠️ No CSS rules to apply!');
		}

		// ═════════════════════════════════════════════════════════════
		// 📦 STEP 5: Create ZIP
		// ═════════════════════════════════════════════════════════════
		const zipName = sessionId + '_v' + nextVersion + '.zip';
		const zipPath = path.join(outputsRoot, zipName);
		await zipDir(newPath, zipPath);
		log('✅ ZIP created');

		// ═════════════════════════════════════════════════════════════
		// 💾 STEP 6: Save to database
		// ═════════════════════════════════════════════════════════════
		const previewUrl = `${req.protocol}://${req.get('host')}/projects/${sessionId}/v${nextVersion}/index.html`;
		const downloadUrl = `${req.protocol}://${req.get('host')}/api/download/${zipName}`;

		session.project.versions.push({
			version: nextVersion,
			previewUrl,
			downloadUrl,
			createdAt: Date.now(),
			aiVisualEdit: {
				request,
				understood: aiParsed.understood,
				htmlChanged,
				cssAdded,
				reasoning: aiParsed.reasoning,
				usedAI: !usedFallback,
				improvements: aiParsed.improvements
			}
		});

		session.updatedAt = Date.now();
		saveDB(db);

		log('\n' + '═'.repeat(70));
		log('🎉 SUCCESS! v' + nextVersion);
		log('AI Used:', !usedFallback ? '✅ Yes' : '❌ No (Fallback)');
		log('HTML Changed:', htmlChanged ? '✅ Yes' : '❌ No');
		log('CSS Added:', cssAdded ? '✅ Yes' : '❌ No');
		log('═'.repeat(70) + '\n');

		push(sessionId, `✅ اكتمل! النسخة الجديدة: v${nextVersion}`);

		return res.json({
			success: true,
			version: nextVersion,
			previewUrl,
			downloadUrl,
			aiUnderstood: aiParsed.understood,
			htmlChanged,
			cssAdded,
			reasoning: aiParsed.reasoning,
			usedAI: !usedFallback,
			improvements: aiParsed.improvements || []
		});

	} catch (err) {
		console.error('\n' + '═'.repeat(70));
		console.error('❌ CRITICAL ERROR:');
		console.error(err);
		console.error('Stack:', err.stack);
		console.error('═'.repeat(70) + '\n');

		return res.status(500).json({ success: false, message: err.message });
	}
});

// ═══════════════════════════════════════════════════════════════════
// 📁 PROJECTS STATIC FILES SERVING (مع Fallback ذكي)
// ═══════════════════════════════════════════════════════════════════

app.use('/projects', (req, res, next) => {
	let relativePath = req.path.substring(1); // إزالة / الأولى
	let fullPath = path.join(outputsRoot, relativePath);

	log('[Static] Request:', req.path);
	log('[Static] Full path:', fullPath);

	// التحقق من الأمان
	const normalizedPath = path.normalize(fullPath);
	if (!normalizedPath.startsWith(outputsRoot)) {
		log('[Static] ⛔ Security: Path outside outputs');
		return res.status(403).send('Access denied');
	}

	// 🔥 FALLBACK: لو الملف مش موجود، جرب نسخ أقدم
	if (!fs.existsSync(fullPath)) {
		log('[Static] ⚠️ File not found, trying fallback...');

		// استخراج sessionId و version من المسار
		const pathParts = relativePath.split('/');
		const sessionId = pathParts[0];
		const versionPart = pathParts[1]; // مثلاً v4
		const fileName = pathParts.slice(2).join('/'); // مثلاً index.html

		if (sessionId && versionPart && versionPart.startsWith('v')) {
			const requestedVersion = parseInt(versionPart.substring(1));

			// جرب النسخ من الأحدث للأقدم
			for (let v = requestedVersion - 1; v >= 1; v--) {
				const fallbackPath = path.join(outputsRoot, sessionId, `v${v}`, fileName);
				log('[Static] 🔍 Trying fallback:', fallbackPath);

				if (fs.existsSync(fallbackPath)) {
					log('[Static] ✅ Fallback found: v' + v);
					fullPath = fallbackPath;
					relativePath = path.join(sessionId, `v${v}`, fileName).replace(/\\/g, '/');
					break;
				}
			}
		}
	}

	// التحقق النهائي من وجود الملف
	if (!fs.existsSync(fullPath)) {
		log('[Static] ❌ Not found even with fallback:', fullPath);

		// قائمة بالملفات الموجودة فعلاً
		const sessionPath = path.join(outputsRoot, relativePath.split('/')[0]);
		let availableVersions = [];
		try {
			if (fs.existsSync(sessionPath)) {
				availableVersions = fs.readdirSync(sessionPath)
					.filter(f => f.startsWith('v'))
					.sort()
					.reverse();
			}
		} catch { }

		return res.status(404).send(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>404 - Not Found</title>
        <style>
          body {
            font-family: -apple-system, sans-serif;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white;
            display: flex;
            align-items: center;
            justify-content: center;
            min-height: 100vh;
            margin: 0;
            padding: 20px;
          }
          .container {
            background: rgba(0,0,0,0.3);
            padding: 40px;
            border-radius: 20px;
            max-width: 600px;
            text-align: center;
          }
          h1 { font-size: 48px; margin: 0 0 20px 0; }
          p { margin: 10px 0; opacity: 0.9; }
          .path {
            background: rgba(0,0,0,0.3);
            padding: 15px;
            border-radius: 10px;
            word-break: break-all;
            margin: 20px 0;
            font-family: monospace;
          }
          a {
            display: inline-block;
            margin: 10px 5px;
            padding: 12px 24px;
            background: rgba(255,255,255,0.2);
            color: white;
            text-decoration: none;
            border-radius: 10px;
            transition: all 0.3s;
          }
          a:hover {
            background: rgba(255,255,255,0.3);
            transform: translateY(-2px);
          }
        </style>
      </head>
      <body>
        <div class="container">
          <h1>🔍 404 - File Not Found</h1>
          <p><strong>Requested:</strong></p>
          <div class="path">${req.path}</div>
          <p><strong>Looking in:</strong></p>
          <div class="path">${fullPath}</div>
          ${availableVersions.length ? `
            <p style="margin-top:30px;"><strong>📦 Available versions:</strong></p>
            ${availableVersions.map(v =>
			`<a href="/projects/${relativePath.split('/')[0]}/${v}/index.html">${v}</a>`
		).join('')}
          ` : ''}
          <p style="margin-top:30px;">
            <a href="/">🏠 Go Home</a>
          </p>
        </div>
      </body>
      </html>
    `);
	}

	// إذا كان مجلد
	const stats = fs.statSync(fullPath);
	if (stats.isDirectory()) {
		log('[Static] ⛔ Directory listing disabled');
		return res.status(403).send('Directory listing disabled');
	}

	// معالجة HTML (حقن السكريبت)
	if (fullPath.endsWith('.html')) {
		try {
			let html = fs.readFileSync(fullPath, 'utf8');

			// حقن السكريبت قبل </body>
			if (html.includes('</body>')) {
				html = html.replace('</body>', SELECTION_SCRIPT + '\n</body>');
				log('[Static] ✅ HTML served with injected script');
			} else {
				log('[Static] ⚠️ HTML without </body> tag, appending script');
				html += SELECTION_SCRIPT;
			}

			res.setHeader('Content-Type', 'text/html; charset=utf-8');
			res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
			res.setHeader('Pragma', 'no-cache');
			res.setHeader('Expires', '0');
			return res.send(html);

		} catch (error) {
			console.error('[Static] ❌ Error reading HTML:', error.message);
			return res.status(500).send('Error: ' + error.message);
		}
	}

	// باقي الملفات: CSS, JS, images, etc.
	try {
		let contentType = 'application/octet-stream';
		if (fullPath.endsWith('.css')) contentType = 'text/css; charset=utf-8';
		else if (fullPath.endsWith('.js')) contentType = 'application/javascript; charset=utf-8';
		else if (fullPath.endsWith('.json')) contentType = 'application/json; charset=utf-8';
		else if (fullPath.endsWith('.png')) contentType = 'image/png';
		else if (fullPath.endsWith('.jpg') || fullPath.endsWith('.jpeg')) contentType = 'image/jpeg';
		else if (fullPath.endsWith('.svg')) contentType = 'image/svg+xml';
		else if (fullPath.endsWith('.ico')) contentType = 'image/x-icon';
		else if (fullPath.endsWith('.woff') || fullPath.endsWith('.woff2')) contentType = 'font/woff2';

		res.setHeader('Content-Type', contentType);
		res.setHeader('Cache-Control', 'public, max-age=3600');

		const content = fs.readFileSync(fullPath);
		log('[Static] ✅ File served:', path.basename(fullPath), `(${content.length} bytes)`);

		return res.send(content);

	} catch (error) {
		console.error('[Static] ❌ Error reading file:', error.message);
		return res.status(500).send('Error: ' + error.message);
	}
});

log('[Static] 📁 Projects serving enabled from:', outputsRoot);

// ═══════════════════════════════════════════════════════════════════
// 🌐 SMART STATIC SERVING (مع حقن أداة التحديد)
// ═══════════════════════════════════════════════════════════════════

// سكربت التحديد السحري (Advanced: Drag & Select)
const SELECTION_SCRIPT = `
<style>
  /* Styles مختصرة لكن كاملة */
  #ai-editor-panel{position:fixed;top:0;right:-450px;width:450px;height:100vh;background:linear-gradient(135deg,#1e3c72,#7e22ce);box-shadow:-5px 0 40px rgba(0,0,0,0.5);z-index:999999;transition:right 0.5s;overflow-y:auto;font-family:system-ui,sans-serif;}
  #ai-editor-panel.active{right:0;}
  .ai-toggle-btn{position:fixed;bottom:30px;right:30px;width:70px;height:70px;border-radius:50%;background:linear-gradient(135deg,#ec4899,#8b5cf6);border:none;box-shadow:0 8px 25px rgba(236,72,153,0.6);cursor:pointer;z-index:999997;display:flex;align-items:center;justify-content:center;font-size:32px;animation:float 3s infinite;}
  @keyframes float{0%,100%{transform:translateY(0)}50%{transform:translateY(-10px)}}
  .ai-toggle-btn:hover{transform:scale(1.15)rotate(180deg)!important;}
  .ai-editor-header{padding:20px;background:rgba(0,0,0,0.3);position:sticky;top:0;z-index:10;}
  .ai-editor-title{color:#fff;font-size:22px;font-weight:bold;margin:0 0 8px;display:flex;justify-content:space-between;}
  .ai-close-btn{background:rgba(255,255,255,0.2);border:none;width:32px;height:32px;border-radius:50%;color:#fff;font-size:20px;cursor:pointer;}
  .ai-close-btn:hover{background:rgba(255,0,0,0.8);transform:rotate(90deg);}
  .ai-editor-body{padding:20px;}
  .ai-section{background:rgba(255,255,255,0.1);border-radius:16px;padding:18px;margin-bottom:18px;}
  .ai-section-title{color:#fbbf24;font-size:15px;font-weight:bold;margin:0 0 15px;text-transform:uppercase;}
  .ai-badge{display:inline-block;padding:3px 10px;background:rgba(251,191,36,0.3);border-radius:12px;font-size:11px;color:#fbbf24;}
  .ai-selected-info{color:#fff;font-size:13px;padding:12px;background:rgba(0,0,0,0.3);border-radius:10px;margin-bottom:10px;border-left:3px solid #fbbf24;}
  .ai-input,.ai-textarea{width:100%;padding:12px;border:2px solid rgba(255,255,255,0.2);border-radius:10px;background:rgba(255,255,255,0.95);font-size:14px;margin-bottom:12px;}
  .ai-textarea{min-height:80px;resize:vertical;}
  .ai-btn{width:100%;padding:14px;border:none;border-radius:12px;font-size:15px;font-weight:bold;cursor:pointer;transition:all 0.3s;display:flex;align-items:center;justify-content:center;gap:10px;}
  .ai-btn-primary{background:linear-gradient(135deg,#10b981,#059669);color:#fff;box-shadow:0 4px 15px rgba(16,185,129,0.4);}
  .ai-btn-primary:hover{transform:translateY(-2px);}
  .ai-btn-primary:disabled{opacity:0.5;cursor:not-allowed;}
  .ai-btn-secondary{background:rgba(255,255,255,0.15);color:#fff;margin-top:10px;}
  .ai-selection-box{position:fixed;border:3px dashed #10b981;background:rgba(16,185,129,0.15);pointer-events:none;z-index:999998;display:none;}
  .ai-selected-element{outline:3px solid #10b981!important;outline-offset:3px;animation:pulse 2s infinite;}
  @keyframes pulse{0%,100%{outline-color:#10b981}50%{outline-color:#fbbf24}}
  .ai-hover-element{outline:2px dashed #6366f1!important;cursor:crosshair!important;}
  .ai-loading{display:inline-block;width:18px;height:18px;border:3px solid rgba(255,255,255,0.3);border-top-color:#fff;border-radius:50%;animation:spin 0.8s linear infinite;}
  @keyframes spin{to{transform:rotate(360deg)}}
  .ai-undo-redo{display:flex;gap:10px;}
  .ai-undo-redo button{flex:1;padding:10px;background:rgba(255,255,255,0.15);border:2px solid rgba(255,255,255,0.3);border-radius:8px;color:#fff;cursor:pointer;}
  .ai-undo-redo button:disabled{opacity:0.3;cursor:not-allowed;}
</style>

<div id="ai-toggle-btn" class="ai-toggle-btn">✨</div>
<div id="ai-selection-box" class="ai-selection-box"></div>

<div id="ai-editor-panel">
  <div class="ai-editor-header">
    <div class="ai-editor-title">
      <span>🎨 AI Editor</span>
      <button id="ai-close-panel" class="ai-close-btn">×</button>
    </div>
  </div>

  <div class="ai-editor-body">
    <div class="ai-section">
      <h3 class="ai-section-title">Selection <span class="ai-badge" id="ai-count">0</span></h3>
      <div id="ai-list"></div>
      <button id="ai-clear" class="ai-btn ai-btn-secondary">Clear</button>
    </div>

    <div class="ai-section">
      <h3 class="ai-section-title">🤖 AI Magic</h3>
      <textarea id="ai-input" class="ai-textarea" placeholder="مثال: خلي السعر 40 جنيه
أو: غير اللون للأحمر
أو: اكتب مرحباً بك"></textarea>
      <button id="ai-apply" class="ai-btn ai-btn-primary"><span>🚀</span><span>Apply</span></button>
    </div>

    <div class="ai-section">
      <h3 class="ai-section-title">↩️ History</h3>
      <div class="ai-undo-redo">
        <button id="ai-undo" disabled>↩️ Undo</button>
        <button id="ai-redo" disabled>↪️ Redo</button>
      </div>
    </div>
  </div>
</div>

<script>
(function(){
'use strict';
log('[AI] Init...');

var state={active:false,selected:[],isDragging:false,startX:0,startY:0,panelOpen:false,history:[],historyIndex:-1};

var panel=document.getElementById('ai-editor-panel');
var toggleBtn=document.getElementById('ai-toggle-btn');
var closeBtn=document.getElementById('ai-close-panel');
var box=document.getElementById('ai-selection-box');
var list=document.getElementById('ai-list');
var count=document.getElementById('ai-count');
var clearBtn=document.getElementById('ai-clear');
var applyBtn=document.getElementById('ai-apply');
var input=document.getElementById('ai-input');
var undoBtn=document.getElementById('ai-undo');
var redoBtn=document.getElementById('ai-redo');

if(!panel||!toggleBtn){console.error('[AI] Missing elements');return;}

toggleBtn.onclick=function(){
  state.panelOpen=!state.panelOpen;
  state.active=state.panelOpen;
  panel.classList.toggle('active',state.panelOpen);
  if(!state.active)clearSel();
};

closeBtn.onclick=function(){
  state.panelOpen=false;
  state.active=false;
  panel.classList.remove('active');
  clearSel();
};

document.addEventListener('mousedown',function(e){
  if(!state.active)return;
  if(e.target.closest('#ai-editor-panel')||e.target.closest('#ai-toggle-btn'))return;
  e.preventDefault();
  state.isDragging=true;
  state.startX=e.clientX;
  state.startY=e.clientY;
  box.style.left=state.startX+'px';
  box.style.top=state.startY+'px';
  box.style.width='0px';
  box.style.height='0px';
  box.style.display='block';
});

document.addEventListener('mousemove',function(e){
  if(!state.active)return;
  if(!state.isDragging){
    var t=e.target;
    if(t.closest('#ai-editor-panel')||t.closest('#ai-toggle-btn'))return;
    var h=document.querySelectorAll('.ai-hover-element');
    for(var i=0;i<h.length;i++)h[i].classList.remove('ai-hover-element');
    t.classList.add('ai-hover-element');
    return;
  }
  var w=Math.abs(e.clientX-state.startX),h=Math.abs(e.clientY-state.startY);
  var l=Math.min(state.startX,e.clientX),t=Math.min(state.startY,e.clientY);
  box.style.left=l+'px';
  box.style.top=t+'px';
  box.style.width=w+'px';
  box.style.height=h+'px';
});

document.addEventListener('mouseup',function(e){
  if(!state.active||!state.isDragging)return;
  state.isDragging=false;
  box.style.display='none';
  var isClick=Math.abs(e.clientX-state.startX)<5&&Math.abs(e.clientY-state.startY)<5;
  if(isClick)handleSel(e.target,e.ctrlKey||e.metaKey);
});

function handleSel(el,multi){
  if(el.closest('#ai-editor-panel')||el.closest('#ai-toggle-btn'))return;
  if(!multi)clearSel();
  var idx=state.selected.indexOf(el);
  if(idx>-1){
    state.selected.splice(idx,1);
    el.classList.remove('ai-selected-element');
  }else{
    state.selected.push(el);
    el.classList.add('ai-selected-element');
  }
  updateList();
}

function clearSel(){
  for(var i=0;i<state.selected.length;i++){
    state.selected[i].classList.remove('ai-selected-element');
  }
  state.selected=[];
  updateList();
}

function updateList(){
  count.textContent=state.selected.length;
  if(!state.selected.length){
    list.innerHTML='<div class="ai-selected-info">No selection</div>';
    return;
  }
  var h='';
  for(var i=0;i<state.selected.length;i++){
    var el=state.selected[i];
    var tag=el.tagName.toLowerCase();
    var txt=el.innerText?el.innerText.substring(0,30):'';
    h+='<div class="ai-selected-info"><strong>'+(i+1)+'.</strong> &lt;'+tag+'&gt;';
    if(txt)h+='<br><small>'+txt+(txt.length>=30?'...':'')+'</small>';
    h+='</div>';
  }
  list.innerHTML=h;
}

clearBtn.onclick=clearSel;

applyBtn.onclick=function(){
  var req=input.value.trim();
  if(!req){alert('⚠️ Enter request');return;}
  if(!state.selected.length){alert('⚠️ Select elements');return;}

  applyBtn.innerHTML='<span class="ai-loading"></span><span>Thinking...</span>';
  applyBtn.disabled=true;

  var parts=window.location.pathname.split('/');
  var sid=parts[2];

  var els=[];
  for(var i=0;i<state.selected.length;i++){
    var el=state.selected[i];
    var st=window.getComputedStyle(el);
    els.push({
      tagName:el.tagName,
      selector:getSelector(el),
      textContent:el.innerText?el.innerText.substring(0,100):''
    });
  }

  log('[AI-Magic] Sending',els.length,'elements');

  fetch('/api/fix-element',{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({sessionId:sid,elements:els,request:req})
  })
  .then(function(r){
    log('[AI-Magic] Response status:',r.status);
    return r.json();
  })
  .then(function(d){
    log('[AI-Magic] Response:',d);
    if(d.success){
      saveHistory();
      alert('✅ Done!\\n\\nHTML changed: '+(d.htmlChanged?'Yes':'No')+'\\nRedirecting...');
      setTimeout(function(){window.location.href=d.previewUrl;},1500);
    }else{
      alert('❌ Error: '+(d.message||'Failed'));
    }
  })
  .catch(function(err){
    console.error('[AI-Magic] Error:',err);
    alert('❌ Network error: '+err.message);
  })
  .finally(function(){
    applyBtn.innerHTML='<span>🚀</span><span>Apply</span>';
    applyBtn.disabled=false;
  });
};

function saveHistory(){
  var snapshot={url:window.location.href,timestamp:Date.now()};
  state.history=state.history.slice(0,state.historyIndex+1);
  state.history.push(snapshot);
  state.historyIndex++;
  updateHistoryBtns();
}

function updateHistoryBtns(){
  undoBtn.disabled=state.historyIndex<=0;
  redoBtn.disabled=state.historyIndex>=state.history.length-1;
}

undoBtn.onclick=function(){
  if(state.historyIndex<=0)return;
  state.historyIndex--;
  var snap=state.history[state.historyIndex];
  window.location.href=snap.url;
};

redoBtn.onclick=function(){
  if(state.historyIndex>=state.history.length-1)return;
  state.historyIndex++;
  var snap=state.history[state.historyIndex];
  window.location.href=snap.url;
};

function getSelector(el){
  if(el.id)return '#'+el.id;
  if(el.className&&typeof el.className==='string'){
    var cls=el.className.split(' ').filter(function(c){return c&&c.indexOf('ai-')!==0;});
    if(cls.length)return el.tagName.toLowerCase()+'.'+cls.join('.');
  }
  return el.tagName.toLowerCase();
}

log('[AI] Ready!');
})();
</script>
`;
}
