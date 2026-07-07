// server/hyper-vfs/core/AuditLog.js
// ═══════════════════════════════════════════════════════════════════
// 📝 AUDIT LOG - Operation Tracking & History
// ═══════════════════════════════════════════════════════════════════
// Tracks all file operations for debugging and rollback

import fs from 'fs-extra';
import path from 'path';

/**
 * Audit Log Manager
 */
export class AuditLog {
    constructor(logDir = './server/hyper-vfs/logs') {
        this.logDir = logDir;
        this.currentLog = [];
        this.maxMemoryEntries = 1000;
        this.init();
    }

    async init() {
        await fs.ensureDir(this.logDir);
    }

    /**
     * Log an operation
     */
    async log(operation) {
        const entry = {
            id: this.generateId(),
            timestamp: Date.now(),
            date: new Date().toISOString(),
            ...operation
        };

        // Add to memory
        this.currentLog.push(entry);

        // Trim if too large
        if (this.currentLog.length > this.maxMemoryEntries) {
            await this.flush();
        }

        console.log(`[AuditLog] 📝 ${operation.action} by ${operation.agentId} on ${operation.filepath}`);

        return entry;
    }

    /**
     * Flush memory log to disk
     */
    async flush() {
        if (this.currentLog.length === 0) return;

        const filename = `audit-${new Date().toISOString().split('T')[0]}.json`;
        const filepath = path.join(this.logDir, filename);

        let existingLog = [];
        if (await fs.pathExists(filepath)) {
            existingLog = await fs.readJSON(filepath);
        }

        existingLog.push(...this.currentLog);
        await fs.writeJSON(filepath, existingLog, { spaces: 2 });

        console.log(`[AuditLog] 💾 Flushed ${this.currentLog.length} entries to ${filename}`);
        this.currentLog = [];
    }

    /**
     * Get recent operations
     */
    getRecent(limit = 50) {
        return this.currentLog.slice(-limit);
    }

    /**
     * Get operations for a specific file
     */
    getFileHistory(filepath, limit = 20) {
        return this.currentLog
            .filter(entry => entry.filepath === filepath)
            .slice(-limit);
    }

    /**
     * Get operations by agent
     */
    getAgentHistory(agentId, limit = 20) {
        return this.currentLog
            .filter(entry => entry.agentId === agentId)
            .slice(-limit);
    }

    /**
     * Generate unique ID
     */
    generateId() {
        return `log_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }

    /**
     * Cleanup old logs
     */
    async cleanup(daysToKeep = 30) {
        const files = await fs.readdir(this.logDir);
        const cutoffDate = Date.now() - (daysToKeep * 24 * 60 * 60 * 1000);

        for (const file of files) {
            if (!file.startsWith('audit-')) continue;

            const filepath = path.join(this.logDir, file);
            const stats = await fs.stat(filepath);

            if (stats.mtime.getTime() < cutoffDate) {
                await fs.remove(filepath);
                console.log(`[AuditLog] 🗑️ Removed old log: ${file}`);
            }
        }
    }
}

export default new AuditLog();
