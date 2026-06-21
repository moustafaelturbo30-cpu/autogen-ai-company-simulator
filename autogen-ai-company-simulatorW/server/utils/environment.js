// server/utils/environment.js
// ____________________________________________________________________________
// [ENV] ENVIRONMENT DETECTION — WSL / Linux / Windows
// ____________________________________________________________________________
// Purpose:
//   - Detect the runtime environment ONCE at module load (cached)
//   - Provide correct shell, path separator, package manager, default commands
//   - Fix the recurring problem of the agent using 'cmd.exe' inside WSL,
//     or 'bash' on native Windows, or backslash paths inside Linux.
//
// Used by:
//   - server/tools/ToolManager.js  (to pick run_command shell)
//   - server/prompts/builder.js    (to inject correct examples into system prompt)
//   - server/routes/stream.routes.js (to validate terminal commands)
//
// Cached: detect() is expensive (file I/O for /proc/version) — we run it once.
// ____________________________________________________________________________

import fs from 'fs';
import os from 'os';
import path from 'path';
import { log } from './logging.js';

// ____________________________________________________________________________
// Detection (one-time)
// ____________________________________________________________________________

function _readProcVersion() {
    try {
        // /proc/version exists only on Linux. WSL writes 'Microsoft' or 'microsoft'
        // into it, which is the most reliable WSL marker (works in WSL1 + WSL2).
        return fs.readFileSync('/proc/version', 'utf8').toLowerCase();
    } catch {
        return '';
    }
}

function _detectWSL(procVersion) {
    if (!procVersion) return false;
    if (procVersion.includes('microsoft') || procVersion.includes('wsl')) return true;
    // Defensive: WSLENV / WSL_DISTRO_NAME are set in WSL sessions.
    if (process.env.WSL_DISTRO_NAME || process.env.WSLENV) return true;
    return false;
}

function _detectContainer() {
    if (fs.existsSync('/.dockerenv')) return true;
    try {
        const cgroup = fs.readFileSync('/proc/1/cgroup', 'utf8');
        if (cgroup.includes('docker') || cgroup.includes('kubepods') || cgroup.includes('containerd')) {
            return true;
        }
    } catch { /* not linux */ }
    return false;
}

function _detectPackageManager() {
    const has = (cmd) => {
        try {
            // 'which' works on both linux and mac. We don't use 'where' (Windows-only).
            // SpawnSync is async-safe in module top-level via execSync fallback.
            const { execSync } = require('child_process');
            execSync('command -v ' + cmd, { stdio: 'ignore', shell: '/bin/sh' });
            return true;
        } catch { return false; }
    };
    if (has('pnpm')) return 'pnpm';
    if (has('yarn')) return 'yarn';
    if (has('npm')) return 'npm';
    return null;
}

// ____________________________________________________________________________
// Cache
// ____________________________________________________________________________

function _buildEnvInfo() {
    const procVersion = _readProcVersion();
    const isLinux = process.platform === 'linux';
    const isMac = process.platform === 'darwin';
    const isWin = process.platform === 'win32';
    const isWSL = isLinux && _detectWSL(procVersion);
    const isContainer = _detectContainer();
    const isUnixLike = isLinux || isMac;

    // Shell selection:
    //   - WSL/Linux/macOS -> /bin/bash (POSIX). Falls back to /bin/sh.
    //   - Native Windows  -> powershell.exe (more capable than cmd.exe).
    //                       We DO NOT use cmd.exe by default — its quoting is hostile.
    let shell;
    if (isWSL || isLinux || isMac) {
        shell = fs.existsSync('/bin/bash') ? '/bin/bash' : '/bin/sh';
    } else if (isWin) {
        shell = 'powershell.exe';
    } else {
        shell = '/bin/sh';
    }

    // Path separator:
    //   - POSIX paths always use '/'. We use posix paths even on Windows for tool
    //     args (VS Code, git, npm all accept forward slashes). For display we use
    //     the native separator via path.sep.
    const pathSeparator = isUnixLike ? '/' : path.sep;

    // Default commands that the agent should reach for first:
    const commands = {
        list: isUnixLike ? 'ls -la' : 'Get-ChildItem -Force',
        cat: isUnixLike ? 'cat' : 'Get-Content',
        tree: isUnixLike ? (fs.existsSync('/usr/bin/tree') ? 'tree -L 2' : 'find . -maxdepth 2 -type d') : 'tree.com /F',
        find: isUnixLike ? 'find . -name' : 'Get-ChildItem -Recurse -Filter',
        grep: isUnixLike ? 'grep -rn' : 'Select-String -Path',
        mkdir: isUnixLike ? 'mkdir -p' : 'New-Item -ItemType Directory -Force',
        rm: isUnixLike ? 'rm -rf' : 'Remove-Item -Recurse -Force',
        cp: isUnixLike ? 'cp -r' : 'Copy-Item -Recurse',
        mv: isUnixLike ? 'mv' : 'Move-Item',
        stat: isUnixLike ? 'stat' : 'Get-Item',
        pwd: isUnixLike ? 'pwd' : 'Get-Location',
        // Hard 'do not use' set — surfaced in tool description so the LLM sees it.
        forbidden: isUnixLike
            ? ['cmd.exe', 'powershell.exe -Command "dir"', 'type ', 'copy ', 'del ', 'rd ']
            : ['/bin/bash -c', 'apt-get install', 'yum install', 'sudo '],
    };

    const info = {
        platform: process.platform,                  // 'linux' | 'darwin' | 'win32'
        arch: process.arch,                          // 'x64' | 'arm64' | ...
        osType: isMac ? 'macos' : isWin ? 'windows' : isLinux ? 'linux' : 'unknown',
        isWSL,
        isLinux,
        isMac,
        isWin,
        isUnixLike,
        isContainer,
        nodeVersion: process.version,
        cwd: process.cwd(),
        home: os.homedir(),
        tmp: os.tmpdir(),
        shell,                                       // executable to spawn
        shellArgs: isUnixLike ? ['-c'] : ['-NoProfile', '-NonInteractive', '-Command'],
        pathSeparator,                               // '/' or '\\'
        posixPath: (p) => isUnixLike ? p : p.replace(/\\\\/g, '/'),
        nativePath: (p) => isUnixLike ? p : p.replace(/\//g, '\\\\'),
        commands,
        packageManager: isUnixLike ? _detectPackageManager() : null,
        hasGit: (() => { try { require('child_process').execSync('git --version', { stdio: 'ignore', shell }); return true; } catch { return false; } })(),
        envSummary: (() => {
            const tags = [];
            tags.push(isWSL ? 'WSL' : (isLinux ? 'Linux' : (isMac ? 'macOS' : 'Windows')));
            if (isContainer) tags.push('Container');
            tags.push(process.arch);
            return tags.join(' / ');
        })(),
    };

    log('[ENV] Detected: ' + info.envSummary + ' | shell=' + info.shell + ' | pkgMgr=' + (info.packageManager || 'none'));
    return info;
}

// Cached singleton — detect() is heavy; we only need it once per process.
let _cached = null;

/**
 * Get the cached environment info. Cheap to call repeatedly.
 */
export function detect() {
    if (!_cached) _cached = _buildEnvInfo();
    return _cached;
}

/**
 * Force re-detection. Useful in tests or if env vars change at runtime.
 */
export function refresh() {
    _cached = _buildEnvInfo();
    return _cached;
}

/**
 * Convenience helpers
 */
export const isWSL = () => detect().isWSL;
export const isUnixLike = () => detect().isUnixLike;
export const isWin = () => detect().isWin;
export const shell = () => detect().shell;
export const shellArgs = () => detect().shellArgs;
export const pathSeparator = () => detect().pathSeparator;
export const envSummary = () => detect().envSummary;

/**
 * Build a system-prompt fragment describing the environment for the LLM.
 * Inject this into the agent's system prompt so it picks the right commands.
 */
export function buildEnvPromptFragment() {
    const e = detect();
    const lines = [
        '## Runtime Environment',
        '- Platform: ' + e.envSummary,
        '- Shell: ' + e.shell + ' ' + e.shellArgs.join(' '),
        '- Path separator: ' + e.pathSeparator + ' (use ' + (e.isUnixLike ? 'forward slashes' : 'native (Windows uses backslash)') + ')',
        '- Package manager: ' + (e.packageManager || '(none detected — do NOT run install commands, ask the user)'),
        '',
        '### Preferred commands',
        '| Purpose | Command |',
        '|---------|---------|',
        '| List files | ' + e.commands.list + ' |',
        '| Read file | ' + e.commands.cat + ' |',
        '| Tree | ' + e.commands.tree + ' |',
        '| Find | ' + e.commands.find + ' |',
        '| Search text | ' + e.commands.grep + ' |',
        '| Create dir | ' + e.commands.mkdir + ' |',
        '| Remove | ' + e.commands.rm + ' |',
        '',
        '### Hard rules',
        '- You are running on ' + (e.isWSL ? 'WSL/Linux' : e.osType.toUpperCase()) + '. Do NOT call ' + e.commands.forbidden.slice(0, 3).map(c => '' + c + '').join(', ') + ' — they will fail.',
        '- All paths in tool arguments must use ' + (e.isUnixLike ? 'forward slashes (/)' : 'Windows backslashes (\\\\)') + '.',
        '- Do not assume GNU vs BSD coreutils. Prefer portable flags.',
    ];
    return lines.join('\n');
}

export default {
    detect,
    refresh,
    isWSL,
    isUnixLike,
    isWin,
    shell,
    shellArgs,
    pathSeparator,
    envSummary,
    buildEnvPromptFragment,
};
// ── Phase 50: Alias للتوافق مع الكود الجديد ──
// detectEnvironment = نفس detect() بس بالاسم المتوقع من ToolManager.js و agent-core.js
export function detectEnvironment() { return detect(); }
export const ENV = detect();
