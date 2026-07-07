// server/utils/logging.js
// ═══════════════════════════════════════════════════════════════════
// 📝 CENTRALIZED LOGGING SYSTEM — Controls ALL console output
// ═══════════════════════════════════════════════════════════════════
//
// 🔇 LOG LEVELS:
//   0 = SILENT  — Nothing except crashes
//   1 = ERROR   — Only errors
//   2 = WARN    — Errors + warnings
//   3 = INFO    — Clean startup summary (DEFAULT)
//   4 = DEBUG   — Detailed operational logs
//   5 = VERBOSE — Everything (like the old behavior)
//
// Control via:
//   LOG_LEVEL=3 node server/server.js       ← env var
//   node server/server.js --verbose         ← shortcut for level 5
//   node server/server.js --quiet           ← shortcut for level 1
//   node server/server.js --silent          ← shortcut for level 0
// ═══════════════════════════════════════════════════════════════════

import fs from 'fs';
import path from 'path';

// ── Determine log level ──
const args = process.argv.join(' ');
let LOG_LEVEL = 3; // Default: INFO (clean startup)

if (process.env.LOG_LEVEL !== undefined) {
    LOG_LEVEL = parseInt(process.env.LOG_LEVEL, 10) || 3;
} else if (args.includes('--verbose') || args.includes('-v')) {
    LOG_LEVEL = 5;
} else if (args.includes('--quiet') || args.includes('-q')) {
    LOG_LEVEL = 1;
} else if (args.includes('--silent')) {
    LOG_LEVEL = 0;
}

// Clamp
LOG_LEVEL = Math.max(0, Math.min(5, LOG_LEVEL));

// ── Error log file ──
const ERROR_LOG_FILE = path.join(process.cwd(), 'errors.log');

const MAX_LOG_SIZE  = 5 * 1024 * 1024; // 5 MB
const MAX_LOG_BACKUPS = 3;

/** Rotate logs when file exceeds MAX_LOG_SIZE */
function rotateLogs(filePath) {
    try {
        const stat = fs.statSync(filePath);
        if (stat.size < MAX_LOG_SIZE) return;
        // Shift old backups: .3 deleted, .2→.3, .1→.2, current→.1
        for (let i = MAX_LOG_BACKUPS; i >= 1; i--) {
            const older = `${filePath}.${i}`;
            const newer = i === 1 ? filePath : `${filePath}.${i - 1}`;
            if (fs.existsSync(newer)) {
                if (i === MAX_LOG_BACKUPS) fs.unlinkSync(older).catch?.(() => {});
                else fs.renameSync(newer, older);
            }
        }
    } catch { /* swallow — rotation is best-effort */ }
}

const safeErrorLog = (err, context) => {
    try {
        rotateLogs(ERROR_LOG_FILE);
        const timeStr = new Date().toISOString();
        const msg = (err && err.stack) ? err.stack : String(err);
        const logEntry = `\n[${timeStr}] 🚨 ${context}\n${'-'.repeat(50)}\n${msg}\n${'='.repeat(50)}\n`;
        fs.appendFileSync(ERROR_LOG_FILE, logEntry, 'utf8');
    } catch (e) { /* swallow */ }
};


// ── Process-level error catchers ──
process.on('uncaughtException', (err) => {
    safeErrorLog(err, 'uncaughtException');
    if (LOG_LEVEL >= 1) {
        originalConsoleError('🚨 Uncaught exception (logged to errors.log):', err.message);
    }
});

process.on('unhandledRejection', (reason) => {
    safeErrorLog(reason, 'unhandledRejection');
});

// ═══════════════════════════════════════════════════════════════════
// 🔇 GLOBAL CONSOLE INTERCEPT
// This is the key: instead of changing 500+ console.log calls
// across 50+ files, we intercept console.log itself and filter
// based on log level.
// ═══════════════════════════════════════════════════════════════════

const originalConsoleLog = console.log;
const originalConsoleWarn = console.warn;
const originalConsoleError = console.error;
const originalConsoleInfo = console.info;
const originalConsoleDebug = console.debug;

// ── Patterns to ALWAYS suppress (noisy, useless) ──
const SUPPRESS_PATTERNS = [
    /^\[ToolManager\] 🛠️ Registered:/,           // 22 lines of tool registration
    /^\[ToolManager\] 🎯/,                         // summary line (we show our own)
    /^\[AgentRegistry\]/,                           // agent registry init
    /^🌐 WebSearch Engine loaded/,                  // websearch init
    /^\[MCP\]/,                                     // MCP client init details
    /^\[PluginService\]/,                           // plugin init details
    /^\[HyperVFS\]/,                                // VFS init details
    /^\[CodebaseIndexer\]/,                         // indexer verbosity
    /^\[KnowledgeIndex\]/,                          // knowledge init
    /^\[BrowserAgent\]/,                            // browser agent init
    /^\[CopilotService\]/,                          // copilot init
    /^\[SmartCache\]/,                              // cache operations
    /^\[SmartIntegration\]/,                        // integration details
    /^\[ValidationPipeline\]/,                      // validation details
    /^\[LockManager\]/,                             // lock operations
    /^\[AuditLog\]/,                                // audit details
    /^\[FileIndexer\]/,                             // file indexer details
    /^\[HealthMonitor\]/,                           // health check spam
    /^\[IntentRouter\]/,                            // intent routing details  
    /^\[TaskRouter\]/,                              // task routing details
    /^\[ReasoningEngine\]/,                         // reasoning details
    /^\[KnowledgeGraph\]/,                          // graph details
    /^\[AgentMemory\]/,                             // memory operations
    /^\[History\]/,                                 // history system
    /^\[GitIntelligence\]/,                         // git intelligence
    /^\[Embeddings\]/,                              // embedding operations
    /^\[KeyAudit\]/,                                // API key audit details
    /^\[SmartKeyManager\]/,                         // key rotation details
    /^\[ModelRotator\]/,                            // model rotation
    /^\[ModelManager\]/,                            // model config
    /^\[Terminal\]/,                                // terminal operations
    /^\[Inline Edit\]/,                             // inline edit details
    /^\[Audio Processor\]/,                         // audio processing
    /^\[Codebase\]/,                                // codebase operations
    /^\[Codebase API\]/,                            // codebase API calls
    /^\[Resume Stream\]/,                           // stream resume
    /^\[SERVER\]/,                                  // server-level operations
    /^\[Raw SSE Line\]/,                            // raw SSE debug
    /^✅ Saved:/,                                   // file save confirmations
    /^\[Server\] ✅/,                               // route registration
    /^─{10,}/,                                      // divider lines
    /^═{10,}/,                                      // double divider lines
    /^\[WebSearch\]/,                               // web search operations
    /^\[Quantum IDE\]/,                             // IDE event layer
    /^🔗 \[Quantum IDE\]/,                          // IDE connections
    /^\[VectorStore\]/,                             // vector store embedding progress
    /^\[NeuralEngine\]/,                            // neural engine loading
    /^\[CodebaseIntelligence\]/,                    // codebase intel loader
    /^\[TF-IDF\]/,                                  // TFIDF index build
];


// ── Patterns that should ALWAYS print (important operational info) ──
const ALWAYS_SHOW_PATTERNS = [
    /^🚀/,                                          // Startup banners
    /^✅.*listening|running|ready|started/i,        // Server ready messages
    /^═══.*SERVER/,                                 // Server section headers
    /Server.*port/i,                                // Port info
    /^💀|^🔥|^❌.*FATAL|CRITICAL/i,                // Fatal errors
];

/**
 * Check if a message should be suppressed at current log level.
 */
function shouldSuppress(args) {
    if (LOG_LEVEL >= 5) return false;  // VERBOSE = show everything
    
    const firstArg = args[0];
    if (typeof firstArg !== 'string') {
        return LOG_LEVEL <= 3; // Suppress object dumps at INFO level and below
    }

    // Always show important patterns regardless of level
    if (ALWAYS_SHOW_PATTERNS.some(p => p.test(firstArg))) return false;

    // At INFO level (3) and below, suppress all generic logs
    if (LOG_LEVEL <= 3) {
        return true;
    }

    // At DEBUG level (4), suppress only the explicitly configured noisy patterns
    if (LOG_LEVEL === 4) {
        if (SUPPRESS_PATTERNS.some(p => p.test(firstArg))) return true;
    }

    return false;
}

// ── Override console.log ──
console.log = (...args) => {
    if (shouldSuppress(args)) return;
    originalConsoleLog(...args);
};

// ── Override console.info ──
console.info = (...args) => {
    if (shouldSuppress(args)) return;
    originalConsoleInfo(...args);
};

// ── Override console.debug ──
console.debug = (...args) => {
    if (LOG_LEVEL < 4) return;
    originalConsoleDebug(...args);
};

// ── Override console.warn ──
console.warn = (...args) => {
    if (LOG_LEVEL < 2) return;
    originalConsoleWarn(...args);
};

// ── Override console.error ──
console.error = (...args) => {
    const errorStr = args.map(a => typeof a === 'object' ? (a.stack || JSON.stringify(a)) : String(a)).join(' ');
    safeErrorLog(errorStr, 'console.error');
    if (LOG_LEVEL >= 1) {
        originalConsoleError(...args);
    }
};

// ═══════════════════════════════════════════════════════════════════
// 📤 EXPORTED HELPERS (for modules that want explicit control)
// ═══════════════════════════════════════════════════════════════════

/** Always prints — use for critical startup messages and user-facing output */
const logImportant = (...args) => {
    originalConsoleLog(...args);
};

/** Prints only at DEBUG level (4) or higher */
const log = (...args) => {
    if (LOG_LEVEL >= 4) {
        originalConsoleLog(...args);
    }
};

/** Prints only at VERBOSE level (5) */
const logVerbose = (...args) => {
    if (LOG_LEVEL >= 5) {
        originalConsoleLog(...args);
    }
};

/** Prints at INFO level (3) or higher */
const logInfo = (...args) => {
    if (LOG_LEVEL >= 3) {
        originalConsoleLog(...args);
    }
};

/** Prints at WARN level (2) or higher */
const logWarn = (...args) => {
    if (LOG_LEVEL >= 2) {
        originalConsoleWarn(...args);
    }
};

/** Prints at ERROR level (1) or higher */
const logError = (...args) => {
    if (LOG_LEVEL >= 1) {
        originalConsoleError(...args);
    }
};

// Backward compatibility — old code imports DEBUG_MODE
const DEBUG_MODE = LOG_LEVEL >= 4;

export { 
    log, 
    logImportant, 
    logVerbose, 
    logInfo, 
    logWarn, 
    logError,
    LOG_LEVEL,
    DEBUG_MODE,
    originalConsoleLog,
};
