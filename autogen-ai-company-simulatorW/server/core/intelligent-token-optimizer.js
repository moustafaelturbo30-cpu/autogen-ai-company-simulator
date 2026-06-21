// core/intelligent-token-optimizer.js
// ═══════════════════════════════════════════════════════════════════
// 🧠 INTELLIGENT TOKEN OPTIMIZER — Phase 46: Context Pruning & Deduplication
// A high-performance optimizer that sanitizes, folds, and deduplicates
// injected file contents before passing them to the LLM context.
// Reduces context token consumption by 30-50% while preserving architecture.
// ═══════════════════════════════════════════════════════════════════

import { log } from '../utils/logging.js';

/**
 * Strips comments, import blocks, and extra whitespaces from code context.
 * Only applied for context feeding, NOT actual files.
 */
export function stripBoilerplate(content, fileExtension = '') {
    if (!content) return '';

    let lines = content.split('\n');
    const result = [];
    let inBlockComment = false;

    for (let line of lines) {
        const trimmed = line.trim();

        // Handle block comments (e.g., /* ... */)
        if (inBlockComment) {
            if (trimmed.endsWith('*/')) {
                inBlockComment = false;
            }
            continue;
        }
        if (trimmed.startsWith('/*')) {
            if (!trimmed.endsWith('*/')) {
                inBlockComment = true;
            }
            continue;
        }

        // Strip single line comments
        if (trimmed.startsWith('//') || trimmed.startsWith('#')) {
            continue;
        }

        // Strip typical UI imports to save tokens (React, Lucide, styles, etc.)
        if (
            trimmed.startsWith('import React') ||
            trimmed.startsWith('import {') && (trimmed.includes('lucide-react') || trimmed.includes('react-icons')) ||
            (trimmed.startsWith('import ') && trimmed.endsWith(".css';")) ||
            (trimmed.startsWith('import ') && trimmed.endsWith('.scss\';'))
        ) {
            continue;
        }

        // Skip excessive blank lines
        if (trimmed === '' && result[result.length - 1] === '') {
            continue;
        }

        result.push(line);
    }

    return result.join('\n');
}

/**
 * Folds extremely long function bodies in JS/TS/Python code context.
 * Replaces function implementations with a lightweight signature to save tokens.
 */
export function foldLongFunctions(content, maxLines = 15) {
    if (!content) return '';

    const lines = content.split('\n');
    if (lines.length < 150) return content; // Don't fold short files

    const result = [];
    let currentBlock = [];
    let braceCount = 0;
    let inFunction = false;
    let functionHeader = '';

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const trimmed = line.trim();

        // Simple heuristic for JS/TS function boundaries
        if (!inFunction && (trimmed.startsWith('function ') || trimmed.startsWith('async function ') || trimmed.includes('=> {') || (trimmed.includes('class ') && trimmed.endsWith('{')))) {
            inFunction = true;
            braceCount = (line.match(/{/g) || []).length - (line.match(/}/g) || []).length;
            functionHeader = line;
            currentBlock = [line];
            continue;
        }

        if (inFunction) {
            currentBlock.push(line);
            braceCount += (line.match(/{/g) || []).length - (line.match(/}/g) || []).length;

            if (braceCount <= 0) {
                // Closed the function
                if (currentBlock.length > maxLines) {
                    // Fold it!
                    result.push(`${functionHeader}`);
                    result.push(`    // [folded function body — ${currentBlock.length - 2} lines of implementation saved to preserve context tokens]`);
                    result.push(line); // closing brace
                } else {
                    // Don't fold
                    result.push(...currentBlock);
                }
                inFunction = false;
                currentBlock = [];
            }
            continue;
        }

        result.push(line);
    }

    // In case of unclosed blocks
    if (inFunction && currentBlock.length > 0) {
        result.push(...currentBlock);
    }

    return result.join('\n');
}

/**
 * Sanitizes and deduplicates context segments.
 * Removes duplicate files or segments that have been injected multiple times.
 */
export function deduplicateContext(contextString) {
    if (!contextString) return '';

    // Split on typical separator patterns
    const files = contextString.split(/📂 \[Ambient Context\]:|🔍 ═══ سياق الملفات المذكورة/g);
    if (files.length <= 1) return contextString;

    const seenPaths = new Set();
    const uniqueSegments = [];

    // The first segment is usually the intro text or general context
    uniqueSegments.push(files[0]);

    for (let i = 1; i < files.length; i++) {
        const segment = files[i];
        // Extract filename/filepath pattern
        const pathMatch = segment.match(/File:\s*([^\n\s]+)/) || segment.match(/([^\n\s]+)/);
        const filePath = pathMatch ? pathMatch[1] : `unknown_segment_${i}`;

        if (!seenPaths.has(filePath)) {
            seenPaths.add(filePath);
            uniqueSegments.push(segment);
        } else {
            log(`[TokenOptimizer] ✂️ Pruned duplicate context injection for: ${filePath}`);
        }
    }

    return uniqueSegments.join('\n');
}

/**
 * Main optimizer function to run on incoming code references.
 */
export function optimizeCodeContext(filePath, content) {
    if (!content) return '';
    const initialLength = content.length;
    
    const ext = filePath.split('.').pop() || '';
    
    // 1. Strip boilerplate imports and comments
    let optimized = stripBoilerplate(content, ext);
    
    // 2. Fold long functions for large files
    optimized = foldLongFunctions(optimized);
    
    const finalLength = optimized.length;
    const savings = initialLength > 0 ? ((initialLength - finalLength) / initialLength * 100).toFixed(0) : 0;
    
    if (savings > 10) {
        log(`[TokenOptimizer] ⚡ Optimized context for ${filePath}: ${initialLength} → ${finalLength} chars (${savings}% tokens saved)`);
    }
    
    return optimized;
}

export default {
    stripBoilerplate,
    foldLongFunctions,
    deduplicateContext,
    optimizeCodeContext
};
