import express from 'express';
import fs from 'fs';
import path from 'path';

const router = express.Router();

// The already_errors.log file path (root of workspace)
const ERROR_LOG_FILE = path.join(process.cwd(), 'already_errors.log');

router.post('/error', (req, res) => {
    try {
        const { message, stack, context, timestamp } = req.body;
        const timeStr = new Date(timestamp || Date.now()).toISOString();
        
        const logEntry = `\n[${timeStr}] 🚨 ERROR\n${'-'.repeat(50)}\n` +
            `Message: ${message}\n` +
            `Context: ${context || 'N/A'}\n` +
            `${stack ? `Stack:\n${stack}\n` : ''}` +
            `${'='.repeat(50)}\n`;

        fs.appendFileSync(ERROR_LOG_FILE, logEntry, 'utf8');

        res.status(200).json({ success: true, message: 'Error logged successfully.' });
    } catch (error) {
        console.error('Failed to log error to already_errors.log:', error);
        res.status(500).json({ success: false, error: 'Internal logging failure.' });
    }
});

export default router;
