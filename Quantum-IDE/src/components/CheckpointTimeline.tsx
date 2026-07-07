// ═══════════════════════════════════════════════════════════════════
// ⚡ Quantum Checkpoint — Frontend Timeline Modal
// ═══════════════════════════════════════════════════════════════════
// Drop-in TSX for the Quantum IDE frontend (Electron + React Webview).
// Opens when the user clicks the "↑ revert" arrow on a chat message.
// Shows: (a) checkpoint preview, (b) timeline of recent checkpoints,
// (c) one-click "Revert To Here" or "Cancel".
//
// Wired to: POST /api/checkpoint, /api/checkpoints, /api/checkpoint/:id/history-map,
//            POST /api/checkpoint/:id/revert/stage + /apply + /discard.
// ═══════════════════════════════════════════════════════════════════

import React, { useEffect, useMemo, useRef, useState } from "react";
import { chatService } from "../services/chatService"; // assumes the existing service module

// ----- Inline types -----

export interface CheckpointSummary {
    id: string;
    sessionId: string;
    createdAt: number;
    label: string;
    kind: "manual" | "auto";
    size: {
        messages: number;
        filesTracked: number;
        filesModified: number;
        filesCreated: number;
        filesDeleted: number;
        commands: number;
    };
    status: string;
}

export interface HistoryMap {
    id: string;
    sessionId: string;
    createdAt: number;
    label: string;
    layers: {
        chat: { messagesAtCheckpoint: number; lastMessageId: string | null };
        memory: { perAgent: Record<string, { before: number; after: number }> };
        knowledge: { removed: number };
        filesystem: {
            gitHead: string | null;
            modified: string[];
            created: string[];
            deleted: string[];
            isGit: boolean;
        };
        commands: { count: number; list: string[] };
    };
}

interface Phase { status: "idle" | "planning" | "staging" | "applied" | "discarded" | "error"; message?: string; }

interface Props {
    open: boolean;
    sessionId: string;
    targetMessageId: string;          // الـ message اللي الـ user دوس على revert عنده
    onClose: () => void;
    onReverted?: () => void;          // callback بعد apply ناجح (rebuild messages list)
}

// ----- API helpers -----

async function listCheckpoints(sessionId: string): Promise<CheckpointSummary[]> {
    const r = await fetch(`/api/checkpoints?sessionId=${encodeURIComponent(sessionId)}&limit=20`);
    const j = await r.json();
    return (j && j.checkpoints) || [];
}

async function fetchHistoryMap(checkpointId: string): Promise<HistoryMap | null> {
    const r = await fetch(`/api/checkpoint/${encodeURIComponent(checkpointId)}/history-map`);
    const j = await r.json();
    return (j && j.map) || null;
}

async function createCheckpoint(
    sessionId: string,
    opts: { messageId?: string; label?: string; kind?: "manual" | "auto" } = {}
): Promise<CheckpointSummary> {
    const r = await fetch("/api/checkpoint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, kind: "manual", ...opts }),
    });
    const j = await r.json();
    if (!j.success) throw new Error(j.error || "Checkpoint failed");
    return j.checkpoint as CheckpointSummary;
}

async function stageRevert(checkpointId: string): Promise<any> {
    const r = await fetch(`/api/checkpoint/${encodeURIComponent(checkpointId)}/revert/stage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
    });
    const j = await r.json();
    if (!j.success) throw new Error(j.error || "Stage failed");
    return j.staged;
}

async function applyRevert(checkpointId: string): Promise<any> {
    const r = await fetch(`/api/checkpoint/${encodeURIComponent(checkpointId)}/revert/apply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: true }),
    });
    const j = await r.json();
    if (!j.success) throw new Error(j.error || "Apply failed");
    return j.results;
}

async function discardRevert(checkpointId: string): Promise<any> {
    const r = await fetch(`/api/checkpoint/${encodeURIComponent(checkpointId)}/revert/discard`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
    });
    return r.json();
}

// ----- Inline styles (no external CSS dependency) -----

const styles: Record<string, React.CSSProperties> = {
    overlay: {
        position: "fixed", inset: 0,
        background: "rgba(0,0,0,0.55)",
        display: "flex", alignItems: "center", justifyContent: "center",
        zIndex: 9999, backdropFilter: "blur(2px)",
    },
    modal: {
        width: "min(720px, 92vw)",
        maxHeight: "86vh", overflowY: "auto",
        background: "var(--vscode-editor-background, #1e1e1e)",
        color: "var(--vscode-editor-foreground, #ddd)",
        border: "1px solid var(--vscode-widget-border, #444)",
        borderRadius: 8, padding: 18, fontFamily: "inherit", fontSize: 13,
        boxShadow: "0 12px 40px rgba(0,0,0,0.5)",
    },
    header: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
    title: { fontSize: 14, fontWeight: 600, margin: 0 },
    close: { background: "transparent", border: "none", color: "inherit", cursor: "pointer", fontSize: 16 },
    section: { marginTop: 12, padding: 10, background: "rgba(255,255,255,0.04)", borderRadius: 6 },
    row: { display: "flex", justifyContent: "space-between", padding: "4px 0", fontSize: 12 },
    label: { opacity: 0.7 },
    value: { fontFamily: "monospace" },
    timeline: { display: "flex", flexDirection: "column", gap: 6, maxHeight: 220, overflowY: "auto" },
    tlItem: (selected: boolean): React.CSSProperties => ({
        display: "flex", alignItems: "center", gap: 8,
        padding: "6px 8px", borderRadius: 4,
        cursor: "pointer",
        background: selected ? "var(--vscode-list-activeSelectionBackground, #094771)" : "transparent",
        border: "1px solid var(--vscode-widget-border, #333)",
        fontSize: 12,
    }),
    dot: (kind: string): React.CSSProperties => ({
        width: 8, height: 8, borderRadius: "50%",
        background: kind === "manual" ? "#4ec9b0" : "#888",
        flex: "0 0 auto",
    }),
    actions: { display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 },
    btn: (variant: "primary" | "secondary" | "danger"): React.CSSProperties => ({
        padding: "6px 14px", borderRadius: 4, fontSize: 12, cursor: "pointer",
        background: variant === "primary" ? "#0e639c"
            : variant === "danger" ? "#a1260d"
            : "transparent",
        color: variant === "secondary" ? "inherit" : "#fff",
        border: variant === "secondary" ? "1px solid var(--vscode-widget-border, #555)" : "none",
    }),
    warn: { color: "#d7ba7d", fontSize: 11, marginTop: 6 },
    phaseBox: { padding: 8, borderRadius: 4, background: "rgba(0,122,204,0.15)", fontSize: 12, marginTop: 8 },
    errorBox: { padding: 8, borderRadius: 4, background: "rgba(204,0,0,0.2)", color: "#f48771", fontSize: 12, marginTop: 8 },
};

// ----- Component -----

export const CheckpointTimeline: React.FC<Props> = ({ open, sessionId, targetMessageId, onClose, onReverted }) => {
    const [checkpoints, setCheckpoints] = useState<CheckpointSummary[]>([]);
    const [selected, setSelected] = useState<CheckpointSummary | null>(null);
    const [historyMap, setHistoryMap] = useState<HistoryMap | null>(null);
    const [phase, setPhase] = useState<Phase>({ status: "idle" });
    const [confirmArmed, setConfirmArmed] = useState(false);
    const overlayRef = useRef<HTMLDivElement>(null);

    // Load checkpoints on open
    useEffect(() => {
        if (!open) return;
        let cancelled = false;
        setPhase({ status: "planning" });
        listCheckpoints(sessionId)
            .then((list) => {
                if (cancelled) return;
                setCheckpoints(list);
                // pick newest by default (or one whose targetMessageId matches; server resolves by session for now)
                setSelected(list[0] || null);
                setPhase({ status: "idle" });
            })
            .catch((e) => { if (!cancelled) setPhase({ status: "error", message: e.message }); });
        return () => { cancelled = true; };
    }, [open, sessionId]);

    // Refresh history map when selection changes
    useEffect(() => {
        if (!selected) { setHistoryMap(null); return; }
        let cancelled = false;
        fetchHistoryMap(selected.id)
            .then((m) => { if (!cancelled) setHistoryMap(m); })
            .catch(() => { if (!cancelled) setHistoryMap(null); });
        return () => { cancelled = true; };
    }, [selected?.id]);

    // ESC to close
    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open, onClose]);

    const newCheckpoint = async () => {
        try {
            setPhase({ status: "planning" });
            const ckpt = await createCheckpoint(sessionId, { messageId: targetMessageId, label: "Revert anchor" });
            setCheckpoints((prev) => [ckpt, ...prev]);
            setSelected(ckpt);
            setPhase({ status: "idle" });
        } catch (e: any) {
            setPhase({ status: "error", message: e.message });
        }
    };

    const doRevert = async () => {
        if (!selected) return;
        try {
            setPhase({ status: "staging" });
            await stageRevert(selected.id);
            setPhase({ status: "staging", message: "Staged. Applying..." });
            await applyRevert(selected.id);
            setPhase({ status: "applied" });
            onReverted?.();
            setTimeout(() => onClose(), 900);
        } catch (e: any) {
            // Try discard on failure
            try { await discardRevert(selected.id); } catch {}
            setPhase({ status: "error", message: e.message });
        }
    };

    const discard = async () => {
        if (!selected) return;
        try { await discardRevert(selected.id); } catch {}
        setPhase({ status: "discarded" });
        setTimeout(() => onClose(), 500);
    };

    const formatTime = (ts: number) => {
        try { return new Date(ts).toLocaleString(); } catch { return String(ts); }
    };

    if (!open) return null;

    return (
        <div ref={overlayRef} style={styles.overlay} onClick={(e) => { if (e.target === overlayRef.current) onClose(); }}>
            <div style={styles.modal}>
                <div style={styles.header}>
                    <h3 style={styles.title}>⏪ Checkpoint & Revert Timeline</h3>
                    <button style={styles.close} onClick={onClose} aria-label="Close">✕</button>
                </div>

                {/* Section 1 — preview of selected checkpoint */}
                {selected && historyMap && (
                    <div style={styles.section}>
                        <div style={{ ...styles.row, fontWeight: 600 }}>
                            <span>Snapshot</span>
                            <span>{selected.label} · {formatTime(selected.createdAt)}</span>
                        </div>
                        <div style={styles.row}>
                            <span style={styles.label}>Chat messages kept</span>
                            <span style={styles.value}>{historyMap.layers.chat.messagesAtCheckpoint}</span>
                        </div>
                        <div style={styles.row}>
                            <span style={styles.label}>Agent memories per agent</span>
                            <span style={styles.value}>
                                {Object.entries(historyMap.layers.memory.perAgent)
                                    .map(([k, v]) => `${k}:${v.before}+${v.after}`)
                                    .join(" · ") || "—"}
                            </span>
                        </div>
                        <div style={styles.row}>
                            <span style={styles.label}>Knowledge entries affected</span>
                            <span style={styles.value}>{historyMap.layers.knowledge.removed}</span>
                        </div>
                        <div style={styles.row}>
                            <span style={styles.label}>Filesystem (git)</span>
                            <span style={styles.value}>
                                {historyMap.layers.filesystem.isGit
                                    ? `+${historyMap.layers.filesystem.created.length} ~${historyMap.layers.filesystem.modified.length} -${historyMap.layers.filesystem.deleted.length}`
                                    : "non-git (best-effort)"}
                            </span>
                        </div>
                        <div style={styles.row}>
                            <span style={styles.label}>Commands buffered</span>
                            <span style={styles.value}>{historyMap.layers.commands.count}</span>
                        </div>
                        {historyMap.layers.filesystem.modified.length > 0 && (
                            <div style={styles.warn}>
                                ⚠ {historyMap.layers.filesystem.modified.length} file(s) will be reset.
                            </div>
                        )}
                    </div>
                )}

                {/* Section 2 — timeline list */}
                <div style={styles.section}>
                    <div style={{ ...styles.row, fontWeight: 600, marginBottom: 6 }}>
                        <span>Timeline ({checkpoints.length})</span>
                        <button style={styles.btn("secondary")} onClick={newCheckpoint}>
                            + Snapshot here
                        </button>
                    </div>
                    {checkpoints.length === 0 && (
                        <div style={{ ...styles.warn, marginTop: 0 }}>
                            No checkpoints yet. Click <em>Snapshot here</em> to create one before reverting.
                        </div>
                    )}
                    <div style={styles.timeline}>
                        {checkpoints.map((c) => (
                            <div
                                key={c.id}
                                style={styles.tlItem(selected?.id === c.id)}
                                onClick={() => setSelected(c)}
                            >
                                <span style={styles.dot(c.kind)} />
                                <span style={{ flex: 1 }}>{c.label}</span>
                                <span style={{ opacity: 0.6, fontSize: 11 }}>{formatTime(c.createdAt)}</span>
                                <span style={{ opacity: 0.6, fontSize: 11 }}>· {c.size.messages}m</span>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Section 3 — status & phase */}
                {phase.status !== "idle" && (
                    <div style={phase.status === "error" ? styles.errorBox : styles.phaseBox}>
                        {phase.status === "planning" && "Loading…"}
                        {phase.status === "staging" && (phase.message || "Staging revert…")}
                        {phase.status === "applied" && "✅ Reverted successfully."}
                        {phase.status === "discarded" && "Revert discarded."}
                        {phase.status === "error" && `❌ ${phase.message}`}
                    </div>
                )}

                {/* Section 4 — confirm + actions */}
                <div style={{ marginTop: 12 }}>
                    <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                        <input
                            type="checkbox"
                            checked={confirmArmed}
                            onChange={(e) => setConfirmArmed(e.target.checked)}
                        />
                        I understand this will discard chat messages and reset files.
                    </label>
                </div>

                <div style={styles.actions}>
                    <button style={styles.btn("secondary")} onClick={discard} disabled={!selected}>
                        Discard
                    </button>
                    <button style={styles.btn("secondary")} onClick={onClose}>
                        Cancel
                    </button>
                    <button
                        style={styles.btn("danger")}
                        onClick={doRevert}
                        disabled={!selected || !confirmArmed || phase.status === "staging"}
                    >
                        Revert to here
                    </button>
                </div>
            </div>
        </div>
    );
};

export default CheckpointTimeline;
