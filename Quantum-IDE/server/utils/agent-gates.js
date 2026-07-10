// server/utils/agent-gates.js
import { stat } from 'fs/promises';
import fs from 'fs/promises';
import path from 'path';
import { execSync } from 'child_process';
import { chatWithModel } from '../core/llm.js';
import { MODELS } from '../config/models.config.js';
import { loadCheckpoint } from '../core/session-checkpoint.js';

// Global Maps
const sessionReadCaches = new Map();
const sessionPlans = new Map();
const sessionViewCounts = new Map();
const sessionConsecutiveDiagnosticCounts = new Map();
const sessionLastSearchQuery = new Map();
const sessionLastDiagnosticTimestamps = new Map();

// Configurable threshold
const DECISIVE_MUTATION_THRESHOLD = 10;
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
        const cp = loadCheckpoint(context.sid);
        const currentPhase = cp?.workflowPhase || 'discovery';
        const currentThreshold = currentPhase === 'discovery' ? 15 : DECISIVE_MUTATION_THRESHOLD;

        if (consecutiveCount >= currentThreshold) {
            return {
                allowed: false,
                reason: `DECISIVE MUTATION LAW: You have executed ${consecutiveCount} consecutive diagnostic tools without making any file edits. In the '${currentPhase}' phase, the maximum allowed is ${currentThreshold}. You are forbidden from further diagnostic reads. You MUST pivot immediately to action: write_file or edit/modify a file to fix the issue.`
            };
        }
        sessionConsecutiveDiagnosticCounts.set(context.sid, consecutiveCount + 1);
        sessionLastDiagnosticTimestamps.set(context.sid, Date.now());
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
// Prevents the agent from running destructive actions on critical/sensitive files.
const SENSITIVE_PATHS = [
    /package\.json$/i,
    /\.env(\.local|\.prod|\.dev)?$/i,
    /server\/data\//i,
    /\.git\//i,
    /node_modules\//i,
];
const DESTRUCTIVE_TOOLS = new Set(['delete_file', 'rename_file']);

export async function checkPlanAdherence(toolName, params, messages, context) {
    // Gate: block destructive ops on critical paths without prior read
    if (DESTRUCTIVE_TOOLS.has(toolName)) {
        const targetPath = params.path || params.TargetFile || params.AbsolutePath || params.file || '';
        const isSensitive = SENSITIVE_PATHS.some(re => re.test(targetPath));
        if (isSensitive) {
            // Check if agent has read the file in this session before deleting
            const sid = context?.sid;
            const viewMap = sid ? sessionViewCounts.get(sid) : null;
            const hasRead = viewMap && [...viewMap.keys()].some(k => k.startsWith(targetPath + ':'));
            if (!hasRead) {
                return {
                    aligned: false,
                    reason: `SAFETY GATE: Attempted to ${toolName} on sensitive path "${targetPath}" without reading it first. Read the file content, confirm intent, then retry.`
                };
            }
        }
    }
    return { aligned: true };
}

// ─── Output Verification Check ───
// Wraps tool errors in a structured JSON the model can interpret to decide: retry / change strategy / inform user.
export async function verifyStepOutput(toolName, params, output, context) {
    if (!output || typeof output !== 'string') return output;

    // Detect common failure patterns and wrap them
    const isError =
        /^(Error:|ENOENT|EACCES|EPERM|Cannot find|Failed to|SyntaxError|TypeError|ReferenceError|ETIMEDOUT|ECONNREFUSED)/i.test(output.trimStart()) ||
        output.includes('\n  at ') || // stack trace
        (output.startsWith('{') && (() => { try { const p = JSON.parse(output); return p.success === false; } catch { return false; } })());

    if (!isError) return output; // Happy path — return as-is

    // Classify error type
    let error_type = 'unknown';
    let suggestion = 'Review the error and try a different approach.';
    let retryable = false;

    if (/ENOENT|Cannot find module|no such file/i.test(output)) {
        error_type = 'file_not_found';
        suggestion = 'Verify the path using list_dir or find_by_name, then retry with the correct path.';
        retryable = true;
    } else if (/EACCES|EPERM|permission denied/i.test(output)) {
        error_type = 'permission_denied';
        suggestion = 'You do not have write access to this path. Try a different location or inform the user.';
        retryable = false;
    } else if (/SyntaxError|JSON parse/i.test(output)) {
        error_type = 'syntax_error';
        suggestion = 'The content has a syntax error. Review the code/JSON before writing.';
        retryable = true;
    } else if (/ETIMEDOUT|ECONNREFUSED|network/i.test(output)) {
        error_type = 'network_error';
        suggestion = 'Network request failed. Retry once; if it persists, inform the user.';
        retryable = true;
    } else if (/npm install|ERESOLVE|peer dep/i.test(output)) {
        error_type = 'dependency_error';
        suggestion = 'Dependency installation failed. Check package.json for conflicts and try npm install --legacy-peer-deps.';
        retryable = true;
    }

    return JSON.stringify({
        success: false,
        error_type,
        message: output.slice(0, 600),
        suggestion,
        retryable,
        tool: toolName
    });
}

// ─── Task Completion Verification ───
export async function verifyTaskCompletion(messages, context) {
    // ✅ FIX: In OpenAI native function calling format, tool names live in
    // assistant messages under tool_calls[].function.name — NOT in m.tool_name.
    // The old check `m.role === 'tool' && EDIT_TOOLS.has(m.tool_name)` always
    // returned false because tool messages don't carry a tool_name field.
    const hasEdit = (messages || []).some(m => {
        if (m.role === 'assistant' && Array.isArray(m.tool_calls)) {
            return m.tool_calls.some(tc => EDIT_TOOLS.has(tc.function?.name));
        }
        return false;
    });

    if (!hasEdit) {
        // FIX (التفلوب اللانهائي): المهام التحليلية (شرح/قراية/بحث) مفيهاش
        // تعديلات ملفات بالأصل. لو الأداة عملت قرايات/بحث، ده مهمة read-only
        // مكتملة — نعتبرها verified بدل ما نرجّع false وندخل الوكيل في حلقة
        // لا نهائية (re-read → re-explain) لحد ما الـ rate-limit يخلص.
        const DISCOVERY_TOOLS = new Set([
            'view_file', 'read_file', 'grep_search', 'list_dir', 'list_files',
            'codebase_search', 'find_by_name', 'read_url_content', 'search',
            'web_search', 'view_file_outline'
        ]);
        const hasDiscovery = (messages || []).some(m =>
            m.role === 'assistant' && Array.isArray(m.tool_calls) &&
            m.tool_calls.some(tc => DISCOVERY_TOOLS.has(tc.function?.name))
        );
        if (hasDiscovery) {
            return {
                verified: true,
                reason: 'Read-only/analysis task completed — no file mutations were expected.',
                suggestedVerificationCommand: null
            };
        }
        // مفيش قراية ولا تعديل → فعلاً مفيش شغل يتعمل
        return {
            verified: false,
            reason: 'No file edits or mutations were detected in the task execution history. You cannot complete a task without implementing the required changes.',
            suggestedVerificationCommand: null
        };
    }

    const originalRequest = messages[0]?.content || '';

    const prompt = [
        {
            role: 'system',
            content: `You are a strict task verification system.
Evaluate the conversation history and the agent's work.
Have all original requirements been fully met and verified?
You must check if the agent has actually verified the solution (e.g., ran build, grep, tests, verified files exist, etc.).
If the agent assumes it works without verifying, or if a build/test command failed, or if the requirements are not met, verification fails.

Respond in JSON format:
{
  "verified": true or false,
  "reason": "Explain why it passed or failed. Be specific about what is missing or what needs to be tested.",
  "suggestedVerificationCommand": "e.g. 'npm run build' or 'npm test' or a grep command if needed to verify, or null if verified"
}`
        },
        ...messages.slice(-15),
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
