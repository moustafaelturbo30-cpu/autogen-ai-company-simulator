// server/hyper-vfs/HyperVFS.js
// ═══════════════════════════════════════════════════════════════════
// 🚀 HYPER VFS - Main Virtual File System Orchestrator
// ═══════════════════════════════════════════════════════════════════
// The brain of the file system - coordinates all operations

import path from 'path';
import fs from 'fs-extra';
import { EventEmitter } from 'events';
import lockManager from './core/LockManager.js';
import AtomicIO from './core/AtomicIO.js';
import auditLog from './core/AuditLog.js';
import { FileIndexer } from './core/FileIndexer.js';

/**
 * HyperVFS - The Ultimate File System
 */
export class HyperVFS extends EventEmitter {
    constructor(basePath = './server/outputs') {
        super();
        this.basePath = path.resolve(basePath);
        this.indexers = new Map(); // sessionId -> FileIndexer
        this.initialized = false;
    }

    /**
     * Initialize the VFS
     */
    async initialize() {
        if (this.initialized) return;

        await fs.ensureDir(this.basePath);
        console.log(`[HyperVFS] 🚀 Initialized at ${this.basePath}`);

        this.initialized = true;
        this.emit('initialized');
    }

    /**
     * Get or create indexer for a session
     */
    async getIndexer(sessionId) {
        if (!this.indexers.has(sessionId)) {
            const sessionPath = path.join(this.basePath, sessionId);
            const indexer = new FileIndexer(sessionPath);
            await indexer.buildTree();
            this.indexers.set(sessionId, indexer);
        }
        return this.indexers.get(sessionId);
    }

    /**
     * Get full file path
     */
    getFullPath(sessionId, filepath) {
        return path.join(this.basePath, sessionId, filepath);
    }

    /**
     * Read file
     */
    async readFile(sessionId, filepath, agentId = 'system') {
        const fullPath = this.getFullPath(sessionId, filepath);

        try {
            const result = await AtomicIO.readSafe(fullPath);

            await auditLog.log({
                action: 'READ',
                sessionId,
                filepath,
                agentId,
                size: result.size
            });

            return {
                success: true,
                ...result
            };
        } catch (error) {
            console.error(`[HyperVFS] ❌ Read error: ${error.message}`);
            return {
                success: false,
                error: error.message
            };
        }
    }

    /**
     * Write file (with locking)
     */
    async writeFile(sessionId, filepath, content, agentId = 'system') {
        const fullPath = this.getFullPath(sessionId, filepath);

        return await lockManager.withLock(filepath, agentId, async () => {
            try {
                const result = await AtomicIO.writeAtomic(fullPath, content);

                await auditLog.log({
                    action: 'WRITE',
                    sessionId,
                    filepath,
                    agentId,
                    size: result.size,
                    checksum: result.checksum
                });

                // Update index
                const indexer = await this.getIndexer(sessionId);
                await indexer.updateNode(filepath);

                this.emit('fileWritten', { sessionId, filepath, agentId });

                return {
                    success: true,
                    ...result
                };
            } catch (error) {
                console.error(`[HyperVFS] ❌ Write error: ${error.message}`);
                return {
                    success: false,
                    error: error.message
                };
            }
        });
    }

    /**
     * Delete file
     */
    async deleteFile(sessionId, filepath, agentId = 'system') {
        const fullPath = this.getFullPath(sessionId, filepath);

        return await lockManager.withLock(filepath, agentId, async () => {
            try {
                const result = await AtomicIO.deleteSafe(fullPath);

                await auditLog.log({
                    action: 'DELETE',
                    sessionId,
                    filepath,
                    agentId
                });

                // Update index
                const indexer = await this.getIndexer(sessionId);
                await indexer.updateNode(filepath);

                this.emit('fileDeleted', { sessionId, filepath, agentId });

                return result;
            } catch (error) {
                console.error(`[HyperVFS] ❌ Delete error: ${error.message}`);
                return {
                    success: false,
                    error: error.message
                };
            }
        });
    }

    /**
     * Move/Rename file
     */
    async moveFile(sessionId, sourcePath, destPath, agentId = 'system') {
        const fullSource = this.getFullPath(sessionId, sourcePath);
        const fullDest = this.getFullPath(sessionId, destPath);

        // Lock both paths
        await lockManager.acquireLock(sourcePath, agentId);
        await lockManager.acquireLock(destPath, agentId);

        try {
            const result = await AtomicIO.moveAtomic(fullSource, fullDest);

            await auditLog.log({
                action: 'MOVE',
                sessionId,
                filepath: sourcePath,
                destPath,
                agentId
            });

            // Update index
            const indexer = await this.getIndexer(sessionId);
            await indexer.updateNode(sourcePath);
            await indexer.updateNode(destPath);

            this.emit('fileMoved', { sessionId, sourcePath, destPath, agentId });

            return result;
        } catch (error) {
            console.error(`[HyperVFS] ❌ Move error: ${error.message}`);
            return {
                success: false,
                error: error.message
            };
        } finally {
            lockManager.releaseLock(sourcePath, agentId);
            lockManager.releaseLock(destPath, agentId);
        }
    }

    /**
     * Create directory
     */
    async createDirectory(sessionId, dirpath, agentId = 'system') {
        const fullPath = this.getFullPath(sessionId, dirpath);

        try {
            await AtomicIO.ensureDir(fullPath);

            await auditLog.log({
                action: 'CREATE_DIR',
                sessionId,
                filepath: dirpath,
                agentId
            });

            // Update index
            const indexer = await this.getIndexer(sessionId);
            await indexer.refresh();

            return { success: true, path: dirpath };
        } catch (error) {
            console.error(`[HyperVFS] ❌ Create dir error: ${error.message}`);
            return {
                success: false,
                error: error.message
            };
        }
    }

    /**
     * Get file tree
     */
    async getFileTree(sessionId) {
        try {
            const indexer = await this.getIndexer(sessionId);
            const tree = indexer.tree || [];
            const stats = indexer.getStats();

            return {
                success: true,
                files: tree,
                stats
            };
        } catch (error) {
            console.error(`[HyperVFS] ❌ Get tree error: ${error.message}`);
            return {
                success: false,
                error: error.message,
                files: []
            };
        }
    }

    /**
     * Search files
     */
    async searchFiles(sessionId, query, options = {}) {
        try {
            const indexer = await this.getIndexer(sessionId);
            const results = indexer.search(query, options);

            return {
                success: true,
                results,
                count: results.length
            };
        } catch (error) {
            console.error(`[HyperVFS] ❌ Search error: ${error.message}`);
            return {
                success: false,
                error: error.message,
                results: []
            };
        }
    }

    /**
     * Get file history
     */
    getFileHistory(filepath, limit = 20) {
        return auditLog.getFileHistory(filepath, limit);
    }

    /**
     * Get agent activity
     */
    getAgentActivity(agentId, limit = 20) {
        return auditLog.getAgentHistory(agentId, limit);
    }

    /**
     * Get active locks
     */
    getActiveLocks() {
        return lockManager.getActiveLocks();
    }
}

// Singleton instance
export default new HyperVFS();
