// server/routes/browser.routes.js
// ═══════════════════════════════════════════════════════════════════
// 🌐 BROWSER AGENT API ROUTES
// التحكم بالمتصفح وتنفيذ مهام ذكية عبر Kimi K2.5 Vision
// ═══════════════════════════════════════════════════════════════════

import express from 'express';
import { BrowserAgent, getOrCreateAgent, getActiveAgent } from '../browser-agent/browser-agent.js';
import { BrowserEngine } from '../browser-agent/browser-engine.js';

const router = express.Router();

// Singleton engine for manual control
let manualEngine = null;

// ═══════════════════════════════════════════════════════════════
// 🚀 LIFECYCLE
// ═══════════════════════════════════════════════════════════════

/**
 * POST /api/browser/launch
 * Launch a browser instance
 */
router.post('/launch', async (req, res) => {
	try {
		if (!manualEngine) manualEngine = new BrowserEngine();
		const result = await manualEngine.launch(req.body);
		res.json({ success: true, ...result });
	} catch (e) {
		res.status(500).json({ success: false, error: e.message });
	}
});

/**
 * POST /api/browser/close
 * Close the browser
 */
router.post('/close', async (req, res) => {
	try {
		if (!manualEngine) return res.json({ success: true, message: 'No browser running' });
		const result = await manualEngine.close();
		manualEngine = null;
		res.json({ success: true, ...result });
	} catch (e) {
		res.status(500).json({ success: false, error: e.message });
	}
});

// ═══════════════════════════════════════════════════════════════
// 🧭 NAVIGATION
// ═══════════════════════════════════════════════════════════════

/**
 * POST /api/browser/navigate
 * Navigate to a URL
 * Body: { url: string }
 */
router.post('/navigate', async (req, res) => {
	try {
		if (!manualEngine) return res.status(400).json({ success: false, error: 'Browser not launched' });
		const { url } = req.body;
		if (!url) return res.status(400).json({ success: false, error: 'url required' });
		const result = await manualEngine.goto(url);
		res.json(result);
	} catch (e) {
		res.status(500).json({ success: false, error: e.message });
	}
});

// ═══════════════════════════════════════════════════════════════
// 👁️ OBSERVATION
// ═══════════════════════════════════════════════════════════════

/**
 * POST /api/browser/screenshot
 * Take a screenshot
 */
router.post('/screenshot', async (req, res) => {
	try {
		if (!manualEngine) return res.status(400).json({ success: false, error: 'Browser not launched' });
		const result = await manualEngine.screenshot(req.body);
		res.json(result);
	} catch (e) {
		res.status(500).json({ success: false, error: e.message });
	}
});

/**
 * POST /api/browser/dom
 * Get simplified DOM
 */
router.post('/dom', async (req, res) => {
	try {
		if (!manualEngine) return res.status(400).json({ success: false, error: 'Browser not launched' });
		const result = await manualEngine.getDOM(req.body);
		res.json(result);
	} catch (e) {
		res.status(500).json({ success: false, error: e.message });
	}
});

/**
 * POST /api/browser/accessibility
 * Get accessibility tree
 */
router.post('/accessibility', async (req, res) => {
	try {
		if (!manualEngine) return res.status(400).json({ success: false, error: 'Browser not launched' });
		const result = await manualEngine.getAccessibilityTree();
		res.json(result);
	} catch (e) {
		res.status(500).json({ success: false, error: e.message });
	}
});

/**
 * POST /api/browser/console
 * Get console logs
 */
router.post('/console', async (req, res) => {
	try {
		if (!manualEngine) return res.json({ success: true, logs: [], count: 0 });
		const filter = req.body.filter || null;
		const result = manualEngine.getConsoleLogs(filter);
		res.json(result);
	} catch (e) {
		res.status(500).json({ success: false, error: e.message });
	}
});

// ═══════════════════════════════════════════════════════════════
// 🖱️ ACTIONS
// ═══════════════════════════════════════════════════════════════

/**
 * POST /api/browser/action
 * Execute a browser action
 * Body: { type: 'click'|'type'|'scroll'|'hover'|'evaluate', selector?, text?, direction?, code? }
 */
router.post('/action', async (req, res) => {
	try {
		if (!manualEngine) return res.status(400).json({ success: false, error: 'Browser not launched' });
		const { type, selector, text, direction, amount, code, value } = req.body;

		let result;
		switch (type) {
			case 'click':
				result = await manualEngine.click(selector);
				break;
			case 'type':
				result = await manualEngine.type(selector, text);
				break;
			case 'scroll':
				result = await manualEngine.scroll(direction, amount);
				break;
			case 'hover':
				result = await manualEngine.hover(selector);
				break;
			case 'select':
				result = await manualEngine.selectOption(selector, value);
				break;
			case 'evaluate':
				result = await manualEngine.evaluate(code);
				break;
			default:
				result = { success: false, error: `Unknown action type: ${type}` };
		}

		res.json(result);
	} catch (e) {
		res.status(500).json({ success: false, error: e.message });
	}
});

// ═══════════════════════════════════════════════════════════════
// 🤖 AI-POWERED TASKS
// ═══════════════════════════════════════════════════════════════

/**
 * POST /api/browser/execute-task
 * Execute a full AI-powered browser task (SSE stream)
 * Body: { task: string, url: string, agent?: string }
 */
router.post('/execute-task', async (req, res) => {
	const { task, url, agent = 'genius' } = req.body;

	if (!task || !url) {
		return res.status(400).json({ success: false, error: 'task and url required' });
	}

	// SSE Headers
	res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
	res.setHeader('Cache-Control', 'no-cache');
	res.setHeader('Connection', 'keep-alive');
	res.setHeader('X-Accel-Buffering', 'no');

	const browserAgent = getOrCreateAgent(agent);

	try {
		const report = await browserAgent.executeTask(task, url, (step) => {
			// Stream each step as SSE
			const data = {
				type: 'step',
				step: step.step,
				action: step.action,
				screenshot: step.screenshot ? step.screenshot.substring(0, 100) + '...' : null,
				hasScreenshot: !!step.screenshot,
				consoleLogs: step.consoleLogs?.length || 0,
				networkErrors: step.networkErrors?.length || 0,
			};
			res.write(`data: ${JSON.stringify(data)}\n\n`);
		});

		// Send final report
		res.write(`data: ${JSON.stringify({ type: 'report', ...report })}\n\n`);
		res.write(`data: [DONE]\n\n`);
		res.end();
	} catch (e) {
		res.write(`data: ${JSON.stringify({ type: 'error', error: e.message })}\n\n`);
		res.write(`data: [DONE]\n\n`);
		res.end();
	}
});

/**
 * POST /api/browser/analyze-visual
 * Analyze a page visually using K2.5 Vision (multi-frame)
 * Body: { url: string, task?: string, agent?: string }
 */
router.post('/analyze-visual', async (req, res) => {
	const { url, task = 'حلل هذه الصفحة بصرياً وأعط تقريراً شاملاً', agent = 'layla' } = req.body;

	if (!url) {
		return res.status(400).json({ success: false, error: 'url required' });
	}

	try {
		const browserAgent = getOrCreateAgent(agent);
		const result = await browserAgent.analyzePageVisually(url, task);
		res.json(result);
	} catch (e) {
		res.status(500).json({ success: false, error: e.message });
	}
});

// ═══════════════════════════════════════════════════════════════
// 📊 STATUS
// ═══════════════════════════════════════════════════════════════

/**
 * GET /api/browser/status
 * Get browser status
 */
router.get('/status', (req, res) => {
	const activeAgent = getActiveAgent();
	res.json({
		success: true,
		manualBrowser: manualEngine ? manualEngine.getStatus() : null,
		agent: activeAgent ? activeAgent.getStatus() : null,
	});
});

export default router;
