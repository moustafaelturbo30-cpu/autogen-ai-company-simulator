// ═══════════════════════════════════════════════════════════════════
// 🔀 PHASE G: Git Intelligence API
// ═══════════════════════════════════════════════════════════════════
import { Router } from 'express';
import { gitIntelligence } from '../codebase-indexer/git-intelligence.js';

const router = Router();

router.get('/info', async (req, res) => {
	try {
		const branchInfo = await gitIntelligence.getBranchInfo();
		res.json({ success: true, branch: branchInfo });
	} catch (e) {
		res.json({ success: false, error: e.message });
	}
});

router.get('/hot-files', async (req, res) => {
	const days = parseInt(req.query.days) || 14;
	const hotFiles = await gitIntelligence.getHotFiles(days);
	res.json({ success: true, hotFiles });
});

router.get('/recent-commits', async (req, res) => {
	const count = parseInt(req.query.count) || 20;
	const commits = await gitIntelligence.getRecentCommits(count);
	res.json({ success: true, commits });
});

router.get('/file-history', async (req, res) => {
	const { file } = req.query;
	if (!file) return res.status(400).json({ success: false, error: 'file query param required' });
	const history = await gitIntelligence.getFileHistory(file);
	res.json({ success: true, history });
});

export default router;
