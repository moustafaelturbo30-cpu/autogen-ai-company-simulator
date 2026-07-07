// ═══════════════════════════════════════════════════════════════════
// 🔌 PHASE C2: MCP Client API (External MCP Servers)
// ═══════════════════════════════════════════════════════════════════
import { Router } from 'express';
import { mcpClient } from '../mcp/mcp-client.js';

const router = Router();

router.get('/info', (req, res) => {
	res.json({ success: true, ...mcpClient.getInfo() });
});

router.post('/connect', async (req, res) => {
	try {
		const { name, config } = req.body;
		if (!name || !config) return res.status(400).json({ success: false, error: 'name and config required' });
		await mcpClient.connect(name, config);
		res.json({ success: true, ...mcpClient.getInfo() });
	} catch (e) {
		res.status(500).json({ success: false, error: e.message });
	}
});

router.post('/call', async (req, res) => {
	try {
		const { server, tool, args } = req.body;
		if (!server || !tool) return res.status(400).json({ success: false, error: 'server and tool required' });
		const result = await mcpClient.callTool(server, tool, args || {});
		res.json({ success: !result.isError, result });
	} catch (e) {
		res.status(500).json({ success: false, error: e.message });
	}
});

export default router;
