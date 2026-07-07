/**
 * Checkpoint API Routes
 */

import { log } from "../utils/logging.js";
import { CheckpointSystem } from "../systems/checkpoint.system.js";
import { RevertSystem } from "../systems/revert.system.js";

export function setupCheckpointRoutes(app, deps) {
    deps = deps || {};
    const chatHistory = deps.chatHistory || null;
    const agentMemory = deps.agentMemory || null;
    const knowledgeIndex = deps.knowledgeIndex || null;
    const projectPath = deps.projectPath || null;

    const checkpointSystem = new CheckpointSystem({
        chatHistory: chatHistory,
        agentMemory: agentMemory,
        knowledgeIndex: knowledgeIndex,
        projectPath: projectPath,
    });
    const revertSystem = new RevertSystem({
        checkpointSystem: checkpointSystem,
        chatHistory: chatHistory,
        agentMemory: agentMemory,
        knowledgeIndex: knowledgeIndex,
        projectPath: projectPath,
    });

    function ok(res, data) { res.json(Object.assign({ success: true }, data)); }
    function fail(res, code, msg) { res.status(code).json({ success: false, error: msg }); }

    app.post("/api/checkpoint", async function (req, res) {
        try {
            const body = req.body || {};
            const sessionId = body.sessionId;
            if (!sessionId) return fail(res, 400, "sessionId is required");
            const ckpt = await checkpointSystem.create({
                sessionId: sessionId,
                messageId: body.messageId || null,
                label: body.label || null,
                kind: body.kind || "manual",
            });
            return ok(res, { checkpoint: ckpt });
        } catch (e) {
            log("[CheckpointRoutes] create failed:", e.message);
            return fail(res, 500, e.message);
        }
    });

    app.get("/api/checkpoints", function (req, res) {
        try {
            const sessionId = (req.query.sessionId || "").toString() || null;
            const limit = Math.max(1, Math.min(500, parseInt(req.query.limit, 10) || 50));
            const checkpoints = checkpointSystem.list({ sessionId: sessionId, limit: limit });
            return ok(res, { checkpoints: checkpoints, count: checkpoints.length });
        } catch (e) { return fail(res, 500, e.message); }
    });

    app.get("/api/checkpoint/:id", function (req, res) {
        try {
            const ckpt = checkpointSystem.get(req.params.id);
            if (!ckpt) return fail(res, 404, "Checkpoint not found");
            return ok(res, { checkpoint: ckpt });
        } catch (e) { return fail(res, 500, e.message); }
    });

    app.get("/api/checkpoint/:id/history-map", function (req, res) {
        try {
            const map = checkpointSystem.historyMap(req.params.id);
            if (!map) return fail(res, 404, "Checkpoint not found");
            return ok(res, { map: map });
        } catch (e) { return fail(res, 500, e.message); }
    });

    app.post("/api/checkpoint/:id/revert/stage", async function (req, res) {
        try {
            const staged = await revertSystem.stage(req.params.id);
            return ok(res, { staged: staged });
        } catch (e) {
            log("[CheckpointRoutes] stage failed:", e.message);
            return fail(res, 400, e.message);
        }
    });

    app.post("/api/checkpoint/:id/revert/apply", async function (req, res) {
        try {
            const body = req.body || {};
            const confirm = !!body.confirm;
            if (!confirm) return fail(res, 400, "Pass { confirm: true } to apply a revert.");
            const results = await revertSystem.apply(req.params.id, { confirm: true });
            return ok(res, { applied: true, results: results });
        } catch (e) {
            log("[CheckpointRoutes] apply failed:", e.message);
            return fail(res, 400, e.message);
        }
    });

    app.post("/api/checkpoint/:id/revert/discard", async function (req, res) {
        try {
            const result = await revertSystem.discard(req.params.id);
            return ok(res, result);
        } catch (e) { return fail(res, 400, e.message); }
    });

    app.delete("/api/checkpoint/:id", function (req, res) {
        try {
            const removed = checkpointSystem.delete(req.params.id);
            return ok(res, { removed: removed });
        } catch (e) { return fail(res, 500, e.message); }
    });

    log("[Checkpoint] Routes mounted (8 endpoints)");
    return { checkpointSystem: checkpointSystem, revertSystem: revertSystem };
}
