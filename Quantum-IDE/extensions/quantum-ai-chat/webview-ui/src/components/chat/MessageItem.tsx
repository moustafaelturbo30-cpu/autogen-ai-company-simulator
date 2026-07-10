import React from 'react';
import { motion } from 'framer-motion';
import { MessageSquare } from 'lucide-react';
import { SafeMessage } from './SafeMessage';
import { Message } from './data/chatService';
import { AgentActivityAccordion } from './AgentActivityAccordion';
import { TerminalCard } from './TerminalCard';

// 🔧 MessageItem Component - Redesigned with premium chat UI
// Updated to separate thinking content and activity/terminal parts to avoid nesting issues.
export const AGENT_COLORS: Record<string, string> = {
    'genius': 'linear-gradient(135deg, #4b5563 0%, #374151 100%)',
    'karim': 'linear-gradient(135deg, #6b7280 0%, #4b5563 100%)',
    'nour': 'linear-gradient(135deg, #9ca3af 0%, #6b7280 100%)',
    'ahmed': 'linear-gradient(135deg, #4b5563 0%, #1f2937 100%)',
    'khalid': 'linear-gradient(135deg, #6b7280 0%, #4b5563 100%)',
    'omar': 'linear-gradient(135deg, #9ca3af 0%, #6b7280 100%)',
    'zainab': 'linear-gradient(135deg, #d1d5db 0%, #9ca3af 100%)',
    'layla': 'linear-gradient(135deg, #6b7280 0%, #4b5563 100%)',
    'sami': 'linear-gradient(135deg, #4b5563 0%, #374151 100%)',
    'huda': 'linear-gradient(135deg, #9ca3af 0%, #6b7280 100%)',
    'default': 'linear-gradient(135deg, #6b7280 0%, #4b5563 100%)',
};


const DIAGNOSTIC_TOOLS = [
    'read_file', 'view_file', 'list_dir', 'grep_search', 
    'find_by_name', 'codebase_search', 'view_file_outline',
    'web_search', 'search_web', 'read_url', 'read_url_content',
    'agent_analyzed', 'agent_searched', 'agent_web_search', 'agent_diagnostics'
];

const isDiagnostic = (part: any) => {
    if (part.type === 'thinking') return true;
    if (part.type === 'activity') {
        const action = part.data?.action || part.data?.toolName || '';
        if (DIAGNOSTIC_TOOLS.includes(action)) return true;
        
        const activityType = part.data?.type || '';
        if (['agent_analyzed', 'agent_searched', 'agent_web_search', 'agent_diagnostics'].includes(activityType)) return true;
        
        const label = (part.data?.label || '').toLowerCase();
        if (!action && (
            label.includes('scan') || 
            label.includes('search') || 
            label.includes('listed') || 
            label.includes('found') || 
            label.includes('read') || 
            label.includes('analyz')
        )) return true;
    }
    return false;
};

// 🛡️ Robust protocol-marker JSON parser.
// The __ACTIVITY__/__TERMINAL_REQUEST__ regex is greedy up to the last '}' on the
// line, so trailing text can get swallowed and break JSON.parse. This helper
// recovers the largest valid JSON prefix and returns any leftover text, so raw
// protocol JSON never leaks into the rendered chat.
const parseMarkerJson = (raw: string): { data: any; rest: string } | null => {
    let end = raw.length;
    while (end > 0) {
        const candidate = raw.substring(0, end);
        if (candidate.endsWith('}')) {
            try {
                return { data: JSON.parse(candidate), rest: raw.substring(end) };
            } catch { /* keep shrinking to the previous '}' */ }
        }
        const prevBrace = raw.lastIndexOf('}', end - 2);
        if (prevBrace < 0) break;
        end = prevBrace + 1;
    }
    return null;
};

// 🧹 Strip protocol markers and thinking blocks before copying to clipboard,
// so the user copies clean prose instead of raw JSON/protocol text.
const cleanContentForCopy = (content: string): string => {
    return content
        .replace(/__(?:ACTIVITY|TERMINAL_REQUEST)__:\{[^\n]*\}(?:\n|$)/g, '')
        .replace(/<thinking>[\s\S]*?(?:<\/thinking>|$)/gi, '')
        .trim();
};

export const MessageItem = React.memo(({
    msg,
    isLast,
    activeAgentId,
    isThinking,
    thinkingContent,
    thinkingAgentName,
    thinkingType,
    thinkingStartTime,
    onOpenFile,
    onRestoreMessage
}: {
    msg: Message,
    isLast: boolean,
    activeAgentId?: string,
    isThinking: boolean,
    thinkingContent: string,
    thinkingAgentName: string,
    thinkingType: string,
    thinkingStartTime?: number,
    onOpenFile?: (path: string) => void,
    onRestoreMessage?: () => void
}) => {
    const isAssistant = msg.senderId === 'assistant' || msg.role === 'assistant';
    const agentName = isAssistant ? (activeAgentId || 'genius') : 'user';
    const avatarGradient = AGENT_COLORS[agentName] || AGENT_COLORS['default'];
    const [showConfirm, setShowConfirm] = React.useState(false);

    return (
        <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            style={{
                display: 'flex',
                flexDirection: 'column',
                marginBottom: '16px',
                alignSelf: 'stretch',
                boxSizing: 'border-box',
                gap: '4px'
            }}
        >
            {/* Header / Thinking Status (Minimalist, No Avatars) */}
            {msg.isStreaming && isAssistant && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '2px' }}>
                    <span style={{ fontSize: '12px', color: '#94a3b8', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ display: 'inline-block', width: '12px', textAlign: 'center' }}>
                            <motion.span animate={{ opacity: [1, 0.3, 1] }} transition={{ duration: 1.5, repeat: Infinity }}>●</motion.span>
                        </span>
                        {isThinking ? 'Agent is thinking...' : 'Typing...'}
                    </span>
                </div>
            )}

            {/* 🖼️ Attached image */}
            {msg.image && (
                <div style={{
                    marginBottom: '8px',
                    borderRadius: '12px',
                    overflow: 'hidden',
                    border: '1px solid #3c3c3c',
                    maxWidth: '280px',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.2)'
                }}>
                    <img
                        src={`data:image/jpeg;base64,${msg.image}`}
                        alt="User Attachment"
                        style={{
                            width: '100%',
                            height: 'auto',
                            display: 'block'
                        }}
                    />
                </div>
            )}

            {/* Message Bubble Minimalist */}
            <div
                dir="auto"
                        style={{
                            padding: isAssistant ? '0 0 0 16px' : '8px 12px',
                            border: isAssistant ? 'none' : '1px solid rgba(255, 255, 255, 0.15)',
                            background: isAssistant ? 'transparent' : 'var(--vscode-editor-inactive-selection-background, rgba(255,255,255,0.03))',
                            borderRadius: isAssistant ? '0' : '6px',
                            color: isAssistant ? 'var(--text-primary, #E5E7EB)' : 'var(--text-secondary, #94A3B8)',
                            fontSize: '13px',
                            lineHeight: '1.6',
                            position: 'relative',
                            minWidth: '60px',
                            boxSizing: 'border-box',
                            wordBreak: 'break-word',
                            marginTop: isAssistant ? '0' : '8px'
                        }}
            >
                {isAssistant ? (
                    <>
                        {(() => {
                            const parts = [];
                            let currentIndex = 0;
                            const regex = /__(ACTIVITY|TERMINAL_REQUEST)__:(\{[^\n]+\})(?:\n|$)|<thinking>([\s\S]*?)(?:<\/thinking>|$)/gi;
                            let match;
                            while ((match = regex.exec(msg.content)) !== null) {
                                if (match.index > currentIndex) {
                                    parts.push({ type: 'text', content: msg.content.substring(currentIndex, match.index) });
                                }
                                if (match[3] !== undefined) {
                                    // It's a thinking block!
                                    const thinkingContentText = match[3];
                                    const subRegex = /__(ACTIVITY)__:(\{[^\n]+\})(?:\n|$)/gi;
                                    let subMatch;
                                    let subCurrentIndex = 0;
                                    while ((subMatch = subRegex.exec(thinkingContentText)) !== null) {
                                        if (subMatch.index > subCurrentIndex) {
                                            parts.push({ type: 'thinking', content: thinkingContentText.substring(subCurrentIndex, subMatch.index) });
                                        }
                                        const parsedSub = parseMarkerJson(subMatch[2]);
                                        if (parsedSub) {
                                            parts.push({ type: 'activity', data: parsedSub.data });
                                            if (parsedSub.rest.trim()) {
                                                parts.push({ type: 'thinking', content: parsedSub.rest });
                                            }
                                        } else {
                                            // Malformed marker inside thinking — keep it hidden in the thinking card
                                            parts.push({ type: 'thinking', content: subMatch[0] });
                                        }
                                        subCurrentIndex = subRegex.lastIndex;
                                    }
                                    if (subCurrentIndex < thinkingContentText.length) {
                                        parts.push({ type: 'thinking', content: thinkingContentText.substring(subCurrentIndex) });
                                    }
                                } else {
                                    const parsed = parseMarkerJson(match[2]);
                                    if (parsed) {
                                        if (match[1] === 'TERMINAL_REQUEST') {
                                            parts.push({ type: 'terminal_request', data: parsed.data });
                                        } else {
                                            parts.push({ type: 'activity', data: parsed.data });
                                        }
                                        if (parsed.rest.trim()) {
                                            parts.push({ type: 'text', content: parsed.rest });
                                        }
                                    }
                                    // Malformed protocol marker: drop it silently instead of
                                    // leaking raw __ACTIVITY__ JSON text into the chat bubble.
                                }
                                currentIndex = regex.lastIndex;
                            }
                            if (currentIndex < msg.content.length) {
                                parts.push({ type: 'text', content: msg.content.substring(currentIndex) });
                            }

                            const groupParts = (allParts: any[]) => {
                                const grouped: any[] = [];
                                let currentAccordionParts: any[] = [];

                                // Find the index of the last non-text, non-thinking part.
                                // Everything after this index that is 'text' is the final
                                // user-facing response and should be rendered outside the accordion.
                                let lastActivityIdx = -1;
                                for (let i = allParts.length - 1; i >= 0; i--) {
                                    const t = allParts[i].type;
                                    if (t !== 'text' && t !== 'thinking') {
                                        lastActivityIdx = i;
                                        break;
                                    }
                                }

                                for (let i = 0; i < allParts.length; i++) {
                                    const part = allParts[i];

                                    if (part.type === 'terminal_request') {
                                        // Terminal approval cards always break the accordion
                                        if (currentAccordionParts.length > 0) {
                                            grouped.push({ type: 'accordion', parts: currentAccordionParts });
                                            currentAccordionParts = [];
                                        }
                                        grouped.push(part);
                                    } else if (part.type === 'text') {
                                        if (part.content.trim().length === 0) continue; // skip empty

                                        if (i <= lastActivityIdx) {
                                            // Text that appears BEFORE or BETWEEN tool calls →
                                            // self-narration / intermediate reasoning → stays inside accordion
                                            currentAccordionParts.push(part);
                                        } else {
                                            // Text that appears AFTER all tool calls →
                                            // final user-facing response → render outside accordion
                                            if (currentAccordionParts.length > 0) {
                                                grouped.push({ type: 'accordion', parts: currentAccordionParts });
                                                currentAccordionParts = [];
                                            }
                                            grouped.push(part);
                                        }
                                    } else {
                                        // thinking, activity, etc. → always inside accordion
                                        currentAccordionParts.push(part);
                                    }
                                }

                                if (currentAccordionParts.length > 0) {
                                    grouped.push({ type: 'accordion', parts: currentAccordionParts });
                                }

                                return grouped;
                            };


                            const grouped = groupParts(parts);

                            if (grouped.length === 0 && !(thinkingContent || msg.thinking)) return null;

                            if (grouped.length === 0) {
                                return (
                                    <AgentActivityAccordion 
                                        key="accordion-main-empty"
                                        parts={[]} 
                                        agentColor={avatarGradient} 
                                        onOpenFile={onOpenFile} 
                                        thinkingContent={msg.thinking || thinkingContent}
                                        isStreaming={msg.isStreaming}
                                        isWorkingPhase={msg.isStreaming}
                                    />
                                );
                            }

                            return (
                                <>
                                    {grouped.map((group, idx) => {
                                        if (group.type === 'text') {
                                            const isLastText = idx === grouped.length - 1;
                                            return (
                                                <div key={`txt-${idx}`} style={{ marginTop: idx > 0 ? '12px' : '0' }}>
                                                    <SafeMessage 
                                                        content={group.content} 
                                                        isStreaming={msg.isStreaming && isLastText && !isThinking} 
                                                        onOpenFile={onOpenFile} 
                                                    />
                                                </div>
                                            );
                                        } else if (group.type === 'terminal_request') {
                                            return (
                                                <div key={`term-${idx}`} style={{ marginTop: idx > 0 ? '12px' : '0' }}>
                                                    <TerminalCard 
                                                        cmdId={group.data?.cmdId}
                                                        command={group.data?.command}
                                                        cwd={group.data?.cwd}
                                                        agentColor={avatarGradient}
                                                    />
                                                </div>
                                            );
                                        } else if (group.type === 'accordion') {
                                            const isLastBlock = idx === grouped.length - 1;
                                            const showLiveThinking = isLastBlock && (thinkingContent || msg.thinking);
                                            return (
                                                <div key={`accordion-${idx}`} style={{ marginTop: idx > 0 ? '12px' : '0' }}>
                                                    <AgentActivityAccordion 
                                                        key={`accordion-${idx}`}
                                                        parts={group.parts} 
                                                        agentColor={avatarGradient} 
                                                        onOpenFile={onOpenFile} 
                                                        thinkingContent={showLiveThinking ? (msg.thinking || thinkingContent) : undefined}
                                                        isStreaming={msg.isStreaming && isLastBlock}
                                                        isWorkingPhase={msg.isStreaming && isLastBlock && group.parts.length === 0}
                                                    />
                                                </div>
                                            );
                                        }
                                        return null;
                                    })}
                                </>
                            );
                        })()}
                        {msg.isStreaming && !isThinking && (
                            <motion.span
                                animate={{ opacity: [1, 0.3, 1] }}
                                transition={{ duration: 0.8, repeat: Infinity }}
                                style={{ display: 'inline-block', width: '2px', height: '14px', background: 'var(--text-primary)', marginLeft: '4px', verticalAlign: 'middle' }}
                            />
                        )}
                        <div style={{
                            display: 'flex',
                            justifyContent: 'flex-start',
                            marginTop: '4px',
                            opacity: 0.6,
                        }}>
                            {!msg.isStreaming && (
                                <button
                                    title="Copy"
                                    onClick={() => navigator.clipboard.writeText(cleanContentForCopy(msg.content))}
                                    style={{ background: 'transparent', border: 'none', color: '#888', cursor: 'pointer', padding: '2px', display: 'flex', alignItems: 'center', gap: '4px', fontSize: '11px', outline: 'none' }}
                                >
                                    <MessageSquare size={12} />
                                    <span>Copy</span>
                                </button>
                            )}
                        </div>
                    </>
                ) : (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px' }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                            <SafeMessage content={msg.content} isStreaming={msg.isStreaming} onOpenFile={(path) => onOpenFile?.(path)} />
                        </div>
                        <div style={{ opacity: showConfirm ? 1 : 0.6, flexShrink: 0, marginTop: '2px' }}>
                            {showConfirm ? (
                                <div style={{ display: 'flex', gap: '4px', background: '#2d2d2d', padding: '4px 6px', borderRadius: '4px', border: '1px solid #444', alignItems: 'center' }}>
                                    <span style={{ fontSize: '10px', color: '#ccc', marginRight: '4px' }}>Confirm?</span>
                                    <button onClick={() => { setShowConfirm(false); onRestoreMessage?.(); }} style={{ background: '#ef4444', border: 'none', color: 'white', cursor: 'pointer', padding: '2px 6px', fontSize: '10px', borderRadius: '2px' }}>Yes</button>
                                    <button onClick={() => setShowConfirm(false)} style={{ background: 'transparent', border: 'none', color: '#888', cursor: 'pointer', padding: '2px 6px', fontSize: '10px' }}>Cancel</button>
                                </div>
                            ) : (
                                <button
                                    onClick={() => setShowConfirm(true)}
                                    title="Past Conversations"
                                    style={{ background: 'transparent', border: 'none', color: '#888', cursor: 'pointer', padding: '4px', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', outline: 'none', transition: 'color 0.2s' }}
                                    onMouseEnter={(e) => e.currentTarget.style.color = 'var(--text-primary)'}
                                    onMouseLeave={(e) => e.currentTarget.style.color = '#888'}
                                >
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ transform: 'scaleX(-1)' }}><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg>
                                </button>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </motion.div>
    );
}, (prevProps, nextProps) => {
    // 🛡️ Complete comparator: msg.thinking and activeAgentId were previously
    // missing, causing stale renders of the thinking card and agent colors.
    return (
        prevProps.msg.content === nextProps.msg.content &&
        prevProps.msg.isStreaming === nextProps.msg.isStreaming &&
        prevProps.msg.thinking === nextProps.msg.thinking &&
        prevProps.isThinking === nextProps.isThinking &&
        prevProps.thinkingContent === nextProps.thinkingContent &&
        prevProps.activeAgentId === nextProps.activeAgentId
    );
});
