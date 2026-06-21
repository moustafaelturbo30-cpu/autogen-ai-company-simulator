// server/routes/copilot.routes.js
// ═══════════════════════════════════════════════════════════════════
// 👻 Copilot API Routes - Inline Completion & AI Assistance
// ═══════════════════════════════════════════════════════════════════

import express from 'express';
import { copilotService } from '../services/copilotService.js';

const router = express.Router();

/**
 * POST /api/copilot/complete
 * Ghost Writing: Get inline code completion
 */
router.post('/complete', async (req, res) => {
    const { codeContext, language, cursorLine, prefix, suffix, linePrefix, filePath, line, column } = req.body;

    // Support both old (codeContext) and new (prefix/suffix) format
    const context = codeContext || prefix || '';
    if (!context || context.trim().length < 3) {
        return res.json({ success: true, completion: '' });
    }

    try {
        const result = await copilotService.completeCode(context, language, cursorLine || line, {
            prefix, suffix, linePrefix, filePath
        });
        res.json(result);
    } catch (error) {
        res.json({ success: false, completion: '', error: error.message });
    }
});

/**
 * POST /api/copilot/chat
 * General Chat Request (delegates to main Copilot logic)
 */
router.post('/chat', async (req, res) => {
    const { message, context, language, sessionId } = req.body;
    try {
        const result = await copilotService.processRequest(message, context, language, sessionId);
        res.json(result);
    } catch (error) {
        res.json({ success: false, error: error.message });
    }
});

export default router;
