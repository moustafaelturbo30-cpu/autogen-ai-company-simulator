// server/tools/implementations/TerminalTool.js
// ============================================================================
// TERMINAL TOOL (Direct Execution) - Execute shell commands in the workspace
// Ported from Open Code (opencode-dev) tool-bash:
//   - Synchronous command execution (no background ProcessManager/polling)
//   - Direct execution with 2m default timeout and 1MB output capture limit
//   - Advisory scanning for references to directories outside workspace
//   - Appends modelOutput summary (exit code, timeout, warnings) for the agent
// ============================================================================

import { BaseTool } from '../BaseTool.js';
import path from 'path';
import fs from 'fs';
import { sandboxExec, checkCommandSafety, SANDBOX_MODE, formatExecResult } from '../../core/sandbox-executor.js';

const DEFAULT_TIMEOUT_MS = 2 * 60 * 1000;
const MAX_TIMEOUT_MS = 10 * 60 * 1000;
const MAX_CAPTURE_BYTES = 1024 * 1024; // 1MB

// Helper to extract tokens from command string to detect absolute paths
function shellTokens(command) {
  return command.match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g) ?? [];
}

function unquote(value) {
  return value.replace(/^(['"])(.*)\\1$/, '$2');
}

function getExternalCommandDirectories(command, cwd) {
  const directories = new Set();
  const tokens = shellTokens(command);
  for (const token of tokens) {
    let value = unquote(token).replace(/[;,|&]+$/, '');
    if (!path.isAbsolute(value)) continue;
    try {
      const resolved = path.resolve(value);
      const cwdPrefix = cwd.endsWith(path.sep) ? cwd : cwd + path.sep;
      if (resolved !== cwd && !resolved.startsWith(cwdPrefix)) {
        directories.add(path.dirname(resolved));
      }
    } catch {
      // Ignore resolution errors
    }
  }
  return [...directories];
}

export class TerminalTool extends BaseTool {
  constructor() {
    super({
      name: 'bash',
      description: [
        `Executes a bash command. The working directory persists between commands, but shell state does not.`,
        `Default timeout: ${DEFAULT_TIMEOUT_MS}ms. Maximum: ${MAX_TIMEOUT_MS}ms.`,
        '',
        '⚠️ CRITICAL: Avoid using this tool to run `find`, `grep`, `cat`, `head`, `tail`, `sed`,',
        '`awk`, or `echo` commands — unless explicitly instructed or after verifying no dedicated tool can help.',
        'Use the appropriate dedicated tool instead:',
        '  • File search:    Use find_by_name   (NOT find or ls)',
        '  • Content search: Use grep_search    (NOT grep or rg)',
        '  • Read files:     Use view_file      (NOT cat/head/tail)',
        '  • Edit files:     Use replace_file_content (NOT sed/awk)',
        '  • Write files:    Use write_to_file  (NOT echo > / cat <<EOF)',
        '',
        'PARALLEL EXECUTION: When issuing multiple independent commands, call them in parallel.',
        'Use && to chain commands that depend on each other. NEVER use newlines to separate commands.',
        '',
        'GIT SAFETY PROTOCOL:',
        '  • Never update git config globally.',
        '  • Never run git reset --hard, git push --force, or destructive commands without explicit user request.',
        '  • Never skip hooks (--no-verify) unless explicitly asked.',
        '  • Prefer creating a new commit over amending an existing one.',
        "  • Commit workflow: git status → git diff → git log → draft message → git add → git commit.",
        "  • For multi-line commit messages use: git commit -m \"$(cat <<'EOF'\\n...\\nEOF)\"",
        '',
        'PATH DISCIPLINE: Use absolute paths. Avoid cd — it does not persist between tool calls.',
        'Always quote file paths containing spaces with double quotes.',
      ].join('\n'),

      category: 'terminal',

      whenToUse: [
        'Running build, test, lint, or install scripts (npm, yarn, pip, cargo, etc.).',
        'Git operations (status, diff, log, add, commit, push, branch, stash).',
        'Running compilers, type-checkers (tsc --noEmit), syntax checks (node --check).',
        'Starting background servers or watching for file changes.',
        'Any shell-only operation: chmod, mkdir, curl, docker, etc.',
      ].join('\n'),

      whenNotToUse: [
        'Reading file contents → use view_file.',
        'Listing directory contents → use list_dir.',
        'Searching text in files → use grep_search or codebase_search.',
        'Finding files by name → use find_by_name.',
        'Creating or editing files → use write_to_file or replace_file_content.',
      ].join('\n'),
      mutatesWorkspace: true,
      requiresApproval: false, // Runs directly in the tool loop
      parameters: {
        type: 'object',
        properties: {
          command: {
            type: 'string',
            description: 'Shell command string to execute'
          },
          workdir: {
            type: 'string',
            description: 'Working directory. Defaults to the active location.'
          },
          timeout: {
            type: 'number',
            description: `Timeout in milliseconds. Defaults to ${DEFAULT_TIMEOUT_MS} and may not exceed ${MAX_TIMEOUT_MS}.`
          }
        },
        required: ['command']
      }
    });
  }

  async execute(params, context) {
    const command = (params.command ?? '').trim();
    if (!command) {
      return { success: false, output: "Missing required parameter 'command'." };
    }

    const cwd = this._resolveWorkdir(params.workdir, context);

    // Verify cwd is a directory
    try {
      const stat = fs.statSync(cwd);
      if (!stat.isDirectory()) {
        return { success: false, output: `Working directory is not a directory: ${cwd}` };
      }
    } catch (err) {
      return { success: false, output: `Working directory does not exist: ${cwd}` };
    }

    // Advisory scan for external directories
    const externalDirs = getExternalCommandDirectories(command, cwd);
    const warnings = externalDirs.map(directory =>
      `Command argument references external directory ${path.join(directory, '*').replace(/\\/g, '/')}. Bash runs with host-user filesystem, process, and network authority; this scan is advisory only.`
    );

    // ── Safety pre-check ───────────────────────────────────────────
    const safetyCheck = checkCommandSafety(command, SANDBOX_MODE.NORMAL, cwd);
    if (!safetyCheck.safe && safetyCheck.severity === 'block') {
      return { success: false, output: `🚫 Blocked: ${safetyCheck.reason}` };
    }

    // Sanitize timeout: LLMs may pass strings or invalid values (NaN would break exec)
    const rawTimeout = Number(params.timeout);
    const timeout = Number.isFinite(rawTimeout) && rawTimeout > 0 ? rawTimeout : DEFAULT_TIMEOUT_MS;
    const finalTimeout = Math.min(timeout, MAX_TIMEOUT_MS);

    // ── Execute via sandbox ───────────────────────────────────────
    const result = await sandboxExec({
      command,
      workspacePath: cwd,
      mode:          SANDBOX_MODE.NORMAL,
      timeoutMs:     finalTimeout,
    });

    let modelSummary = '';
    if (warnings.length) {
      modelSummary += `\nWarnings:\n${warnings.map(w => `- ${w}`).join('\n')}`;
    }
    if (result.timedOut) {
      modelSummary += `\nCommand timed out before completion.`;
    } else {
      modelSummary += `\nCommand exited with code ${result.exitCode}.`;
    }

    const output = formatExecResult(result);
    const finalOutput = (output || '(no output)') + '\n' + modelSummary.trim();

    return {
      success:   result.success,
      exit:      result.exitCode,
      output:    finalOutput,
      truncated: false,
      timeout:   result.timedOut,
      ...(warnings.length ? { warnings } : {})
    };
  }

  _resolveWorkdir(workdir, context) {
    const fallback = context?.workspacePath || process.cwd();
    const raw = (!workdir || typeof workdir !== 'string')
      ? fallback
      : path.isAbsolute(workdir)
        ? path.resolve(workdir)
        : path.resolve(fallback, workdir);
    return TerminalTool._toLinuxPath(raw);
  }

  /**
   * Convert a Windows UNC WSL path to a native Linux path.
   *
   * Examples:
   *   \\wsl.localhost\Ubuntu-24.04\home\moustafa\project → /home/moustafa/project
   *   \\wsl$\Ubuntu-24.04\home\moustafa\project         → /home/moustafa/project
   *   /home/moustafa/project                             → /home/moustafa/project (unchanged)
   *   /mnt/c/Users/...                                   → /mnt/c/Users/... (unchanged)
   *
   * Why this is needed:
   *   When VS Code opens a WSL workspace, it passes the workspacePath as a
   *   Windows UNC path (\\wsl.localhost\...). Node's child_process.spawn()
   *   receives this as cwd and fails with "directory does not exist" because
   *   bash running inside WSL cannot resolve Windows UNC paths.
   *   This method normalizes the path before it reaches spawn().
   */
  static _toLinuxPath(p) {
    if (!p || typeof p !== 'string') return p;

    // Normalize: convert all backslashes to forward slashes first
    const normalized = p.replace(/\\/g, '/');

    // Match //wsl.localhost/<distro>/... or //wsl$/<distro>/...
    const match = normalized.match(/^\/\/wsl(?:\.localhost|\$)\/[^/]+(\/.*)$/i);
    if (match) {
      return match[1]; // e.g. /home/moustafa/Quantum-IDE/...
    }

    return normalized;
  }
}