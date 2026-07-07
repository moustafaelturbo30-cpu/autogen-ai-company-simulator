// server/hyper-vfs/core/AtomicIO.js
// ═══════════════════════════════════════════════════════════════════
// ⚛️ ATOMIC I/O - Safe File Operations
// ═══════════════════════════════════════════════════════════════════
// Implements atomic write operations to prevent file corruption

import fs from 'fs-extra';
import path from 'path';
import crypto from 'crypto';

/**
 * Atomic I/O Handler
 */
export class AtomicIO {
    /**
     * Write file atomically
     * 1. Write to temp file
     * 2. Verify integrity
     * 3. Rename to target (atomic operation)
     */
    static async writeAtomic(filepath, content, options = {}) {
        const { encoding = 'utf8', backup = true } = options;

        // Ensure directory exists
        await fs.ensureDir(path.dirname(filepath));

        // Create backup if file exists
        if (backup && await fs.pathExists(filepath)) {
            const backupPath = `${filepath}.backup`;
            await fs.copy(filepath, backupPath);
        }

        // Generate temp file path
        const tempPath = `${filepath}.tmp.${Date.now()}`;

        try {
            // Write to temp file
            await fs.writeFile(tempPath, content, encoding);

            // Verify write
            const written = await fs.readFile(tempPath, encoding);
            if (written !== content) {
                throw new Error('Write verification failed');
            }

            // Atomic rename
            await fs.rename(tempPath, filepath);

            return {
                success: true,
                size: Buffer.byteLength(content, encoding),
                checksum: this.generateChecksum(content)
            };
        } catch (error) {
            // Cleanup temp file on error
            if (await fs.pathExists(tempPath)) {
                await fs.remove(tempPath);
            }
            throw error;
        }
    }

    /**
     * Read file with error handling
     */
    static async readSafe(filepath, options = {}) {
        const { encoding = 'utf8', maxSize = 50 * 1024 * 1024 } = options; // 50MB default limit

        if (!await fs.pathExists(filepath)) {
            throw new Error(`File not found: ${filepath}`);
        }

        const stats = await fs.stat(filepath);

        if (stats.size > maxSize) {
            throw new Error(`File too large: ${stats.size} bytes (max: ${maxSize})`);
        }

        const content = await fs.readFile(filepath, encoding);

        return {
            content,
            size: stats.size,
            modified: stats.mtime,
            checksum: this.generateChecksum(content)
        };
    }

    /**
     * Delete file safely
     */
    static async deleteSafe(filepath, options = {}) {
        const { backup = true } = options;

        if (!await fs.pathExists(filepath)) {
            return { success: true, message: 'File already deleted' };
        }

        // Create backup before deletion
        if (backup) {
            const backupPath = `${filepath}.deleted.${Date.now()}`;
            await fs.move(filepath, backupPath);
            return { success: true, backup: backupPath };
        }

        await fs.remove(filepath);
        return { success: true };
    }

    /**
     * Move/Rename file atomically
     */
    static async moveAtomic(sourcePath, destPath, options = {}) {
        const { overwrite = false } = options;

        if (!await fs.pathExists(sourcePath)) {
            throw new Error(`Source file not found: ${sourcePath}`);
        }

        if (!overwrite && await fs.pathExists(destPath)) {
            throw new Error(`Destination already exists: ${destPath}`);
        }

        await fs.ensureDir(path.dirname(destPath));
        await fs.move(sourcePath, destPath, { overwrite });

        return { success: true, newPath: destPath };
    }

    /**
     * Generate checksum for content verification
     */
    static generateChecksum(content) {
        return crypto.createHash('sha256').update(content).digest('hex');
    }

    /**
     * Create directory recursively
     */
    static async ensureDir(dirPath) {
        await fs.ensureDir(dirPath);
        return { success: true, path: dirPath };
    }
}

export default AtomicIO;
