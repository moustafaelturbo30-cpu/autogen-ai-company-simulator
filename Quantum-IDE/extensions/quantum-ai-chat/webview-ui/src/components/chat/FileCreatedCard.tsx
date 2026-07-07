// components/chat/FileCreatedCard.tsx
// ═══════════════════════════════════════════════════════════════════════════════
// 📄 FILE CREATED CARD - Antigravity-Style File Action Display
// ═══════════════════════════════════════════════════════════════════════════════

import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { FileText, ChevronRight, Check, X, ExternalLink } from 'lucide-react';
import { ExtBadge } from './SafeMessage';

export type FileAction = 'created' | 'modified' | 'deleted';
export type FileStatus = 'pending' | 'accepted' | 'rejected';

interface FileCreatedCardProps {
    fileName: string;
    filePath: string;
    action: FileAction;
    linesAdded: number;
    linesRemoved: number;
    status?: FileStatus;
    onAccept?: () => void;
    onReject?: () => void;
    onOpenDiff?: () => void;
    onOpenFile?: () => void;
}

export const FileCreatedCard: React.FC<FileCreatedCardProps> = ({
    fileName,
    filePath,
    action,
    linesAdded,
    linesRemoved,
    status = 'pending',
    onAccept,
    onReject,
    onOpenDiff,
    onOpenFile
}) => {
    const [isHovered, setIsHovered] = useState(false);

    const actionColors = {
        created: '#4ec9b0',
        modified: '#dcdcaa',
        deleted: '#f14c4c'
    };

    const actionLabels = {
        created: 'Created',
        modified: 'Modified',
        deleted: 'Deleted'
    };

    const statusStyles = {
        pending: { bg: '#2d2d2d', border: '#404040' },
        accepted: { bg: '#1e3a1e', border: '#2d5a2d' },
        rejected: { bg: '#3a1e1e', border: '#5a2d2d' }
    };

    return (
        <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => setIsHovered(false)}
            style={{
                background: statusStyles[status].bg,
                border: `1px solid ${statusStyles[status].border}`,
                borderRadius: '6px',
                padding: '10px 12px',
                marginBottom: '8px',
                transition: 'all 0.15s'
            }}
        >
            {/* Header: Action + File Name + Stats */}
            <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '8px'
            }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {/* Action Icon */}
                    <div style={{
                        width: '6px',
                        height: '6px',
                        borderRadius: '50%',
                        background: actionColors[action]
                    }} />

                    {/* Action Label */}
                    <span style={{
                        fontSize: '11px',
                        color: actionColors[action],
                        fontWeight: 500
                    }}>
                        {actionLabels[action]}
                    </span>

                    {/* File Icon + Name */}
                    <div 
                        onClick={() => onOpenFile?.()}
                        title={onOpenFile ? `Open ${fileName} in editor` : undefined}
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            color: onOpenFile ? 'var(--vscode-textLink-foreground, #4fc1ff)' : '#e1e1e1',
                            cursor: onOpenFile ? 'pointer' : 'default',
                            padding: '2px 4px',
                            borderRadius: '4px',
                            transition: 'all 0.15s ease',
                        }}
                        onMouseEnter={(e) => {
                            if (onOpenFile) {
                                e.currentTarget.style.background = 'rgba(255,255,255,0.06)';
                            }
                        }}
                        onMouseLeave={(e) => {
                            if (onOpenFile) {
                                e.currentTarget.style.background = 'transparent';
                            }
                        }}
                    >
                        <ExtBadge lang={fileName} />
                        <span style={{ fontSize: '13px', fontWeight: 500, fontStyle: onOpenFile ? 'italic' : 'normal' }}>
                            {fileName}
                        </span>
                    </div>
                </div>

                {/* Diff Stats */}
                <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '12px',
                    fontFamily: 'Consolas, monospace'
                }}>
                    {linesAdded > 0 && (
                        <span style={{ color: '#4ec9b0' }}>+{linesAdded}</span>
                    )}
                    {linesRemoved > 0 && (
                        <span style={{ color: '#f14c4c' }}>-{linesRemoved}</span>
                    )}
                </div>
            </div>

            {/* File Path (subtle) */}
            <div style={{
                fontSize: '11px',
                color: '#6e6e6e',
                marginBottom: '10px',
                display: 'flex',
                alignItems: 'center',
                gap: '4px'
            }}>
                <ChevronRight size={12} />
                {filePath}
            </div>

            {/* Actions Row */}
            <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between'
            }}>
                {/* Left: Open Diff */}
                {onOpenDiff && (
                    <button
                        onClick={onOpenDiff}
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '4px 8px',
                            background: 'transparent',
                            border: 'none',
                            borderRadius: '4px',
                            color: '#3794ff',
                            fontSize: '11px',
                            cursor: 'pointer',
                            transition: 'all 0.15s'
                        }}
                        onMouseEnter={e => e.currentTarget.style.background = '#2d2d2d'}
                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                    >
                        <ExternalLink size={12} />
                        Open diff
                    </button>
                )}

                {/* Right: Accept / Reject */}
                {status === 'pending' && (
                    <div style={{ display: 'flex', gap: '8px' }}>
                        {onReject && (
                            <button
                                onClick={onReject}
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    padding: '4px 10px',
                                    background: 'transparent',
                                    border: '1px solid #5a2d2d',
                                    borderRadius: '4px',
                                    color: '#f14c4c',
                                    fontSize: '11px',
                                    cursor: 'pointer',
                                    transition: 'all 0.15s'
                                }}
                                onMouseEnter={e => {
                                    e.currentTarget.style.background = '#3a1e1e';
                                }}
                                onMouseLeave={e => {
                                    e.currentTarget.style.background = 'transparent';
                                }}
                            >
                                <X size={12} />
                                Reject
                            </button>
                        )}

                        {onAccept && (
                            <button
                                onClick={onAccept}
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    padding: '4px 10px',
                                    background: '#007aff',
                                    border: 'none',
                                    borderRadius: '4px',
                                    color: '#ffffff',
                                    fontSize: '11px',
                                    fontWeight: 500,
                                    cursor: 'pointer',
                                    transition: 'all 0.15s'
                                }}
                                onMouseEnter={e => {
                                    e.currentTarget.style.background = '#005bb5';
                                }}
                                onMouseLeave={e => {
                                    e.currentTarget.style.background = '#007aff';
                                }}
                            >
                                <Check size={12} />
                                Accept
                            </button>
                        )}
                    </div>
                )}

                {/* Status Badge if not pending */}
                {status !== 'pending' && (
                    <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px',
                        fontSize: '11px',
                        color: status === 'accepted' ? '#4ec9b0' : '#f14c4c'
                    }}>
                        {status === 'accepted' ? <Check size={12} /> : <X size={12} />}
                        {status === 'accepted' ? 'Accepted' : 'Rejected'}
                    </div>
                )}
            </div>
        </motion.div>
    );
};

// ═══════════════════════════════════════════════════════════════════════════════
// 📦 BATCH ACTIONS BAR
// ═══════════════════════════════════════════════════════════════════════════════

interface BatchActionsBarProps {
    pendingCount: number;
    onAcceptAll: () => void;
    onRejectAll: () => void;
}

export const BatchActionsBar: React.FC<BatchActionsBarProps> = ({
    pendingCount,
    onAcceptAll,
    onRejectAll
}) => {
    if (pendingCount === 0) return null;

    return (
        <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '8px 12px',
                background: '#252526',
                borderRadius: '6px',
                marginBottom: '12px',
                border: '1px solid #3c3c3c'
            }}
        >
            <span style={{ fontSize: '12px', color: '#cccccc' }}>
                {pendingCount} file{pendingCount > 1 ? 's' : ''} pending approval
            </span>

            <div style={{ display: 'flex', gap: '8px' }}>
                <button
                    onClick={onRejectAll}
                    style={{
                        padding: '4px 10px',
                        background: 'transparent',
                        border: '1px solid #5a2d2d',
                        borderRadius: '4px',
                        color: '#f14c4c',
                        fontSize: '11px',
                        cursor: 'pointer'
                    }}
                >
                    Reject All
                </button>

                <button
                    onClick={onAcceptAll}
                    style={{
                        padding: '4px 10px',
                        background: '#007aff',
                        border: 'none',
                        borderRadius: '4px',
                        color: '#ffffff',
                        fontSize: '11px',
                        fontWeight: 500,
                        cursor: 'pointer'
                    }}
                >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}><Check size={12} /> Accept All</span>
                </button>
            </div>
        </motion.div>
    );
};

export default FileCreatedCard;
