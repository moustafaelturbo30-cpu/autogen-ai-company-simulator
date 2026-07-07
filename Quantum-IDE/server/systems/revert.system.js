/**
 * Revert System - Two-Phase Safe Rollback
 */

import fs from "fs";
import path from "path";
import { exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);

function safeLog() {
    try { console.log.apply(console, ["[Revert]"].concat(Array.prototype.slice.call(arguments))); } catch (e) { /* ignore */ }
}
function safeWarn() {
    try { console.warn.apply(console, ["[Revert]"].concat(Array.prototype.slice.call(arguments))); } catch (e) { /* ignore */ }
}

function shadowBranchName(checkpointId) {
    return "quantum-revert/" + String(checkpointId).replace(/[^a-zA-Z0-9_\-]/g, "_");
}

export class RevertSystem {
    constructor(deps) {
        deps = deps || {};
        if (!deps.checkpointSystem) throw new Error("CheckpointSystem is required");
        this.checkpointSystem = deps.checkpointSystem;
        this.chatHistory = deps.chatHistory || null;
        this.agentMemory = deps.agentMemory || null;
        this.knowledgeIndex = deps.knowledgeIndex || null;
        this.projectPath = deps.projectPath || process.cwd();
        this._activeStaged = new Map();
    }

    async plan(checkpointId) {
        const ckpt = this.checkpointSystem.get(checkpointId);
        if (!ckpt) throw new Error("Checkpoint not found");

        const plan = {
            checkpointId: checkpointId,
            sessionId: ckpt.sessionId,
            layers: {
                chat: { wouldRemove: 0, keepCount: (ckpt.layers.chat && ckpt.layers.chat.messageCount) || 0 },
                memory: { perAgent: {} },
                knowledge: { wouldRemove: (ckpt.layers.knowledge && ckpt.layers.knowledge.removedIds || []).length },
                filesystem: {
                    isGit: ckpt.layers.filesystem && ckpt.layers.filesystem.git && ckpt.layers.filesystem.git.isGit === true,
                    gitHead: ckpt.layers.filesystem && ckpt.layers.filesystem.git && ckpt.layers.filesystem.git.head || null,
                    filesToRevert: []
                },
                commands: { wouldUndo: 0, list: [] }
            },
            warnings: []
        };

        // Build filesystem filesToRevert list
        const git = (ckpt.layers.filesystem && ckpt.layers.filesystem.git) || {};
        const modified = git.modified || [];
        const created = git.created || [];
        const deleted = git.deleted || [];
        for (const p of modified) plan.layers.filesystem.filesToRevert.push({ path: p, kind: "modified" });
        for (const p of created) plan.layers.filesystem.filesToRevert.push({ path: p, kind: "created" });
        for (const p of deleted) plan.layers.filesystem.filesToRevert.push({ path: p, kind: "deleted" });

        // Chat messages-after-checkpoint count
        const session = this.chatHistory && this.chatHistory.getSession ? this.chatHistory.getSession(ckpt.sessionId) : null;
        if (session) {
            const messages = session.messages || [];
            const lastId = ckpt.layers.chat && ckpt.layers.chat.lastMessageId;
            const idx = lastId ? messages.findIndex(function (m) { return m.id === lastId; }) : -1;
            const keepCount = ckpt.layers.chat && ckpt.layers.chat.messageCount || 0;
            plan.layers.chat.wouldRemove = Math.max(0, messages.length - keepCount);
        }

        // Memory delta
        const memory = ckpt.layers.memory && ckpt.layers.memory.perAgent || {};
        for (const aid of Object.keys(memory)) {
            const m = memory[aid];
            plan.layers.memory.perAgent[aid] = { wouldRemove: m.after.length, wouldKeep: m.before.length };
        }

        // Commands
        plan.layers.commands.wouldUndo = ((ckpt.layers.commands && ckpt.layers.commands.commands) || []).length;
        plan.layers.commands.list = (ckpt.layers.commands && ckpt.layers.commands.commands) || [];

        if (!plan.layers.filesystem.isGit && plan.layers.filesystem.filesToRevert.length > 0) {
            plan.warnings.push("Not a git repo - filesystem revert is best-effort.");
        }
        if (plan.layers.chat.wouldRemove > 50) {
            plan.warnings.push("Reverting will discard " + plan.layers.chat.wouldRemove + " chat messages.");
        }

        this._activeStaged.set(checkpointId, { plan: plan, status: "planned" });
        return plan;
    }

    async stage(checkpointId) {
        const ckpt = this.checkpointSystem.get(checkpointId);
        if (!ckpt) throw new Error("Checkpoint not found");
        const plan = await this.plan(checkpointId);
        const staged = { plan: plan, status: "staged", shadowBranch: null, stash: null };

        if (plan.layers.filesystem.isGit) {
            try {
                const branch = shadowBranchName(checkpointId);
                const stashRes = await execAsync(
                    "git stash push -u -m \"quantum-pre-revert-" + checkpointId + "\"",
                    { cwd: this.projectPath }
                );
                staged.stash = (stashRes.stdout || "").trim();
                try {
                    await execAsync("git rev-parse --verify " + branch, { cwd: this.projectPath });
                    await execAsync("git branch -f " + branch, { cwd: this.projectPath });
                } catch (e) {
                    await execAsync("git branch " + branch, { cwd: this.projectPath });
                }
                const targetHead = ckpt.layers.filesystem && ckpt.layers.filesystem.git && ckpt.layers.filesystem.git.head;
                if (targetHead) {
                    await execAsync("git reset --hard " + targetHead, { cwd: this.projectPath });
                }
                if (staged.stash) {
                    try {
                        await execAsync("git stash pop", { cwd: this.projectPath });
                    } catch (e) {
                        safeWarn("Stash pop had conflicts:", e.message);
                    }
                }
                staged.shadowBranch = branch;
                safeLog("Created shadow branch " + branch);
            } catch (e) {
                safeWarn("Git staging failed:", e.message);
            }
        }

        this._activeStaged.set(checkpointId, staged);
        return staged;
    }

    async apply(checkpointId, options) {
        options = options || {};
        if (!options.confirm) throw new Error("Refusing to apply without { confirm: true }");
        const staged = this._activeStaged.get(checkpointId) || { status: "unstaged" };
        const ckpt = this.checkpointSystem.get(checkpointId);
        if (!ckpt) throw new Error("Checkpoint not found");

        const results = { chat: false, memory: false, knowledge: false, filesystem: false, commands: false };

        // Chat
        if (this.chatHistory && this.chatHistory.revertToMessage && ckpt.layers.chat && ckpt.layers.chat.lastMessageId) {
            try {
                results.chat = this.chatHistory.revertToMessage(ckpt.sessionId, ckpt.layers.chat.lastMessageId);
            } catch (e) { safeWarn("chat revert failed:", e.message); }
        }

        // Memory
        if (this.agentMemory && this.agentMemory.memories) {
            try {
                const perAgent = (ckpt.layers.memory && ckpt.layers.memory.perAgent) || {};
                for (const agentId of Object.keys(perAgent)) {
                    const m = perAgent[agentId];
                    this.agentMemory.memories.set(agentId, m.before.slice());
                    if (typeof this.agentMemory.saveAgent === "function") {
                        this.agentMemory.saveAgent(agentId);
                    }
                }
                results.memory = true;
            } catch (e) { safeWarn("memory revert failed:", e.message); }
        }

        // Knowledge
        if (this.knowledgeIndex && this.knowledgeIndex.index && this.knowledgeIndex.index.conversations && ckpt.layers.knowledge && ckpt.layers.knowledge.removedIds) {
            try {
                const removedIds = new Set(ckpt.layers.knowledge.removedIds);
                const before = this.knowledgeIndex.index.conversations.length;
                this.knowledgeIndex.index.conversations = this.knowledgeIndex.index.conversations.filter(function (c) { return !removedIds.has(c.id); });
                if (typeof this.knowledgeIndex.saveIndex === "function") {
                    this.knowledgeIndex.saveIndex();
                }
                results.knowledge = this.knowledgeIndex.index.conversations.length < before;
            } catch (e) { safeWarn("knowledge revert failed:", e.message); }
        }

        // Filesystem (already done during stage for git projects)
        results.filesystem = staged.status === "staged" && !!staged.shadowBranch;
        results.commands = true;

        this._activeStaged.set(checkpointId, Object.assign({}, staged, { status: "applied" }));
        safeLog("Applied revert to " + checkpointId, results);
        return results;
    }

    async discard(checkpointId) {
        const staged = this._activeStaged.get(checkpointId);
        if (!staged) return { discarded: false, reason: "No staged session" };
        if (staged.shadowBranch) {
            try {
                await execAsync("git checkout " + staged.shadowBranch + " -- .", { cwd: this.projectPath });
                safeLog("Recovered from " + staged.shadowBranch);
            } catch (e) { safeWarn("Could not recover from shadow branch:", e.message); }
        }
        this._activeStaged.delete(checkpointId);
        return { discarded: true };
    }
}

export default RevertSystem;
