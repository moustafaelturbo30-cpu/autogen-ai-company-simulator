import React, { useState, useEffect, useRef, useMemo } from 'react';
import { AgentActivityCard } from './AgentActivityCard';
import { SafeMessage } from './SafeMessage';
import { ChevronRight, ChevronDown } from 'lucide-react';

// ─── Shared CSS injected once ───────────────────────────────────────────────
const SHARED_CSS = `
  .aq-summary::-webkit-details-marker { display: none !important; }
  .aq-summary { list-style: none !important; }
  .aq-details > summary { outline: none; }
  @keyframes aq-spin { to { transform: rotate(360deg); } }
`;

// ─── Design tokens ───────────────────────────────────────────────────────────
const T = {
    groupFg:   '#cccccc',
    mutedFg:   '#858585',
    accentFg:  '#60a5fa',
    fontSize:  '12.5px',
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
};

// ─── Category helper ─────────────────────────────────────────────────────────
type Cat = 'explore' | 'command' | 'edit' | 'thinking' | 'text';

function getCategory(part: any): Cat {
    if (part.type === 'thinking') return 'thinking';
    if (part.type === 'text')     return 'text';
    const t = part.data?.type || '';
    if (['agent_analyzed', 'agent_searched', 'agent_web_search', 'agent_dir_listed'].includes(t)) return 'explore';
    if (t === 'cmd_output') return 'command';
    if (['agent_edited', 'agent_created', 'agent_deleted', 'agent_renamed', 'agent_copied', 'plan_document'].includes(t)) return 'edit';
    return 'edit';
}

// ─── Grouping ─────────────────────────────────────────────────────────────────
interface FlatItem  { kind: 'flat';    part: any }
interface Group     { kind: 'group';   cat: 'explore' | 'command'; items: any[] }
interface ThinkItem { kind: 'think';   part: any; idx: number }
interface TextItem  { kind: 'text';    part: any; idx: number }

type StreamItem = FlatItem | Group | ThinkItem | TextItem;

function buildStream(dedupedParts: any[]): StreamItem[] {
    const result: StreamItem[] = [];
    let buf: { cat: 'explore' | 'command'; items: any[] } | null = null;

    const flush = () => {
        if (!buf) return;
        result.push({ kind: 'group', cat: buf.cat, items: buf.items });
        buf = null;
    };

    dedupedParts.forEach((part, idx) => {
        const cat = getCategory(part);

        if (cat === 'thinking') { flush(); result.push({ kind: 'think', part, idx }); return; }
        if (cat === 'text')     { flush(); result.push({ kind: 'text',  part, idx }); return; }
        if (cat === 'edit')     { flush(); result.push({ kind: 'flat',  part });       return; }

        // explore or command — try to group consecutively
        if (buf && buf.cat === cat) {
            buf.items.push(part);
        } else {
            flush();
            buf = { cat: cat as 'explore' | 'command', items: [part] };
        }
    });

    flush();
    return result;
}

// ─── Thinking block ───────────────────────────────────────────────────────────
const ThinkingBlock = ({ part, agentColor, isAgentWorking }: any) => {
    const [isOpen, setIsOpen] = useState(!!isAgentWorking);
    const doneRef   = useRef(false);
    const toggleRef = useRef(false);

    useEffect(() => {
        if (!isAgentWorking && !doneRef.current) {
            doneRef.current = true;
            if (!toggleRef.current) setIsOpen(false);
        } else if (isAgentWorking && !doneRef.current && !toggleRef.current) {
            setIsOpen(true);
        }
    }, [isAgentWorking]);

    return (
        <details
            open={isOpen}
            className="aq-details"
            onToggle={(e) => {
                if (e.target === e.currentTarget) {
                    toggleRef.current = true;
                    setIsOpen((e.currentTarget as HTMLDetailsElement).open);
                }
            }}
            style={{ outline: 'none', marginBottom: '2px' }}
        >
            <summary
                className="aq-summary"
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    cursor: 'pointer',
                    userSelect: 'none',
                    fontSize: T.fontSize,
                    fontFamily: T.fontFamily,
                    color: T.mutedFg,
                    padding: '3px 6px',
                    borderRadius: '4px',
                    listStyle: 'none',
                }}
                onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.04)'}
                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
            >
                <span style={{ color: T.mutedFg, fontFamily: T.fontFamily }}>Thought for 1s</span>
                <ChevronRight
                    size={12}
                    style={{
                        color: T.mutedFg,
                        transform: isOpen ? 'rotate(90deg)' : 'rotate(0deg)',
                        transition: 'transform 0.15s ease',
                        flexShrink: 0,
                    }}
                />
            </summary>
            <div style={{
                padding: '6px 12px',
                margin: '2px 0 4px 20px',
                fontSize: '12px',
                color: '#cbd5e1',
                whiteSpace: 'pre-wrap',
                fontFamily: 'var(--vscode-editor-font-family, Menlo, Monaco, Consolas, "Courier New", monospace)',
                maxHeight: '220px',
                overflowY: 'auto',
                borderLeft: `2px solid ${agentColor || '#8b5cf6'}55`,
                lineHeight: '1.6',
            }}>
                {part.content}
            </div>
        </details>
    );
};

// ─── Group block ──────────────────────────────────────────────────────────────
const GroupBlock = ({ cat, items, agentColor, onOpenFile, isMessageStreaming }: {
    cat: 'explore' | 'command';
    items: any[];
    agentColor: string;
    onOpenFile?: (path: string) => void;
    isMessageStreaming?: boolean;
}) => {
    const isSingle = items.length === 1;
    const [isOpen, setIsOpen] = useState(isSingle ? true : false);

    // Build summary label
    const label = useMemo(() => {
        if (cat === 'command') {
            if (isSingle) {
                // Show full command inline
                const cmd = items[0]?.data?.command || items[0]?.data?.text || '';
                const truncated = cmd.length > 120 ? cmd.slice(0, 120) + '…' : cmd;
                return `Ran ${truncated}`;
            }
            return `Ran ${items.length} command${items.length > 1 ? 's' : ''}`;
        }
        // explore
        let files = 0, searches = 0, dirs = 0;
        items.forEach(it => {
            const t = it?.data?.type || '';
            if (t === 'agent_analyzed') files++;
            else if (t === 'agent_dir_listed') dirs++;
            else searches++;
        });
        const parts: string[] = [];
        const totalFiles = files + dirs;
        if (totalFiles > 0) parts.push(`${totalFiles} file${totalFiles > 1 ? 's' : ''}`);
        if (searches > 0)   parts.push(`${searches} search${searches > 1 ? 'es' : ''}`);
        return `Explored ${parts.join(', ')}`;
    }, [cat, items, isSingle]);

    const isInlineSingleCmd = cat === 'command' && isSingle;

    return (
        <details
            open={isOpen}
            className="aq-details"
            onToggle={(e) => {
                if (e.target === e.currentTarget) {
                    setIsOpen((e.currentTarget as HTMLDetailsElement).open);
                }
            }}
            style={{ outline: 'none', marginBottom: '2px' }}
        >
            <summary
                className="aq-summary"
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    cursor: 'pointer',
                    userSelect: 'none',
                    fontSize: T.fontSize,
                    fontFamily: T.fontFamily,
                    color: T.groupFg,
                    padding: '3px 6px',
                    borderRadius: '4px',
                    listStyle: 'none',
                }}
                onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.04)'}
                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
            >
                <span style={{
                    fontFamily: isInlineSingleCmd ? 'Consolas, "Courier New", monospace' : T.fontFamily,
                    color: T.groupFg,
                    fontSize: isInlineSingleCmd ? '12px' : T.fontSize,
                }}>
                    {label}
                </span>
                {isOpen
                    ? <ChevronDown size={12} style={{ color: T.mutedFg, flexShrink: 0 }} />
                    : <ChevronRight size={12} style={{ color: T.mutedFg, flexShrink: 0 }} />
                }
            </summary>

            {/* Command inline output */}
            {cat === 'command' && (
                <div style={{ paddingLeft: '20px', paddingTop: '2px', paddingBottom: '4px' }}>
                    {items.map((it, i) => (
                        <AgentActivityCard
                            key={it?.data?.id || i}
                            activity={it.data}
                            agentColor={agentColor}
                            onOpenFile={onOpenFile}
                            isMessageStreaming={isMessageStreaming}
                        />
                    ))}
                </div>
            )}

            {/* Explore items */}
            {cat === 'explore' && (
                <div style={{ paddingLeft: '20px', paddingTop: '2px', paddingBottom: '4px' }}>
                    {items.map((it, i) => (
                        <AgentActivityCard
                            key={it?.data?.id || i}
                            activity={it.data}
                            agentColor={agentColor}
                            onOpenFile={onOpenFile}
                            isMessageStreaming={isMessageStreaming}
                        />
                    ))}
                </div>
            )}
        </details>
    );
};

// ─── Extract timestamp ────────────────────────────────────────────────────────
const extractTimestamp = (part: any): number | null => {
    if (!part) return null;
    if (part.data) {
        if (typeof part.data.timestamp === 'number') return part.data.timestamp;
        if (typeof part.data.timestamp === 'string') {
            const p = parseInt(part.data.timestamp, 10);
            if (!isNaN(p) && p > 0) return p;
        }
        if (typeof part.data.id === 'string') {
            const m = part.data.id.match(/(?:act|cmd)_(\d+)/);
            if (m) { const p = parseInt(m[1], 10); if (!isNaN(p) && p > 0) return p; }
        }
    }
    return null;
};

// ─── Main accordion ───────────────────────────────────────────────────────────
export const AgentActivityAccordion = ({
    parts,
    agentColor,
    onOpenFile,
    thinkingContent,
    isStreaming,
    isWorkingPhase,
}: {
    parts: any[];
    agentColor: string;
    onOpenFile?: (path: string) => void;
    thinkingContent?: string;
    isStreaming?: boolean;
    isWorkingPhase?: boolean;
}) => {
    const [seconds, setSeconds]         = useState(0);
    const [isOpen, setIsOpen]           = useState(true);
    const [finalSeconds, setFinalSeconds] = useState<number | null>(null);
    const intervalRef = useRef<NodeJS.Timeout | null>(null);

    useEffect(() => {
        if (isWorkingPhase === false) setIsOpen(false);
        else if (isWorkingPhase === true) setIsOpen(true);
    }, [isWorkingPhase]);

    useEffect(() => {
        if (isStreaming && finalSeconds === null) {
            if (!intervalRef.current) {
                intervalRef.current = setInterval(() => setSeconds(s => s + 1), 1000);
            }
        } else if (!isStreaming && intervalRef.current) {
            clearInterval(intervalRef.current);
            intervalRef.current = null;
            setFinalSeconds(seconds);
        }
        return () => { if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null; } };
    }, [isStreaming]);

    const computedDuration = useMemo(() => {
        if (isStreaming) return null;
        let minTime = Infinity, maxTime = -Infinity;
        for (const part of parts) {
            const ts = extractTimestamp(part);
            if (ts !== null) { if (ts < minTime) minTime = ts; if (ts > maxTime) maxTime = ts; }
        }
        if (minTime !== Infinity && maxTime !== -Infinity && maxTime >= minTime) {
            return Math.round((maxTime - minTime) / 1000);
        }
        return null;
    }, [parts, isStreaming]);

    if (parts.length === 0 && !thinkingContent) return null;

    const displaySeconds = isStreaming
        ? seconds
        : (finalSeconds !== null ? finalSeconds : (computedDuration ?? 0));

    const timeLabel = displaySeconds >= 60
        ? `${Math.floor(displaySeconds / 60)}m`
        : displaySeconds > 0 ? `${displaySeconds}s` : 'a moment';

    // De-duplicate activities
    const dedupedParts: any[] = [];
    const activityLatestData = new Map<string, any>();
    for (const part of parts) {
        if (part.type === 'activity' && part.data?.id) {
            activityLatestData.set(part.data.id, part.data);
        }
    }
    const seenIds = new Set<string>();
    for (const part of parts) {
        if (part.type === 'activity' && part.data?.id) {
            if (!seenIds.has(part.data.id)) {
                seenIds.add(part.data.id);
                dedupedParts.push({ ...part, data: activityLatestData.get(part.data.id) });
            }
        } else {
            dedupedParts.push(part);
        }
    }

    const stream = buildStream(dedupedParts);
    const isAgentWorking = !!isStreaming || !!isWorkingPhase;
    const parsedThinkingCount = dedupedParts.filter(p => p.type === 'thinking').length;

    return (
        <details
            open={isOpen}
            className="aq-details"
            onToggle={(e) => {
                if (e.target === e.currentTarget) {
                    setIsOpen((e.currentTarget as HTMLDetailsElement).open);
                }
            }}
            style={{ background: 'transparent', margin: '4px 0', border: 'none', outline: 'none' }}
        >
            <style>{SHARED_CSS}</style>

            {/* ─── "Worked for Xs" header ─────────────────────────────────── */}
            <summary
                className="aq-summary"
                style={{
                    display: isWorkingPhase ? 'none' : 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    cursor: 'pointer',
                    userSelect: 'none',
                    fontSize: T.fontSize,
                    fontFamily: T.fontFamily,
                    color: T.groupFg,
                    padding: '3px 6px',
                    borderRadius: '4px',
                    listStyle: 'none',
                }}
                onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.04)'}
                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
            >
                <span>Worked for {displaySeconds > 0 ? <span style={{ color: T.accentFg }}>{timeLabel}</span> : <span style={{ color: '#ffffff' }}>a moment</span>}</span>
                {isOpen
                    ? <ChevronDown size={12} style={{ color: T.mutedFg, flexShrink: 0 }} />
                    : <ChevronRight size={12} style={{ color: T.mutedFg, flexShrink: 0 }} />
                }
            </summary>

            {/* ─── Stream ──────────────────────────────────────────────────── */}
            <div style={{
                marginLeft: isWorkingPhase ? '0' : '8px',
                display: 'flex',
                flexDirection: 'column',
                gap: '1px',
                paddingBottom: '6px',
            }}>
                {stream.map((item, i) => {
                    if (item.kind === 'think') {
                        return (
                            <ThinkingBlock
                                key={`think-${i}`}
                                part={item.part}
                                agentColor={agentColor}
                                isAgentWorking={isAgentWorking}
                            />
                        );
                    }

                    if (item.kind === 'group') {
                        return (
                            <GroupBlock
                                key={`group-${item.cat}-${i}`}
                                cat={item.cat}
                                items={item.items}
                                agentColor={agentColor}
                                onOpenFile={onOpenFile}
                                isMessageStreaming={isStreaming}
                            />
                        );
                    }

                    if (item.kind === 'flat') {
                        return (
                            <div key={`flat-${i}`} style={{ padding: '2px 6px' }}>
                                <AgentActivityCard
                                    activity={item.part.data}
                                    agentColor={agentColor}
                                    onOpenFile={onOpenFile}
                                    isMessageStreaming={isStreaming}
                                />
                            </div>
                        );
                    }

                    if (item.kind === 'text') {
                        const isIntermediate = isAgentWorking && item.idx < dedupedParts.length - 1;
                        return (
                            <div key={`txt-${i}`} style={{
                                marginBottom: '4px',
                                padding: '3px 12px',
                                borderLeft: isIntermediate
                                    ? `2px solid ${agentColor || '#8b5cf6'}44`
                                    : '2px solid rgba(255,255,255,0.08)',
                                color: '#858585',
                                fontSize: '12px',
                                fontStyle: isIntermediate ? 'italic' : 'normal',
                            }}>
                                <SafeMessage
                                    content={item.part.content}
                                    isStreaming={isStreaming && item.idx === dedupedParts.length - 1}
                                    onOpenFile={onOpenFile}
                                />
                            </div>
                        );
                    }

                    return null;
                })}

                {/* Live streaming thinking block */}
                {thinkingContent && isStreaming && parsedThinkingCount === 0 && (
                    <ThinkingBlock
                        key="stream-thinking-live"
                        part={{ content: thinkingContent }}
                        agentColor={agentColor}
                        isAgentWorking={true}
                    />
                )}
            </div>
        </details>
    );
};
