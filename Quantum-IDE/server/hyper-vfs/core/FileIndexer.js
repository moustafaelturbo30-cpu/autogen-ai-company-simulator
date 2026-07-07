// server/hyper-vfs/core/FileIndexer.js
// ═══════════════════════════════════════════════════════════════════
// 🗂️ FILE INDEXER - In-Memory File Tree
// ═══════════════════════════════════════════════════════════════════
// Maintains a fast in-memory index of the file system

import fs from 'fs-extra';
import path from 'path';
import { EventEmitter } from 'events';

/**
 * File Indexer - Builds and maintains in-memory file tree
 */
export class FileIndexer extends EventEmitter {
    constructor(rootPath) {
        super();
        this.rootPath = rootPath;
        this.tree = null;
        this.fileMap = new Map(); // filepath -> node (for fast lookup)
        this.lastIndexed = null;
    }

    /**
     * Build complete file tree
     */
    async buildTree() {
        console.log(`[FileIndexer] 🔍 Building tree for ${this.rootPath}`);

        if (!await fs.pathExists(this.rootPath)) {
            await fs.ensureDir(this.rootPath);
        }

        this.tree = await this.scanDirectory(this.rootPath, '');
        this.lastIndexed = Date.now();

        this.emit('indexed', { nodeCount: this.fileMap.size });
        console.log(`[FileIndexer] ✅ Indexed ${this.fileMap.size} nodes`);

        return this.tree;
    }

    /**
     * Recursively scan directory
     */
    async scanDirectory(dirPath, relativePath) {
        const entries = await fs.readdir(dirPath, { withFileTypes: true });
        const children = [];

        for (const entry of entries) {
            // Skip hidden files and node_modules
            if (entry.name.startsWith('.') || entry.name === 'node_modules') {
                continue;
            }

            const fullPath = path.join(dirPath, entry.name);
            const relPath = path.join(relativePath, entry.name).replace(/\\/g, '/');

            if (entry.isDirectory()) {
                const dirNode = {
                    name: entry.name,
                    path: relPath,
                    type: 'directory',
                    children: await this.scanDirectory(fullPath, relPath)
                };

                this.fileMap.set(relPath, dirNode);
                children.push(dirNode);
            } else {
                const stats = await fs.stat(fullPath);
                const ext = path.extname(entry.name);

                const fileNode = {
                    name: entry.name,
                    path: relPath,
                    type: 'file',
                    extension: ext.slice(1),
                    size: stats.size,
                    modified: stats.mtime.toISOString()
                };

                this.fileMap.set(relPath, fileNode);
                children.push(fileNode);
            }
        }

        return children;
    }

    /**
     * Get node by path
     */
    getNode(filepath) {
        return this.fileMap.get(filepath);
    }

    /**
     * Search files by name or content
     */
    search(query, options = {}) {
        const { type = 'name', caseSensitive = false, limit = 100 } = options;
        const results = [];
        const searchQuery = caseSensitive ? query : query.toLowerCase();

        for (const [filepath, node] of this.fileMap.entries()) {
            if (results.length >= limit) break;

            if (type === 'name') {
                const name = caseSensitive ? node.name : node.name.toLowerCase();
                if (name.includes(searchQuery)) {
                    results.push(node);
                }
            }
        }

        return results;
    }

    /**
     * Update node in tree (after file operation)
     */
    async updateNode(filepath) {
        const fullPath = path.join(this.rootPath, filepath);

        if (!await fs.pathExists(fullPath)) {
            // File deleted
            this.fileMap.delete(filepath);
            this.emit('nodeDeleted', { filepath });
            return null;
        }

        const stats = await fs.stat(fullPath);
        const ext = path.extname(filepath);

        const node = {
            name: path.basename(filepath),
            path: filepath,
            type: stats.isDirectory() ? 'directory' : 'file',
            extension: ext.slice(1),
            size: stats.size,
            modified: stats.mtime.toISOString()
        };

        this.fileMap.set(filepath, node);
        this.emit('nodeUpdated', { filepath, node });

        return node;
    }

    /**
     * Get tree statistics
     */
    getStats() {
        let fileCount = 0;
        let dirCount = 0;
        let totalSize = 0;

        for (const node of this.fileMap.values()) {
            if (node.type === 'file') {
                fileCount++;
                totalSize += node.size || 0;
            } else {
                dirCount++;
            }
        }

        return {
            files: fileCount,
            directories: dirCount,
            totalSize,
            lastIndexed: this.lastIndexed
        };
    }

    /**
     * Refresh tree (re-index)
     */
    async refresh() {
        this.fileMap.clear();
        return await this.buildTree();
    }
}

export default FileIndexer;
