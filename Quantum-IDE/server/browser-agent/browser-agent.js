// server/browser-agent/browser-agent.js
// ═══════════════════════════════════════════════════════════════════
// 🤖 BROWSER AGENT — AI-Powered Browser Testing with Kimi K2.5 Vision
// حلقة ذكية: مراقبة → تفكير (K2.5 Vision) → تنفيذ
// ═══════════════════════════════════════════════════════════════════

import { BrowserEngine } from './browser-engine.js';
import { MODELS } from '../config/models.config.js';
import { chatWithModel } from '../core/llm.js';

class BrowserAgent {
	constructor(agentKey = 'genius') {
		this.engine = new BrowserEngine();
		this.agentKey = agentKey;
		this.steps = [];
		this.maxSteps = 15;
	}

	get model() {
		return MODELS.VISION || MODELS.FALLBACK;
	}

	// ═══════════════════════════════════════════════════════════════
	// 🎯 MAIN — Execute a full browser task
	// ═══════════════════════════════════════════════════════════════

	async executeTask(task, url, onStep = null) {
		console.log(`[BrowserAgent] 🎯 Task: "${task.substring(0, 80)}..." → ${url}`);
		console.log(`[BrowserAgent] 🤖 Agent: ${this.agentKey} | Model: ${this.model}`);

		// 1. Launch browser
		const launchResult = await this.engine.launch({ record: true });
		if (launchResult?.securityWarning && typeof onStep === 'function') {
			onStep({
				step: 0,
				action: { type: 'security_warning', summary: launchResult.securityWarning, reason: 'security_notice' },
				timestamp: Date.now()
			});
		}
		// PHASE 57 FIX: dev servers often need a few seconds to boot. A single
		// failed navigation used to close the browser instantly ("opens then
		// closes"). Retry navigation up to 3 times before giving up.
		let navResult = await this.engine.goto(url);
		for (let attempt = 2; !navResult.success && attempt <= 3; attempt++) {
			console.warn(`[BrowserAgent] ⚠️ Navigation failed (${navResult.error}) — retry ${attempt}/3 in 3s...`);
			await new Promise(r => setTimeout(r, 3000));
			navResult = await this.engine.goto(url);
		}
		if (!navResult.success) {
			await this.engine.close();
			return {
				success: false,
				task,
				url,
				agent: this.agentKey,
				summary: `Navigation failed: ${navResult.error}`,
				stepsCount: 0,
				steps: [],
				finalScreenshot: null,
				videoPath: null,
				consoleErrors: [],
				error: `Navigation failed: ${navResult.error}`,
				timestamp: Date.now()
			};
		}

		// 2. Observe → Think → Act loop
		this.steps = [];
		let done = false;
		let summary = '';

		for (let step = 0; step < this.maxSteps && !done; step++) {
			console.log(`[BrowserAgent] 📍 Step ${step + 1}/${this.maxSteps}`);

			if (this.engine.isStopped) {
				done = true;
				summary = 'Stopped by user';
				console.log('[BrowserAgent] 🛑 Agent stopped by user.');
				break;
			}

			// 2a. Observe
			let observation;
			try {
				observation = await this._observe();
			} catch (e) {
				if (this.engine.isStopped) {
					done = true;
					summary = 'Stopped by user';
					console.log('[BrowserAgent] 🛑 Agent stopped by user.');
					break;
				}
				throw e;
			}

			if (this.engine.isStopped) {
				done = true;
				summary = 'Stopped by user';
				console.log('[BrowserAgent] 🛑 Agent stopped by user.');
				break;
			}

			// 2b. Think (send screenshot + DOM to K2.5)
			let action;
			try {
				action = await this._think(task, observation, step);
			} catch (e) {
				if (this.engine.isStopped) {
					done = true;
					summary = 'Stopped by user';
					console.log('[BrowserAgent] 🛑 Agent stopped by user.');
					break;
				}
				console.error(`[BrowserAgent] ❌ Think failed: ${e.message}`);
				action = { type: 'done', reason: `AI error: ${e.message}`, summary: 'فشل التفكير' };
			}

			if (this.engine.isStopped) {
				done = true;
				summary = 'Stopped by user';
				console.log('[BrowserAgent] 🛑 Agent stopped by user.');
				break;
			}

			// 2c. Emit step to callback
			const stepData = {
				step: step + 1,
				action,
				screenshot: observation.screenshot,
				consoleLogs: observation.consoleLogs,
				networkErrors: observation.networkErrors,
				timestamp: Date.now()
			};
			this.steps.push(stepData);

			if (onStep) {
				try { onStep(stepData); } catch (e) { /* ignore callback errors */ }
			}

			// 2d. Act
			if (action.type === 'done') {
				done = true;
				summary = action.summary || 'Task completed';
				console.log(`[BrowserAgent] ✅ Done: ${summary}`);
			} else {
				try {
					const actResult = await this._act(action);
					if (!actResult.success) {
						console.warn(`[BrowserAgent] ⚠️ Action failed: ${actResult.error}`);
					}
					// انتظار للصفحة بعد الـ action
					await this.engine.page?.waitForTimeout(200);
				} catch (e) {
					if (this.engine.isStopped) {
						done = true;
						summary = 'Stopped by user';
						console.log('[BrowserAgent] 🛑 Agent stopped by user.');
						break;
					}
					console.error(`[BrowserAgent] ❌ Act failed: ${e.message}`);
				}
			}
		}

		if (!done) {
			summary = `Max steps (${this.maxSteps}) reached without completion`;
		}

		// 3. Final screenshot (may fail if page was force-closed by stop)
		let finalScreenshot = { success: false };
		try {
			finalScreenshot = await this.engine.screenshot();
		} catch (e) {
			console.warn('[BrowserAgent] ⚠️ Final screenshot skipped (page closed).');
		}

		// 4. Close browser & get video
		let closeResult = {};
		try {
			closeResult = await this.engine.close();
		} catch (e) {
			console.warn('[BrowserAgent] ⚠️ Browser close error:', e.message);
		}

		// 5. Generate report
		const report = {
			success: done,
			task,
			url,
			agent: this.agentKey,
			summary,
			stepsCount: this.steps.length,
			steps: this.steps.map(s => ({
				step: s.step,
				action: s.action,
				consoleLogs: s.consoleLogs?.length || 0,
				networkErrors: s.networkErrors?.length || 0,
			})),
			finalScreenshot: finalScreenshot.success ? finalScreenshot.image : null,
			videoPath: closeResult.videoPath || null,
			consoleErrors: this.steps.flatMap(s => (s.consoleLogs || []).filter(l => l.type === 'error')),
			timestamp: Date.now()
		};

		console.log(`[BrowserAgent] 📊 Report: ${report.stepsCount} steps, ${report.consoleErrors.length} errors`);
		return report;
	}

	// ═══════════════════════════════════════════════════════════════
	// 👁️ OBSERVE — Gather information from the page
	// ═══════════════════════════════════════════════════════════════

	async _observe() {
		const [screenshotResult, accessibilityResult, consoleResult, networkResult, titleResult] = await Promise.all([
			this.engine.screenshot(),
			this.engine.getAccessibilityTree(),
			Promise.resolve(this.engine.getConsoleLogs()),
			Promise.resolve(this.engine.getNetworkErrors()),
			this.engine.getPageTitle(),
		]);

		return {
			screenshot: screenshotResult.success ? screenshotResult.image : null,
			accessibilityTree: accessibilityResult.success ? accessibilityResult.tree : '',
			consoleLogs: consoleResult.logs || [],
			networkErrors: networkResult.errors || [],
			url: this.engine.page?.url() || '',
			title: titleResult.success ? titleResult.title : '',
		};
	}

	// ═══════════════════════════════════════════════════════════════
	// 🧠 THINK — Send observation to Kimi K2.5 Vision for decision
	// ═══════════════════════════════════════════════════════════════

	async _think(task, observation, stepNum) {
		// Build prompt for K2.5 with vision
		const systemPrompt = this._buildSystemPrompt(task, stepNum);
		const userContent = this._buildUserContent(observation, stepNum);

		// Build messages with image
		const messages = [
			{ role: 'system', content: systemPrompt },
			{ role: 'user', content: userContent }
		];

		// If we have a screenshot, attach it for K2.5 vision
		if (observation.screenshot) {
			messages[1].images = [observation.screenshot];
		}

		// Call LLM with current active model
		const response = await this._callLLM(messages);

		// Parse action from response
		return this._parseAction(response);
	}

	_buildSystemPrompt(task, stepNum) {
		const agentPersonality = this._getAgentPersonality();

		return `أنت وكيل اختبار ذكي (QA Browser Agent). ${agentPersonality}

أنت تتصرف كمستخدم حقيقي — تفتح الصفحة وتجرّب كل شيء فوراً. لا تضيع وقت في التحليل — نفّذ!

🎯 المهمة: "${task}"

📋 طريقة العمل:
1. شوف الصفحة (screenshot) وافهم نوعها (لعبة؟ موقع؟ تطبيق؟)
2. ابدأ تتفاعل فوراً — اضغط أزرار، اكتب في inputs، جرّب الكيبورد
3. لو الصفحة فيها لعبة أو تطبيق تفاعلي → جرّب مفاتيح الكيبورد: WASD, Arrow keys, Space, Enter, Escape
4. تحقق من النتيجة بعد كل إجراء
5. لا تكرر نفس الإجراء — جرّب شيء جديد كل مرة

🛠️ الإجراءات المتاحة:
  - {"type":"click","selector":"CSS selector أو نص الزر","reason":"لماذا"}
  - {"type":"type","selector":"CSS selector","text":"النص","reason":"لماذا"}
  - {"type":"pressKey","key":"Enter|Tab|Escape|Space|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|w|a|s|d|Backspace","reason":"لماذا"}
  - {"type":"scroll","direction":"down|up|bottom|top","amount":500,"selector":"CSS selector أو نص (اختياري)","reason":"لماذا"}
  - {"type":"hover","selector":"CSS selector","reason":"لماذا"}
  - {"type":"doubleClick","selector":"CSS selector أو نص","reason":"لماذا"}
  - {"type":"rightClick","selector":"CSS selector أو نص","reason":"لماذا"}
  - {"type":"dragAndDrop","sourceSelector":"CSS selector للمصدر","targetSelector":"CSS selector للهدف","reason":"لماذا"}
  - {"type":"longPress","selector":"CSS selector أو نص","durationMs":1000,"reason":"لماذا"}
  - {"type":"wait","duration":1000,"reason":"انتظار تحميل"}
  - {"type":"navigate","url":"URL","reason":"الانتقال لصفحة"}
  - {"type":"evaluate","code":"JavaScript code","reason":"لماذا"}
  - {"type":"done","summary":"ملخص شامل","findings":["نتيجة1"],"bugs":["باج1"],"score":8}

⚡ قواعد السرعة:
- أرد JSON فقط. بدون أي نص إضافي. بدون markdown.
- لا تكرر نفس الإجراء.
- نفّذ إجراء واحد كل خطوة — لا تتفلسف.
- لو شفت لعبة → جرّب Arrow keys و WASD و Space فوراً.
- لو شفت input → اكتب فيه فوراً.
- لو شفت زر → اضغطه فوراً.
- الحد الأقصى ${this.maxSteps} خطوة.`;
	}

	_buildUserContent(observation, stepNum) {
		let content = `خطوة ${stepNum + 1}/${this.maxSteps}\n`;
		content += `📍 URL: ${observation.url}\n`;
		if (observation.title) {
			content += `📄 Title: ${observation.title}\n`;
		}
		content += '\n';

		// Accessibility tree (مختصر)
		if (observation.accessibilityTree) {
			const tree = observation.accessibilityTree.substring(0, 2000);
			content += `🌳 Accessibility Tree:\n${tree}\n\n`;
		}

		// Console logs (أخطاء فقط)
		const errors = observation.consoleLogs.filter(l => l.type === 'error' && !l.text.includes('404') && !l.text.includes('Failed to load resource'));
		if (errors.length > 0) {
			content += `🔴 Console Errors (${errors.length}):\n`;
			errors.slice(-3).forEach(e => {
				content += `  - ${e.text.substring(0, 150)}\n`;
			});
			content += '\n';
		}

		// Network errors
		if (observation.networkErrors.length > 0) {
			content += `🌐 Network Errors (${observation.networkErrors.length}):\n`;
			observation.networkErrors.slice(-5).forEach(e => {
				content += `  - ${e.status} ${e.statusText}: ${e.url.substring(0, 100)}\n`;
			});
			content += '\n';
		}


		// Previous steps
		if (this.steps.length > 0) {
			content += `📜 Previous Steps:\n`;
			this.steps.slice(-5).forEach(s => {
				content += `  ${s.step}. ${s.action.type}${s.action.selector ? ': ' + s.action.selector : ''} — ${s.action.reason || ''}\n`;
			});
			content += '\n';
		}

		content += `📸 [Screenshot attached — analyze it visually]\n`;
		content += `Based on ALL data above (screenshot + console + visual inspection), what should I do next? Respond with JSON only.`;

		return content;
	}

	_getAgentPersonality() {
		const personalities = {
			genius: 'أنت العبقري — خبير تقني يكتشف الأخطاء المنطقية ومشاكل الأداء.',
			layla: 'أنت ليلى — مصممة UI/UX محترفة. انتقدي التصميم: الألوان، التباعد، الخطوط، التوافق.',
			khalid: 'أنت خالد — خبير أمان. ابحث عن ثغرات XSS, CSRF, injection, exposed data.',
			yasser: 'أنت ياسر — مهندس QA. اختبر الوظائف، تأكد من عمل الأزرار والنماذج.',
			huda: 'أنت هدى — مراجعة كود. ابحث عن مشاكل في الأداء وتجربة المستخدم.',
			ahmed: 'أنت أحمد — محلل ذكي. حلل بنية الصفحة وأعط تقريراً شاملاً.',
		};
		return personalities[this.agentKey] || personalities.genius;
	}

	// ═══════════════════════════════════════════════════════════════
	// ⚡ ACT — Execute the decided action
	// ═══════════════════════════════════════════════════════════════

	async _act(action) {
		switch (action.type) {
			case 'click':
				return await this.engine.click(action.selector);
			case 'type':
				return await this.engine.type(action.selector, action.text);
			case 'pressKey':
				return await this.engine.pressKey(action.key);
			case 'scroll':
				return await this.engine.scroll(action.direction, action.amount, action.selector);
			case 'hover':
				return await this.engine.hover(action.selector);
			case 'doubleClick':
				return await this.engine.doubleClick(action.selector);
			case 'rightClick':
				return await this.engine.rightClick(action.selector);
			case 'dragAndDrop':
				return await this.engine.dragAndDrop(action.sourceSelector, action.targetSelector);
			case 'longPress':
				return await this.engine.longPress(action.selector, action.durationMs);
			case 'wait':
				await this.engine.page?.waitForTimeout(action.duration || 2000);
				return { success: true, action: 'wait' };
			case 'waitForSelector':
				return await this.engine.waitForSelector(action.selector, { timeout: action.timeout });
			case 'navigate':
				return await this.engine.goto(action.url);
			case 'goBack':
				return await this.engine.goBack();
			case 'goForward':
				return await this.engine.goForward();
			case 'getText':
				return await this.engine.getElementText(action.selector);
			case 'checkVisible':
				return await this.engine.isElementVisible(action.selector);
			case 'evaluate':
				return await this.engine.evaluate(action.code);
			default:
				return { success: false, error: `Unknown action: ${action.type}` };
		}
	}

	// ═══════════════════════════════════════════════════════════════
	// 📸 ANALYZE VIDEO — Send frames to K2.5 for full analysis
	// ═══════════════════════════════════════════════════════════════

	async analyzePageVisually(url, task = 'حلل هذه الصفحة بصرياً') {
		console.log(`[BrowserAgent] 📸 Visual analysis: ${url}`);

		await this.engine.launch({ record: false });
		await this.engine.goto(url);
		await this.engine.page?.waitForTimeout(2000);

		// 🔬 Run Visual Inspection code first
		const visualInspection = await this.engine.runVisualInspection();

		// Extract multiple frames (scroll through page)
		const framesResult = await this.engine.extractFrames(4);
		await this.engine.close();

		if (!framesResult.success || framesResult.frames.length === 0) {
			return { success: false, error: 'Failed to capture frames' };
		}

		const viData = visualInspection.success ? visualInspection.report : null;
		let viText = 'لم تتوفر بيانات فحص برمجي.';
		if (viData) {
			viText = `النتيجة (${viData.summary.score}/10) | ${viData.summary.totalIssues} أخطاء حرجة | ${viData.summary.totalWarnings} تحذيرات.\n`;
			if (viData.issues.length > 0) viText += `الأخطاء: ${viData.issues.map(i => i.msg).join(', ')}\n`;
			if (viData.warnings.length > 0) viText += `التحذيرات: ${viData.warnings.slice(0, 5).map(w => w.msg).join(', ')}\n`;
		}

		// Send all frames to K2.5 for analysis with an legendary prompt
		const messages = [
			{
				role: 'system',
				content: `أنت خبير UI/UX عالمي ومفتش جودة (QA) بمرتبة أسطورية. ${this._getAgentPersonality()}

أنت تحلل الآن واجهة مستخدم (UI) لصفحة ويب. زودناك بـ ${framesResult.frames.length} لقطات شاشة، بالإضافة إلى "فحص برمجي (Visual Inspector)" يكتشف المشاكل الخفية كالتداخل والشفافية.

🎯 المطلوب: ${task}

إليك المنهجية الأسطورية للتحليل:
1. 📐 **الهرمية البصرية (Visual Hierarchy)**: هل توجه الصفحة عين المستخدم بوضوح؟
2. 🎨 **التدقيق اللوني (Color Theory)**: هل التباين مريح للعين؟
3. 📏 **المسافات والمحاذاة (Spacing & Alignment)**: قانون proximity والمساحات البيضاء.
4. 🔤 **الطباعة (Typography)**: مقروئية النصوص وأحجام الخطوط.
5. 🔍 **دمج الفحص البرمجي**: استخدم بيانات الـ Inspector المرفقة لدعم ملاحظاتك البصرية (مثل تأكيد تداخل عناصر).

أخرج تقريرك بتنسيق Markdown احترافي يحتوي على:
- 🌟 **النظرة العامة والتقييم النهائي (من 10)**
- 🕵️‍♂️ **تحليل مفصل (نطاق بنطاق)**
- 🚨 **عيوب ومشاكل بصرية (ادمج ما تراه ببيانات الفحص)**
- 💡 **خطة تحسين احترافية (Actionable Advice)**

اكتب بالعربية وبأسلوب احترافي ناقد.`
			},
			{
				role: 'user',
				content: `📍 الصفحة: ${url}\n\n🔬 **بيانات الفحص البرمجي (Visual Inspector)**:\n${viText}\n\n📸 **اللقطات**: قم بتحليلها بعمق واستخرج كل خطأ بصري.`,
				images: framesResult.frames
			}
		];

		const analysis = await this._callLLM(messages);

		return {
			success: true,
			url,
			framesCount: framesResult.frames.length,
			analysis,
			firstFrame: framesResult.frames[0] // للعرض في الـ UI
		};
	}

	async _callLLM(messages) {
		return await chatWithModel(this.model, messages, {
			temperature: 0.3,
			max_tokens: 2048
		});
	}

	// ═══════════════════════════════════════════════════════════════
	// 🔧 PARSE ACTION
	// ═══════════════════════════════════════════════════════════════

	_parseAction(response) {
		// Try to extract JSON from response
		try {
			// Clean markdown code blocks if present
			let cleaned = response.trim();
			if (cleaned.startsWith('```')) {
				cleaned = cleaned.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
			}

			const action = JSON.parse(cleaned);
			if (action.type) return action;
		} catch (e) {
			// Try to find JSON in the response
			const jsonMatch = response.match(/\{[\s\S]*"type"[\s\S]*\}/);
			if (jsonMatch) {
				try {
					return JSON.parse(jsonMatch[0]);
				} catch (e2) { /* continue */ }
			}
		}

		// Default: done (couldn't parse action)
		return {
			type: 'done',
			summary: response.substring(0, 500),
			reason: 'Could not parse structured action'
		};
	}

	// ═══════════════════════════════════════════════════════════════
	// 📊 STATUS
	// ═══════════════════════════════════════════════════════════════

	getStatus() {
		return {
			agent: this.agentKey,
			model: this.model,
			steps: this.steps.length,
			maxSteps: this.maxSteps,
			browser: this.engine.getStatus()
		};
	}
}

// Singleton instance (one browser at a time)
let _activeAgent = null;

function getOrCreateAgent(agentKey = 'genius') {
	if (!_activeAgent || _activeAgent.agentKey !== agentKey) {
		_activeAgent = new BrowserAgent(agentKey);
	}
	return _activeAgent;
}

function getActiveAgent() {
	return _activeAgent;
}

export { BrowserAgent, getOrCreateAgent, getActiveAgent };
export default BrowserAgent;
