// ═══════════════════════════════════════════════════════════════════
// 🔧 PHASE 28: MCP Server API Routes
// ═══════════════════════════════════════════════════════════════════
import { Router } from 'express';
import { mcpServer } from '../mcp/mcp-server.js';

const router = Router();

router.get('/info', (req, res) => {
	res.json({ success: true, ...mcpServer.getInfo() });
});

router.get('/tools', (req, res) => {
	res.json({ success: true, tools: mcpServer.listTools() });
});

router.post('/call', async (req, res) => {
	try {
		const { tool, args } = req.body;
		if (!tool) return res.status(400).json({ success: false, error: 'tool required' });
		const result = await mcpServer.callTool(tool, args || {});
		res.json({ success: !result.isError, result });
	} catch (e) {
		res.status(500).json({ success: false, error: e.message });
	}
});

router.post('/init', (req, res) => {
	const { workspacePath } = req.body;
	if (workspacePath) {
		mcpServer.initialize(workspacePath);
	}
	res.json({ success: true, ...mcpServer.getInfo() });
});

export default router;
