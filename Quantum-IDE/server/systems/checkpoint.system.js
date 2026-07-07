/**
 * Checkpoint System - Professional-Grade Transactional Memory
 * Multi-layer snapshot + journaling for safe agent rollback.
 */

import fs from "fs";
import fse from "fs-extra";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function getRootDir() {
    if (process.env.QUANTUM_DATA_DIR) return process.env.QUANTUM_DATA_DIR;
    if (process.env.USER_DATA_PATH) {
        return path.join(process.env.USER_DATA_PATH, "server-data", "checkpoints");
    }
    return path.join(process.cwd(), "server", "data", "checkpoints");
}

const CHECKPOINTS_DIR = getRootDir();
const JOURNAL_PATH = path.join(CHECKPOINTS_DIR, "..", "checkpoints.journal");
const INDEX_PATH = path.join(CHECKPOINTS_DIR, "_index.json");

function ensureDir() {
    try { fse.ensureDirSync(CHECKPOINTS_DIR); } catch (e) { /* ignore */ }
    try { fse.ensureDirSync(path.dirname(JOURNAL_PATH)); } catch (e) { /* ignore */ }
}

function shortHash(input) {
    return crypto.createHash("sha256").update(String(input)).digest("hex").substring(0, 10);
}

function safeId() {
    return "ckpt_" + Date.now() + "_" + crypto.randomBytes(3).toString("hex");
}

function safeReadJson(file, fallback = null) {
    try {
        if (!fs.existsSync(file)) return fallback;
        const raw = fs.readFileSync(file, "utf8");
        return JSON.parse(raw);
    } catch (e) {
        return fallback;
    }
}

function atomicWriteJson(file, data) {
    ensureDir();
    const tmp = file + ".tmp." + process.pid + "." + Date.now();
    try {
        fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
        fs.renameSync(tmp, file);
        return true;
    } catch (e) {
        try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch { /* ignore */ }
        return false;
    }
}

function appendJournal(entry) {
    ensureDir();
    try {
        const line = JSON.stringify(Object.assign({}, entry, { journalTs: Date.now() })) + "\n";
        fs.appendFileSync(JOURNAL_PATH, line);
    } catch (e) {
        console.error("[Checkpoint] Journal append failed:", e.message);
    }
}

// ===== Layer capture =====

function captureChatLayer(chatHistory, sessionId, upToMessageId = null) {
    const session = chatHistory && chatHistory.getSession ? chatHistory.getSession(sessionId) : null;
    if (!session) return { messages: [], messageCount: 0, lastMessageId: null };
    let messages = session.messages || [];
    if (upToMessageId) {
        const idx = messages.findIndex(function (m) { return m.id === upToMessageId; });
        if (idx !== -1) messages = messages.slice(0, idx + 1);
    }
    return {
        messages: messages.map(function (m) {
            return {
                id: m.id, role: m.role, content: m.content,
                timestamp: m.timestamp, metadata: m.metadata || {}
            };
        }),
        messageCount: messages.length,
        lastMessageId: messages.length ? messages[messages.length - 1].id : null,
    };
}

async function captureMemoryLayer(agentMemory, checkpointTs) {
    if (!agentMemory || !agentMemory.memories) {
        return { perAgent: {}, capturedAt: checkpointTs };
    }
    const perAgent = {};
    for (const [agentId, memories] of agentMemory.memories) {
        perAgent[agentId] = {
            before: memories.filter(function (m) { return (m.timestamp || 0) <= checkpointTs; }),
            after: memories.filter(function (m) { return (m.timestamp || 0) > checkpointTs; }),
        };
    }
    return { perAgent: perAgent, capturedAt: checkpointTs };
}

function captureKnowledgeLayer(knowledgeIndex, sessionId) {
    if (!knowledgeIndex || !knowledgeIndex.index) {
        return { conversations: [], removedIds: [] };
    }
    const all = knowledgeIndex.index.conversations || [];
    const filtered = all.filter(function (c) { return c.sessionId !== sessionId; });
    return {
        removedIds: all.filter(function (c) { return c.sessionId === sessionId; }).map(function (c) { return c.id || c; }),
        capturedAt: Date.now(),
        kept: filtered.length,
    };
}

async function captureFilesystemLayer(projectPath) {
    const root = projectPath || process.cwd();
    const gitInfo = await safeGitSnapshot(root);
    const fileHashes = {};
    try {
        const files = gitInfo.trackedFiles || [];
        for (const rel of files) {
            const abs = path.join(root, rel);
            if (fs.existsSync(abs)) fileHashes[rel] = hashFile(abs);
        }
    } catch (e) { /* ignore */ }
    return { projectPath: root, git: gitInfo, fileHashes: fileHashes, capturedAt: Date.now() };
}

function hashFile(absPath) {
    try {
        const buf = fs.readFileSync(absPath);
        return {
            sha256: crypto.createHash("sha256").update(buf).digest("hex"),
            size: buf.length,
            mtime: fs.statSync(absPath).mtimeMs,
        };
    } catch (e) {
        return { error: e.message };
    }
}

async function safeGitSnapshot(root) {
    try {
        await execAsync("git rev-parse --is-inside-work-tree", { cwd: root });
    } catch (e) {
        return { isGit: false, trackedFiles: [] };
    }
    try {
        const headRes = await execAsync("git rev-parse HEAD", { cwd: root });
        const statusRes = await execAsync("git status --porcelain", { cwd: root });
        const lsRes = await execAsync("git ls-files", { cwd: root });
        const head = headRes.stdout;
        const status = statusRes.stdout;
        const lsFiles = lsRes.stdout;
        const modified = [];
        const created = [];
        const deleted = [];
        for (const line of status.split("\n")) {
            if (!line.trim()) continue;
            const xy = line.substring(0, 2);
            const file = line.substring(3).trim();
            if (xy.includes("M") || xy === " M" || xy === "MM") modified.push(file);
            else if (xy === "??" || xy.includes("A")) created.push(file);
            else if (xy.includes("D")) deleted.push(file);
        }
        return {
            isGit: true,
            head: (head || "").trim(),
            modified: modified,
            created: created,
            deleted: deleted,
            trackedFiles: lsFiles.split("\n").filter(Boolean),
        };
    } catch (e) {
        return { isGit: false, error: e.message, trackedFiles: [] };
    }
}

function captureCommandsLayer(commandsList) {
    return { commands: Array.isArray(commandsList) ? commandsList.slice() : [] };
}

// ===== Main class =====

export class CheckpointSystem {
    constructor(deps) {
        deps = deps || {};
        this.chatHistory = deps.chatHistory || null;
        this.agentMemory = deps.agentMemory || null;
        this.knowledgeIndex = deps.knowledgeIndex || null;
        this.projectPath = deps.projectPath || null;
        this._commandsBuffer = new Map();
        this._index = this._loadIndex();
    }

    _loadIndex() {
        const data = safeReadJson(INDEX_PATH, null);
        if (data && Array.isArray(data.checkpoints)) return data;
        const replayed = this._replayJournal();
        if (replayed.length) {
            atomicWriteJson(INDEX_PATH, { version: "1.0", checkpoints: replayed });
            return { version: "1.0", checkpoints: replayed };
        }
        return { version: "1.0", checkpoints: [] };
    }

    _saveIndex() { atomicWriteJson(INDEX_PATH, this._index); }

    _replayJournal() {
        try {
            if (!fs.existsSync(JOURNAL_PATH)) return [];
            const raw = fs.readFileSync(JOURNAL_PATH, "utf8");
            const lines = raw.split("\n").filter(Boolean);
            const checkpoints = [];
            for (const line of lines) {
                try {
                    const entry = JSON.parse(line);
                    if (entry.type === "create" && entry.checkpoint) {
                        const existing = checkpoints.findIndex(function (c) { return c.id === entry.checkpoint.id; });
                        if (existing >= 0) checkpoints[existing] = entry.checkpoint;
                        else checkpoints.push(entry.checkpoint);
                    } else if (entry.type === "delete" && entry.id) {
                        const i = checkpoints.findIndex(function (c) { return c.id === entry.id; });
                        if (i >= 0) checkpoints.splice(i, 1);
                    }
                } catch (e) { /* skip */ }
            }
            return checkpoints.sort(function (a, b) { return b.createdAt - a.createdAt; });
        } catch (e) { return []; }
    }

    async create(opts) {
        opts = opts || {};
        const sessionId = opts.sessionId;
        if (!sessionId) throw new Error("sessionId is required");
        const messageId = opts.messageId || null;
        const label = opts.label || null;
        const kind = opts.kind || "manual";
        const ckptId = safeId();
        const now = Date.now();
        const chatLayer = captureChatLayer(this.chatHistory, sessionId, messageId);
        const checkpointTs = chatLayer.messages.length
            ? chatLayer.messages[chatLayer.messages.length - 1].timestamp
            : now;
        const memoryLayer = await captureMemoryLayer(this.agentMemory, checkpointTs);
        const knowledgeLayer = captureKnowledgeLayer(this.knowledgeIndex, sessionId);
        const filesystemLayer = await captureFilesystemLayer(this.projectPath);
        const commandsLayer = captureCommandsLayer(this._commandsBuffer.get(sessionId) || []);
        const checkpoint = {
            id: ckptId,
            sessionId: sessionId,
            createdAt: now,
            checkpointTs: checkpointTs,
            label: label || (kind === "auto" ? "auto" : "checkpoint"),
            kind: kind,
            layers: {
                chat: chatLayer,
                memory: memoryLayer,
                knowledge: knowledgeLayer,
                filesystem: filesystemLayer,
                commands: commandsLayer,
            },
            size: {
                messages: chatLayer.messageCount,
                filesTracked: Object.keys(filesystemLayer.fileHashes || {}).length,
                filesModified: (filesystemLayer.git && filesystemLayer.git.modified && filesystemLayer.git.modified.length) || 0,
                filesCreated: (filesystemLayer.git && filesystemLayer.git.created && filesystemLayer.git.created.length) || 0,
                filesDeleted: (filesystemLayer.git && filesystemLayer.git.deleted && filesystemLayer.git.deleted.length) || 0,
                commands: commandsLayer.commands.length,
            },
            status: "committed",
        };
        ensureDir();
        const snapPath = path.join(CHECKPOINTS_DIR, ckptId + ".json");
        if (!atomicWriteJson(snapPath, checkpoint)) {
            throw new Error("Failed to persist checkpoint snapshot");
        }
        this._index.checkpoints.unshift(checkpoint);
        this._saveIndex();
        appendJournal({ type: "create", checkpoint: checkpoint });
        if (kind === "manual") this._commandsBuffer.set(sessionId, []);
        console.log("[Checkpoint] Created " + ckptId + " for " + sessionId + " (" + checkpoint.size.messages + " msgs)");
        return checkpoint;
    }

    list(opts) {
        opts = opts || {};
        const sessionId = opts.sessionId || null;
        const limit = opts.limit || 50;
        let list = this._index.checkpoints || [];
        if (sessionId) list = list.filter(function (c) { return c.sessionId === sessionId; });
        return list
            .sort(function (a, b) { return b.createdAt - a.createdAt; })
            .slice(0, limit)
            .map(function (c) {
                return {
                    id: c.id,
                    sessionId: c.sessionId,
                    createdAt: c.createdAt,
                    label: c.label,
                    kind: c.kind,
                    size: c.size,
                    status: c.status,
                };
            });
    }

    get(checkpointId) {
        const fromIndex = this._index.checkpoints.find(function (c) { return c.id === checkpointId; });
        if (!fromIndex) return null;
        const snapPath = path.join(CHECKPOINTS_DIR, checkpointId + ".json");
        const fresh = safeReadJson(snapPath, null);
        return fresh || fromIndex;
    }

    historyMap(checkpointId) {
        const ckpt = this.get(checkpointId);
        if (!ckpt) return null;
        const fs_ = (ckpt.layers.filesystem && ckpt.layers.filesystem.git) || {};
        const memoryPerAgent = {};
        const memoryLayer = ckpt.layers.memory || {};
        for (const aid of Object.keys(memoryLayer.perAgent || {})) {
            const m = memoryLayer.perAgent[aid];
            memoryPerAgent[aid] = { before: m.before.length, after: m.after.length };
        }
        return {
            id: ckpt.id,
            sessionId: ckpt.sessionId,
            createdAt: ckpt.createdAt,
            label: ckpt.label,
            layers: {
                chat: {
                    messagesAtCheckpoint: (ckpt.layers.chat && ckpt.layers.chat.messageCount) || 0,
                    lastMessageId: (ckpt.layers.chat && ckpt.layers.chat.lastMessageId) || null,
                },
                memory: { perAgent: memoryPerAgent },
                knowledge: { removed: (ckpt.layers.knowledge && ckpt.layers.knowledge.removedIds || []).length },
                filesystem: {
                    gitHead: fs_.head || null,
                    modified: fs_.modified || [],
                    created: fs_.created || [],
                    deleted: fs_.deleted || [],
                    isGit: fs_.isGit === true,
                },
                commands: {
                    count: ((ckpt.layers.commands && ckpt.layers.commands.commands) || []).length,
                    list: ((ckpt.layers.commands && ckpt.layers.commands.commands) || []).slice(0, 10),
                },
            },
        };
    }

    recordCommand(sessionId, commandEntry) {
        if (!sessionId) return;
        const list = this._commandsBuffer.get(sessionId) || [];
        list.push(Object.assign({}, commandEntry, { ts: Date.now() }));
        this._commandsBuffer.set(sessionId, list);
    }

    delete(checkpointId) {
        const snapPath = path.join(CHECKPOINTS_DIR, checkpointId + ".json");
        try { if (fs.existsSync(snapPath)) fs.unlinkSync(snapPath); } catch (e) { /* ignore */ }
        this._index.checkpoints = this._index.checkpoints.filter(function (c) { return c.id !== checkpointId; });
        this._saveIndex();
        appendJournal({ type: "delete", id: checkpointId });
        return true;
    }

    purgeSession(sessionId) {
        const removed = [];
        for (const ckpt of [].concat(this._index.checkpoints)) {
            if (ckpt.sessionId === sessionId) {
                this.delete(ckpt.id);
                removed.push(ckpt.id);
            }
        }
        return removed;
    }
}

export { CHECKPOINTS_DIR, JOURNAL_PATH };
export default CheckpointSystem;
