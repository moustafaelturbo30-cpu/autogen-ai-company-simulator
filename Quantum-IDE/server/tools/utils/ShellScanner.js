// server/tools/utils/ShellScanner.js
// ============================================================================
// SHELL SCANNER - Lightweight regex-based permission scan
// Inspired by opencode's tree-sitter based scan in tool/shell.ts.
// We don't pull in web-tree-sitter/wasm in Quantum-IDE - the regex scan
// covers the same intent:
//   - detect commands that touch external (out-of-workspace) paths
//   - produce a permission pattern + directory list to surface to the user
//
// This is intentionally conservative: it errs on the side of asking.
// ============================================================================

import path from 'node:path';
import fs from 'node:fs';

// ----------------------------------------------------------------------------
// Command name classification (mirrors opencode's FILES / CMD_FILES sets)
// ----------------------------------------------------------------------------

const FILES = new Set([
  'rm', 'cp', 'mv', 'mkdir', 'touch', 'chmod', 'chown', 'cat',
  'get-content', 'set-content', 'add-content',
  'copy-item', 'move-item', 'remove-item', 'new-item', 'rename-item',
]);

const CMD_FILES = new Set([
  'copy', 'del', 'erase', 'md', 'mkdir', 'move',
  'rd', 'ren', 'rename', 'rmdir', 'type',
]);

const CWD = new Set(['cd', 'chdir', 'popd', 'pushd', 'push-location', 'set-location']);

// ----------------------------------------------------------------------------
// Tokenizer (very small, regex-based, shell-aware)
// Splits on pipes, semicolons, &&, || while keeping the command text intact.
// ----------------------------------------------------------------------------

function splitSegments(command) {
  // Split but keep simple: pipes, semicolons, &&, ||
  return command
    .split(/\s*(?:\|\||&&|\||;)\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
}

// Strip leading variable assignments like FOO=bar
function stripLeadingAssignments(seg) {
  return seg.replace(/^(\s*[A-Za-z_][A-Za-z0-9_]*=[^\s]+\s+)+/, '').trim();
}

// Extract the command name and remaining tokens
function tokenize(segment) {
  const cleaned = stripLeadingAssignments(segment);
  if (!cleaned) return { cmd: null, tokens: [], rest: '' };
  const parts = cleaned.match(/(?:"[^"]*"|'[^']*'|\S)+/g) || [];
  const tokens = parts.map((t) => t.replace(/^["']|["']$/g, ''));
  return { cmd: tokens[0] ? tokens[0].toLowerCase() : null, tokens, rest: cleaned };
}

// Strip surrounding quotes from a single token
function unquote(text) {
  if (text.length < 2) return text;
  const first = text[0];
  const last = text[text.length - 1];
  if ((first === '"' || first === "'") && first === last) return text.slice(1, -1);
  return text;
}

// Resolve ~ to user home, env refs to env values (best-effort, no recursion)
function expandHome(text) {
  const home = process.env.HOME || process.env.USERPROFILE || '';
  if (!text) return text;
  if (text === '~') return home;
  if (text.startsWith('~/') || text.startsWith('~\\')) return path.join(home, text.slice(2));
  return text;
}

function expandEnv(text) {
  return text.replace(/\$\{?([A-Za-z_][A-Za-z0-9_]*)\}?/g, (_, key) => {
    return process.env[key] || '';
  });
}

// Heuristic: returns true if the token looks like a path-ish argument
// (i.e. NOT a switch like -rf, NOT a number, has separators or starts with .)
function looksLikePathArg(token, cmd, isCmd) {
  if (!token) return false;
  if (token.startsWith('-')) return false;
  if (isCmd && token.startsWith('/')) return false; // cmd.exe uses /flags
  if (cmd === 'chmod' && token.startsWith('+')) return false;
  // Looks like a path if it has a slash, starts with ., or starts with ~
  return /[\\/]/.test(token) || token === '.' || token === '..' || token.startsWith('~') || /^[A-Za-z]:[\\/]/.test(token);
}

// Decide whether a path is inside the workspace root
function isInsideWorkspace(resolvedPath, workspacePath) {
  if (!workspacePath) return false;
  const root = path.resolve(workspacePath);
  const resolved = path.resolve(resolvedPath);
  // Normalize for Windows-style comparison (case-insensitive on win32)
  const norm = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
  return norm(resolved).startsWith(norm(root + path.sep)) || resolved === root;
}

// ----------------------------------------------------------------------------
// scan() - the public entry point
//   @param command      The full shell command string
//   @param workspacePath Absolute path of the agent's working directory
//   @returns { patterns: string[], dirs: string[], segments: string[] }
// ----------------------------------------------------------------------------

export function scan(command, workspacePath) {
  const segments = splitSegments(command);
  const result = {
    // permission pattern (one per source segment) - for the approval ask
    patterns: new Set(),
    // directories touched that are outside the workspace
    dirs: new Set(),
    // raw segment strings (for tool-side logging / approval UI)
    rawSegments: segments,
  };

  for (const seg of segments) {
    const { cmd, tokens } = tokenize(seg);
    if (!cmd) continue;

    // Always record the full source segment as a pattern (matches opencode's
    // `scan.patterns.add(source(node))` behavior).
    result.patterns.add(seg);

    const isCmdShell = cmd === 'cmd' || cmd === 'cmd.exe';
    const fileCmd = FILES.has(cmd) || (isCmdShell && CMD_FILES.has(cmd));

    if (fileCmd) {
      // Walk each token after the command name; treat path-shaped tokens as paths
      const args = tokens.slice(1);
      for (const arg of args) {
        if (!looksLikePathArg(arg, cmd, isCmdShell)) continue;
        const expanded = expandHome(expandEnv(unquote(arg)));
        if (!expanded) continue;
        const resolved = path.isAbsolute(expanded)
          ? expanded
          : path.resolve(workspacePath || process.cwd(), expanded);
        if (isInsideWorkspace(resolved, workspacePath)) continue;
        // Out-of-workspace touchpoint - record the parent directory
        const dir = fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()
          ? resolved
          : path.dirname(resolved);
        result.dirs.add(dir);
      }
    }

    // Track cd-like segments so they appear in the permission patterns
    if (CWD.has(cmd)) {
      // Already added above via `result.patterns.add(seg)`
    }
  }

  return {
    patterns: [...result.patterns],
    dirs: [...result.dirs],
    segments: result.rawSegments,
  };
}