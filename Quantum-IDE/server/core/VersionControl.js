// server/core/VersionControl.js
// ═══════════════════════════════════════════════════════════════════
// 📜 VERSION CONTROL - نظام التحكم في الإصدارات (Git-like)
// ═══════════════════════════════════════════════════════════════════
// يتتبع تاريخ التعديلات على الملفات
// يستخدم diffs بدلاً من النسخ الكاملة (توفير المساحة)
// يدعم rollback والمقارنة بين الإصدارات
// ═══════════════════════════════════════════════════════════════════

import crypto from 'crypto';
import { diffLines, applyPatch, createPatch } from 'diff';

const MAX_VERSIONS_PER_FILE = 50; // Keep last 50 versions

/**
 * File Version
 */
class FileVersion {
    constructor(filePath, content, agentId, message = '') {
        this.id = this._generateVersionId();
        this.filePath = filePath;
        this.agentId = agentId;
        this.message = message;
        this.timestamp = Date.now();
        this.contentHash = this._hashContent(content);
        this.size = Buffer.byteLength(content, 'utf-8');
    }

    _generateVersionId() {
        return crypto.randomBytes(16).toString('hex');
    }

    _hashContent(content) {
        return crypto.createHash('sha256').update(content).digest('hex');
    }
}

/**
 * Version Control System
 * Tracks file changes using diffs (like Git)
 */
export class VersionControl {
    constructor() {
        // Map: filePath -> Array<{version: FileVersion, diff: string, fullContent?: string}>
        this.versions = new Map();

        // Map: filePath -> currentContent (for quick access)
        this.currentContent = new Map();
    }

    /**
     * Initialize version tracking for a file
     * @param {string} filePath - Path to the file
     * @param {string} content - Initial content
     * @param {string} agentId - ID of the agent
     * @returns {FileVersion} Initial version
     */
    initFile(filePath, content, agentId = 'system') {
        const version = new FileVersion(filePath, content, agentId, 'Initial version');

        this.versions.set(filePath, [{
            version,
            diff: null, // First version has no diff
            fullContent: content // Store full content for first version
        }]);

        this.currentContent.set(filePath, content);

        console.log(`[VersionControl] 📝 Initialized ${filePath} (v${version.id.substring(0, 8)})`);

        return version;
    }

    /**
     * Save a new version of a file
     * @param {string} filePath - Path to the file
     * @param {string} newContent - New content
     * @param {string} agentId - ID of the agent making the change
     * @param {string} message - Commit message
     * @returns {FileVersion} New version
     */
    saveVersion(filePath, newContent, agentId, message = 'Update file') {
        const oldContent = this.currentContent.get(filePath);

        if (!oldContent) {
            // File not tracked yet, initialize it
            return this.initFile(filePath, newContent, agentId);
        }

        // Check if content actually changed
        const newHash = crypto.createHash('sha256').update(newContent).digest('hex');
        const versions = this.versions.get(filePath);
        const lastVersion = versions[versions.length - 1];

        if (lastVersion.version.contentHash === newHash) {
            console.log(`[VersionControl] ⏭️ No changes detected for ${filePath}`);
            return lastVersion.version;
        }

        // Create new version
        const version = new FileVersion(filePath, newContent, agentId, message);

        // Generate diff from old to new
        const diff = createPatch(filePath, oldContent, newContent, '', '');

        // Add to version history
        versions.push({
            version,
            diff,
            fullContent: null // Don't store full content, use diff
        });

        // Limit version history
        if (versions.length > MAX_VERSIONS_PER_FILE) {
            const removed = versions.shift();
            console.log(`[VersionControl] 🗑️ Removed old version ${removed.version.id.substring(0, 8)}`);
        }

        // Update current content
        this.currentContent.set(filePath, newContent);

        console.log(`[VersionControl] ✅ Saved ${filePath} v${version.id.substring(0, 8)} by ${agentId}`);

        return version;
    }

    /**
     * Get version history for a file
     * @param {string} filePath - Path to the file
     * @returns {Array<FileVersion>} Version history
     */
    getHistory(filePath) {
        const versions = this.versions.get(filePath);
        if (!versions) {
            return [];
        }

        return versions.map(v => v.version);
    }

    /**
     * Get content at a specific version
     * @param {string} filePath - Path to the file
     * @param {string} versionId - Version ID
     * @returns {string|null} Content at that version
     */
    getContentAtVersion(filePath, versionId) {
        const versions = this.versions.get(filePath);
        if (!versions) {
            return null;
        }

        // Find the target version index
        const targetIndex = versions.findIndex(v => v.version.id === versionId);
        if (targetIndex === -1) {
            return null;
        }

        // Start from the first version (which has full content)
        let content = versions[0].fullContent;

        // Apply diffs sequentially up to target version
        for (let i = 1; i <= targetIndex; i++) {
            const { diff } = versions[i];
            if (diff) {
                content = applyPatch(content, diff);
            }
        }

        return content;
    }

    /**
     * Rollback to a previous version
     * @param {string} filePath - Path to the file
     * @param {string} versionId - Version ID to rollback to
     * @param {string} agentId - ID of the agent performing rollback
     * @returns {FileVersion|null} New version after rollback
     */
    rollback(filePath, versionId, agentId) {
        const content = this.getContentAtVersion(filePath, versionId);
        if (!content) {
            console.error(`[VersionControl] ❌ Version ${versionId} not found for ${filePath}`);
            return null;
        }

        const version = this.saveVersion(
            filePath,
            content,
            agentId,
            `Rollback to version ${versionId.substring(0, 8)}`
        );

        console.log(`[VersionControl] ⏪ Rolled back ${filePath} to ${versionId.substring(0, 8)}`);

        return version;
    }

    /**
     * Compare two versions
     * @param {string} filePath - Path to the file
     * @param {string} versionIdA - First version ID
     * @param {string} versionIdB - Second version ID
     * @returns {Object|null} Diff information
     */
    diff(filePath, versionIdA, versionIdB) {
        const contentA = this.getContentAtVersion(filePath, versionIdA);
        const contentB = this.getContentAtVersion(filePath, versionIdB);

        if (!contentA || !contentB) {
            return null;
        }

        const diff = diffLines(contentA, contentB);

        let additions = 0;
        let deletions = 0;

        diff.forEach(part => {
            if (part.added) additions += part.count || 0;
            if (part.removed) deletions += part.count || 0;
        });

        return {
            versionA: versionIdA,
            versionB: versionIdB,
            diff,
            additions,
            deletions,
            patch: createPatch(filePath, contentA, contentB, '', '')
        };
    }

    /**
     * Get current content of a file
     * @param {string} filePath - Path to the file
     * @returns {string|null} Current content
     */
    getCurrentContent(filePath) {
        return this.currentContent.get(filePath) || null;
    }

    /**
     * Get latest version info
     * @param {string} filePath - Path to the file
     * @returns {FileVersion|null} Latest version
     */
    getLatestVersion(filePath) {
        const versions = this.versions.get(filePath);
        if (!versions || versions.length === 0) {
            return null;
        }

        return versions[versions.length - 1].version;
    }

    /**
     * Check if a file is tracked
     * @param {string} filePath - Path to the file
     * @returns {boolean} True if file is tracked
     */
    isTracked(filePath) {
        return this.versions.has(filePath);
    }

    /**
     * Delete version history for a file
     * @param {string} filePath - Path to the file
     * @returns {boolean} True if deleted
     */
    deleteHistory(filePath) {
        const deleted = this.versions.delete(filePath) && this.currentContent.delete(filePath);

        if (deleted) {
            console.log(`[VersionControl] 🗑️ Deleted history for ${filePath}`);
        }

        return deleted;
    }

    /**
     * Get statistics about version control
     * @returns {Object} Statistics
     */
    getStats() {
        let totalVersions = 0;
        let totalSize = 0;

        for (const versions of this.versions.values()) {
            totalVersions += versions.length;
            versions.forEach(v => {
                totalSize += v.version.size;
            });
        }

        return {
            trackedFiles: this.versions.size,
            totalVersions,
            totalSize,
            averageVersionsPerFile: this.versions.size > 0
                ? (totalVersions / this.versions.size).toFixed(2)
                : 0
        };
    }

    /**
     * Get blame information (who changed what)
     * @param {string} filePath - Path to the file
     * @returns {Array<Object>} Blame information per line
     */
    async getBlame(filePath) {
        const currentContent = this.getCurrentContent(filePath);
        if (!currentContent) {
            return [];
        }

        const lines = currentContent.split('\n');
        const versions = this.versions.get(filePath);
        if (!versions) {
            return [];
        }

        // Simple blame: assign each line to the last agent who modified it
        // (Full Git-like blame would require tracking line-by-line history)
        const blame = lines.map((line, index) => ({
            lineNumber: index + 1,
            content: line,
            agentId: versions[versions.length - 1].version.agentId,
            timestamp: versions[versions.length - 1].version.timestamp
        }));

        return blame;
    }

    /**
     * Export version history to JSON
     * @param {string} filePath - Path to the file
     * @returns {Object|null} Exported history
     */
    exportHistory(filePath) {
        const versions = this.versions.get(filePath);
        if (!versions) {
            return null;
        }

        return {
            filePath,
            versions: versions.map(v => ({
                id: v.version.id,
                agentId: v.version.agentId,
                message: v.version.message,
                timestamp: v.version.timestamp,
                contentHash: v.version.contentHash,
                size: v.version.size
            })),
            currentContent: this.currentContent.get(filePath)
        };
    }
}

// Export singleton instance
export default new VersionControl();
