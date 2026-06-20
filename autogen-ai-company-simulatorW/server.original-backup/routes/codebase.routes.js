// ═══════════════════════════════════════════════════════════════════
// 🧠 PHASE 22: Codebase Intelligence API Routes
// ═══════════════════════════════════════════════════════════════════
import { Router } from 'express';
import { codebaseIntelligence } from '../codebase-indexer/codebase-intelligence.js';

const router = Router();

// 🚀 بدء الفهرسة الكاملة
router.post('/index', async (req, res) => {
	try {
		const { workspacePath } = req.body;
		if (!workspacePath) return res.status(400).json({ success: false, error: 'workspacePath required' });

		console.log(`[Codebase API] 🚀 Starting full index: ${workspacePath}`);

		// تشغيل الفهرسة في الخلفية (لا تنتظر)
		codebaseIntelligence.fullIndex(workspacePath, (progress) => {
			console.log(`[Codebase] 📊 Progress: ${progress.percent}% (${progress.done}/${progress.total})`);
		}).catch(e => console.error('[Codebase] ❌ Index failed:', e));

		res.json({ success: true, message: 'Indexing started in background' });
	} catch (e) {
		res.status(500).json({ success: false, error: e.message });
	}
});

// 🔍 بحث في الكودبيس
router.post('/search', async (req, res) => {
	try {
		const { query, topK } = req.body;
		if (!query) return res.status(400).json({ success: false, error: 'query required' });

		const results = await codebaseIntelligence.search(query, topK || 8);
		res.json({ success: true, results, count: results.length });
	} catch (e) {
		res.status(500).json({ success: false, error: e.message });
	}
});

// 📊 حالة الفهرسة
router.get('/status', (req, res) => {
	res.json({ success: true, ...codebaseIntelligence.getStatus() });
});

// 📄 إعادة فهرسة ملف واحد
router.post('/index-file', async (req, res) => {
	try {
		const { filePath, workspacePath } = req.body;
		if (!filePath) return res.status(400).json({ success: false, error: 'filePath required' });

		await codebaseIntelligence.indexSingleFile(filePath, workspacePath);
		res.json({ success: true });
	} catch (e) {
		res.status(500).json({ success: false, error: e.message });
	}
});

export default router;
