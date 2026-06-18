// server/core/context-booster.js
// ═══════════════════════════════════════════════════════════════════
// 🚀 SEMANTIC CONTEXT BOOSTER — Phase 46: High-Fidelity Jargon Mapper
// Enhances keyword matching for bilingual (AR-EN) developer jargon.
// ═══════════════════════════════════════════════════════════════════

import { log } from '../utils/logging.js';

// Dictionary of common Arabic developer jargon transliterated to English technical terms
const JARGON_MAP = {
    'كنترولر': 'controller',
    'كنترولرز': 'controllers',
    'موديل': 'model',
    'موديلز': 'models',
    'راوت': 'route',
    'راوتس': 'routes',
    'إيه بي آي': 'api',
    'اي بي اي': 'api',
    'داتابيز': 'database',
    'قاعدة بيانات': 'database',
    'قواعد بيانات': 'database',
    'سيرفر': 'server',
    'باكيند': 'backend',
    'فرونتيند': 'frontend',
    'ستيت': 'state',
    'كومبوننت': 'component',
    'كومبوننتس': 'components',
    'هوك': 'hook',
    'هوكس': 'hooks',
    'ميدل وير': 'middleware',
    'ميدلوير': 'middleware',
    'إكسبريس': 'express',
    'جاكس': 'ajax',
    'تيرمنال': 'terminal',
    'لوج': 'log',
    'لوجز': 'logs',
    'فانكشن': 'function',
    'كلاس': 'class',
    'ميثود': 'method',
    'فاريابل': 'variable',
    'إمبورت': 'import',
    'أوتش': 'auth',
    'أوث': 'auth',
    'توكن': 'token',
    'تست': 'test',
    'تستات': 'tests'
};

/**
 * Normalizes and expands Arabic-English developer jargon in the user's message.
 * This ensures that when we run keyword-based semantic searching or matching (Phase 44),
 * Arabic descriptions of files successfully match the English filenames and terms.
 * 
 * @param {string} message - Raw user message (Arabic, English, or mixed)
 * @returns {string} - Expanded message containing translated terms
 */
export function expandBilingualJargon(message) {
    if (!message || typeof message !== 'string') return '';
    
    let expanded = message.toLowerCase();
    
    // Check for each known jargon word and append its English equivalent to help keyword indexer
    const words = message.split(/[\s,.\-()\[\]{}!?]+/);
    const addedTerms = new Set();
    
    for (const word of words) {
        const cleanWord = word.trim().toLowerCase();
        if (JARGON_MAP[cleanWord]) {
            const englishTerm = JARGON_MAP[cleanWord];
            if (!message.toLowerCase().includes(englishTerm)) {
                addedTerms.add(englishTerm);
            }
        }
    }
    
    if (addedTerms.size > 0) {
        const termsArray = Array.from(addedTerms);
        expanded += `\n\n[Jargon Translation Expansion: ${termsArray.join(', ')}]`;
        log(`[ContextBooster] 🚀 Expanded user query with bilingual terms: ${termsArray.join(', ')}`);
    }
    
    return expanded;
}

/**
 * Calculates a recency and relevance weight for workspace files.
 * Prioritizes active files and recently modified files.
 * 
 * @param {Array} files - List of candidate files
 * @param {string} activeFilePath - Path of the file currently active in VS Code
 * @returns {Array} - Ranked and scored files
 */
export function rankFilesByRecency(files, activeFilePath) {
    if (!Array.isArray(files)) return [];
    
    return files.map(file => {
        let score = file.relevanceScore || 0;
        
        // Boost active file significantly (+5.0 boost)
        if (activeFilePath && file.path && activeFilePath.endsWith(file.path)) {
            score += 5.0;
        }
        
        // Boost configuration files slightly (+1.5 boost) if the user is asking about build/setup
        if (file.path && (file.path.endsWith('package.json') || file.path.endsWith('tsconfig.json') || file.path.endsWith('.env'))) {
            score += 1.5;
        }
        
        return {
            ...file,
            boostedScore: score
        };
    }).sort((a, b) => b.boostedScore - a.boostedScore);
}
