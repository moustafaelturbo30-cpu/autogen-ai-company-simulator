/**
 * Quantum Core Global Error Handler & Process Shield
 * Designed to eliminate "System Stall/Halt" bugs caused by unhandled promise rejections
 * inside VFS (Virtual File System) operations, network requests, and agent runtimes.
 */

import fs from 'fs';
import path from 'path';

const ERROR_LOG_PATH = path.resolve(process.cwd(), 'errors.log');

/**
 * Standardized system log helper
 */
function logToSystem(level, message, error) {
    const timestamp = new Date().toISOString();
    const errorMessage = error ? `\nStack: ${error.stack || error}` : '';
    const logLine = `[${timestamp}] [${level}] ${message}${errorMessage}\n`;
    
    console.error(`[Quantum Shield] ${level}: ${message}`, error || '');
    
    try {
        fs.appendFileSync(ERROR_LOG_PATH, logLine, 'utf8');
    } catch (e) {
        console.error('Failed to write to errors.log:', e.message);
    }
}

/**
 * Global Process-Level Shields
 */
export function injectGlobalProcessShields() {
    console.log('[Quantum Shield] Injecting global process shields and anti-stall listeners...');

    // Catch unhandled promise rejections (The major cause of the freeze/halt bug)
    process.on('unhandledRejection', (reason, promise) => {
        const errorDetails = reason instanceof Error ? reason : new Error(String(reason));
        
        // Check if this error originated from VFS or file-system interactions
        const isVfsRelated = errorDetails.stack && (
            errorDetails.stack.includes('vfs') || 
            errorDetails.stack.includes('fs') || 
            errorDetails.stack.includes('HyperVFS')
        );

        const category = isVfsRelated ? 'VFS-REJECTION' : 'UNHANDLED-REJECTION';
        logToSystem('ERROR', `Unhandled Promise Rejection caught in process scope. Category: ${category}.`, errorDetails);

        // Recover and prevent process crash
        if (isVfsRelated) {
            logToSystem('WARN', 'VFS operation rejected. Attempting automatic release of virtual file system locks to prevent stall...');
            releaseVfsLocks();
        }
    });

    // Catch uncaught exceptions
    process.on('uncaughtException', (error) => {
        logToSystem('FATAL', 'Uncaught Exception detected in execution loop.', error);
        
        // Safe check: If the error is recoverable (e.g. ECONNRESET, EPIPE, or VFS-locked), keep server alive
        const isRecoverable = error.code && ['ECONNRESET', 'EPIPE', 'ENOENT', 'EADDRINUSE'].includes(error.code);
        const isVfsError = error.stack && (error.stack.includes('vfs') || error.stack.includes('HyperVFS'));

        if (isRecoverable || isVfsError) {
            logToSystem('WARN', `Recoverable uncaught exception code: ${error.code || 'VFS_ERR'}. Preventing process termination.`);
            releaseVfsLocks();
            return;
        }

        // For non-recoverable core exceptions, perform graceful shutdown rather than instant freeze
        logToSystem('FATAL', 'Non-recoverable uncaught exception. Executing graceful shutdown procedures...');
        gracefulShutdown(1);
    });

    // Handle system termination signals safely
    process.on('SIGTERM', () => {
        logToSystem('INFO', 'SIGTERM received. Cleaning active sessions and shutting down...');
        gracefulShutdown(0);
    });

    process.on('SIGINT', () => {
        logToSystem('INFO', 'SIGINT (Ctrl+C) received. Cleaning active sessions...');
        gracefulShutdown(0);
    });
}

/**
 * Safe VFS Wrapper
 * Wraps asynchronous VFS operations in a promise shell that guarantees rejection containment.
 */
export async function safeVfsCall(vfsOperationPromise, fallbackValue = null) {
    try {
        return await vfsOperationPromise;
    } catch (error) {
        logToSystem('ERROR', `VFS async operation failed inside shielded wrapper. Self-healing active lock.`, error);
        releaseVfsLocks();
        return fallbackValue;
    }
}

/**
 * Release VFS Locks & Reset Stalled States
 * Ensures file system drifts or heavy context locks are released, keeping the server responsive.
 */
export function releaseVfsLocks() {
    try {
        // Attempt to clean memory locks or active file handles if they are exposed globally
        if (global.vfsLocks && typeof global.vfsLocks.clear === 'function') {
            global.vfsLocks.clear();
            logToSystem('INFO', 'Global VFS locks cleared successfully.');
        }

        // Reset active orchestrator or stream locks if applicable
        if (global.activeStreams && typeof global.activeStreams.clear === 'function') {
            global.activeStreams.clear();
            logToSystem('INFO', 'Active streaming sessions cleared.');
        }
    } catch (e) {
        logToSystem('ERROR', 'Error during VFS locks self-healing cleanup:', e);
    }
}

/**
 * Graceful shutdown procedure
 */
function gracefulShutdown(code) {
    try {
        releaseVfsLocks();
        // Additional cleanup (e.g., closing open DB connections, saving indices, terminating worker threads)
    } catch (e) {
        console.error('Error during graceful shutdown:', e);
    } finally {
        setTimeout(() => {
            process.exit(code);
        }, 1000);
    }
}
