import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Search, Edit3, AlertTriangle, Bug, Globe, FilePlus, Eye, Trash2, ArrowRight, Copy, Activity, FileText } from 'lucide-react';
import { ExtBadge } from './SafeMessage';

export type ActivityType = 'agent_analyzed' | 'agent_searched' | 'agent_edited' | 'agent_created' | 'agent_activity' | 'agent_diagnostics' | 'agent_web_search' | 'cmd_output' | 'agent_deleted' | 'agent_renamed' | 'agent_copied' | 'plan_document';

export interface AgentActivity {
    type: ActivityType;
    agentId: string;
    timestamp: number;
    // Analyzed / Edited / Activity
    file?: string;
    language?: string;
    startLine?: number;
    endLine?: number;
    linesAdded?: number;
    linesRemoved?: number;
    warnings?: number;
    // Renamed / Copied / Deleted
    source?: string;
    destination?: string;
    reason?: string;
    // Searched
    query?: string;
    resultsCount?: number;
    // Diagnostics 🆕
    diagnostics?: Array<{ file: string; line: number; message: string; severity: string }>;
    // Terminal Command 💻
    command?: string;
    output?: string;
    success?: boolean;
    // Generic
    icon?: string;
    text?: string;
    label: string; // fallback display
    // 🌐 Web Search
    sources?: Array<{ title: string; url: string; snippet?: string }>;
    title?: string;
}

interface AgentActivityCardProps {
    activity: AgentActivity;
    agentColor: string;
    onOpenFile?: (path: string) => void;
}

// 🎨 Language Color Map
const LANG_COLORS: Record<string, { bg: string; text: string }> = {
    JS: { bg: '#f7df1e22', text: '#f7df1e' },
    JSX: { bg: '#61dafb22', text: '#61dafb' },
    TS: { bg: '#3178c622', text: '#3178c6' },
    TSX: { bg: '#3178c622', text: '#61dafb' },
    CSS: { bg: '#264de422', text: '#264de4' },
    HTML: { bg: '#e34c2622', text: '#e34c26' },
    JSON: { bg: '#292929', text: '#a8a8a8' },
    MD: { bg: '#08345722', text: '#519aba' },
    PY: { bg: '#3572A522', text: '#3572A5' },
};

export const AgentActivityCard: React.FC<AgentActivityCardProps> = ({ activity, agentColor, onOpenFile }) => {
    const [editStatus, setEditStatus] = useState<'pending' | 'accepted' | 'rejected'>('pending');

    // 🎨 File icon using ExtBadge (robust CDN SVG icons, no private font dependency)
    const FileIcon = ({ file, lang }: { file?: string; lang?: string }) => (
        <ExtBadge lang={file || lang || ''} size={14} />
    );

    // 📊 Visual Diff Bar (green/red proportional bar)
    const DiffBar = ({ added, removed }: { added?: number; removed?: number }) => {
        const total = (added || 0) + (removed || 0);
        if (total === 0) return null;
        const addedPct = ((added || 0) / total) * 100;
        return (
            <div style={{
                display: 'flex',
                width: '40px',
                height: '4px',
                borderRadius: '2px',
                overflow: 'hidden',
                background: '#333',
                flexShrink: 0
            }}>
                <div style={{
                    width: `${addedPct}%`,
                    background: '#4ade80',
                    transition: 'width 0.3s ease'
                }} />
                <div style={{
                    flex: 1,
                    background: '#f87171',
                    transition: 'width 0.3s ease'
                }} />
            </div>
        );
    };

    // 🏷️ Helpers
    const RootDiv: React.FC<{ children: React.ReactNode }> = ({ children }) => (
        <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '13px',
            fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            width: '100%',
            flexWrap: 'nowrap'
        }}>
            {children}
        </div>
    );

    const Verb: React.FC<{ text: string }> = ({ text }) => (
        <span style={{ color: '#ffffff', fontWeight: 600, whiteSpace: 'nowrap', flexShrink: 0 }}>{text}</span>
    );

    const HoverableItem: React.FC<{ text: string; icon?: React.ReactNode; isClickable?: boolean; onClick?: () => void }> = ({ text, icon, isClickable, onClick }) => (
        <span 
            style={{ 
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                color: isClickable ? '#ffffff' : '#e2e8f0',
                cursor: isClickable ? 'pointer' : 'default',
                padding: '2px 8px',
                borderRadius: '6px',
                transition: 'background 0.15s ease',
                maxWidth: '300px',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                flexShrink: 1,
                minWidth: 0
            }}
            onClick={onClick}
            onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.08)'; }}
            onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
        >
            {icon}
            {text}
        </span>
    );

    // 🏷️ Get Content
    const renderContent = () => {
        if (activity.type === 'intent_detected' || (activity as any).status === 'pending') {
            let pendingText = activity.text || activity.label || 'Working...';
            if (pendingText.startsWith('#')) {
                pendingText = pendingText.replace(/^#\s*/, '').trim();
            }
            if (pendingText.toLowerCase() === 'generated plan' || pendingText.toLowerCase().includes('generated plan')) {
                pendingText = 'Creating Plan';
            }
            return (
                <RootDiv>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                        <span style={{ 
                            display: 'inline-block',
                            width: '12px',
                            height: '12px',
                            border: '2px solid rgba(255,255,255,0.3)',
                            borderTopColor: '#ffffff',
                            borderRadius: '50%',
                            animation: 'spin 1s linear infinite',
                            flexShrink: 0
                        }}></span>
                        <style>{`
                            @keyframes spin { 
                                0% { transform: rotate(0deg); } 
                                100% { transform: rotate(360deg); } 
                            }
                        `}</style>
                        <span style={{ color: '#ffffff', fontSize: '13px', fontWeight: '500', whiteSpace: 'nowrap', flexShrink: 0 }}>
                            {pendingText}
                        </span>
                    </div>
                </RootDiv>
            );
        }

        if (activity.success === false && activity.type !== 'cmd_output') {
            return (
                <RootDiv>
                    <AlertTriangle size={13} color="#ef4444" style={{ flexShrink: 0 }} />
                    <span style={{ color: '#ef4444', fontWeight: 600, flexShrink: 0 }}>{activity.label || 'Error'}</span>
                    {activity.text && (
                        <span style={{ 
                            color: '#f87171', 
                            opacity: 0.9, 
                            fontSize: '12px', 
                            fontFamily: 'monospace',
                            background: 'rgba(239, 68, 68, 0.12)',
                            padding: '2px 6px',
                            borderRadius: '4px',
                            maxWidth: '350px',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            flexShrink: 1
                        }} title={activity.text}>
                            {activity.text}
                        </span>
                    )}
                </RootDiv>
            );
        }

        switch (activity.type) {
            case 'agent_analyzed':
                return (
                    <RootDiv>
                        <Eye size={13} color="#8a8a8a" style={{ flexShrink: 0 }} />
                        <Verb text="Analyzed" />
                        <HoverableItem 
                            text={activity.file?.split('/').pop() || ''} 
                            icon={<FileIcon file={activity.file} lang={activity.language} />}
                            isClickable={!!(onOpenFile && activity.file)}
                            onClick={() => onOpenFile && activity.file && onOpenFile(activity.file)}
                        />
                        {activity.startLine !== undefined && activity.endLine !== undefined && (
                            <span style={{ color: '#8a8a8a', flexShrink: 0 }}>#L{activity.startLine}-{activity.endLine}</span>
                        )}
                    </RootDiv>
                );

            case 'agent_searched':
                return (
                    <RootDiv>
                        <Search size={13} color="#8a8a8a" style={{ flexShrink: 0 }} />
                        <Verb text="Searched" />
                        <HoverableItem text={`"${activity.query || ''}"`} isClickable={false} />
                    </RootDiv>
                );

            case 'agent_web_search':
                return (
                    <RootDiv>
                        <Globe size={13} color="#8a8a8a" style={{ flexShrink: 0 }} />
                        <Verb text="Searched Web" />
                        <HoverableItem text={`"${activity.query || ''}"`} isClickable={false} />
                    </RootDiv>
                );

            case 'agent_edited':
                return (
                    <RootDiv>
                        <Edit3 size={13} color="#8a8a8a" style={{ flexShrink: 0 }} />
                        <Verb text="Edited" />
                        <HoverableItem 
                            text={activity.file?.split('/').pop() || ''} 
                            icon={<FileIcon file={activity.file} />}
                            isClickable={!!(onOpenFile && activity.file)}
                            onClick={() => onOpenFile && activity.file && onOpenFile(activity.file)}
                        />
                        {(!!activity.linesAdded || !!activity.linesRemoved) && (
                            <span style={{ display: 'flex', gap: '6px', fontSize: '11px', fontFamily: "'Consolas', monospace", fontWeight: 700, marginLeft: '6px', flexShrink: 0 }}>
                                {!!activity.linesAdded && <span style={{ color: '#4ade80' }}>+{activity.linesAdded}</span>}
                                {!!activity.linesRemoved && <span style={{ color: '#f87171' }}>-{activity.linesRemoved}</span>}
                            </span>
                        )}
                    </RootDiv>
                );

            case 'agent_created':
                return (
                    <RootDiv>
                        <FilePlus size={13} color="#8a8a8a" style={{ flexShrink: 0 }} />
                        <Verb text="Created" />
                        <HoverableItem 
                            text={activity.file?.split('/').pop() || ''} 
                            icon={<FileIcon file={activity.file} />}
                            isClickable={!!(onOpenFile && activity.file)}
                            onClick={() => onOpenFile && activity.file && onOpenFile(activity.file)}
                        />
                        {(!!activity.linesAdded || !!activity.linesRemoved) && (
                            <span style={{ display: 'flex', gap: '6px', fontSize: '11px', fontFamily: "'Consolas', monospace", fontWeight: 700, marginLeft: '6px', flexShrink: 0 }}>
                                {!!activity.linesAdded && <span style={{ color: '#4ade80' }}>+{activity.linesAdded}</span>}
                                {!!activity.linesRemoved && <span style={{ color: '#f87171' }}>-{activity.linesRemoved}</span>}
                            </span>
                        )}
                    </RootDiv>
                );

            case 'agent_deleted':
                return (
                    <RootDiv>
                        <Trash2 size={13} color="#ef4444" style={{ flexShrink: 0 }} />
                        <Verb text="Deleted" />
                        <HoverableItem 
                            text={activity.file?.split('/').pop() || ''} 
                            icon={<FileIcon file={activity.file} />}
                            isClickable={false}
                        />
                        {activity.reason && (
                            <span style={{ color: '#8a8a8a', fontSize: '12px', fontStyle: 'italic', flexShrink: 0 }}>
                                ({activity.reason})
                            </span>
                        )}
                    </RootDiv>
                );

            case 'agent_renamed':
                return (
                    <RootDiv>
                        <ArrowRight size={13} color="#a78bfa" style={{ flexShrink: 0 }} />
                        <Verb text="Renamed" />
                        <HoverableItem 
                            text={activity.source?.split('/').pop() || ''} 
                            icon={<FileIcon file={activity.source} />}
                            isClickable={false}
                        />
                        <span style={{ color: '#8a8a8a', flexShrink: 0 }}>→</span>
                        <HoverableItem 
                            text={activity.destination?.split('/').pop() || ''} 
                            icon={<FileIcon file={activity.destination} />}
                            isClickable={!!(onOpenFile && activity.destination)}
                            onClick={() => onOpenFile && activity.destination && onOpenFile(activity.destination)}
                        />
                    </RootDiv>
                );

            case 'agent_copied':
                return (
                    <RootDiv>
                        <Copy size={13} color="#38bdf8" style={{ flexShrink: 0 }} />
                        <Verb text="Copied" />
                        <HoverableItem 
                            text={activity.source?.split('/').pop() || ''} 
                            icon={<FileIcon file={activity.source} />}
                            isClickable={false}
                        />
                        <span style={{ color: '#8a8a8a', flexShrink: 0 }}>→</span>
                        <HoverableItem 
                            text={activity.destination?.split('/').pop() || ''} 
                            icon={<FileIcon file={activity.destination} />}
                            isClickable={!!(onOpenFile && activity.destination)}
                            onClick={() => onOpenFile && activity.destination && onOpenFile(activity.destination)}
                        />
                    </RootDiv>
                );

            case 'agent_diagnostics': {
                const diags = activity.diagnostics || [];
                return (
                    <RootDiv>
                        <Bug size={13} color="#8a8a8a" style={{ flexShrink: 0 }} />
                        <Verb text="Diagnostics" />
                        {diags.length > 0 && (
                            <HoverableItem 
                                text={diags[0].file?.split('/').pop() || ''}
                                icon={<FileIcon file={diags[0].file} />}
                                isClickable={false}
                            />
                        )}
                    </RootDiv>
                );
            }

            case 'cmd_output':
                return (
                    <RootDiv>
                        <span style={{ color: activity.success ? '#4ade80' : '#ef4444', fontFamily: 'monospace', fontWeight: 'bold', flexShrink: 0 }}>&gt;_</span>
                        <Verb text={activity.success ? 'Ran Command' : 'Command Failed'} />
                        <HoverableItem text={`"${activity.command || ''}"`} isClickable={false} />
                    </RootDiv>
                );

            case 'plan_document':
                return (
                    <RootDiv>
                        <FileText size={13} color="#8a8a8a" style={{ flexShrink: 0 }} />
                        <Verb text="Created" />
                        <HoverableItem 
                            text={activity.title || activity.file || 'plan.md'} 
                            isClickable={!!(onOpenFile && activity.file)}
                            onClick={() => onOpenFile && activity.file && onOpenFile(activity.file)}
                        />
                    </RootDiv>
                );

            default: {
                let verbText = activity.label || activity.type;
                if (verbText === 'agent_activity' && activity.text) {
                    verbText = activity.text.split(' ')[0] || verbText;
                }

                // Clean verbText (e.g. strip leading # markdown headings)
                let cleanVerb = verbText.replace(/^#\s*/, '').trim();

                // Map "Generated plan" to "Created"
                if (cleanVerb.toLowerCase() === 'generated plan' || cleanVerb.toLowerCase().includes('generated plan')) {
                    cleanVerb = 'Created';
                }

                // Pick appropriate icon
                const isPlan = cleanVerb.toLowerCase().includes('plan');
                const IconComponent = isPlan ? FileText : Activity;
                const iconColor = isPlan ? '#a78bfa' : '#8a8a8a';

                let remainingText = activity.text || '';
                if (activity.text && activity.text.toLowerCase().startsWith(verbText.toLowerCase())) {
                    remainingText = activity.text.substring(verbText.length).trim();
                }

                return (
                    <RootDiv>
                        <IconComponent size={13} color={iconColor} style={{ flexShrink: 0 }} />
                        <Verb text={cleanVerb} />
                        <span style={{ 
                            color: '#8a8a8a', 
                            whiteSpace: 'nowrap', 
                            overflow: 'hidden', 
                            textOverflow: 'ellipsis',
                            maxWidth: '350px',
                            flexShrink: 1
                        }}>
                            {remainingText}
                        </span>
                    </RootDiv>
                );
            }
        }
    };

    // 📊 Right Side Stats
    const renderStats = () => {
        if (activity.type === 'agent_searched' && activity.resultsCount !== undefined) {
            return (
                <span style={{ fontSize: '13px', color: '#8a8a8a', fontFamily: 'system-ui, -apple-system, sans-serif', whiteSpace: 'nowrap', flexShrink: 0 }}>
                    {activity.resultsCount} {activity.resultsCount === 1 ? 'result' : 'results'}
                </span>
            );
        }

        if ((activity.type === 'agent_edited' || activity.type === 'agent_created')) {
            return null;
        }

        if (activity.type === 'agent_diagnostics') {
            const diags = activity.diagnostics || [];
            if (diags.length === 0) return null;
            return (
                <span style={{ fontSize: '12px', color: diags.some(d => d.severity === 'error') ? '#f87171' : '#fbbf24', fontFamily: 'monospace', whiteSpace: 'nowrap', flexShrink: 0 }}>
                    {diags.length} issues
                </span>
            );
        }

        return null;
    };

    return (
        <motion.div
            initial={{ opacity: 0, y: 2 }}
            animate={{ opacity: 1, y: 0 }}
            style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '4px 0',
                marginBottom: '2px',
                background: 'transparent',
                cursor: 'default',
                width: '100%',
                overflow: 'hidden'
            }}
        >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, flex: 1, overflow: 'hidden' }}>
                {renderContent()}
            </div>

            <div style={{ marginLeft: '16px', flexShrink: 0 }}>
                {renderStats()}
            </div>
        </motion.div>
    );
};
