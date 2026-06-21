import React, { useState, useEffect, useRef } from 'react';
import { AgentActivityCard } from './AgentActivityCard';
import { TerminalCard } from './TerminalCard';
import { SafeMessage } from './SafeMessage';
import { ChevronRight } from 'lucide-react';

const SummaryStyle = {
    fontSize: '12.5px',
    color: 'var(--text-secondary, #94A3B8)',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    padding: '2px 0px',
    userSelect: 'none' as any,
    outline: 'none',
    background: 'transparent',
    border: 'none',
    fontFamily: 'inherit'
};


const GroupedActivitiesBlock = ({ action, items, agentColor, onOpenFile }: any) => {
    const [isOpen, setIsOpen] = useState(false);
    return (
        <details
            open={isOpen}
            onToggle={(e) => setIsOpen((e.currentTarget as HTMLDetailsElement).open)}
            style={{
                outline: 'none',
                marginBottom: '4px',
                marginLeft: '14px',
                borderRadius: '4px',
                background: 'rgba(255,255,255,0.01)',
                border: '1px solid rgba(255,255,255,0.03)'
            }}
        >
            <summary
                style={{
                    ...SummaryStyle,
                    listStyle: 'none',
                    padding: '3px 6px',
                    borderRadius: '4px',
                    fontSize: '11.5px',
                    display: 'flex',
                    alignItems: 'center'
                }}
                className="summary-no-marker"
            >
                <ChevronRight size={12} style={{
                    marginRight: '4px',
                    color: agentColor || '#8a8a8a',
                    transform: isOpen ? 'rotate(90deg)' : 'rotate(0deg)',
                    transition: 'transform 0.15s ease'
                }} />
                <span style={{ fontWeight: 500, color: 'var(--text-secondary, #94A3B8)' }}>
                    {action} ({items.length} calls)
                </span>
            </summary>
            <div style={{ padding: '4px 0 4px 10px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                {items.map((item: any, subIdx: number) => (
                    <div key={`sub-act-${item.data?.id || subIdx}`} style={{ marginBottom: '2px' }}>
                        <AgentActivityCard activity={item.data} agentColor={agentColor} onOpenFile={onOpenFile} />
                    </div>
                ))}
            </div>
        </details>
    );
};

const ThinkingBlock = ({ part, idx, defaultOpen, totalThinkingCount, hasMultiple, agentColor }: any) => {
    const [isOpen, setIsOpen] = useState(defaultOpen);
    // 🔒 بمجرد ما ينتهي الـ streaming (defaultOpen → false)، لا نسمح بإعادة الفتح تلقائياً أبداً
    const hasFinishedRef = useRef(false);
    const userToggledRef = useRef(false);

    useEffect(() => {
        if (defaultOpen === false && !hasFinishedRef.current) {
            // انتهى الـ streaming — أغلق نهائياً
            hasFinishedRef.current = true;
            setIsOpen(false);
        } else if (defaultOpen === true && !hasFinishedRef.current && !userToggledRef.current) {
            // لا يزال في streaming ولم يتدخل المستخدم — اعرضه مفتوحاً
            setIsOpen(true);
        }
        // بعد hasFinished = true: لا تفعل شيئاً — المستخدم يتحكم يدوياً فقط
    }, [defaultOpen]);

    const handleToggle = (e: React.MouseEvent<HTMLElement>) => {
        const details = e.currentTarget.parentElement as HTMLDetailsElement;
        if (details) {
            userToggledRef.current = true;
            setIsOpen(details.open);
        }
    };

    return (
        <details
            open={isOpen}
            onToggle={(e) => {
                if (e.target === e.currentTarget) {
                    userToggledRef.current = true;
                    setIsOpen((e.currentTarget as HTMLDetailsElement).open);
                }
            }}
            style={{
                outline: 'none',
                marginBottom: '6px',
                borderRadius: '6px',
                overflow: 'hidden'
            }}
        >
            <summary
                style={{
                    ...SummaryStyle,
                    listStyle: 'none',
                    padding: '4px 6px',
                    borderRadius: '6px',
                    transition: 'background-color 0.2s ease',
                }}
                className="summary-no-marker"
                onMouseEnter={e => { e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.04)'; }}
                onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; }}
            >
                <ChevronRight size={14} style={{
                    marginRight: '6px',
                    color: agentColor || 'var(--text-secondary, #94A3B8)',
                    transform: isOpen ? 'rotate(90deg)' : 'rotate(0deg)',
                    transition: 'transform 0.15s ease'
                }} />
                <span style={{ fontWeight: 500, letterSpacing: '0.3px', color: isOpen ? '#ffffff' : 'var(--text-secondary, #94A3B8)' }}>
                    Thought Process {hasMultiple ? `(${totalThinkingCount})` : ''}
                </span>
            </summary>
            <div style={{
                padding: '8px 12px',
                margin: '2px 6px 6px 14px',
                fontSize: '12px',
                color: '#cbd5e1',
                whiteSpace: 'pre-wrap',
                fontFamily: 'var(--vscode-editor-font-family, Menlo, Monaco, Consolas, "Courier New", monospace)',
                maxHeight: '220px',
                overflowY: 'auto',
                borderLeft: `2.5px solid ${agentColor || '#8b5cf6'}`,
                background: 'rgba(255,255,255,0.02)',
                borderRadius: '0 4px 4px 0',
                lineHeight: '1.6'
            }}>
                {part.content}
            </div>
        </details>
    );
};

const extractTimestamp = (part: any): number | null => {
    if (!part) return null;

    if (part.data) {
        if (typeof part.data.timestamp === 'number') return part.data.timestamp;
        if (typeof part.data.timestamp === 'string') {
            const parsed = parseInt(part.data.timestamp, 10);
            if (!isNaN(parsed) && parsed > 0) return parsed;
        }
        if (typeof part.data.id === 'string') {
            const match = part.data.id.match(/(?:act|cmd)_(\d+)/);
            if (match) { const p = parseInt(match[1], 10); if (!isNaN(p) && p > 0) return p; }
        }
        if (typeof part.data.cmdId === 'string') {
            const match = part.data.cmdId.match(/(?:act|cmd)_(\d+)/);
            if (match) { const p = parseInt(match[1], 10); if (!isNaN(p) && p > 0) return p; }
        }
    }

    if (part.type === 'terminal' && typeof part.original === 'string') {
        const match = part.original.match(/(?:act|cmd)_(\d+)/);
        if (match) { const p = parseInt(match[1], 10); if (!isNaN(p) && p > 0) return p; }
    }

    return null;
};

export const AgentActivityAccordion = ({
    parts,
    agentColor,
    onOpenFile,
    onApproveTerminal,
    onRejectTerminal,
    thinkingContent,
    isStreaming,
    isWorkingPhase,
    terminalStatuses
}: {
    parts: any[];
    agentColor: string;
    onOpenFile?: (path: string) => void;
    onApproveTerminal?: (cmdId: string) => void;
    onRejectTerminal?: (cmdId: string) => void;
    thinkingContent?: string;
    isStreaming?: boolean;
    isWorkingPhase?: boolean;
    // 🆕 حالة الأوامر المُوافَق/المرفوض عليها (Map<cmdId, 'approved'|'rejected'>)
    terminalStatuses?: Map<string, 'approved' | 'rejected'>;
}) => {
    const [seconds, setSeconds] = useState(0);
    const [isOpen, setIsOpen] = useState(true);
    const [finalSeconds, setFinalSeconds] = useState<number | null>(null);
    const intervalRef = useRef<NodeJS.Timeout | null>(null);

    // Auto-close when working phase is done
    useEffect(() => {
        if (isWorkingPhase === false) {
            setIsOpen(false);
        } else if (isWorkingPhase === true) {
            setIsOpen(true);
        }
    }, [isWorkingPhase]);

    // Timer: Start when streaming, stop permanently when streaming ends
    useEffect(() => {
        if (isStreaming && finalSeconds === null) {
            if (!intervalRef.current) {
                intervalRef.current = setInterval(() => {
                    setSeconds(s => s + 1);
                }, 1000);
            }
        } else if (!isStreaming && intervalRef.current) {
            clearInterval(intervalRef.current);
            intervalRef.current = null;
            setFinalSeconds(seconds);
        }

        return () => {
            if (intervalRef.current) {
                clearInterval(intervalRef.current);
                intervalRef.current = null;
            }
        };
    }, [isStreaming]);

    const computedDuration = React.useMemo(() => {
        if (isStreaming) return null;
        let minTime = Infinity;
        let maxTime = -Infinity;
        for (const part of parts) {
            const ts = extractTimestamp(part);
            if (ts !== null) {
                if (ts < minTime) minTime = ts;
                if (ts > maxTime) maxTime = ts;
            }
        }
        if (minTime !== Infinity && maxTime !== -Infinity && maxTime >= minTime) {
            return Math.round((maxTime - minTime) / 1000);
        }
        return null;
    }, [parts, isStreaming]);

    if (parts.length === 0 && !thinkingContent) return null;

    let displaySeconds = 0;
    if (isStreaming) {
        displaySeconds = seconds;
    } else {
        displaySeconds = finalSeconds !== null ? finalSeconds : (computedDuration !== null ? computedDuration : 0);
    }

    // De-duplicate activities (anchor at first position, show latest data)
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


    // count to use in key or indexing
    const activityCount = dedupedParts.filter(p => p.type === 'activity').length;

    // Group consecutive activities of the same type together
    const groupedParts = React.useMemo(() => {
        const result: any[] = [];
        let currentGroup: { type: 'grouped_activities'; action: string; items: any[] } | null = null;

        for (const part of dedupedParts) {
            if (part.type === 'activity') {
                const action = part.data?.action || part.data?.toolName || 'unknown';
                if (currentGroup && currentGroup.action === action) {
                    currentGroup.items.push(part);
                } else {
                    if (currentGroup) {
                        result.push(currentGroup);
                    }
                    currentGroup = {
                        type: 'grouped_activities',
                        action,
                        items: [part]
                    };
                }
            } else {
                if (currentGroup) {
                    result.push(currentGroup);
                    currentGroup = null;
                }
                result.push(part);
            }
        }
        if (currentGroup) {
            result.push(currentGroup);
        }
        return result;
    }, [dedupedParts]);

    // عدد كتل التفكير في الـ parts المُسلَّمة (من message.content المُحلَّل)
    const parsedThinkingCount = dedupedParts.filter(p => p.type === 'thinking').length;

    return (
        <details
            open={isOpen}
            onToggle={(e) => {
                if (e.target === e.currentTarget) {
                    setIsOpen((e.currentTarget as HTMLDetailsElement).open);
                }
            }}
            style={{ background: 'transparent', margin: '6px 0', border: 'none', outline: 'none' }}
        >
            <style>{`
                .summary-no-marker::-webkit-details-marker { display: none !important; }
                .summary-no-marker { list-style: none !important; }
            `}</style>
            <summary
                style={{
                    ...SummaryStyle,
                    color: 'var(--text-secondary)',
                    padding: '4px 6px',
                    borderRadius: '6px',
                    listStyle: 'none',
                    display: isWorkingPhase ? 'none' : 'flex',
                    transition: 'background-color 0.2s ease'
                }}
                className="summary-no-marker"
                onMouseEnter={e => { e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.04)'; }}
                onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; }}
            >
                <ChevronRight size={14} style={{
                    marginRight: '6px',
                    color: agentColor || '#8a8a8a',
                    transform: isOpen ? 'rotate(90deg)' : 'rotate(0deg)',
                    transition: 'transform 0.15s ease'
                }} />
                <span style={{ fontWeight: 500, letterSpacing: '0.2px' }}>
                    worked for {displaySeconds > 0 ? `${displaySeconds}s` : 'a moment'}
                </span>
                {dedupedParts.filter(p => p.type === 'activity').length > 0 && (
                    <span style={{
                        marginLeft: '8px',
                        padding: '1px 5px',
                        borderRadius: '10px',
                        fontSize: '10.5px',
                        background: 'rgba(255,255,255,0.08)',
                        color: 'var(--text-secondary, #94A3B8)'
                    }}>
                        {dedupedParts.filter(p => p.type === 'activity').length} operations
                    </span>
                )}
            </summary>

            <div style={{ marginLeft: isWorkingPhase ? '0px' : '12px', display: 'flex', flexDirection: 'column', gap: '2px', paddingBottom: '8px' }}>
                {/* 📋 Chronological Action Stream — التفكير يظهر في موضعه الطبيعي ضمن الترتيب */}
                {groupedParts.map((part, idx) => {
                    if (part.type === 'grouped_activities') {
                        const { action, items } = part;
                        if (items.length === 1) {
                            return (
                                <div key={`act-${items[0].data?.id || idx}`} style={{ marginBottom: '4px' }}>
                                    <AgentActivityCard activity={items[0].data} agentColor={agentColor} onOpenFile={onOpenFile} />
                                </div>
                            );
                        }
                        return (
                            <GroupedActivitiesBlock
                                key={`group-${action}-${idx}`}
                                action={action}
                                items={items}
                                agentColor={agentColor}
                                onOpenFile={onOpenFile}
                            />
                        );
                    }
                    if (part.type === 'thinking') {
                        const thinkingIdx = dedupedParts
                            .slice(0, idx + 1)
                            .filter((p: any) => p.type === 'thinking').length;
                        const totalThinking = dedupedParts.filter((p: any) => p.type === 'thinking').length;
                        const isLastThinking = idx === dedupedParts.findLastIndex((p: any) => p.type === 'thinking');
                        // 🔑 مفتاح ثابت بناءً على المحتوى — لا يتغير عند إضافة عناصر جديدة
                        const stableKey = `think-${thinkingIdx}-of-${totalThinking}`;
                        const defaultOpen = isLastThinking && !!isStreaming;

                        return (
                            <ThinkingBlock
                                key={stableKey}
                                part={part}
                                idx={idx}
                                defaultOpen={defaultOpen}
                                totalThinkingCount={thinkingIdx}
                                hasMultiple={totalThinking > 1}
                                agentColor={agentColor}
                            />
                        );
                    }



                    if (part.type === 'terminal') {
                        // 🔑 مفتاح ثابت بناءً على cmdId — لا يتغير عند إضافة عناصر جديدة
                        const cmdId = part.data?.cmdId || `term-${idx}`;
                        return (
                            <div key={`term-${cmdId}`} style={{ marginBottom: '6px' }}>
                                <TerminalCard
                                    content={part.original?.trim() || ''}
                                    onApprove={onApproveTerminal || (() => {})}
                                    onReject={onRejectTerminal || (() => {})}
                                    isStreaming={isStreaming}
                                    // 🆕 حالة خارجية ثابتة — لا تضيع عند إعادة render
                                    externalStatus={terminalStatuses?.get(cmdId)}
                                />
                            </div>
                        );
                    }

                    if (part.type === 'text') {
                        return (
                            <div key={`txt-${idx}`} style={{
                                marginBottom: '6px',
                                padding: '4px 12px',
                                borderLeft: '2px solid rgba(255,255,255,0.08)',
                                color: 'var(--vscode-descriptionForeground, #858585)',
                                fontSize: '12px'
                            }}>
                                <SafeMessage content={part.content} isStreaming={isStreaming && idx === dedupedParts.length - 1} onOpenFile={onOpenFile} />
                            </div>
                        );
                    }

                    return null;
                })}

                {/* 🧠 Streaming Thinking Block — يظهر في الأسفل (آخر حاجة) أثناء الـ streaming
                    ولا يظهر لو الكتلة دي موجودة بالفعل كـ <thinking> في الـ parts */}
                {thinkingContent && isStreaming && parsedThinkingCount === 0 && (
                    <ThinkingBlock
                        key="stream-thinking-live"
                        part={{ content: thinkingContent }}
                        defaultOpen={true}
                        totalThinkingCount=""
                        hasMultiple={false}
                        agentColor={agentColor}
                    />
                )}
            </div>
        </details>
    );
};
