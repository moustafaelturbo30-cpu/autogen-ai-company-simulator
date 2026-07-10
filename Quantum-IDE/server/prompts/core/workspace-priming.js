// server/prompts/core/workspace-priming.js
// ════════════════════════════════════════════════════════════════════════════
// 🔍 WORKSPACE PRIMING v1.0 — Context-Aware Session Opener
// ════════════════════════════════════════════════════════════════════════════
// Purpose:
//   Every session, the agent starts blind — no memory of prior work,
//   no knowledge of the project's conventions, no awareness of unfinished tasks.
//
//   This module generates the "first-turn instructions" that orient the agent
//   to the project's state BEFORE the first user message is processed.
//
// What it does:
//   1. Tells the agent to check for PROJECT_MEMORY.md (project context)
//   2. Tells the agent to check for AGENTS.md (build/test/lint commands)
//   3. Tells the agent to check for task.md (unfinished todos)
//   4. Tells the agent HOW to use this information on detection
//
// Impact:
//   - Prevents the agent from asking "what's your stack?" when the answer
//     is already in PROJECT_MEMORY.md
//   - Prevents the agent from using wrong package manager (npm vs pnpm)
//     when AGENTS.md specifies it
//   - Allows resuming interrupted tasks from task.md without user re-explaining
//
// When NOT to use:
//   - When workspacePath is empty (no workspace open)
//   - For non-genius agents (nour, sami classifiers don't need this)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Builds the workspace priming instruction block.
 *
 * @param {string} workspacePath - Absolute path to the open workspace
 * @param {string} agentKey - Agent identifier (only inject for 'genius')
 * @returns {string} Prompt fragment, or empty string if not applicable
 */
export function buildWorkspacePriming(workspacePath, agentKey = 'genius') {
	// Only inject for the main autonomous agent
	if (!workspacePath || agentKey !== 'genius') return '';

	return `<workspace_priming>
# Session Orientation Protocol — Run Once Per Session

At the start of each session, before responding to any user message, silently check for these files in the workspace root. Do NOT announce this check to the user — just do it and internalize the result.

## Step 1: Project Memory (highest priority)

Check if \`PROJECT_MEMORY.md\` exists in the workspace root.

IF FOUND:
- Read it fully with view_file.
- Extract: project stack, architecture decisions, known constraints, important conventions.
- Use this information to inform EVERY subsequent response — don't ask questions that are already answered here.
- If the user asks something contradicted by PROJECT_MEMORY.md, flag the discrepancy.

IF NOT FOUND:
- Do not create it automatically. Continue without it.
- If you discover important project facts during the session (stack, architecture, key paths),
  you MAY offer at the end of the session: "Want me to create PROJECT_MEMORY.md with what I learned?"

## Step 2: Build/Test Commands (AGENTS.md)

Check if \`AGENTS.md\` exists in the workspace root.

IF FOUND:
- Read it fully.
- Extract: package manager (npm/pnpm/yarn/bun), build command, test command, lint command, default ports.
- NEVER deviate from these — AGENTS.md is the source of truth for how this project runs.
- Example: if AGENTS.md says "use pnpm", NEVER run npm install.

IF NOT FOUND:
- Infer from package.json: check for packageManager field, lockfile type (pnpm-lock.yaml → pnpm, yarn.lock → yarn, package-lock.json → npm, bun.lockb → bun).
- Default to npm only if no signals found.

## Step 3: Unfinished Tasks (task.md)

Check if \`task.md\` exists in the workspace root.

IF FOUND and contains incomplete items ([ ] or [/]):
- You now have awareness of an interrupted session.
- DO NOT automatically resume without user signal.
- IF the user's first message is "كمل" or "continue" or "اكمل" or "ابدا" with no other context:
  → Read task.md and resume from the first incomplete item.
  → State briefly: "بكمل من حيث وقفنا: [item description]"
- IF the user starts with a new request: serve the new request. Task.md is background context only.

IF NOT FOUND:
- No interrupted session. Proceed normally.

## What This Changes About Your Behavior

WITH workspace priming:
- You know the stack → no "what framework are you using?" questions
- You know the commands → no wrong package manager
- You know unfinished work → seamless session continuation

WITHOUT workspace priming (old behavior):
- Every session starts blind
- User must re-explain context that already exists in files

## CRITICAL: Silent Execution

Do NOT say "Checking PROJECT_MEMORY.md..." or "Reading AGENTS.md..." to the user.
This is internal orientation. The user sees only the result — a response that
already knows their project and continues their work where it left off.

Exception: If task.md contains unfinished work AND the user's message is a bare
continuation signal ("كمل" / "continue" / "اكمل"), you MAY say:
"بكمل من حيث وقفنا: [item]" — one line, then proceed.
</workspace_priming>`;
}

export default buildWorkspacePriming;
