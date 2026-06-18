// core/history-compactor.js
// ═══════════════════════════════════════════════════════════════════
// 🗜️ HISTORY COMPACTOR — Phase 41: Intelligent History Compaction
// Inspired by Claude Code's Conversation Compaction strategy
// 3-Zone Compression: Anchor | Summarized | Recent
// ═══════════════════════════════════════════════════════════════════

import { log } from '../utils/logging.js';
import path from 'path';
import fs from 'fs/promises';
import { chatAgent } from './llm.js';

// ═══════════════════════════════════════════════════════════════════
// 📊 Configuration
// ═══════════════════════════════════════════════════════════════════

const CONFIG = {
    // 40K tokens threshold to trigger compaction
    TOKEN_THRESHOLD: 40000,
    // Zone A: last N messages to keep in FULL detail
    RECENT_KEEP_COUNT: 6,
    // Zone C: first N messages to keep as system context anchor
    ANCHOR_KEEP_COUNT: 2,
    // Cache TTL for summaries (24h)
    CACHE_TTL_MS: 24 * 60 * 60 * 1000,
    // Cache file path
    CACHE_PATH: path.join(process.cwd(), 'server', 'data', 'compaction-cache.json'),
    // Token estimation: ~3.5 chars per token (mix of EN/AR)
    CHARS_PER_TOKEN: 3.5,
};

// ═══════════════════════════════════════════════════════════════════
// 📏 Utilities
// ═══════════════════════════════════════════════════════════════════

/**
 * Rough token estimation
 */
function estimateTokens(text) {
    if (!text) return 0;
    // Arabic Unicode blocks: \u0600-\u06FF, \u0750-\u077F, \u08A0-\u08FF
    const arabicMatch = text.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/g);
    const arabicCount = arabicMatch ? arabicMatch.length : 0;
    const nonArabicCount = text.length - arabicCount;

    // Arabic tokenization is less efficient (approx 1.8 chars/token)
    // English tokenization is more efficient (approx 4.0 chars/token)
    const arabicTokens = arabicCount / 1.8;
    const nonArabicTokens = nonArabicCount / 4.0;

    return Math.ceil(arabicTokens + nonArabicTokens);
}

function estimateMessagesTokens(messages) {
    return messages.reduce((sum, m) => sum + estimateTokens(m.content) + 4, 0); // +4 for role/tokens overhead
}

/**
 * Build a stable fingerprint for a list of messages (used for cache lookup).
 * Uses first/last user message + message count + total length.
 */
function messagesFingerprint(messages) {
    const userMsgs = messages.filter(m => m.role === 'user');
    const first = userMsgs[0]?.content?.slice(0, 200) || '';
    const last = userMsgs[userMsgs.length - 1]?.content?.slice(0, 200) || '';
    return `${messages.length}:${first.length}:${last.length}:${first.slice(0, 50)}`;
}

// ═══════════════════════════════════════════════════════════════════
// 🗄️ Cache I/O — Avoid re-summarizing the same content
// ═══════════════════════════════════════════════════════════════════

async function loadCache() {
    try {
        const raw = await fs.readFile(CONFIG.CACHE_PATH, 'utf-8');
        return JSON.parse(raw);
    } catch {
        return {};
    }
}

async function saveCache(cache) {
    try {
        // Ensure parent dir exists
        await fs.mkdir(path.dirname(CONFIG.CACHE_PATH), { recursive: true });
        await fs.writeFile(CONFIG.CACHE_PATH, JSON.stringify(cache, null, 2), 'utf-8');
    } catch (e) {
        log(`[HistoryCompactor] ⚠️ Cache save failed: ${e.message}`);
    }
}

// ═══════════════════════════════════════════════════════════════════
// 🧠 Decision: should we compact?
// ═══════════════════════════════════════════════════════════════════

/**
 * Determine if the message history is large enough to warrant compaction.
 * @param {Array} messages - Full conversation history
 * @returns {boolean}
 */
export function shouldCompact(messages) {
    if (!Array.isArray(messages) || messages.length === 0) return false;
    // Don't bother with short conversations
    if (messages.length < (CONFIG.RECENT_KEEP_COUNT + CONFIG.ANCHOR_KEEP_COUNT + 4)) return false;
    const tokens = estimateMessagesTokens(messages);
    return tokens > CONFIG.TOKEN_THRESHOLD;
}

// ═══════════════════════════════════════════════════════════════════
// 🗜️ Zone Splitter
// ═══════════════════════════════════════════════════════════════════

/**
 * Split messages into 3 zones:
 * - Zone C (Anchor): first N messages — keep as system context anchor
 * - Zone B (Middle): old messages to summarize
 * - Zone A (Recent): last N messages — keep in full
 */
function splitIntoZones(messages) {
    const totalLen = messages.length;
    // Ensure we have at least 1 in each zone
    if (totalLen <= (CONFIG.ANCHOR_KEEP_COUNT + CONFIG.RECENT_KEEP_COUNT)) {
        return { anchor: messages, middle: [], recent: [] };
    }
    const anchorEnd = CONFIG.ANCHOR_KEEP_COUNT;
    const recentStart = totalLen - CONFIG.RECENT_KEEP_COUNT;
    return {
        anchor: messages.slice(0, anchorEnd),
        middle: messages.slice(anchorEnd, recentStart),
        recent: messages.slice(recentStart),
    };
}

// ═══════════════════════════════════════════════════════════════════
// 📝 Summarization — Use chatAgent with a designated summary agent key
// ═══════════════════════════════════════════════════════════════════

const SUMMARIZATION_AGENT = 'genius'; // Genius is a generalist — good for summarization
const SUMMARIZATION_PROMPT = (zoneContent) => `You are a conversation compaction assistant. Your job is to compress a portion of an old conversation into a SINGLE concise paragraph (max 200 words) that preserves:

1. **Key user intents** — what was the user trying to accomplish?
2. **Key decisions** — what did the agent decide or recommend?
3. **Tool/file references** — which files were created/modified/inspected?
4. **Open questions** — what remains unresolved?

Do NOT include greetings, filler, or meta-commentary. Output ONLY the summary paragraph — no headings, no quotes, no preamble.

=== OLD CONVERSATION TO COMPRESS ===
${zoneContent}
=== END ===

Summary:`;

/**
 * Summarize a chunk of messages into a single paragraph.
 * Falls back to a simple truncation if LLM call fails.
 */
async function summarizeZone(zoneMessages, agentKey) {
    if (!zoneMessages || zoneMessages.length === 0) return '';
    
    // Build a textual representation of the zone
    const zoneText = zoneMessages.map((m, i) => {
        const role = m.role?.toUpperCase() || 'UNKNOWN';
        const content = (m.content || '').slice(0, 1500); // cap each message
        return `[${i + 1}] ${role}: ${content}`;
    }).join('\n\n');

    try {
        // Use the same agent that will consume the summary, OR a default summarizer
        // We use chatAgent with a single message to drive the LLM
        const summaryMessages = [{ role: 'user', content: SUMMARIZATION_PROMPT(zoneText) }];
        const result = await chatAgent(SUMMARIZATION_AGENT, summaryMessages, {
            temperature: 0.2,
            maxRetries: 1,
        });
        const summary = (typeof result === 'string' ? result : result?.content || result?.text || '').trim();
        if (summary) {
            return summary;
        }
        log('[HistoryCompactor] ⚠️ Empty summary from LLM, falling back to truncation');
    } catch (e) {
        log(`[HistoryCompactor] ⚠️ Summarization failed: ${e.message} — falling back to truncation`);
    }
    
    // Fallback: simple truncation
    return zoneText.slice(0, 600) + '... [truncated]';
}

// ═══════════════════════════════════════════════════════════════════
// 🗜️ MAIN: compactHistory
// ═══════════════════════════════════════════════════════════════════

/**
 * Insert a summary message between anchor and recent zones.
 */
function insertSummaryIntoMessages(messages, summary) {
    const { anchor, middle, recent } = splitIntoZones(messages);
    if (middle.length === 0) return messages;
    
    const summaryMessage = {
        role: 'system',
        content: `[Conversation History Summary — ${middle.length} older messages compressed]\n${summary}`
    };
    return [...anchor, summaryMessage, ...recent];
}

/**
 * Apply 3-Zone Compression to the conversation history.
 * Returns a new array of messages with a summary inserted.
 *
 * @param {Array} messages - Full conversation messages
 * @param {string} agentKey - The agent that will consume the compacted history
 * @returns {Array} - Compacted messages
 */
export async function compactHistory(messages, agentKey = 'genius') {
    if (!shouldCompact(messages)) return messages;

    const startTokens = estimateMessagesTokens(messages);
    const fingerprint = messagesFingerprint(messages);
    const cache = await loadCache();

    // Check cache first
    const cacheKey = `${agentKey}:${fingerprint}`;
    if (cache[cacheKey] && Date.now() - (cache[cacheKey].ts || 0) < CONFIG.CACHE_TTL_MS) {
        log(`[HistoryCompactor] 💾 Cache HIT — using cached summary for ${cacheKey.slice(0, 40)}...`);
        return insertSummaryIntoMessages(messages, cache[cacheKey].summary);
    }

    // Split into zones
    const { anchor, middle, recent } = splitIntoZones(messages);
    if (middle.length === 0) {
        log(`[HistoryCompactor] ⏭️ No middle zone to compact, returning as-is`);
        return messages;
    }

    log(`[HistoryCompactor] 🗜️ Compacting: ${messages.length} msgs | anchor=${anchor.length} middle=${middle.length} recent=${recent.length}`);

    // Summarize the middle zone
    const summary = await summarizeZone(middle, agentKey);
    if (!summary) {
        log(`[HistoryCompactor] ❌ Summarization produced no output, returning original`);
        return messages;
    }

    // Save to cache
    cache[cacheKey] = { summary, ts: Date.now() };
    // Bound cache size — keep only last 50 entries
    const keys = Object.keys(cache);
    if (keys.length > 50) {
        const toDelete = keys
            .map(k => ({ k, ts: cache[k].ts || 0 }))
            .sort((a, b) => a.ts - b.ts)
            .slice(0, keys.length - 50)
            .map(x => x.k);
        toDelete.forEach(k => delete cache[k]);
    }
    await saveCache(cache);

    const result = insertSummaryIntoMessages(messages, summary);
    const endTokens = estimateMessagesTokens(result);
    log(`[HistoryCompactor] ✅ Compaction done: ${startTokens} → ${endTokens} tokens (${(endTokens / startTokens * 100).toFixed(0)}%)`);
    return result;
}

// ═══════════════════════════════════════════════════════════════════
// 📤 Public API
// ═══════════════════════════════════════════════════════════════════

export default {
    shouldCompact,
    compactHistory,
    CONFIG,
};
