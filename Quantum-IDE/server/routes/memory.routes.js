// ═══════════════════════════════════════════════════════════════════
// 🧠 PHASE 29: Agent Memory API Routes
// ═══════════════════════════════════════════════════════════════════
import { Router } from 'express';
import { agentMemory } from '../core/agent-memory.js';

const router = Router();

router.get('/stats', (req, res) => {
	res.json({ success: true, stats: agentMemory.getStats() });
});

router.post('/recall', (req, res) => {
	const { agentId, query, topK } = req.body;
	if (!agentId || !query) return res.status(400).json({ success: false, error: 'agentId and query required' });
	const memories = agentMemory.recall(agentId, query, topK || 5);
	res.json({ success: true, memories, count: memories.length });
});

export default router;
