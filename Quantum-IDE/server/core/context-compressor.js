// core/context-compressor.js
// ═══════════════════════════════════════════════════════════════════
// 🗜️ CONTEXT COMPRESSOR — Layer 0 of Quantum Agent OS
// Inspired by Google TurboQuant (2026)
// Compresses conversation + context to fit limited model windows
// Target: 6x compression with zero information loss
// ═══════════════════════════════════════════════════════════════════

import { log } from '../utils/logging.js';

// ═══════════════════════════════════════════════════════════════════
// 📊 Configuration
// ═══════════════════════════════════════════════════════════════════
const CONFIG = {
    // How many recent messages to keep in FULL detail (NEVER compressed)
    SLIDING_WINDOW_SIZE: 10,
    // Don't even try to compress unless conversation is this long
    MIN_MESSAGES_TO_COMPRESS: 15,
    // Max characters for code blocks — ONLY in old summarized messages
    CODE_BLOCK_MAX_CHARS: 600,
    // Budget is HIGH — we only cut when truly out of space
    TOTAL_BUDGET_CHARS: 120000, // ~30K tokens — generous
};

// ═══════════════════════════════════════════════════════════════════
// 🗜️ Level 1: Sliding Window Summarizer
// Keeps recent N messages in full, compresses older ones into summary
// ═══════════════════════════════════════════════════════════════════

/**
 * Split messages into [compressed_summary, ...recent_messages]
 * @param {Array} messages - Full conversation messages [{role, content}]
 * @returns {Array} Compressed messages array
 */
export function applySlidingWindow(messages) {
    if (!messages || messages.length <= CONFIG.MIN_MESSAGES_TO_COMPRESS) {
        // Don't compress short/medium conversations AT ALL — preserve full quality
        return messages;
    }

    // Separate system prompt from conversation
    const systemMsg = messages[0]?.role === 'system' ? messages[0] : null;
    const conversation = systemMsg ? messages.slice(1) : [...messages];

    if (conversation.length <= CONFIG.SLIDING_WINDOW_SIZE) {
        return messages;
    }

    // Split: old messages to compress, recent to keep
    const oldMessages = conversation.slice(0, -CONFIG.SLIDING_WINDOW_SIZE);
    const recentMessages = conversation.slice(-CONFIG.SLIDING_WINDOW_SIZE);

    // Build compressed summary of old messages
    const summary = compressOldMessages(oldMessages);

    // Reassemble
    const result = [];
    if (systemMsg) result.push(systemMsg);

    // Insert summary as a system-level context message
    if (summary) {
        result.push({
            role: 'system',
            content: `<conversation_history_summary>
${summary}
</conversation_history_summary>`
        });
    }

    result.push(...recentMessages);

    const savedTokens = estimateTokens(oldMessages.map(m => m.content).join('')) - estimateTokens(summary);
    log(`[Compressor] 🗜️ Sliding Window: ${oldMessages.length} old messages → summary (saved ~${savedTokens} tokens)`);

    return result;
}

/**
 * Compress old messages into a structured summary
 */
function compressOldMessages(messages) {
    if (messages.length === 0) return '';

    const events = [];
    let toolsUsed = new Set();
    let filesModified = new Set();
    let errorsEncountered = [];
    let decisionsMade = [];

    for (const msg of messages) {
        const content = msg.content || '';
        const role = msg.role;

        if (role === 'user') {
            // Extract user intent (first line or first sentence)
            const intent = content.split('\n')[0].substring(0, 120);
            events.push(`USER: ${intent}`);
        } else if (role === 'assistant') {
            // Extract key actions from assistant responses
            // Detect tool calls
            const toolMatches = content.match(/<tool_call[^>]*name="([^"]+)"/g);
            if (toolMatches) {
                toolMatches.forEach(m => {
                    const name = m.match(/name="([^"]+)"/)?.[1];
                    if (name) toolsUsed.add(name);
                });
            }

            // Detect file operations
            const fileMatches = content.match(/<file path="([^"]+)">/g);
            if (fileMatches) {
                fileMatches.forEach(m => {
                    const path = m.match(/path="([^"]+)"/)?.[1];
                    if (path) filesModified.add(path.split('/').pop());
                });
            }

            // Detect errors mentioned
            const errorMatches = content.match(/❌|error|خطأ|فشل|failed/gi);
            if (errorMatches && errorMatches.length > 0) {
                const errorLine = content.split('\n').find(l => /❌|error|خطأ/i.test(l));
                if (errorLine) errorsEncountered.push(errorLine.substring(0, 80));
            }

            // Detect decisions
            const decisionMatches = content.match(/✅|تم |done|success|نجح/gi);
            if (decisionMatches) {
                const line = content.split('\n').find(l => /✅|تم |done/i.test(l));
                if (line) decisionsMade.push(line.substring(0, 80));
            }

            // Short summary of response
            const firstLine = content.split('\n')[0].substring(0, 100);
            events.push(`AGENT: ${firstLine}`);
        } else if (role === 'tool') {
            // Just note the tool was called
            events.push(`TOOL_RESULT: (output truncated)`);
        }
    }

    // Build compressed summary
    const parts = [];
    parts.push(`Conversation summary (${messages.length} messages):`);

    if (events.length > 0) {
        // Keep only essential events, limit to 15
        const keyEvents = events.slice(0, 15);
        parts.push(`Key events:\n${keyEvents.map(e => `  - ${e}`).join('\n')}`);
        if (events.length > 15) parts.push(`  ... +${events.length - 15} more interactions`);
    }

    if (toolsUsed.size > 0) {
        parts.push(`Tools used: ${[...toolsUsed].join(', ')}`);
    }

    if (filesModified.size > 0) {
        parts.push(`Files modified: ${[...filesModified].join(', ')}`);
    }

    if (errorsEncountered.length > 0) {
        parts.push(`Errors encountered: ${errorsEncountered.slice(0, 3).join(' | ')}`);
    }

    return parts.join('\n');
}

// ═══════════════════════════════════════════════════════════════════
// 🗜️ Level 2: Semantic Deduplication
// Removes redundant information from messages
// ═══════════════════════════════════════════════════════════════════

/**
 * Remove duplicate/redundant content in messages
 * @param {Array} messages - Messages array
 * @returns {Array} Deduplicated messages
 */
export function applySemanticDedup(messages) {
    return messages.map((msg, idx) => {
        if (!msg.content || msg.role === 'system') return msg;

        // ⚠️ NEVER touch the last 10 messages — preserve full quality
        if (idx >= messages.length - 10) return msg;

        let content = msg.content;

        // 1. Only deduplicate repeated search result blocks (safe — truly redundant)
        content = deduplicateToolOutputs(content);

        // 2. Only remove excessive empty lines (safe — no content loss)
        content = content.replace(/\n{4,}/g, '\n\n').trim();

        // NOTE: We do NOT collapse code blocks — that would lose quality
        return { ...msg, content };
    });
}

/**
 * If tool output appears multiple times, keep only the last one
 */
function deduplicateToolOutputs(content) {
    // Find repeated search results blocks
    const blocks = content.split(/═══.*═══/);
    if (blocks.length <= 2) return content;

    // Keep only the last result block
    const uniqueBlocks = [];
    const seenHeaders = new Set();

    for (const block of blocks) {
        const header = block.split('\n')[0]?.trim();
        if (header && seenHeaders.has(header)) continue;
        if (header) seenHeaders.add(header);
        uniqueBlocks.push(block);
    }

    return uniqueBlocks.join('\n');
}

/**
 * Collapse long code blocks to just signature + line count
 */
function collapseCodeBlocks(content) {
    return content.replace(/```(\w*)\n([\s\S]*?)```/g, (match, lang, code) => {
        if (code.length <= CONFIG.CODE_BLOCK_MAX_CHARS) return match;
        
        // Keep first 5 lines + last 2 lines
        const lines = code.split('\n');
        if (lines.length <= 10) return match;

        const head = lines.slice(0, 5).join('\n');
        const tail = lines.slice(-2).join('\n');
        return '```' + lang + '\n' + head + `\n... (${lines.length - 7} lines omitted)\n` + tail + '\n```';
    });
}

// ═══════════════════════════════════════════════════════════════════
// 🗜️ Level 3: TOON Encoding (Token-Oriented Object Notation)
// Converts verbose context blocks into compact notation
// ═══════════════════════════════════════════════════════════════════

/**
 * Convert ambient context to compact TOON format
 * @param {Object} ambientContext - Raw context from VS Code extension
 * @returns {string} Compact TOON string
 */
export function encodeAmbientContextTOON(ambientContext) {
    if (!ambientContext) return '';

    const parts = [];
    if (ambientContext.cursorPosition) parts.push(`C:${ambientContext.cursorPosition}`);
    if (ambientContext.language) parts.push(`L:${ambientContext.language}`);
    if (ambientContext.selectedText) parts.push(`S:"${ambientContext.selectedText.substring(0, 200)}"`);
    if (ambientContext.lineText) parts.push(`LN:"${ambientContext.lineText.trim().substring(0, 100)}"`);

    if (parts.length === 0) return '';

    return `<live_editor>{${parts.join(' ')}}</live_editor>`;
}

/**
 * Convert diagnostics array to compact TOON
 * @param {Array} diagnostics - [{file, line, message, severity}]
 * @returns {string}
 */
export function encodeDiagnosticsTOON(diagnostics) {
    if (!diagnostics || diagnostics.length === 0) return '';

    const compact = diagnostics.slice(0, 5).map(d =>
        `{F:"${d.file}" L:${d.line} S:${d.severity} M:"${d.message?.substring(0, 60)}"}`
    ).join(' ');

    return `<diagnostics>${compact}</diagnostics>`;
}

// ═══════════════════════════════════════════════════════════════════
// 🗜️ Level 4: Budget Enforcer
// Ensures total message size stays within budget
// ═══════════════════════════════════════════════════════════════════

/**
 * Enforce total character budget on messages
 * @param {Array} messages - Messages array
 * @param {number} budget - Max characters (default from CONFIG)
 * @returns {Array} Budget-enforced messages
 */
export function enforceBudget(messages, budget = CONFIG.TOTAL_BUDGET_CHARS) {
    let totalChars = messages.reduce((sum, m) => sum + (m.content?.length || 0), 0);

    if (totalChars <= budget) return messages;

    log(`[Compressor] ⚠️ Over budget: ${totalChars} chars > ${budget}. Trimming...`);

    // Strategy: truncate the longest non-system, non-recent messages first
    const result = [...messages];

    // Find the longest message that's not system and not the last 3
    for (let pass = 0; pass < 5 && totalChars > budget; pass++) {
        let maxIdx = -1;
        let maxLen = 0;

        for (let i = 1; i < result.length - 3; i++) {
            const len = result[i].content?.length || 0;
            if (len > maxLen && result[i].role !== 'system') {
                maxLen = len;
                maxIdx = i;
            }
        }

        if (maxIdx === -1) break;

        // Keep 70% of original (gentle trim, not aggressive)
        const original = result[maxIdx].content;
        const truncated = original.substring(0, Math.floor(original.length * 0.7)) + '\n...(trimmed for context limit)';
        const saved = original.length - truncated.length;
        result[maxIdx] = { ...result[maxIdx], content: truncated };
        totalChars -= saved;

        log(`[Compressor] 🗜️ Truncated message ${maxIdx} (saved ${saved} chars)`);
    }

    return result;
}

// ═══════════════════════════════════════════════════════════════════
// 🎯 MAIN: Full Compression Pipeline
// ═══════════════════════════════════════════════════════════════════

/**
 * Apply full compression pipeline to messages before sending to LLM
 * @param {Array} messages - Raw messages [{role, content}]
 * @param {Object} opts - Options
 * @param {Object} opts.ambientContext - Live IDE context
 * @param {Array} opts.diagnostics - Current file diagnostics
 * @param {number} opts.budgetChars - Override character budget
 * @returns {Array} Compressed messages ready for LLM
 */
export function compressForLLM(messages, opts = {}) {
    if (!messages || messages.length === 0) return messages;

    // Filter out empty messages to prevent LLM validation/signature errors (especially in Gemini)
    messages = messages.filter(m => 
        (m.content && m.content.trim() !== '') || 
        (m.tool_calls && m.tool_calls.length > 0) || 
        m.role === 'system'
    );

    const startChars = messages.reduce((s, m) => s + (m.content?.length || 0), 0);

    // Step 1: Sliding Window (biggest savings)
    let compressed = applySlidingWindow(messages);

    // Step 2: Semantic Dedup
    compressed = applySemanticDedup(compressed);

    // Step 3: Inject TOON-encoded ambient context into the last user message
    if (opts.ambientContext) {
        const toonContext = encodeAmbientContextTOON(opts.ambientContext);
        if (toonContext) {
            // Find last user message and append
            for (let i = compressed.length - 1; i >= 0; i--) {
                if (compressed[i].role === 'user') {
                    compressed[i] = {
                        ...compressed[i],
                        content: compressed[i].content + '\n' + toonContext
                    };
                    break;
                }
            }
        }
    }

    // Step 3b: Inject diagnostics if present
    if (opts.diagnostics && opts.diagnostics.length > 0) {
        const toonDiag = encodeDiagnosticsTOON(opts.diagnostics);
        if (toonDiag) {
            for (let i = compressed.length - 1; i >= 0; i--) {
                if (compressed[i].role === 'user') {
                    compressed[i] = {
                        ...compressed[i],
                        content: compressed[i].content + '\n' + toonDiag
                    };
                    break;
                }
            }
        }
    }

    // Step 4: Budget enforcement
    compressed = enforceBudget(compressed, opts.budgetChars || CONFIG.TOTAL_BUDGET_CHARS);

    const endChars = compressed.reduce((s, m) => s + (m.content?.length || 0), 0);
    const ratio = startChars > 0 ? (startChars / endChars).toFixed(1) : '1.0';

    log(`[Compressor] ✅ Pipeline complete: ${startChars} → ${endChars} chars (${ratio}x compression, ${compressed.length} messages)`);

    return compressed;
}

// ═══════════════════════════════════════════════════════════════════
// 📏 Utilities
// ═══════════════════════════════════════════════════════════════════

/**
 * Rough token estimation (1 token ≈ 4 chars for English, 2 chars for Arabic)
 */
function estimateTokens(text) {
    if (!text) return 0;
    // Rough: count chars / 3.5 (mix of EN and AR)
    return Math.ceil(text.length / 3.5);
}

export default {
    compressForLLM,
    applySlidingWindow,
    applySemanticDedup,
    encodeAmbientContextTOON,
    encodeDiagnosticsTOON,
    enforceBudget,
    CONFIG
};
