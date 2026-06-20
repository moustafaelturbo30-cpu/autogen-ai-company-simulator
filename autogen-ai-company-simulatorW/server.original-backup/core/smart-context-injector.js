// core/smart-context-injector.js
// ═══════════════════════════════════════════════════════════════════
// 🧠 SMART CONTEXT INJECTOR — Phase 44
// Inspired by Claude Code's CLAUDE.md persistent memory pattern.
// Reads PROJECT_MEMORY.md, scores sections by keyword relevance to the
// current user message, and injects only the top-N matching sections
// into the agent's context. Avoids wasting tokens on 77KB of irrelevant memory.
// ═══════════════════════════════════════════════════════════════════

import { log } from '../utils/logging.js';
import path from 'path';
import fs from 'fs/promises';

// ═══════════════════════════════════════════════════════════════════
// 📊 Configuration & Memory Cache
// ═══════════════════════════════════════════════════════════════════

// Memory cache to prevent parsing PROJECT_MEMORY.md on every single request
const MEMORY_CACHE = {
    parsedSections: null,
    lastMtime: 0,
};

const CONFIG = {
    PROJECT_MEMORY_PATH: path.join(process.cwd(), 'PROJECT_MEMORY.md'),
    ERRORS_LOG_PATH: path.join(process.cwd(), 'errors.log'),
    TOP_N_SECTIONS: 3,
    MAX_SECTION_TOKENS: 2000, // cap each section we inject
    RECENT_ERRORS_LIMIT: 3,
    // Stop words to ignore when scoring keyword overlap
    STOP_WORDS: new Set([
        'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
        'to', 'of', 'in', 'on', 'at', 'by', 'for', 'with', 'about', 'as',
        'and', 'or', 'but', 'if', 'then', 'else', 'when', 'where', 'how',
        'this', 'that', 'these', 'those', 'it', 'its', 'i', 'you', 'he',
        'she', 'we', 'they', 'me', 'him', 'her', 'us', 'them', 'my', 'your',
        'his', 'their', 'our', 'من', 'في', 'على', 'إلى', 'عن', 'مع', 'هذا',
        'هذه', 'ذلك', 'تلك', 'التي', 'الذي', 'هو', 'هي', 'نحن', 'هم', 'أن',
        'إن', 'لا', 'لم', 'قد', 'كان', 'كانت', 'يكون', 'تكون', 'او', 'ثم',
        'لكن', 'لأن', 'حتى', 'إذا', 'إذ', 'ما', 'لم', 'لن', 'كذا', 'هنا',
        'هناك', 'الآن', 'بعد', 'قبل', 'فوق', 'تحت', 'بين', 'كل', 'بعض',
    ]),
};

// ═══════════════════════════════════════════════════════════════════
// 📂 Memory Section Parsing
// ═══════════════════════════════════════════════════════════════════

/**
 * Split PROJECT_MEMORY.md into sections keyed by `## Heading`.
 * Returns array of { heading, content, charCount } objects.
 */
export function parseMemorySections(memoryText) {
    if (!memoryText) return [];
    const lines = memoryText.split('\n');
    const sections = [];
    let current = null;

    for (const line of lines) {
        const m = line.match(/^##\s+(.+?)$/);
        if (m) {
            if (current) sections.push(current);
            current = { heading: m[1].trim(), content: '', charCount: 0 };
        } else if (current) {
            current.content += line + '\n';
        }
    }
    if (current) sections.push(current);
    for (const s of sections) s.charCount = s.content.length;
    return sections;
}

// ═══════════════════════════════════════════════════════════════════
// 🔍 Keyword Scoring
// ═══════════════════════════════════════════════════════════════════

/**
 * Tokenize text into lowercase keywords, stripping stop words.
 */
const CROSS_LINGUAL_SYNONYMS = {
    'خطأ': ['error', 'bug', 'fail', 'exception', 'crash'],
    'مشكلة': ['problem', 'issue', 'bug', 'error'],
    'لغة': ['language', 'arabic', 'english', 'locale'],
    'عربي': ['arabic', 'lang', 'translation'],
    'تعديل': ['modify', 'edit', 'update', 'change'],
    'مكتبة': ['package', 'npm', 'library', 'dependency'],
    'اتصال': ['connection', 'stream', 'sse', 'timeout', 'network'],
    'ذاكرة': ['memory', 'history', 'compaction', 'context'],
    'سياق': ['context', 'ambient', 'injector'],
    'ضغط': ['compactor', 'compact', 'compress'],
    'فحص': ['validation', 'validate', 'check', 'schema'],
    'وكيل': ['agent', 'intelligence', 'coordinator', 'genius'],
    'اختبار': ['test', 'vitest', 'testing'],
};

function tokenize(text) {
    if (!text) return [];
    // Match Unicode word chars (covers Arabic + Latin) of length ≥ 2
    return (text.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || [])
        .filter(w => !CONFIG.STOP_WORDS.has(w));
}

function expandKeywords(keywords) {
    const expanded = new Set(keywords);
    for (const kw of keywords) {
        if (CROSS_LINGUAL_SYNONYMS[kw]) {
            for (const syn of CROSS_LINGUAL_SYNONYMS[kw]) {
                expanded.add(syn);
            }
        }
    }
    return Array.from(expanded);
}

/**
 * Score a memory section against a user message.
 * Returns { score, matchedKeywords[] }.
 */
function scoreSection(section, keywords) {
    if (!keywords.length) return { score: 0, matched: [] };
    const sectionTokens = new Set(tokenize(section.heading + '\n' + section.content));
    let score = 0;
    const matched = [];
    // heading is weighted 3x (it summarizes the section)
    const headingTokens = new Set(tokenize(section.heading));
    for (const kw of keywords) {
        if (headingTokens.has(kw)) {
            score += 3;
            matched.push(kw);
        } else if (sectionTokens.has(kw)) {
            score += 1;
            matched.push(kw);
        }
    }
    return { score, matched: [...new Set(matched)] };
}

// ═══════════════════════════════════════════════════════════════════
// 📚 Recent Errors Extraction
// ═══════════════════════════════════════════════════════════════════

/**
 * Read the last N error lines from errors.log.
 */
async function readRecentErrors(limit = CONFIG.RECENT_ERRORS_LIMIT) {
    try {
        const raw = await fs.readFile(CONFIG.ERRORS_LOG_PATH, 'utf-8');
        const lines = raw.split('\n').filter(l => l.trim());
        return lines.slice(-limit).join('\n');
    } catch {
        return '';
    }
}

// ═══════════════════════════════════════════════════════════════════
// 🎯 Smart Section Selection
// ═══════════════════════════════════════════════════════════════════

/**
 * Find the most relevant sections of PROJECT_MEMORY.md for the given user message.
 * @param {string} userMessage - The current user query
 * @param {string} memoryFilePath - Optional override for memory file
 * @returns {Promise<{ sections: Array, debug: Object }>}
 */
export async function extractRelevantMemory(userMessage, memoryFilePath = CONFIG.PROJECT_MEMORY_PATH) {
    try {
        // Caching optimization: Avoid I/O and parsing of PROJECT_MEMORY.md if unchanged
        let sections = MEMORY_CACHE.parsedSections;
        try {
            const stats = await fs.stat(memoryFilePath);
            const mtime = stats.mtimeMs;
            if (!sections || mtime !== MEMORY_CACHE.lastMtime) {
                const memoryText = await fs.readFile(memoryFilePath, 'utf-8');
                sections = parseMemorySections(memoryText);
                MEMORY_CACHE.parsedSections = sections;
                MEMORY_CACHE.lastMtime = mtime;
                if (process.env.QUANTUM_DEBUG_PROMPTS === '1') {
                    log(`[SmartContext] 💾 Reloaded and parsed project memory file (mtime modified)`);
                }
            }
        } catch (statErr) {
            // Fallback if fs.stat fails
            const memoryText = await fs.readFile(memoryFilePath, 'utf-8');
            sections = parseMemorySections(memoryText);
        }

        if (!sections || sections.length === 0) return { sections: [], debug: { reason: 'no sections' } };

        // Expand bilingual jargon (Arabic to English technical terms) for improved keyword mapping
        let boostedMessage = userMessage;
        try {
            const { expandBilingualJargon } = await import('./context-booster.js');
            boostedMessage = expandBilingualJargon(userMessage);
        } catch (boosterErr) {
            log(`[SmartContext] ⚠️ Failed to load context booster: ${boosterErr.message}`);
        }

        const baseKeywords = tokenize(boostedMessage);
        if (baseKeywords.length === 0) return { sections: [], debug: { reason: 'no keywords' } };
        const keywords = expandKeywords(baseKeywords);

        const scored = sections.map(s => {
            const { score, matched } = scoreSection(s, keywords);
            return { ...s, score, matchedKeywords: matched };
        });

        // Sort by score desc, take top N with score > 0
        const top = scored
            .filter(s => s.score > 0)
            .sort((a, b) => b.score - a.score)
            .slice(0, CONFIG.TOP_N_SECTIONS);

        // Truncate each section to MAX_SECTION_TOKENS (~ 7000 chars)
        const truncated = top.map(s => {
            if (s.content.length > CONFIG.MAX_SECTION_TOKENS * 3.5) {
                return {
                    ...s,
                    content: s.content.slice(0, CONFIG.MAX_SECTION_TOKENS * 3.5) + '\n... (truncated)',
                    truncated: true,
                };
            }
            return { ...s, truncated: false };
        });

        return {
            sections: truncated,
            debug: {
                keywords: keywords.length,
                topScores: truncated.map(s => ({ heading: s.heading, score: s.score, matched: s.matchedKeywords.slice(0, 5) })),
            },
        };
    } catch (e) {
        log(`[SmartContext] ⚠️ Failed to read memory: ${e.message}`);
        return { sections: [], debug: { error: e.message } };
    }
}

// ═══════════════════════════════════════════════════════════════════
// 🏗️ MAIN: buildSmartContext
// ═══════════════════════════════════════════════════════════════════
/**
 * Retrieve a super-compact Git status to give the agent situational awareness of the repository.
 */
function getGitStatus() {
    try {
        const branch = execSync('git rev-parse --abbrev-ref HEAD', { stdio: ['ignore', 'pipe', 'ignore'], timeout: 1000 }).toString().trim();
        if (!branch) return '';
        
        const status = execSync('git status --porcelain', { stdio: ['ignore', 'pipe', 'ignore'], timeout: 1000 }).toString().trim();
        let gitInfo = `Branch: ${branch}`;
        if (status) {
            const lines = status.split('\n').filter(l => l.trim());
            const summary = lines.slice(0, 10).join('\n');
            const remaining = lines.length - 10;
            gitInfo += `\nModified Files:\n${summary}`;
            if (remaining > 0) {
                gitInfo += `\n... and ${remaining} more files`;
            }
        } else {
            gitInfo += `\nWorking directory clean`;
        }
        return gitInfo;
    } catch {
        // Not a git repo or git not installed
        return '';
    }
}

/**
 * Build the smart context string to inject into the agent's knowledgeContext.
 * Combines:
 *  1. Top-N most relevant sections of PROJECT_MEMORY.md
 *  2. Recent errors from errors.log (if intent is 'debug')
 *  3. Git branch and dirty status for instant situational awareness
 *
 * @param {string} agentKey - The agent consuming the context
 * @param {string} userMessage - The current user query
 * @param {Object} opts - { intent, workspacePath, errorsLogPath }
 * @returns {Promise<string>} - Formatted context string ready to inject
 */
export async function buildSmartContext(agentKey, userMessage, opts = {}) {
    const { intent, workspacePath, errorsLogPath } = opts;

    const parts = [];
    const isDebug = intent === 'debug' || /error|bug|fail|خطأ|مشكلة|bug/i.test(userMessage || '');

    // 1) Relevant memory sections
    const { sections, debug } = await extractRelevantMemory(userMessage);
    if (sections.length > 0) {
        parts.push('=== 🧠 Relevant Project Memory (Auto-Selected) ===');
        for (const s of sections) {
            parts.push(`\n## ${s.heading}` + (s.truncated ? ' (truncated)' : ''));
            parts.push(s.content.trim());
        }
        parts.push('=== End Memory ===');
        if (process.env.QUANTUM_DEBUG_PROMPTS === '1') {
            log(`[SmartContext] 🧠 Injected ${sections.length} memory sections for ${agentKey}: ${JSON.stringify(debug.topScores)}`);
        }
    } else if (process.env.QUANTUM_DEBUG_PROMPTS === '1') {
        log(`[SmartContext] 🧠 No relevant memory sections for ${agentKey}: ${JSON.stringify(debug)}`);
    }

    // 2) Recent errors (only for debug intent or error-related queries)
    if (isDebug) {
        const recentErrors = await readRecentErrors();
        if (recentErrors) {
            parts.push('\n=== 🐛 Recent Errors from logs/errors.log ===');
            parts.push(recentErrors);
            parts.push('=== End Errors ===');
        }
    }

    // 3) Git Situational Awareness
    const gitStatus = getGitStatus();
    if (gitStatus) {
        parts.push('\n=== 📂 Git Situational Awareness ===');
        parts.push(gitStatus);
        parts.push('=== End Git ===');
    }

    if (parts.length === 0) return '';

    log(`[SmartContext] ✅ Built context for ${agentKey}: ${sections.length} memory sections${isDebug ? ' + errors' : ''}${gitStatus ? ' + git' : ''} (${parts.join('').length} chars)`);
    return parts.join('\n');
}


// ═══════════════════════════════════════════════════════════════════
// 📤 Public API
// ═══════════════════════════════════════════════════════════════════

export default {
    extractRelevantMemory,
    buildSmartContext,
    parseMemorySections,
    CONFIG,
};
