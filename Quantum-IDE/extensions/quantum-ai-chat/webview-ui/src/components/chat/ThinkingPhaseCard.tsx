// components/chat/ThinkingPhaseCard.tsx
// ═══════════════════════════════════════════════════════════════════════════════
// 🧠 THINKING PHASE CARD - Antigravity-Style Multi-Phase Thinking Display
// ═══════════════════════════════════════════════════════════════════════════════

import React, { memo, memo } from 'react';
import { motion } from 'framer-motion';
import { Brain, FolderSearch, FileText, Check, Loader } from 'lucide-react';

export type PhaseType = 'thinking' | 'analyzing' | 'creating' | 'done';

export interface ThinkingPhase {
    id: string;
    type: PhaseType;
    label: string;
    duration?: number; // in seconds
    details?: string;  // e.g., file path for "Analyzed"
    isActive?: boolean;
}

interface ThinkingPhaseCardProps {
    phases: ThinkingPhase[];
}

const _ThinkingPhaseCard: React.FC<ThinkingPhaseCardProps> = ({ phases }) => {
    const getPhaseIcon = (type: PhaseType, isActive: boolean) => {
        const iconProps = { size: 14, style: { flexShrink: 0 } };

        if (isActive) {
            return (
                <motion.div
                    animate={{ rotate: 360 }}
                    transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
                >
                    <Loader {...iconProps} />
                </motion.div>
            );
        }

        switch (type) {
            case 'thinking':
                return <Brain {...iconProps} />;
            case 'analyzing':
                return <FolderSearch {...iconProps} />;
            case 'creating':
                return <FileText {...iconProps} />;
            case 'done':
                return <Check {...iconProps} />;
            default:
                return <Brain {...iconProps} />;
        }
    };

    const getPhaseColor = (type: PhaseType) => {
        switch (type) {
            case 'thinking':
                return '#dcdcaa';
            case 'analyzing':
                return '#9cdcfe';
            case 'creating':
                return '#4ec9b0';
            case 'done':
                return '#6a9955';
            default:
                return '#cccccc';
        }
    };

    return (
        <div style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '4px',
            padding: '8px 0'
        }}>
            {phases.map((phase, index) => (
                <motion.div
                    key={phase.id}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: index * 0.1 }}
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        padding: '6px 10px',
                        background: phase.isActive ? '#2d2d2d' : 'transparent',
                        borderRadius: '4px',
                        color: getPhaseColor(phase.type),
                        fontSize: '12px'
                    }}
                >
                    {/* Connector Line (for non-first items) */}
                    {index > 0 && (
                        <div style={{
                            position: 'absolute',
                            left: '18px',
                            top: '-8px',
                            width: '1px',
                            height: '8px',
                            background: '#3c3c3c'
                        }} />
                    )}

                    {/* Collapse Arrow */}
                    <span style={{ color: '#6e6e6e', fontSize: '10px' }}>▸</span>

                    {/* Icon */}
                    {getPhaseIcon(phase.type, phase.isActive || false)}

                    {/* Label */}
                    <span style={{ fontWeight: 500 }}>{phase.label}</span>

                    {/* Duration (if available) */}
                    {phase.duration && phase.duration > 0 && (
                        <span style={{
                            color: '#6e6e6e',
                            fontSize: '11px',
                            marginLeft: 'auto'
                        }}>
                            {phase.duration}s
                        </span>
                    )}

                    {/* Details (e.g., file path) */}
                    {phase.details && (
                        <span style={{
                            color: '#569cd6',
                            fontSize: '11px',
                            marginLeft: '4px',
                            opacity: 0.8
                        }}>
                            {phase.details}
                        </span>
                    )}
                </motion.div>
            ))}
        </div>
    );
};

// ═══════════════════════════════════════════════════════════════════════════════
// 🔄 LIVE THINKING INDICATOR
// ═══════════════════════════════════════════════════════════════════════════════

interface LiveThinkingIndicatorProps {
    agentName?: string;
    startTime?: number;
    label?: string;
}

export const LiveThinkingIndicator: React.FC<LiveThinkingIndicatorProps> = ({
    agentName = 'Agent',
    startTime,
    label = 'Thinking'
}) => {
    const [elapsed, setElapsed] = React.useState(0);

    React.useEffect(() => {
        if (!startTime) return;

        const interval = setInterval(() => {
            setElapsed(Math.floor((Date.now() - startTime) / 1000));
        }, 1000);

        return () => clearInterval(interval);
    }, [startTime]);

    return (
        <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '8px 12px',
                background: '#252526',
                borderRadius: '6px',
                border: '1px solid #3c3c3c',
                color: '#dcdcaa',
                fontSize: '12px'
            }}
        >
            <motion.div
                animate={{ rotate: 360 }}
                transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
            >
                <Brain size={14} />
            </motion.div>

            <span>{label}</span>

            {elapsed > 0 && (
                <span style={{ color: '#6e6e6e', marginLeft: 'auto' }}>
                    {elapsed}s
                </span>
            )}
        </motion.div>
    );
};

export default ThinkingPhaseCard;

// PERF-2: Memoized — prevents re-render when parent re-renders with unchanged props
export const ThinkingPhaseCard = memo(_ThinkingPhaseCard);
