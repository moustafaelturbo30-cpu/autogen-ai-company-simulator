// server/memory/semantic-memory.js
// ____________________________________________________________________________
// [SEMANTIC MEMORY] FACTS + PROJECT CONTEXT
// ____________________________________________________________________________
// Purpose:
//   - Persist structured facts about the project across sessions
//   - Provide project context (framework, language, conventions) to the
//     system prompt so the agent doesn't have to relearn
//   - Track last-session summary for "continue where we left off" flow
//
// Storage: JSON file at server/data/semantic-memory/<projectId>.json
//   - Lightweight by design. No external DB. Easy to inspect/edit.
//
// Used by:
//   - server/systems/context.js (to inject project context into system prompt)
//   - server/routes/stream.routes.js (to load last session on resume)
// ____________________________________________________________________________

import fs from 'fs';
import path from 'path';
import { log } from '../utils/logging.js';

const STORE_DIR = path.join(process.cwd(), 'server', 'data', 'semantic-memory');

function _ensureDir() {
    try { fs.mkdirSync(STORE_DIR, { recursive: true }); } catch { /* exists */ }
}

function _fileFor(projectId) {
    const safe = String(projectId || 'default').replace(/[^a-zA-Z0-9_\-.]/g, '_');
    return path.join(STORE_DIR, safe + '.json');
}

function _load(projectId) {
    try {
        const raw = fs.readFileSync(_fileFor(projectId), 'utf8');
        return JSON.parse(raw);
    } catch {
        return _default();
    }
}

function _save(projectId, data) {
    _ensureDir();
    const file = _fileFor(projectId);
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, file);
}

function _default() {
    return {
        projectId: null,
        facts: {
            framework: null,        // 'Next.js' | 'Express' | 'React' | ...
            language: null,         // 'JavaScript' | 'TypeScript' | 'Python' | ...
            packageManager: null,   // 'npm' | 'pnpm' | 'yarn' | 'pip' | ...
            database: null,         // 'PostgreSQL' | 'MongoDB' | null
            runtime: null,          // 'Node.js 22' | 'Deno' | ...
            testFramework: null,    // 'jest' | 'vitest' | 'pytest' | ...
            languageUI: 'ar',       // 'ar' | 'en' — used for response language
        },
        conventions: [],             // ['TypeScript strict mode', 'Comments in Arabic', ...]
        protectedFiles: [],          // files the agent should never auto-edit
        lastSession: {
            summary: '',
            lastAction: '',
            lastFiles: [],
            updatedAt: 0,
        },
        sessionsCount: 0,
        createdAt: Date.now(),
        updatedAt: Date.now(),
    };
}

// ____________________________________________________________________________
// CRUD
// ____________________________________________________________________________

/**
 * Get the memory record for a project. Always returns a valid object
 * (creates a new one if missing).
 * @param {string} projectId
 */
export function getProject(projectId) {
    const m = _load(projectId);
    if (!m.projectId) m.projectId = projectId;
    return m;
}

/**
 * Update (merge) the project record. Returns the new state.
 * @param {string} projectId
 * @param {object} patch - partial fields to merge into facts / lastSession / etc.
 */
export function upsert(projectId, patch) {
    const cur = _load(projectId);
    const next = Object.assign({}, cur, {
        facts: Object.assign({}, cur.facts, (patch && patch.facts) || {}),
        conventions: Array.from(new Set([...(cur.conventions || []), ...((patch && patch.conventions) || [])])),
        protectedFiles: Array.from(new Set([...(cur.protectedFiles || []), ...((patch && patch.protectedFiles) || [])])),
        lastSession: Object.assign({}, cur.lastSession, (patch && patch.lastSession) || {}),
        sessionsCount: (cur.sessionsCount || 0) + ((patch && patch.bumpSession) ? 1 : 0),
        updatedAt: Date.now(),
    });
    if (!next.projectId) next.projectId = projectId;
    _save(projectId, next);
    log('[SemanticMemory] Upsert: ' + projectId);
    return next;
}

/**
 * Update only lastSession (cheaper than full upsert).
 */
export function updateLastSession(projectId, { summary, lastAction, lastFiles }) {
    const cur = _load(projectId);
    cur.lastSession = {
        summary: summary || cur.lastSession.summary,
        lastAction: lastAction || cur.lastSession.lastAction,
        lastFiles: lastFiles || cur.lastSession.lastFiles,
        updatedAt: Date.now(),
    };
    cur.updatedAt = Date.now();
    if (!cur.projectId) cur.projectId = projectId;
    _save(projectId, cur);
    return cur;
}

/**
 * Build a system-prompt fragment describing the project context.
 * Returns an empty string if nothing is known yet.
 */
export function buildContextPrompt(projectId) {
    const m = getProject(projectId);
    const f = m.facts || {};
    const lines = [];
    lines.push('## Project Context');
    const known = [];
    if (f.framework) known.push('- Framework: ' + f.framework);
    if (f.language) known.push('- Language: ' + f.language);
    if (f.packageManager) known.push('- Package manager: ' + f.packageManager);
    if (f.database) known.push('- Database: ' + f.database);
    if (f.runtime) known.push('- Runtime: ' + f.runtime);
    if (f.testFramework) known.push('- Test framework: ' + f.testFramework);
    if (f.languageUI) known.push('- Response language: ' + f.languageUI);

    if (known.length === 0) {
        lines.push('(no project facts recorded yet — discover them as you work)');
    } else {
        lines.push.apply(lines, known);
    }
    if (m.conventions && m.conventions.length) {
        lines.push('');
        lines.push('### Conventions');
        for (const c of m.conventions) lines.push('- ' + c);
    }
    if (m.protectedFiles && m.protectedFiles.length) {
        lines.push('');
        lines.push('### Protected files (NEVER auto-edit)');
        for (const p of m.protectedFiles) lines.push('- `' + p + '`');
    }
    if (m.lastSession && m.lastSession.summary) {
        lines.push('');
        lines.push('### Last session');
        lines.push(m.lastSession.summary);
        if (m.lastSession.lastAction) lines.push('Last action: ' + m.lastSession.lastAction);
    }
    return lines.join('\n');
}

/**
 * Convenience: get all project IDs that have memory.
 */
export function listProjects() {
    _ensureDir();
    try {
        return fs.readdirSync(STORE_DIR)
            .filter(f => f.endsWith('.json'))
            .map(f => f.replace(/\.json$/, ''));
    } catch { return []; }
}

// ____________________________________________________________________________
// Singleton
// ____________________________________________________________________________

export const semanticMemory = {
    getProject,
    upsert,
    updateLastSession,
    buildContextPrompt,
    listProjects,
};

export default semanticMemory;
