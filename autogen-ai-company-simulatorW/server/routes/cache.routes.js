// ═══════════════════════════════════════════════════════════════════
// ⚡ PHASE E1: Smart Cache API
// ═══════════════════════════════════════════════════════════════════
import { Router } from 'express';
import { smartCache } from '../core/smart-cache.js';

const router = Router();

router.get('/stats', (req, res) => {
	res.json({ success: true, stats: smartCache.getStats() });
});

router.post('/clear', (req, res) => {
	smartCache.responseCache.clear();
	smartCache.embeddingCache.clear();
	res.json({ success: true, message: 'Cache cleared' });
});

export default router;
