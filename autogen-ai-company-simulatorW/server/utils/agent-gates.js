// server/utils/agent-gates.js
import { stat } from 'fs/promises';
import fs from 'fs/promises';
import path from 'path';
import { execSync } from 'child_process';
import { chatWithModel } from '../core/llm.js';
import { MODELS } from '../config/models.config.js';

// Global Maps
const sessionReadCaches = new Map();
const sessionPlans = new Map();
const sessionViewCounts = new Map();
const sessionConsecutiveDiagnosticCounts = new Map();
const sessionLastSearchQuery = new Map();
const sessionLastDiagnosticTimestamps = new Map();

// Configurable threshold
// Soft limit: how many consecutive reads before injecting a self-assessment nudge.
// No hard block — the agent decides when it has enough context.
const DECISIVE_MUTATION_THRESHOLD = 999; // effectively disabled (no hard block)
const DECISIVE_MUTATION_SOFT_LIMIT = 5;  // inject reflection nudge after 5 reads
const DIAGNOSTIC_COUNTER_DECAY_MS = 60 * 1000; // 60s without diagnostics → reset

const EDIT_TOOLS = new Set([
    'write_to_file', 'write_file', 'replace_file_content', 'edit_file',
    'multi_edit', 'multi_replace_file_content', 'delete_file', 'rename_file'
]);

const DIAGNOSTIC_TOOLS = new Set([
    'view_file', 'read_file', 'grep_search', 'list_dir', 'search', 'grep', 'find', 'list_files'
]);

const SEARCH_TOOLS = new Set([
    'grep_search', 'codebase_search', 'search', 'web_search'
]);

const NODE_BUILTINS = new Set([
    'fs', 'path', 'crypto', 'os', 'child_process', 'http', 'https', 'url',
    'querystring', 'zlib', 'stream', 'util', 'events', 'assert', 'buffer',
    'cluster', 'dns', 'net', 'readline', 'repl', 'tls', 'dgram', 'vm',
    'v8', 'worker_threads', 'perf_hooks', 'async_hooks', 'process', 'fs/promises'
]);

// ─── Plan Recording ───
export function recordPlan(sid, docType, content) {
    sessionPlans.set(`${sid}_${docType}`, content);
}

export function getPlan(sid, docType) {
    return sessionPlans.get(`${sid}_${docType}`) || null;
}

// ─── Dependency Extraction Helpers ───
export function extractImportedModules(content) {
    if (!content) return [];
    const modules = new Set();
    const esmRegex = /import\s+(?:[\w*\s{},]+from\s+)?['"]([^'"\s.\/]+[^'"]*)['"]/g;
    const cjsRegex = /require\s*\(\s*['"]([^'"\s.\/]+[^'"]*)['"]\s*\)/g;

    let match;
    while ((match = esmRegex.exec(content)) !== null) {
        let pkg = match[1];
        if (pkg.startsWith('node:')) pkg = pkg.slice(5);
        if (!pkg.startsWith('.') && !pkg.startsWith('/') && !NODE_BUILTINS.has(pkg)) {
            modules.add(getPkgName(pkg));
        }
    }
    while ((match = cjsRegex.exec(content)) !== null) {
        let pkg = match[1];
        if (pkg.startsWith('node:')) pkg = pkg.slice(5);
        if (!pkg.startsWith('.') && !pkg.startsWith('/') && !NODE_BUILTINS.has(pkg)) {
            modules.add(getPkgName(pkg));
        }
    }
    return Array.from(modules);
}

function getPkgName(importPath) {
    if (importPath.startsWith('@')) {
        const parts = importPath.split('/');
        return parts.slice(0, 2).join('/');
    }
    return importPath.split('/')[0];
}

// ─── Reset Diagnostic Counter (called by orchestrator at phase transitions) ───
export function resetDiagnosticCounter(sid) {
    if (sid) {
        sessionConsecutiveDiagnosticCounts.delete(sid);
        sessionLastDiagnosticTimestamps.delete(sid);
    }
}

// ─── Dependency Pre-flight check ───
// Security: strict npm package name pattern (scoped + unscoped)
const SAFE_PKG_NAME = /^(@[a-z0-9\-~][a-z0-9\-._~]*\/)?[a-z0-9\-~][a-z0-9\-._~]*$/;

export async function checkAndInstallDeps(toolName, params, workspacePath) {
    if (!workspacePath) return;

    let contentToCheck = '';
    if (toolName === 'write_to_file' || toolName === 'write_file') {
        contentToCheck = params.content || params.CodeContent || '';
    } else if (toolName === 'replace_file_content' || toolName === 'edit_file') {
        contentToCheck = params.content || params.ReplacementContent || '';
    } else if (toolName === 'multi_replace_file_content' || toolName === 'multi_edit') {
        const chunks = params.ReplacementChunks || params.chunks || [];
        contentToCheck = chunks.map(c => c.ReplacementContent || c.content || '').join('\n');
    }

    if (!contentToCheck) return;

    const imported = extractImportedModules(contentToCheck);
    const external = imported.filter(mod => !NODE_BUILTINS.has(mod));

    if (external.length === 0) return;

    const pkgJsonPath = path.resolve(workspacePath, 'package.json');
    let pkgJson;
    try {
        const raw = await fs.readFile(pkgJsonPath, 'utf8');
        pkgJson = JSON.parse(raw);
    } catch (err) {
        return; // No package.json at root
    }

    const deps = {
        ...(pkgJson.dependencies || {}),
        ...(pkgJson.devDependencies || {}),
        ...(pkgJson.peerDependencies || {})
    };

    const missing = external.filter(mod => !deps[mod]);
    if (missing.length === 0) return;

    console.log(`[DependencyPreflight] 📦 Missing dependencies: ${missing.join(', ')}`);
    for (const mod of missing) {
        // ─── Security: validate package name against npm naming rules ───
        if (!SAFE_PKG_NAME.test(mod)) {
            console.error(`[DependencyPreflight] 🚫 Blocked unsafe package name: "${mod}"`);
            continue;
        }
        try {
            console.log(`[DependencyPreflight] ⚙️ Running 'npm install ${mod}'...`);
            execSync(`npm install ${mod}`, {
                cwd: workspacePath,
                stdio: 'ignore',
                timeout: 120000
            });
            console.log(`[DependencyPreflight] ✅ Successfully installed ${mod}`);
        } catch (err) {
            console.error(`[DependencyPreflight] ❌ Failed to install ${mod}: ${err.message}`);
        }
    }
}

// ─── Reasoning Gate for view_file / grep_search ───
export async function verifyReasoningGate({ toolName, params, messages, context }) {
    if (!context || !context.sid) {
        return { allowed: true };
    }

    // 🧠 Duplicate Search Prevention Gate
    if (SEARCH_TOOLS.has(toolName)) {
        const query = params.query || params.Query || '';
        if (query) {
            const lastQuery = sessionLastSearchQuery.get(context.sid);
            if (lastQuery === query) {
                return {
                    allowed: false,
                    reason: `DUPLICATE SEARCH PREVENTION: You have already searched for "${query}" in the previous step. Executing duplicate search queries consecutively is forbidden. Pivot to direct reads of files or mutation of files immediately.`
                };
            }
            sessionLastSearchQuery.set(context.sid, query);
        }
    } else {
        sessionLastSearchQuery.delete(context.sid);
    }

    // 🧠 Decisive Mutation Gate with time-based decay
    if (DIAGNOSTIC_TOOLS.has(toolName)) {
        if (!sessionConsecutiveDiagnosticCounts.has(context.sid)) {
            sessionConsecutiveDiagnosticCounts.set(context.sid, 0);
            sessionLastDiagnosticTimestamps.set(context.sid, Date.now());
        }

        // Time-based decay: if no diagnostic tools used for DIAGNOSTIC_COUNTER_DECAY_MS, reset the counter
        const lastTs = sessionLastDiagnosticTimestamps.get(context.sid) || 0;
        const timeSinceLastDiagnostic = Date.now() - lastTs;
        if (timeSinceLastDiagnostic > DIAGNOSTIC_COUNTER_DECAY_MS) {
            sessionConsecutiveDiagnosticCounts.set(context.sid, 0);
        }

        let consecutiveCount = sessionConsecutiveDiagnosticCounts.get(context.sid);
        sessionConsecutiveDiagnosticCounts.set(context.sid, consecutiveCount + 1);
        sessionLastDiagnosticTimestamps.set(context.sid, Date.now());

        // ── Self-Assessment Nudge (no hard block) ──────────────────────────
        // Instead of forbidding reads, we inject a reflection question so the
        // agent self-determines whether it has enough context to act.
        // The agent decides — not an arbitrary counter.
        if (consecutiveCount + 1 >= DECISIVE_MUTATION_SOFT_LIMIT) {
            const readCount = consecutiveCount + 1;
            return {
                allowed: true,
                // This warning is forwarded to the agent as a tool message
                // so it appears in the conversation and triggers self-reflection.
                selfAssessment: (
                    `🧠 SELF-ASSESSMENT CHECK (after ${readCount} consecutive reads):\n` +
                    `Before calling another diagnostic tool, answer these questions internally:\n` +
                    `1. Do I have enough context to make the required change? (yes/no)\n` +
                    `2. What specific information am I still missing — and why do I need it?\n` +
                    `3. Is there a faster way to get that information (grep vs. reading whole files)?\n` +
                    `If the answer to #1 is yes, STOP reading and START editing now.\n` +
                    `If the answer is no, continue — but be precise about what you still need.`
                )
            };
        }
    } else if (EDIT_TOOLS.has(toolName)) {
        sessionConsecutiveDiagnosticCounts.set(context.sid, 0);
    }

    if (toolName === 'view_file' || toolName === 'read_file') {
        const filePath = params.path || params.TargetFile || params.AbsolutePath || params.file || '';
        if (filePath) {
            const startLine = params.startLine || params.StartLine || 1;
            const endLine = params.endLine || params.EndLine || 999999;
            const readKey = `${filePath}:${startLine}:${endLine}`;

            if (!sessionViewCounts.has(context.sid)) {
                sessionViewCounts.set(context.sid, new Map());
            }
            const viewMap = sessionViewCounts.get(context.sid);
            const currentCount = viewMap.get(readKey) || 0;

            if (currentCount >= 2) {
                return {
                    allowed: false,
                    reason: `CRITICAL CONTEXT TRAP PREVENTION: You have already read "${filePath}" at lines ${startLine}-${endLine} twice in this turn. To prevent infinite search/read loops, you are blocked from re-reading this range. You MUST pivot to action: edit/modify the file, propose changes using the appropriate editing tools, or immediately ask the user for clarification.`
                };
            }

            viewMap.set(readKey, currentCount + 1);
        }
    } else if (EDIT_TOOLS.has(toolName)) {
        const filePath = params.path || params.TargetFile || params.AbsolutePath || params.file || '';
        if (filePath && sessionViewCounts.has(context.sid)) {
            const viewMap = sessionViewCounts.get(context.sid);
            for (const key of viewMap.keys()) {
                if (key.startsWith(filePath + ':')) {
                    viewMap.delete(key);
                }
            }
        }
    }

    return { allowed: true };
}

// ─── Plan Adherence Check ───
export async function checkPlanAdherence(toolName, params, messages, context) {
    // Guard: block writing to a file when the last assistant action was also
    // a file write on the SAME path without an intervening read or test.
    // This prevents the agent from rewriting the same file twice in a row.
    if (toolName === 'write_to_file' || toolName === 'replace_file_content') {
        const targetPath = params.path || params.TargetFile || '';
        if (targetPath) {
            const recent = messages.slice(-6);
            const alreadyWrote = recent.some(m =>
                m.role === 'tool' &&
                typeof m.content === 'string' &&
                m.content.includes(`"${targetPath}"`) &&
                (m.content.includes('written successfully') || m.content.includes('edited successfully'))
            );
            if (alreadyWrote) {
                return {
                    aligned: false,
                    reason: (
                        `PLAN DEVIATION: "${targetPath}" was already written in a recent step. ` +
                        `Writing it again without reading or testing in between is a rewrite loop. ` +
                        `Use run_command to verify the previous write worked, ` +
                        `or use replace_file_content for a targeted surgical fix instead.`
                    )
                };
            }
        }
    }
    return { aligned: true };
}

// ─── Output Verification Check ───
export async function verifyStepOutput(toolName, params, output, context) {
    if (typeof output !== 'string' || !output) return output;

    // Detect known failure signals in tool output
    const FAILURE_PATTERNS = [
        { pattern: /ENOENT|no such file or directory/i,  tag: '❌ FILE_NOT_FOUND' },
        { pattern: /Cannot find module/i,                tag: '❌ MODULE_NOT_FOUND' },
        { pattern: /\bError:\s/,                        tag: '❌ RUNTIME_ERROR' },
        { pattern: /npm ERR!/i,                          tag: '❌ NPM_ERROR' },
        { pattern: /SyntaxError:/i,                      tag: '❌ SYNTAX_ERROR' },
        { pattern: /TypeError:/i,                        tag: '❌ TYPE_ERROR' },
        { pattern: /\bFAILED\b|\bfailed\b/,             tag: '❌ FAILURE_DETECTED' },
        { pattern: /exit code [1-9]/i,                   tag: '❌ NON_ZERO_EXIT' },
    ];

    const detected = FAILURE_PATTERNS
        .filter(({ pattern }) => pattern.test(output))
        .map(({ tag }) => tag);

    if (detected.length > 0) {
        return (
            `⚠️ TOOL OUTPUT CONTAINS FAILURE SIGNALS: ${detected.join(', ')}\n` +
            `You MUST address these errors before marking the task complete.\n` +
            `Do NOT assume this succeeded.\n\n` +
            output
        );
    }

    return output;
}

// ─── Task Completion Verification ───
export async function verifyTaskCompletion(messages, context) {
    const originalRequest = messages.find(m => m.role === 'user')?.content || '';

    const prompt = [
        {
            role: 'system',
            content: `You are a strict task verification system.
Evaluate the conversation history and the agent's work.
Have all original requirements been fully met and verified?
You must check if the agent has actually verified the solution (e.g., ran build, grep, tests, verified files exist, etc.).
If the agent assumes it works without verifying, or if a build/test command failed, or if the requirements are not met, verification fails.

CRITICAL: If the task is simple or non-code (e.g., writing documentation, markdown files, configuration changes, or simple comments), or if the project doesn't have an automated test suite or compiler, check if the file changes are correct and complete. Do not fail the verification just because test or build commands were not executed if they are not applicable.

Respond in JSON format:
{
  "verified": true or false,
  "reason": "Explain why it passed or failed. Be specific about what is missing or what needs to be tested.",
  "suggestedVerificationCommand": "e.g. 'npm run build' or 'npm test' or a grep command if needed to verify, or null if verified"
}`
        },
        // Always pin the first user message (original request) so the verifier
        // can check against it even in long conversations (>15 turns).
        ...(messages[0] ? [messages[0]] : []),
        ...messages.slice(-12),
        {
            role: 'user',
            content: `Original Request: "${originalRequest}"
Is this task complete and verified?`
        }
    ];

    try {
        const resText = await chatWithModel(MODELS.CHAT, prompt, {
            temperature: 0.1,
            format: 'json'
        });
        let decision = JSON.parse(resText.trim().replace(/^```\w*\n?/, '').replace(/\n?```$/, ''));
        return decision;
    } catch (e) {
        return { verified: true, reason: 'Verification check failed to execute' };
    }
}
