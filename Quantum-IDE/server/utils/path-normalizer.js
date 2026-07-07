// server/utils/path-normalizer.js -- Quantum IDE v8.0
// Translate mixed-environment paths into the form Node will actually find.
// Handles UNC WSL paths, Windows drive letters, file:// URLs, mixed slashes.

import { log } from './logging.js';
import { detect } from './environment.js';

const env = (typeof detect === 'function')
    ? detect()
    : { isWSL: !!process.env.WSL_DISTRO_NAME, isWindows: process.platform === 'win32' };

export function normalizeFsPath(input) {
    if (input == null || typeof input !== 'string') return input;
    const p = input.trim();
    if (!p) return p;

    // 1) URI form: file:///C:/foo  ->  C:/foo
    if (/^file:\/\/\//i.test(p)) {
        try {
            const u = new URL(p);
            let hostPath = decodeURIComponent(u.pathname || '');
            if (/^\/[A-Za-z]:/.test(hostPath)) hostPath = hostPath.slice(1);
            return normalizeFsPath(hostPath);
        } catch { /* fallthrough */ }
    }

    // 2) UNC WSL form: \\wsl.localhost\Ubuntu-24.04\home\moustafa\foo
    const uncRe = /^\\\\(wsl\.localhost|wsl\$)\\([^\\]+)\\(.*)$/i;
    const uncMatch = p.match(uncRe);
    if (uncMatch) {
        const distro = uncMatch[2];
        const rest = uncMatch[3];
        const unixified = rest.replace(/\\/g, '/');
        // \\wsl.localhost\<distro>\home\<user>\...  ->  /home/<user>/...
        if (/^home\//i.test(unixified)) return '/' + unixified;
        return ('/mnt/wsl/' + distro + '/' + unixified).replace(/\/{2,}/g, '/');
    }

    // 3) Windows drive letter on WSL: C:\... or C:/... -> /mnt/c/...
    if (env && env.isWSL && /^[A-Za-z]:[\\/]/.test(p)) {
        const drive = p.charAt(0).toLowerCase();
        let rest = p.slice(2).replace(/^[\\/]+/, '').replace(/\\/g, '/');
        return ('/mnt/' + drive + '/' + rest).replace(/\/{2,}/g, '/');
    }

    // 4) Mixed backslashes inside a Linux-style path
    if (/\\/.test(p)) return p.replace(/\\/g, '/');

    return p;
}

export async function toFileURLSafe(input) {
    const fs = await import('fs');
    const { pathToFileURL } = await import('url');
    const normalized = normalizeFsPath(input);
    try {
        if (fs.existsSync(normalized)) return pathToFileURL(normalized).href;
        if (fs.existsSync(input)) return pathToFileURL(input).href;
        const e = new Error('ENOENT: ' + normalized);
        e.code = 'ENOENT';
        throw e;
    } catch (e) {
        log('[path-normalizer] could not resolve ' + JSON.stringify(input) + ': ' + e.message);
        throw e;
    }
}

let _fsLib = null;
async function _getFs() {
    if (_fsLib) return _fsLib;
    try { _fsLib = (await import('fs')).default || await import('fs'); }
    catch { _fsLib = null; }
    return _fsLib;
}

export async function firstExisting(candidates) {
    const fsLib = await _getFs();
    if (!fsLib) return null;
    for (const raw of candidates) {
        if (!raw) continue;
        const c = normalizeFsPath(raw);
        try { if (c && fsLib.existsSync(c)) return c; } catch {}
        try { if (fsLib.existsSync(raw)) return raw; } catch {}
    }
    return null;
}

import * as _fsSync from 'fs';
export function firstExistingSync(candidates) {
    const fsLib = _fsSync;
    if (!fsLib || !fsLib.existsSync) return null;
    for (const raw of candidates) {
        if (!raw) continue;
        const c = normalizeFsPath(raw);
        try { if (c && fsLib.existsSync(c)) return c; } catch {}
        try { if (fsLib.existsSync(raw)) return raw; } catch {}
    }
    return null;
}

export default normalizeFsPath;
