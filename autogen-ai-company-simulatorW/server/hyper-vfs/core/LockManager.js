// server/hyper-vfs/core/LockManager.js
// ═══════════════════════════════════════════════════════════════════
// 🔒 LOCK MANAGER - Mutex-based File Locking System
// ═══════════════════════════════════════════════════════════════════
// Prevents race conditions when multiple agents try to modify the same file

import { EventEmitter } from 'events';

/**
 * Simple Mutex implementation
 */
class Mutex {
    constructor() {
        this.locked = false;
        this.queue = [];
    }

    async acquire() {
        return new Promise((resolve) => {
            if (!this.locked) {
                this.locked = true;
                resolve();
            } else {
                this.queue.push(resolve);
            }
        });
    }

    release() {
        if (this.queue.length > 0) {
            const resolve = this.queue.shift();
            resolve();
        } else {
            this.locked = false;
        }
    }

    async runExclusive(callback) {
        await this.acquire();
        try {
            return await callback();
        } finally {
            this.release();
        }
    }
}

/**
 * Lock Manager - Manages file-level locks
 */
export class LockManager extends EventEmitter {
    constructor() {
        super();
        this.locks = new Map(); // filepath -> Mutex
        this.lockHolders = new Map(); // filepath -> { agentId, acquiredAt }
    }

    /**
     * Get or create a mutex for a file path
     */
    getMutex(filepath) {
        if (!this.locks.has(filepath)) {
            this.locks.set(filepath, new Mutex());
        }
        return this.locks.get(filepath);
    }

    /**
     * Acquire a lock for a file
     */
    async acquireLock(filepath, agentId) {
        const mutex = this.getMutex(filepath);

        console.log(`[LockManager] 🔒 ${agentId} requesting lock on ${filepath}`);

        await mutex.acquire();

        this.lockHolders.set(filepath, {
            agentId,
            acquiredAt: Date.now()
        });

        this.emit('lockAcquired', { filepath, agentId });
        console.log(`[LockManager] ✅ ${agentId} acquired lock on ${filepath}`);
    }

    /**
     * Release a lock for a file
     */
    releaseLock(filepath, agentId) {
        const holder = this.lockHolders.get(filepath);

        if (!holder) {
            console.warn(`[LockManager] ⚠️ No lock holder for ${filepath}`);
            return;
        }

        if (holder.agentId !== agentId) {
            console.error(`[LockManager] ❌ ${agentId} tried to release lock held by ${holder.agentId}`);
            return;
        }

        const mutex = this.getMutex(filepath);
        mutex.release();

        this.lockHolders.delete(filepath);
        this.emit('lockReleased', { filepath, agentId });

        console.log(`[LockManager] 🔓 ${agentId} released lock on ${filepath}`);
    }

    /**
     * Execute a callback with exclusive lock
     */
    async withLock(filepath, agentId, callback) {
        await this.acquireLock(filepath, agentId);
        try {
            return await callback();
        } finally {
            this.releaseLock(filepath, agentId);
        }
    }

    /**
     * Check if a file is locked
     */
    isLocked(filepath) {
        return this.lockHolders.has(filepath);
    }

    /**
     * Get lock holder info
     */
    getLockHolder(filepath) {
        return this.lockHolders.get(filepath);
    }

    /**
     * Get all active locks
     */
    getActiveLocks() {
        return Array.from(this.lockHolders.entries()).map(([filepath, holder]) => ({
            filepath,
            ...holder
        }));
    }
}

export default new LockManager();
