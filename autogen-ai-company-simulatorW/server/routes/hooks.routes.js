// ═══════════════════════════════════════════════════════════════════
// ⚡ PHASE 30: Hooks API Routes
// ═══════════════════════════════════════════════════════════════════
import { Router } from 'express';
import { hooks } from '../core/hooks.js';

const router = Router();

router.get('/info', (req, res) => {
	res.json({ success: true, ...hooks.getInfo() });
});

router.post('/trigger', async (req, res) => {
	const { event, context } = req.body;
	if (!event) return res.status(400).json({ success: false, error: 'event required' });
	const results = await hooks.trigger(event, context || {});
	res.json({ success: true, results });
});

export default router;
