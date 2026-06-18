import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Brain, ChevronDown, ChevronUp, Sparkles } from 'lucide-react';

interface ThinkingStreamProps {
    agentName: string;
    isThinking: boolean;
    thinkingContent: string;
    thinkingType?: string;
    startTime?: number;
    onToggle?: () => void;
}

export const ThinkingStream: React.FC<ThinkingStreamProps> = ({
    agentName,
    isThinking,
    thinkingContent,
    thinkingType = 'analysis',
    startTime,
    onToggle
}) => {
    const [isExpanded, setIsExpanded] = useState(false);
    const [duration, setDuration] = useState('0.0s');
    const contentRef = useRef<HTMLDivElement>(null);

    // ✅ إصلاح: حفظ وقت البداية الفعلي
    const actualStartTime = useRef<number>(0);

    // ✅ إصلاح Timer
    useEffect(() => {
        let interval: NodeJS.Timeout;

        if (isThinking) {
            // لو مفيش startTime أو = 0، نستخدم الوقت الحالي
            if (startTime && startTime > 0) {
                actualStartTime.current = startTime;
            } else if (actualStartTime.current === 0) {
                actualStartTime.current = Date.now();
            }

            interval = setInterval(() => {
                const diff = ((Date.now() - actualStartTime.current) / 1000).toFixed(1);
                setDuration(`${diff}s`);
            }, 100);
        } else if (thinkingContent && actualStartTime.current > 0) {
            // حساب المدة النهائية
            const diff = ((Date.now() - actualStartTime.current) / 1000).toFixed(1);
            setDuration(`${diff}s`);
        }

        return () => {
            if (interval) clearInterval(interval);
        };
    }, [isThinking, startTime]);

    // ✅ Reset عند بداية تفكير جديد - لكن يبقى مغلقاً افتراضياً
    useEffect(() => {
        if (isThinking && !thinkingContent) {
            actualStartTime.current = startTime || Date.now();
            setDuration('0.0s');
            // ❌ لا نفتح tفلقائياً - المستخدم يفتح بالضغط
            // setIsExpanded(true);
        }
    }, [isThinking, thinkingContent, startTime]);

    // Auto-scroll
    useEffect(() => {
        if (contentRef.current && isExpanded && isThinking) {
            contentRef.current.scrollTop = contentRef.current.scrollHeight;
        }
    }, [thinkingContent, isExpanded, isThinking]);

    // ✅ لو مفيش محتوى ومش بيفكر، مش بنعرض حاجة
    if (!thinkingContent && !isThinking) return null;

    const toggleExpand = () => {
        setIsExpanded(!isExpanded);
        onToggle?.();
    };

    // استخراج آخر جملة بيفكر فيها الوكيل عشان تتعرض كحالة ديناميكية
    const getLastThought = (content: string) => {
        if (!content) return '';
        const lines = content.split('\n').filter(line => line.trim().length > 0);
        if (lines.length === 0) return '';
        // تنظيف الجملة من علامات الماركداون والتاجز
        let lastLine = lines[lines.length - 1]
            .replace(/[#*>_`]/g, '')
            .replace(/<\/?\w+>/g, '')
            .trim();
        return lastLine.length > 45 ? lastLine.substring(0, 45) + '...' : lastLine;
    };

    const dynamicStatus = isThinking && thinkingContent
        ? getLastThought(thinkingContent)
        : isThinking
            ? `${agentName} يفكر...`
            : 'مراحل التفكير المكتملة';

    return (
        <div style={{
            fontFamily: "'IBM Plex Sans Arabic', sans-serif",
            marginBottom: '8px',
            maxWidth: '100%'
        }}>
            {/* Header */}
            <div
                onClick={toggleExpand}
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    cursor: 'pointer',
                    userSelect: 'none',
                    padding: '6px 12px',
                    background: isExpanded ? 'rgba(59, 130, 246, 0.1)' : 'transparent',
                    borderRadius: '8px',
                    transition: 'background 0.2s',
                    width: 'fit-content',
                    maxWidth: '100%',
                    overflow: 'hidden'
                }}
            >
                {isThinking ? (
                    <motion.div
                        animate={{ rotate: 360 }}
                        transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
                        style={{ flexShrink: 0 }}
                    >
                        <Brain size={16} color="#60a5fa" />
                    </motion.div>
                ) : (
                    <Sparkles size={16} color="#94a3b8" style={{ flexShrink: 0 }} />
                )}

                <span style={{
                    fontSize: '13px',
                    fontWeight: 500,
                    color: isThinking ? '#60a5fa' : '#94a3b8',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis'
                }}>
                    <span style={{
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap'
                    }}>
                        {dynamicStatus || `🧠 ${agentName} يفكر...`}
                    </span>
                    <span style={{
                        fontSize: '11px',
                        opacity: 0.8,
                        fontFamily: 'monospace',
                        background: 'rgba(59, 130, 246, 0.2)',
                        padding: '2px 6px',
                        borderRadius: '4px',
                        flexShrink: 0
                    }}>
                        {duration}
                    </span>
                </span>

                {isExpanded ?
                    <ChevronUp size={14} color="#64748b" /> :
                    <ChevronDown size={14} color="#64748b" />
                }
            </div>

            {/* Content */}
            <AnimatePresence>
                {isExpanded && (
                    <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        style={{ overflow: 'hidden' }}
                    >
                        <div
                            ref={contentRef}
                            style={{
                                marginTop: '4px',
                                padding: '12px',
                                background: '#1e1e2e',
                                borderRadius: '8px',
                                borderLeft: '2px solid #3b82f6',
                                fontSize: '13px',
                                lineHeight: '1.6',
                                color: '#cbd5e1',
                                maxHeight: '300px',
                                overflowY: 'auto',
                                whiteSpace: 'pre-wrap',
                                direction: 'rtl'
                            }}
                        >
                            {thinkingContent || (
                                <span style={{ opacity: 0.5, fontStyle: 'italic' }}>
                                    جاري التفكير...
                                </span>
                            )}

                            {isThinking && (
                                <motion.span
                                    animate={{ opacity: [0, 1, 0] }}
                                    transition={{ duration: 0.8, repeat: Infinity }}
                                    style={{ color: '#3b82f6', marginRight: '2px' }}
                                >
                                    ▋
                                </motion.span>
                            )}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default ThinkingStream;