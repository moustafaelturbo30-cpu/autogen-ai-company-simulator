import React, { memo, useState } from 'react';
import { Search, Edit3, AlertTriangle, Bug, Globe, FilePlus, Eye, Trash2, ArrowRight, Copy, Activity, FileText, Folder, Terminal } from 'lucide-react';
import { ExtBadge } from './SafeMessage';

export type ActivityType =
    | 'agent_analyzed' | 'agent_searched' | 'agent_edited' | 'agent_created'
    | 'agent_activity'  | 'agent_dir_listed' | 'agent_diagnostics'
    | 'agent_web_search' | 'cmd_output' | 'agent_deleted' | 'agent_renamed'
    | 'agent_copied'    | 'plan_document';

export interface AgentActivity {
    type: ActivityType;
    agentId: string;
    timestamp: number;
    file?: string;
    language?: string;
    startLine?: number;
    endLine?: number;
    linesAdded?: number;
    linesRemoved?: number;
    warnings?: number;
    source?: string;
    destination?: string;
    reason?: string;
    query?: string;
    resultsCount?: number;
    diagnostics?: Array<{ file: string; line: number; message: string; severity: string }>;
    command?: string;
    output?: string;
    success?: boolean;
    icon?: string;
    text?: string;
    label: string;
    sources?: Array<{ title: string; url: string; snippet?: string }>;
    title?: string;
    path?: string;
    dirCount?: number;
    fileCount?: number;
}

interface AgentActivityCardProps {
    activity: AgentActivity;
    agentColor: string;
    onOpenFile?: (path: string) => void;
    /** Pass false when the parent message has finished streaming — stops the pending spinner */
    isMessageStreaming?: boolean;
}

// ─── Design tokens ─────────────────────────────────────────────────────────
const FONT = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
const MONO = 'Consolas, "Courier New", monospace';
const SZ   = '12.5px';

// ─── Language badge colors ──────────────────────────────────────────────────
const LANG_COLORS: Record<string, { bg: string; text: string }> = {
    JS:   { bg: '#f7df1e22', text: '#f7df1e' },
    JSX:  { bg: '#61dafb22', text: '#61dafb' },
    TS:   { bg: '#3178c622', text: '#3178c6' },
    TSX:  { bg: '#3178c622', text: '#61dafb' },
    CSS:  { bg: '#264de422', text: '#264de4' },
    HTML: { bg: '#e34c2622', text: '#e34c26' },
    JSON: { bg: '#29292933', text: '#a8a8a8' },
    MD:   { bg: '#08345722', text: '#519aba' },
    PY:   { bg: '#3572A522', text: '#3572A5' },
};

// ─── Helpers ────────────────────────────────────────────────────────────────
const fileName = (path?: string) => path?.split('/').pop() || path || '';

const langFromFile = (file?: string, lang?: string): string => {
    if (lang) return lang.toUpperCase();
    const ext = file?.split('.').pop()?.toUpperCase() || '';
    return ext;
};

// Small language badge (e.g. "TS", "JS", "CSS")
const LangBadge = ({ file, lang }: { file?: string; lang?: string }) => {
    const l = langFromFile(file, lang);
    return <ExtBadge lang={file || lang || ''} size={14} />;
};

// Muted line range pill: #L1-150
const LineRange = ({ start, end }: { start?: number; end?: number }) => {
    if (start === undefined || end === undefined) return null;
    return (
        <span style={{ color: '#6b7280', fontSize: '11.5px', fontFamily: MONO, flexShrink: 0 }}>
            #L{start}-{end}
        </span>
    );
};

// Results count pill
const ResultsPill = ({ count }: { count?: number }) => {
    if (count === undefined || count === null) return null;
    return (
        <span style={{
            display: 'inline-block',
            padding: '0 6px',
            borderRadius: '10px',
            fontSize: '11px',
            background: 'rgba(255,255,255,0.08)',
            color: '#858585',
            flexShrink: 0,
            lineHeight: '18px',
        }}>
            {count} result{count !== 1 ? 's' : ''}
        </span>
    );
};

// Diff stat: +11 -4
const DiffStat = ({ added, removed }: { added?: number; removed?: number }) => {
    if (!added && !removed) return null;
    return (
        <span style={{ display: 'flex', gap: '4px', fontFamily: MONO, fontSize: '11.5px', fontWeight: 700, flexShrink: 0 }}>
            {!!added   && <span style={{ color: '#4ade80' }}>+{added}</span>}
            {!!removed && <span style={{ color: '#f87171' }}>-{removed}</span>}
        </span>
    );
};

// Clickable filename with hover
const FilePill = ({ file, lang, isClickable, onClick }: {
    file?: string; lang?: string; isClickable?: boolean; onClick?: () => void;
}) => (
    <span
        onClick={onClick}
        style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            padding: '1px 6px',
            borderRadius: '4px',
            cursor: isClickable ? 'pointer' : 'default',
            color: isClickable ? '#ffffff' : '#e2e8f0',
            fontFamily: MONO,
            fontSize: '12px',
            fontWeight: 500,
            flexShrink: 1,
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            maxWidth: '260px',
            transition: 'background 0.15s',
        }}
        onMouseEnter={e => { if (isClickable) e.currentTarget.style.background = 'rgba(255,255,255,0.08)'; }}
        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
    >
        <LangBadge file={file} lang={lang} />
        {fileName(file)}
    </span>
);

// Row wrapper
const Row = ({ children }: { children: React.ReactNode }) => (
    <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
        fontSize: SZ,
        fontFamily: FONT,
        color: '#cccccc',
        width: '100%',
        overflow: 'hidden',
        flexWrap: 'nowrap',
        padding: '2px 0',
    }}>
        {children}
    </div>
);

// Verb label
const Verb = ({ text, color }: { text: string; color?: string }) => (
    <span style={{ color: color || '#ffffff', fontWeight: 600, flexShrink: 0, fontFamily: FONT }}>
        {text}
    </span>
);

// ─── Main component ──────────────────────────────────────────────────────────
const _AgentActivityCard: React.FC<AgentActivityCardProps> = ({ activity, agentColor, onOpenFile, isMessageStreaming }) => {
    const [isExpanded, setIsExpanded] = useState(false);

    // Pending / working state
    // 🔧 FIX: Only show spinner if the parent message is ACTIVELY streaming.
    // If isMessageStreaming is false (or undefined = loaded from history), treat
    // any lingering 'pending' / 'intent_detected' activity as already completed.
    const showPendingSpinner =
        ((activity as any).status === 'pending' || activity.type === ('intent_detected' as any))
        && isMessageStreaming !== false;

    if (showPendingSpinner) {
        let text = activity.text || activity.label || 'Working...';
        text = text.replace(/^#\s*/, '').trim();
        if (text.toLowerCase().includes('generated plan')) text = 'Creating Plan';
        return (
            <Row>
                <span style={{
                    display: 'inline-block',
                    width: '10px', height: '10px',
                    border: '2px solid rgba(255,255,255,0.25)',
                    borderTopColor: '#ffffff',
                    borderRadius: '50%',
                    animation: 'aq-spin 1s linear infinite',
                    flexShrink: 0,
                }} />
                <span style={{ color: '#ffffff', fontWeight: 500 }}>{text}</span>
            </Row>
        );
    }

    // Error state
    if (activity.success === false && activity.type !== 'cmd_output') {
        return (
            <Row>
                <AlertTriangle size={13} color="#ef4444" style={{ flexShrink: 0 }} />
                <Verb text={activity.label || 'Error'} color="#ef4444" />
                {activity.text && (
                    <span style={{
                        color: '#f87171', fontSize: '11.5px', fontFamily: MONO,
                        background: 'rgba(239,68,68,0.1)', padding: '1px 5px', borderRadius: '3px',
                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                        flexShrink: 1,
                    }}>
                        {activity.text}
                    </span>
                )}
            </Row>
        );
    }

    switch (activity.type) {
        // ── Analyzed ─────────────────────────────────────────────────────────
        case 'agent_analyzed':
            return (
                <Row>
                    <Eye size={13} color="#858585" style={{ flexShrink: 0 }} />
                    <Verb text="Analyzed" color="#cccccc" />
                    <FilePill
                        file={activity.file}
                        lang={activity.language}
                        isClickable={!!(onOpenFile && activity.file)}
                        onClick={() => onOpenFile && activity.file && onOpenFile(activity.file)}
                    />
                    <LineRange start={activity.startLine} end={activity.endLine} />
                </Row>
            );

        // ── Searched ─────────────────────────────────────────────────────────
        case 'agent_searched':
            return (
                <Row>
                    <Search size={13} color="#858585" style={{ flexShrink: 0 }} />
                    <Verb text="Searched" color="#cccccc" />
                    <span style={{ color: '#e2e8f0', fontFamily: MONO, fontSize: '12px', flexShrink: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {activity.query || ''}
                    </span>
                    <ResultsPill count={activity.resultsCount} />
                </Row>
            );

        // ── Web Search ────────────────────────────────────────────────────────
        case 'agent_web_search':
            return (
                <Row>
                    <Globe size={13} color="#858585" style={{ flexShrink: 0 }} />
                    <Verb text="Searched Web" color="#cccccc" />
                    <span style={{ color: '#e2e8f0', fontFamily: MONO, fontSize: '12px', flexShrink: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {activity.query || ''}
                    </span>
                    <ResultsPill count={activity.resultsCount} />
                </Row>
            );

        // ── Edited ────────────────────────────────────────────────────────────
        case 'agent_edited':
            return (
                <Row>
                    <Edit3 size={13} color="#858585" style={{ flexShrink: 0 }} />
                    <Verb text="Edited" color="#cccccc" />
                    <FilePill
                        file={activity.file}
                        isClickable={!!(onOpenFile && activity.file)}
                        onClick={() => onOpenFile && activity.file && onOpenFile(activity.file)}
                    />
                    <DiffStat added={activity.linesAdded} removed={activity.linesRemoved} />
                </Row>
            );

        // ── Created ───────────────────────────────────────────────────────────
        case 'agent_created':
            return (
                <Row>
                    <FilePlus size={13} color="#858585" style={{ flexShrink: 0 }} />
                    <Verb text="Created" color="#cccccc" />
                    <FilePill
                        file={activity.file}
                        isClickable={!!(onOpenFile && activity.file)}
                        onClick={() => onOpenFile && activity.file && onOpenFile(activity.file)}
                    />
                    <DiffStat added={activity.linesAdded} removed={activity.linesRemoved} />
                </Row>
            );

        // ── Deleted ───────────────────────────────────────────────────────────
        case 'agent_deleted':
            return (
                <Row>
                    <Trash2 size={13} color="#ef4444" style={{ flexShrink: 0 }} />
                    <Verb text="Deleted" color="#ef4444" />
                    <FilePill file={activity.file} />
                    {activity.reason && (
                        <span style={{ color: '#858585', fontSize: '11.5px', fontStyle: 'italic', flexShrink: 0 }}>
                            ({activity.reason})
                        </span>
                    )}
                </Row>
            );

        // ── Renamed ───────────────────────────────────────────────────────────
        case 'agent_renamed':
            return (
                <Row>
                    <ArrowRight size={13} color="#a78bfa" style={{ flexShrink: 0 }} />
                    <Verb text="Renamed" color="#cccccc" />
                    <FilePill file={activity.source} />
                    <span style={{ color: '#6b7280', flexShrink: 0 }}>→</span>
                    <FilePill
                        file={activity.destination}
                        isClickable={!!(onOpenFile && activity.destination)}
                        onClick={() => onOpenFile && activity.destination && onOpenFile(activity.destination)}
                    />
                </Row>
            );

        // ── Copied ────────────────────────────────────────────────────────────
        case 'agent_copied':
            return (
                <Row>
                    <Copy size={13} color="#38bdf8" style={{ flexShrink: 0 }} />
                    <Verb text="Copied" color="#cccccc" />
                    <FilePill file={activity.source} />
                    <span style={{ color: '#6b7280', flexShrink: 0 }}>→</span>
                    <FilePill
                        file={activity.destination}
                        isClickable={!!(onOpenFile && activity.destination)}
                        onClick={() => onOpenFile && activity.destination && onOpenFile(activity.destination)}
                    />
                </Row>
            );

        // ── Diagnostics ───────────────────────────────────────────────────────
        case 'agent_diagnostics': {
            const diags = activity.diagnostics || [];
            return (
                <Row>
                    <Bug size={13} color="#858585" style={{ flexShrink: 0 }} />
                    <Verb text="Diagnostics" color="#cccccc" />
                    {diags.length > 0 && <FilePill file={diags[0].file} />}
                    {diags.length > 0 && (
                        <span style={{
                            fontSize: '11px',
                            color: diags.some(d => d.severity === 'error') ? '#f87171' : '#fbbf24',
                            fontFamily: MONO,
                            flexShrink: 0,
                        }}>
                            {diags.length} issue{diags.length > 1 ? 's' : ''}
                        </span>
                    )}
                </Row>
            );
        }

        // ── Command output ─────────────────────────────────────────────────────
        case 'cmd_output': {
            const success = activity.success !== false;
            const cmd = activity.command || '';
            return (
                <div style={{ display: 'flex', flexDirection: 'column', width: '100%' }}>
                    {/* Output panel */}
                    {(activity.text || activity.output) && (
                        <div style={{
                            marginTop: '6px',
                            background: '#0d0d0d',
                            border: '1px solid #27272a',
                            borderRadius: '5px',
                            padding: '8px 12px',
                            position: 'relative',
                        }}>
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    navigator.clipboard.writeText(activity.text || activity.output || '');
                                }}
                                style={{
                                    position: 'absolute', right: '8px', top: '8px',
                                    background: '#1f1f23', color: '#d4d4d8',
                                    border: '1px solid #3f3f46', borderRadius: '4px',
                                    padding: '2px 8px', fontSize: '11px', cursor: 'pointer',
                                }}
                            >
                                Copy
                            </button>
                            <pre style={{
                                margin: 0,
                                fontFamily: MONO,
                                fontSize: '12px',
                                color: '#e4e4e7',
                                whiteSpace: 'pre-wrap',
                                wordBreak: 'break-all',
                                maxHeight: '250px',
                                overflowY: 'auto',
                                paddingRight: '48px',
                                lineHeight: '1.5',
                            }}>
                                {activity.text || activity.output || '(no output)'}
                            </pre>
                        </div>
                    )}
                </div>
            );
        }

        // ── Directory listed ───────────────────────────────────────────────────
        case 'agent_dir_listed': {
            const dirPath   = activity.path || '';
            const folderName = dirPath === '.' || !dirPath ? 'workspace root'
                : dirPath.split('/').filter(Boolean).pop() || dirPath;
            const parentPath = dirPath && dirPath.includes('/')
                ? dirPath.split('/').slice(0, -1).join('/') : '';
            const isEmpty = (activity.dirCount ?? 0) === 0 && (activity.fileCount ?? 0) === 0;

            return (
                <Row>
                    <Folder size={13} color="#60a5fa" style={{ flexShrink: 0 }} />
                    <Verb text="Listed" color="#cccccc" />
                    <span style={{
                        display: 'inline-flex', alignItems: 'center', gap: '2px',
                        background: 'rgba(96,165,250,0.08)', padding: '1px 6px', borderRadius: '4px',
                        fontFamily: MONO, fontSize: '12px',
                        maxWidth: '280px', overflow: 'hidden', flexShrink: 1,
                    }}>
                        {parentPath && (
                            <span style={{ color: '#6b7280', fontSize: '11px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '120px' }} title={parentPath}>
                                {parentPath}/
                            </span>
                        )}
                        <span style={{ color: '#93c5fd', fontWeight: 600, whiteSpace: 'nowrap' }}>
                            {folderName}
                        </span>
                    </span>
                    <span style={{ color: '#6b7280', fontSize: '11.5px', flexShrink: 0 }}>
                        {isEmpty ? '(empty)' : `${activity.fileCount ?? 0}f · ${activity.dirCount ?? 0}d`}
                    </span>
                </Row>
            );
        }

        // ── Plan document ──────────────────────────────────────────────────────
        case 'plan_document':
            return (
                <Row>
                    <FileText size={13} color="#a78bfa" style={{ flexShrink: 0 }} />
                    <Verb text="Created" color="#cccccc" />
                    <span
                        style={{
                            color: onOpenFile && activity.file ? '#e2e8f0' : '#cccccc',
                            fontFamily: MONO, fontSize: '12px',
                            cursor: onOpenFile && activity.file ? 'pointer' : 'default',
                            padding: '1px 6px', borderRadius: '4px',
                        }}
                        onClick={() => onOpenFile && activity.file && onOpenFile(activity.file)}
                    >
                        {activity.title || activity.file || 'plan.md'}
                    </span>
                </Row>
            );

        // ── Default ────────────────────────────────────────────────────────────
        default: {
            let verb = (activity.label || activity.type || '').replace(/^#\s*/, '').trim();
            if (verb.toLowerCase().includes('generated plan')) verb = 'Created';
            const isPlan = verb.toLowerCase().includes('plan');
            const Icon   = isPlan ? FileText : Activity;
            const iconColor = isPlan ? '#a78bfa' : '#858585';
            let rest = activity.text || '';
            if (rest.toLowerCase().startsWith(verb.toLowerCase())) {
                rest = rest.substring(verb.length).trim();
            }
            return (
                <Row>
                    <Icon size={13} color={iconColor} style={{ flexShrink: 0 }} />
                    <Verb text={verb} color="#cccccc" />
                    {rest && (
                        <span style={{ color: '#858585', fontSize: '12px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flexShrink: 1 }}>
                            {rest}
                        </span>
                    )}
                </Row>
            );
        }
    }
};

export const AgentActivityCard = memo(_AgentActivityCard);
