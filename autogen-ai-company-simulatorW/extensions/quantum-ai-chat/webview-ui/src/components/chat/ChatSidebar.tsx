import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Hash, Plus, Trash2, MessageSquare } from 'lucide-react';
import { Channel } from './data/chatService';

interface ChatSidebarProps {
    channels: Channel[];
    activeChannelId: string;
    onSelectChannel: (id: string) => void;
    onCreateSession: () => void;
    onDeleteSession: (id: string) => void;
}

export const ChatSidebar: React.FC<ChatSidebarProps> = ({ channels, activeChannelId, onSelectChannel, onCreateSession, onDeleteSession }) => {
    const [hoveredChannel, setHoveredChannel] = useState<string | null>(null);

    return (
        <div style={{
            width: '240px',
            background: '#0f172a',
            borderRight: '1px solid #1e293b',
            display: 'flex',
            flexDirection: 'column',
            padding: '16px'
        }}>
            {/* New Chat Button */}
            <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={onCreateSession}
                style={{
                    width: '100%',
                    padding: '10px',
                    marginBottom: '20px',
                    background: 'linear-gradient(135deg, #3b82f6, #6366f1)',
                    color: 'white',
                    border: 'none',
                    borderRadius: '8px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    cursor: 'pointer',
                    fontWeight: 'bold',
                    boxShadow: '0 4px 12px rgba(59, 130, 246, 0.3)'
                }}
            >
                <Plus size={18} />
                <span>محادثة جديدة</span>
            </motion.button>

            <h2 style={{ fontSize: '12px', fontWeight: '700', color: '#64748b', marginBottom: '12px', textTransform: 'uppercase' }}>
                المحادثات السابقة
            </h2>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', overflowY: 'auto', flex: 1 }}>
                <AnimatePresence>
                    {channels
                        .filter(c => c.id === activeChannelId || c.description !== 'محادثة جديدة')
                        .map(channel => {
                            const isActive = activeChannelId === channel.id;
                            return (
                                <motion.div
                                    key={channel.id}
                                    layout
                                    initial={{ opacity: 0, x: -20 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    exit={{ opacity: 0, x: -20 }}
                                    onMouseEnter={() => setHoveredChannel(channel.id)}
                                    onMouseLeave={() => setHoveredChannel(null)}
                                    style={{ position: 'relative' }}
                                >
                                    <button
                                        onClick={() => onSelectChannel(channel.id)}
                                        style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '10px',
                                            padding: '10px 12px',
                                            borderRadius: '8px',
                                            background: isActive ? '#3b82f620' : 'transparent',
                                            color: isActive ? '#fff' : '#cbd5e1',
                                            border: '1px solid',
                                            borderColor: isActive ? '#3b82f640' : 'transparent',
                                            cursor: 'pointer',
                                            textAlign: 'right',
                                            width: '100%',
                                            fontSize: '13px',
                                            transition: 'all 0.2s'
                                        }}
                                    >
                                        <MessageSquare size={16} color={isActive ? '#60a5fa' : '#475569'} />
                                        <span style={{
                                            whiteSpace: 'nowrap',
                                            overflow: 'hidden',
                                            textOverflow: 'ellipsis',
                                            maxWidth: '140px'
                                        }}>
                                            {channel.name}
                                        </span>
                                    </button>

                                    {(hoveredChannel === channel.id || isActive) && channel.id !== 'default-session' && (
                                        <motion.button
                                            initial={{ opacity: 0 }}
                                            animate={{ opacity: 1 }}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                if (confirm('هل أنت متأكد من حذف هذه المحادثة؟')) onDeleteSession(channel.id);
                                            }}
                                            style={{
                                                position: 'absolute',
                                                left: '4px',
                                                top: '50%',
                                                transform: 'translateY(-50%)', // Center vertical
                                                padding: '6px',
                                                background: '#fff', // Solid background to block text
                                                boxShadow: '0 2px 5px rgba(0,0,0,0.2)', // Pop out
                                                border: '1px solid #fee2e2',
                                                borderRadius: '50%',
                                                cursor: 'pointer',
                                                color: '#ef4444',
                                                zIndex: 10,
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center'
                                            }}
                                            title="حذف المحادثة"
                                        >
                                            <Trash2 size={12} />
                                        </motion.button>
                                    )}
                                </motion.div>
                            );
                        })}
                </AnimatePresence>
            </div>
        </div>
    );
};
