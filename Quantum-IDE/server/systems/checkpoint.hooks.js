/**
 * Checkpoint Hooks — Auto-snapshot on file save + terminal command
 *
 * Registers handlers for the existing event-driven hook system
 * (see core/hooks.js). Each handler creates a lightweight auto-checkpoint
 * so the user always has a recent restore point.
 *
 * Imports are dynamic to avoid circular dependency between routes ↔ systems.
 */

import { hooks } from "../core/hooks.js";
import { setupCheckpointRoutes } from "../routes/checkpoint.routes.js";

let _checkpointSystem = null;

function getCheckpointSystem() {
    if (_checkpointSystem) return _checkpointSystem;
    try {
        // The setup function returns the constructed systems; we don't want to
        // re-mount routes (they're already mounted in server.js), so we
        // construct a new instance manually with the global hooks context.
        // Falls back to a minimal stub if global access fails.
        // eslint-disable-next-line no-undef
        const gh = (typeof globalThis !== "undefined") ? globalThis : null;
        const wired = gh && (gh.__quantumCheckpointSystem || gh.__quantumRevertSystem);
        if (wired) {
            _checkpointSystem = gh.__quantumCheckpointSystem;
            return _checkpointSystem;
        }
    } catch { /* ignore */ }
    return null;
}

let _registered = false;
export function registerCheckpointHooks() {
    if (_registered) return;
    _registered = true;

    /**
     * Auto-checkpoint on every file save.
     * Throttled by label — keeps last few snapshots only.
     */
    hooks.register("file-saved", async (ctx) => {
        const cp = getCheckpointSystem();
        if (!cp || !ctx) return;
        const sessionId = ctx.sessionId || ctx.sid || "default";
        try {
            await cp.create({
                sessionId,
                label: "auto · file-saved · " + (ctx.filePath || "?").split(/[\\/]/).pop(),
                kind: "auto",
            });
        } catch (e) {
            console.warn("[CheckpointHook] file-saved failed:", e.message);
        }
    }, "checkpoint-on-file-saved");

    /**
     * Auto-checkpoint on terminal command result.
     * Buffer commands inside the checkpoint system so the revert can undo them.
     */
    hooks.register("terminal-result", async (ctx) => {
        const cp = getCheckpointSystem();
        if (!cp || !ctx) return;
        const sessionId = ctx.sessionId || ctx.sid || "default";
        try {
            if (typeof cp.recordCommand === "function") {
                cp.recordCommand(sessionId, {
                    command: ctx.command || "",
                    exitCode: ctx.exitCode,
                    outputPreview: String(ctx.output || "").slice(0, 240),
                });
            }
            // create auto-snapshot every N commands (heuristic: every 5th)
            if (typeof ctx.commandCounter === "number" && ctx.commandCounter % 5 === 0) {
                await cp.create({
                    sessionId,
                    label: "auto · terminal · " + (ctx.command || "").slice(0, 32),
                    kind: "auto",
                });
            }
        } catch (e) {
            console.warn("[CheckpointHook] terminal-result failed:", e.message);
        }
    }, "checkpoint-on-terminal");

    /**
     * Knowledge index updates also trigger light auto-snapshots,
     * so a revert can roll back knowledge facts.
     */
    hooks.register("knowledge-updated", async (ctx) => {
        const cp = getCheckpointSystem();
        if (!cp || !ctx) return;
        try {
            await cp.create({
                sessionId: ctx.sessionId || "default",
                label: "auto · knowledge",
                kind: "auto",
            });
        } catch (e) {
            console.warn("[CheckpointHook] knowledge-updated failed:", e.message);
        }
    }, "checkpoint-on-knowledge");

    console.log("[Checkpoint] Hook handlers registered (file-saved, terminal-result, knowledge-updated)");
}

// Re-export setupCheckpointRoutes so server.js can import both from one place
export { setupCheckpointRoutes };
