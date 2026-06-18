import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    Brain, ChevronDown, ChevronUp, Sparkles, Clock,
    CheckCircle2, Circle, AlertCircle, FileCode, Loader2,
    Bot, Shield, Briefcase, Layout, Server, Monitor,
    Palette, Zap, FlaskConical, Eye, User, Link
} from 'lucide-react';
import { AgentActivity, AgentActivityCard } from './AgentActivityCard';

// 🎨 Agent Colors
const AGENT_COLORS: Record<string, string> = {
    nour: '#6366f1',
    ahmed: '#8b5cf6',
    khalid: '#06b6d4',
    layla: '#ec4899',
    genius: '#10b981',
    omar: '#f59e0b',
    zainab: '#3b82f6',
    yasser: '#ef4444',
    huda: '#8b5cf6',
    sami: '#14b8a6',
    karim: '#fbbf24',
    ammar: '#6366f1'
};

// 🎭 Agent Icons
const getAgentIcon = (agentId: string, size = 18) => {
    const color = AGENT_COLORS[agentId] || '#6366f1';
    switch (agentId) {
        case 'nour': return <Brain size={size} color={color} />;
        case 'ahmed': return <Briefcase size={size} color={color} />;
        case 'khalid': return <Layout size={size} color={color} />;
        case 'layla': return <Palette size={size} color={color} />;
        case 'genius': return <Zap size={size} color={color} />;
        case 'omar': return <Server size={size} color={color} />;
        case 'zainab': return <Monitor size={size} color={color} />;
        case 'yasser': return <FlaskConical size={size} color={color} />;
        case 'huda': return <Eye size={size} color={color} />;
        case 'sami': return <Palette size={size} color={color} />;
        case 'karim': return <Bot size={size} color={color} />;
        case 'ammar': return <Link size={size} color={color} />;
        default: return <User size={size} color={color} />;
    }
};

// 📊 Progress Step
interface ProgressStep {
    step: string;
    status: 'pending' | 'active' | 'completed' | 'error';
    details?: string;
    duration?: number;
    activities?: AgentActivity[]; // 🆕 Nested activities
}

// 📁 File Edit
interface FileEdit {
    path: string;
    action: 'created' | 'modified' | 'deleted';
    linesAdded?: number;
    linesRemoved?: number;
}

// 🎭 Agent Thinking Card Props
interface AgentThinkingCardProps {
    agentId: string;
    agentName: string;
    agentRole?: string;
    isThinking: boolean;
    thinkingContent: string;
    progressSteps: ProgressStep[];
    filesEdited: FileEdit[];
    duration: number;
    isExpanded?: boolean;
    onToggleExpand?: () => void;
    collapsed?: boolean;
}

export const AgentThinkingCard: React.FC<AgentThinkingCardProps> = ({
    agentId,
    agentName,
    agentRole,
    isThinking,
    thinkingContent,
    progressSteps,
    filesEdited,
    duration,
    isExpanded: controlledExpanded,
    onToggleExpand,
    collapsed = false
}) => {
    const [isExpanded, setIsExpanded] = useState(false);
    const [thinkingExpanded, setThinkingExpanded] = useState(false);
    const contentRef = useRef<HTMLDivElement>(null);

    const color = AGENT_COLORS[agentId] || '#6366f1';

    // Auto-scroll thinking content
    useEffect(() => {
        if (contentRef.current && thinkingExpanded && isThinking) {
            contentRef.current.scrollTop = contentRef.current.scrollHeight;
        }
    }, [thinkingContent, thinkingExpanded, isThinking]);

    // 🔄 Sync with controlled prop (Parent override)
    useEffect(() => {
        if (controlledExpanded !== undefined) {
            setIsExpanded(controlledExpanded);
        }
    }, [controlledExpanded]);

    // 🚀 Auto-expand when thinking starts
    useEffect(() => {
        if (isThinking) {
            setIsExpanded(true);
            setThinkingExpanded(true);
        }
    }, [isThinking]);

    const toggleExpand = () => {
        if (onToggleExpand) {
            onToggleExpand();
        } else {
            setIsExpanded(!isExpanded);
        }
    };

    const formatDuration = (seconds: number) => {
        if (seconds < 60) return `${seconds.toFixed(1)}ث`;
        const mins = Math.floor(seconds / 60);
        const secs = (seconds % 60).toFixed(0);
        return `${mins}د ${secs}ث`;
    };

    // Don't render if collapsed and nothing to show
    if (collapsed && !isThinking && progressSteps.length === 0) {
        return null;
    }

    return (
        <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            style={{
                fontFamily: "'IBM Plex Sans Arabic', sans-serif",
                marginBottom: '12px',
                background: '#1e1e1e',
                borderRadius: '12px',
                border: `1px solid ${color}30`,
                overflow: 'hidden'
            }}
        >
            {/* 🎭 Agent Header */}
            <div
                onClick={toggleExpand}
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 16px',
                    cursor: 'pointer',
                    background: isThinking ? `${color}10` : 'transparent',
                    transition: 'background 0.2s'
                }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    {/* Agent Icon */}
                    <div style={{
                        width: 36,
                        height: 36,
                        borderRadius: '50%',
                        background: `${color}20`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        border: `2px solid ${color}50`
                    }}>
                        {isThinking ? (
                            <motion.div
                                animate={{ rotate: 360 }}
                                transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
                            >
                                {getAgentIcon(agentId, 20)}
                            </motion.div>
                        ) : (
                            getAgentIcon(agentId, 20)
                        )}
                    </div>

                    {/* Agent Info */}
                    <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{
                            fontSize: '14px',
                            fontWeight: 600,
                            color: '#fff',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            flexWrap: 'nowrap',
                            overflow: 'hidden'
                        }}>
                            <span style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
                                {agentName}
                            </span>
                            {isThinking ? (
                                <span style={{
                                    fontSize: '11px',
                                    color: color,
                                    background: `${color}20`,
                                    padding: '2px 8px',
                                    borderRadius: '10px',
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    flexShrink: 1,
                                    maxWidth: '100%'
                                }}>
                                    {(() => {
                                        if (!thinkingContent || !thinkingContent.trim()) return 'يفكر...';
                                        // فلترة سطور الأنشطة والوسوم البرمجية حتى لا تظهر في ترويسة التفكير
                                        const lines = thinkingContent.split('\n')
                                            .filter(l => l.trim().length > 0 && !l.includes('__ACTIVITY__') && !l.trim().startsWith('<tool_call') && !l.trim().startsWith('</tool_call'));
                                        const lastLine = lines.pop() || '';
                                        return lastLine.replace(/[#*>_`]/g, '').replace(/<\/?\w+>/g, '').trim().substring(0, 45) || 'يفكر...';
                                    })()}
                                </span>
                            ) : (
                                <span style={{
                                    fontSize: '11px',
                                    color: '#22c55e',
                                    background: '#22c55e20',
                                    padding: '2px 8px',
                                    borderRadius: '10px',
                                    whiteSpace: 'nowrap',
                                    flexShrink: 0
                                }}>
                                    مكتمل
                                </span>
                            )}
                        </div>
                        {agentRole && (
                            <div style={{ fontSize: '12px', color: '#94a3b8' }}>
                                {agentRole}
                            </div>
                        )}
                    </div>
                </div>

                {/* Duration & Expand */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    {duration > 0 && (
                        <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px',
                            fontSize: '12px',
                            color: '#64748b',
                            background: '#1e1e2e',
                            padding: '4px 8px',
                            borderRadius: '6px'
                        }}>
                            <Clock size={12} />
                            {formatDuration(duration)}
                        </div>
                    )}
                    {isExpanded ? <ChevronUp size={18} color="#64748b" /> : <ChevronDown size={18} color="#64748b" />}
                </div>
            </div>

            {/* 🧠 Thinking Section (Collapsed by default) */}
            <AnimatePresence>
                {isExpanded && thinkingContent && (
                    <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.2 }}
                    >
                        {/* Thinking Header */}
                        <div
                            onClick={(e) => { e.stopPropagation(); setThinkingExpanded(!thinkingExpanded); }}
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                padding: '8px 16px',
                                background: '#151520',
                                cursor: 'pointer',
                                borderTop: '1px solid #2d2d2d'
                            }}
                        >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <Brain size={14} color="#3b82f6" />
                                <span style={{ fontSize: '12px', color: '#94a3b8' }}>
                                    فكر لمدة {formatDuration(duration)}
                                </span>
                            </div>
                            {thinkingExpanded ? <ChevronUp size={14} color="#64748b" /> : <ChevronDown size={14} color="#64748b" />}
                        </div>

                        {/* Thinking Content */}
                        <AnimatePresence>
                            {thinkingExpanded && (
                                <motion.div
                                    initial={{ height: 0 }}
                                    animate={{ height: 'auto' }}
                                    exit={{ height: 0 }}
                                    style={{ overflow: 'hidden' }}
                                >
                                    <div
                                        ref={contentRef}
                                        style={{
                                            padding: '12px 16px',
                                            background: '#0d0d14',
                                            fontSize: '13px',
                                            lineHeight: '1.6',
                                            color: '#cbd5e1',
                                            maxHeight: '200px',
                                            overflowY: 'auto',
                                            whiteSpace: 'pre-wrap',
                                            direction: 'rtl',
                                            borderLeft: `3px solid ${color}`
                                        }}
                                    >
                                        {thinkingContent}
                                        {isThinking && (
                                            <motion.span
                                                animate={{ opacity: [0, 1, 0] }}
                                                transition={{ duration: 0.8, repeat: Infinity }}
                                                style={{ color: color, marginRight: '2px' }}
                                            >
                                                ▋
                                            </motion.span>
                                        )}
                                    </div>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* 📋 Progress Steps */}
            <AnimatePresence>
                {isExpanded && progressSteps.length > 0 && (
                    <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        style={{ padding: '12px 16px', borderTop: '1px solid #2d2d2d' }}
                    >
                        <div style={{ fontSize: '12px', color: '#94a3b8', marginBottom: '8px' }}>
                            تحديثات التقدم
                        </div>
                        {progressSteps.map((step, index) => (
                            <div key={index} style={{ marginBottom: '8px' }}>
                                <div
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '8px',
                                        padding: '6px 0',
                                        fontSize: '13px',
                                        color: step.status === 'completed' ? '#22c55e' :
                                            step.status === 'error' ? '#ef4444' :
                                                step.status === 'active' ? '#3b82f6' : '#64748b'
                                    }}
                                >
                                    {step.status === 'completed' && <CheckCircle2 size={14} />}
                                    {step.status === 'active' && <Loader2 size={14} className="animate-spin" />}
                                    {step.status === 'pending' && <Circle size={14} />}
                                    {step.status === 'error' && <AlertCircle size={14} />}
                                    <span>{step.step}</span>
                                    {step.duration && (
                                        <span style={{ fontSize: '11px', opacity: 0.6 }}>
                                            ({formatDuration(step.duration)})
                                        </span>
                                    )}
                                </div>

                                {/* 🆕 Render Activities for this step */}
                                {step.activities && step.activities.length > 0 && (
                                    <div style={{ marginLeft: '22px', borderLeft: '1px solid #2d2d2d', paddingLeft: '8px' }}>
                                        {step.activities.map((activity, actIdx) => (
                                            <AgentActivityCard
                                                key={actIdx}
                                                activity={activity}
                                                agentColor={color}
                                            />
                                        ))}
                                    </div>
                                )}
                            </div>
                        ))}
                    </motion.div>
                )}
            </AnimatePresence>

            {/* 📁 Files Edited */}
            <AnimatePresence>
                {isExpanded && filesEdited.length > 0 && (
                    <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        style={{ padding: '12px 16px', borderTop: '1px solid #2d2d2d' }}
                    >
                        <div style={{ fontSize: '12px', color: '#94a3b8', marginBottom: '8px' }}>
                            الملفات المعدلة
                        </div>
                        {filesEdited.map((file, index) => (
                            <div
                                key={index}
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '8px',
                                    padding: '4px 0',
                                    fontSize: '12px',
                                    color: '#94a3b8'
                                }}
                            >
                                <FileCode size={14} color="#4ec9b0" />
                                <span style={{ color: '#4ec9b0' }}>{file.path.split('/').pop()}</span>
                                {file.linesAdded && (
                                    <span style={{ color: '#22c55e' }}>+{file.linesAdded}</span>
                                )}
                                {file.linesRemoved && (
                                    <span style={{ color: '#ef4444' }}>-{file.linesRemoved}</span>
                                )}
                            </div>
                        ))}
                    </motion.div>
                )}
            </AnimatePresence>
        </motion.div>
    );
};

// 🎭 Multi-Agent Thinking Panel
interface MultiAgentThinkingPanelProps {
    agents: Record<string, {
        agentId: string;
        agentName: string;
        agentRole?: string;
        isThinking: boolean;
        thinkingContent: string;
        progressSteps: ProgressStep[];
        filesEdited: FileEdit[];
        duration: number;
    }>;
    isBuilding: boolean;
    onExpandAll?: () => void;
    onCollapseAll?: () => void;
}

export const MultiAgentThinkingPanel: React.FC<MultiAgentThinkingPanelProps> = ({
    agents,
    isBuilding,
    onExpandAll,
    onCollapseAll
}) => {
    const [allExpanded, setAllExpanded] = useState(false);

    const activeAgents = Object.values(agents).filter(a => a.isThinking || a.progressSteps.length > 0 || a.thinkingContent);

    if (activeAgents.length === 0 && !isBuilding) {
        return null;
    }

    return (
        <div style={{
            fontFamily: "'IBM Plex Sans Arabic', sans-serif",
            padding: '16px',
            background: '#161616',
            borderRadius: '12px',
            marginBottom: '16px'
        }}>
            {/* Header */}
            <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '12px'
            }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Sparkles size={18} color="#fbbf24" />
                    <span style={{ fontSize: '14px', fontWeight: 600, color: '#fff' }}>
                        فريق العمل ({activeAgents.length} نشط)
                    </span>
                </div>

                {!isBuilding && activeAgents.length > 0 && (
                    <button
                        onClick={() => {
                            setAllExpanded(!allExpanded);
                            if (allExpanded) onCollapseAll?.();
                            else onExpandAll?.();
                        }}
                        style={{
                            background: 'transparent',
                            border: 'none',
                            color: '#64748b',
                            fontSize: '12px',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px'
                        }}
                    >
                        {allExpanded ? (
                            <>
                                <ChevronUp size={14} />
                                طي الكل
                            </>
                        ) : (
                            <>
                                <ChevronDown size={14} />
                                توسيع الكل
                            </>
                        )}
                    </button>
                )}
            </div>

            {/* Agent Cards */}
            <AnimatePresence>
                {activeAgents.map(agent => (
                    <AgentThinkingCard
                        key={agent.agentId}
                        {...agent}
                        isExpanded={allExpanded}
                    />
                ))}
            </AnimatePresence>
        </div>
    );
};

export default AgentThinkingCard;
