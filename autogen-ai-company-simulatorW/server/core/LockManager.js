// server/core/LockManager.js
// ═══════════════════════════════════════════════════════════════════
// 🔒 LOCK MANAGER - نظام قفل الملفات المتقدم
// ═══════════════════════════════════════════════════════════════════
// يمنع التعديلات المتزامنة ويحل مشكلة race conditions
// يدعم read locks (متعددة) و write locks (حصرية)
// ═══════════════════════════════════════════════════════════════════

import EventEmitter from 'events';

const LOCK_TIMEOUT = 30000; // 30 seconds default timeout

/**
 * Lock Types
 */
export const LockType = {
    READ: 'read',
    WRITE: 'write'
};

/**
 * Lock Status
 */
export const LockStatus = {
    ACQUIRED: 'acquired',
    WAITING: 'waiting',
    RELEASED: 'released',
    TIMEOUT: 'timeout'
};

/**
 * Lock Information
 */
class LockInfo {
    constructor(filePath, agentId, lockType) {
        this.filePath = filePath;
        this.agentId = agentId;
        this.lockType = lockType;
        this.acquiredAt = Date.now();
        this.expiresAt = Date.now() + LOCK_TIMEOUT;
        this.status = LockStatus.ACQUIRED;
    }

    isExpired() {
        return Date.now() > this.expiresAt;
    }

    extend(duration = LOCK_TIMEOUT) {
        this.expiresAt = Date.now() + duration;
    }
}

/**
 * Lock Manager Class
 * Handles file locking with support for multiple readers and exclusive writers
 */
export class LockManager extends EventEmitter {
    constructor() {
        super();

        // Map: filePath -> Array<LockInfo>
        this.locks = new Map();

        // Map: filePath -> Array<{agentId, lockType, resolve, reject}>
        this.waitingQueue = new Map();

        // Auto-cleanup expired locks every 5 seconds
        this.cleanupInterval = setInterval(() => this.cleanupExpiredLocks(), 5000);
    }

    /**
     * Acquire a lock on a file
     * @param {string} filePath - Path to the file
     * @param {string} agentId - ID of the agent requesting the lock
     * @param {string} lockType - Type of lock (read or write)
     * @param {number} timeout - Lock timeout in milliseconds
     * @returns {Promise<LockInfo>} Lock information
     */
    async acquireLock(filePath, agentId, lockType = LockType.READ, timeout = LOCK_TIMEOUT) {
        // Validate lock type
        if (!Object.values(LockType).includes(lockType)) {
            throw new Error(`Invalid lock type: ${lockType}`);
        }

        // Check if lock can be acquired immediately
        if (this.canAcquireLock(filePath, lockType)) {
            return this._grantLock(filePath, agentId, lockType, timeout);
        }

        // Add to waiting queue
        return new Promise((resolve, reject) => {
            if (!this.waitingQueue.has(filePath)) {
                this.waitingQueue.set(filePath, []);
            }

            const timeoutId = setTimeout(() => {
                this._removeFromQueue(filePath, agentId);
                reject(new Error(`Lock acquisition timeout for ${filePath} by ${agentId}`));
            }, timeout);

            this.waitingQueue.get(filePath).push({
                agentId,
                lockType,
                resolve: (lock) => {
                    clearTimeout(timeoutId);
                    resolve(lock);
                },
                reject: (error) => {
                    clearTimeout(timeoutId);
                    reject(error);
                }
            });

            console.log(`[LockManager] 🕐 ${agentId} waiting for ${lockType} lock on ${filePath}`);
        });
    }

    /**
     * Release a lock
     * @param {string} filePath - Path to the file
     * @param {string} agentId - ID of the agent releasing the lock
     * @returns {boolean} True if lock was released
     */
    releaseLock(filePath, agentId) {
        const locks = this.locks.get(filePath);
        if (!locks) {
            return false;
        }

        const initialLength = locks.length;
        const remainingLocks = locks.filter(lock => lock.agentId !== agentId);

        if (remainingLocks.length === initialLength) {
            // Lock not found
            return false;
        }

        if (remainingLocks.length === 0) {
            this.locks.delete(filePath);
        } else {
            this.locks.set(filePath, remainingLocks);
        }

        console.log(`[LockManager] 🔓 ${agentId} released lock on ${filePath}`);

        // Process waiting queue
        this._processWaitingQueue(filePath);

        this.emit('lockReleased', { filePath, agentId });

        return true;
    }

    /**
     * Release all locks held by an agent
     * @param {string} agentId - ID of the agent
     * @returns {number} Number of locks released
     */
    releaseAllLocks(agentId) {
        let count = 0;

        for (const [filePath, locks] of this.locks.entries()) {
            const agentLocks = locks.filter(lock => lock.agentId === agentId);
            count += agentLocks.length;

            if (agentLocks.length > 0) {
                this.releaseLock(filePath, agentId);
            }
        }

        if (count > 0) {
            console.log(`[LockManager] 🔓 Released ${count} locks for ${agentId}`);
        }

        return count;
    }

    /**
     * Check if a file is locked
     * @param {string} filePath - Path to the file
     * @returns {boolean} True if file is locked
     */
    isLocked(filePath) {
        const locks = this.locks.get(filePath);
        return locks && locks.length > 0;
    }

    /**
     * Get current locks on a file
     * @param {string} filePath - Path to the file
     * @returns {Array<LockInfo>} Array of lock information
     */
    getLocks(filePath) {
        return this.locks.get(filePath) || [];
    }

    /**
     * Check if an agent has a lock on a file
     * @param {string} filePath - Path to the file
     * @param {string} agentId - ID of the agent
     * @returns {LockInfo|null} Lock information or null
     */
    hasLock(filePath, agentId) {
        const locks = this.locks.get(filePath);
        if (!locks) return null;

        return locks.find(lock => lock.agentId === agentId) || null;
    }

    /**
     * Check if a lock can be acquired
     * @param {string} filePath - Path to the file
     * @param {string} lockType - Type of lock to acquire
     * @returns {boolean} True if lock can be acquired
     */
    canAcquireLock(filePath, lockType) {
        const existingLocks = this.locks.get(filePath);

        if (!existingLocks || existingLocks.length === 0) {
            return true; // No locks, can acquire
        }

        if (lockType === LockType.WRITE) {
            return false; // Write lock requires exclusive access
        }

        // Read lock can be acquired if all existing locks are read locks
        return existingLocks.every(lock => lock.lockType === LockType.READ);
    }

    /**
     * Grant a lock (internal method)
     * @private
     */
    _grantLock(filePath, agentId, lockType, timeout) {
        const lock = new LockInfo(filePath, agentId, lockType);
        lock.expiresAt = Date.now() + timeout;

        if (!this.locks.has(filePath)) {
            this.locks.set(filePath, []);
        }

        this.locks.get(filePath).push(lock);

        console.log(`[LockManager] 🔒 ${agentId} acquired ${lockType} lock on ${filePath}`);

        this.emit('lockAcquired', { filePath, agentId, lockType });

        return lock;
    }

    /**
     * Process waiting queue for a file
     * @private
     */
    _processWaitingQueue(filePath) {
        const queue = this.waitingQueue.get(filePath);
        if (!queue || queue.length === 0) {
            return;
        }

        // Try to grant locks to waiting requests
        const remaining = [];

        for (const request of queue) {
            if (this.canAcquireLock(filePath, request.lockType)) {
                const lock = this._grantLock(filePath, request.agentId, request.lockType, LOCK_TIMEOUT);
                request.resolve(lock);
            } else {
                remaining.push(request);
            }
        }

        if (remaining.length === 0) {
            this.waitingQueue.delete(filePath);
        } else {
            this.waitingQueue.set(filePath, remaining);
        }
    }

    /**
     * Remove a request from waiting queue
     * @private
     */
    _removeFromQueue(filePath, agentId) {
        const queue = this.waitingQueue.get(filePath);
        if (!queue) return;

        const filtered = queue.filter(req => req.agentId !== agentId);

        if (filtered.length === 0) {
            this.waitingQueue.delete(filePath);
        } else {
            this.waitingQueue.set(filePath, filtered);
        }
    }

    /**
     * Cleanup expired locks
     * @private
     */
    cleanupExpiredLocks() {
        let cleanedCount = 0;

        for (const [filePath, locks] of this.locks.entries()) {
            const validLocks = locks.filter(lock => {
                if (lock.isExpired()) {
                    console.log(`[LockManager] ⏰ Lock expired: ${lock.agentId} on ${filePath}`);
                    this.emit('lockExpired', { filePath, agentId: lock.agentId });
                    cleanedCount++;
                    return false;
                }
                return true;
            });

            if (validLocks.length === 0) {
                this.locks.delete(filePath);
                this._processWaitingQueue(filePath);
            } else if (validLocks.length !== locks.length) {
                this.locks.set(filePath, validLocks);
                this._processWaitingQueue(filePath);
            }
        }

        if (cleanedCount > 0) {
            console.log(`[LockManager] 🧹 Cleaned ${cleanedCount} expired locks`);
        }
    }

    /**
     * Get statistics about current locks
     * @returns {Object} Lock statistics
     */
    getStats() {
        let totalLocks = 0;
        let readLocks = 0;
        let writeLocks = 0;
        let waitingRequests = 0;

        for (const locks of this.locks.values()) {
            totalLocks += locks.length;
            readLocks += locks.filter(l => l.lockType === LockType.READ).length;
            writeLocks += locks.filter(l => l.lockType === LockType.WRITE).length;
        }

        for (const queue of this.waitingQueue.values()) {
            waitingRequests += queue.length;
        }

        return {
            totalLocks,
            readLocks,
            writeLocks,
            lockedFiles: this.locks.size,
            waitingRequests
        };
    }

    /**
     * Destroy the lock manager and cleanup
     */
    destroy() {
        if (this.cleanupInterval) {
            clearInterval(this.cleanupInterval);
            this.cleanupInterval = null;
        }

        this.locks.clear();
        this.waitingQueue.clear();
        this.removeAllListeners();
    }
}

// Export singleton instance
export default new LockManager();
