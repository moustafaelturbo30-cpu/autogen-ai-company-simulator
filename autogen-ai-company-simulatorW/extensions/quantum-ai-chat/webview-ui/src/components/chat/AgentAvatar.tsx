import React from 'react';
import { motion } from 'framer-motion';
import { Brain, MessageCircle, Check, AlertCircle, Coffee } from 'lucide-react';

export type AgentState = 'idle' | 'thinking' | 'typing' | 'done' | 'error';

interface AgentAvatarProps {
    agentName: string;
    state: AgentState;
    size?: number;
}

// 🎭 ألوان وأيقونات الوكلاء
const AGENT_COLORS: Record<string, string> = {
    genius: '#8b5cf6',    // بنفسجي - العبقري
    nour: '#f59e0b',      // ذهبي - المدير
    khalid: '#3b82f6',    // أزرق - المحلل
    layla: '#ec4899',     // وردي - المصممة
    omar: '#10b981',      // أخضر - المطور
    sara: '#ef4444',      // أحمر - الأمان
    zainab: '#06b6d4',    // سماوي - الاختبار
    ahmed: '#f97316',     // برتقالي - DevOps
    fatima: '#84cc16',    // أخضر فاتح - التوثيق
    youssef: '#6366f1',   // نيلي - البحث
    mona: '#a855f7',      // أرجواني - الدعم
    karim: '#14b8a6',     // تيل - العام
    default: '#64748b'
};

// 🏷️ Agent names in English
const AGENT_NAMES_EN: Record<string, string> = {
    genius: 'Genius',
    nour: 'Nour',
    khalid: 'Khalid',
    layla: 'Layla',
    omar: 'Omar',
    sara: 'Sara',
    zainab: 'Zainab',
    ahmed: 'Ahmed',
    fatima: 'Fatima',
    youssef: 'Youssef',
    mona: 'Mona',
    karim: 'Karim',
    default: 'Agent'
};

/**
 * 🎭 مكون صورة الوكيل مع حالته
 * يعرض أيقونة الوكيل مع تأثيرات متحركة حسب الحالة
 */
export const AgentAvatar: React.FC<AgentAvatarProps> = ({
    agentName,
    state,
    size = 40
}) => {
    const color = AGENT_COLORS[agentName] || AGENT_COLORS.default;
    const displayName = AGENT_NAMES_EN[agentName] || AGENT_NAMES_EN.default;

    // أيقونة الحالة
    const StateIcon = () => {
        switch (state) {
            case 'thinking':
                return (
                    <motion.div
                        animate={{ rotate: 360 }}
                        transition={{ duration: 2, repeat: Infinity, ease: 'linear' }}
                    >
                        <Brain size={size * 0.5} color="#fff" />
                    </motion.div>
                );
            case 'typing':
                return (
                    <motion.div
                        animate={{ scale: [1, 1.2, 1] }}
                        transition={{ duration: 0.5, repeat: Infinity }}
                    >
                        <MessageCircle size={size * 0.5} color="#fff" />
                    </motion.div>
                );
            case 'done':
                return <Check size={size * 0.5} color="#fff" />;
            case 'error':
                return <AlertCircle size={size * 0.5} color="#fff" />;
            case 'idle':
            default:
                return <Coffee size={size * 0.5} color="#fff" />;
        }
    };

    // تأثير الحدود حسب الحالة
    const getBorderAnimation = () => {
        if (state === 'thinking') {
            return {
                boxShadow: [
                    `0 0 0 2px ${color}`,
                    `0 0 20px 4px ${color}`,
                    `0 0 0 2px ${color}`
                ]
            };
        }
        if (state === 'typing') {
            return {
                boxShadow: [
                    `0 0 10px 2px ${color}`,
                    `0 0 5px 1px ${color}`
                ]
            };
        }
        return {};
    };

    return (
        <motion.div
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{
                scale: 1,
                opacity: 1,
                ...getBorderAnimation()
            }}
            transition={{
                duration: state === 'thinking' ? 1.5 : 0.3,
                repeat: state === 'thinking' || state === 'typing' ? Infinity : 0
            }}
            style={{
                width: size,
                height: size,
                borderRadius: '50%',
                background: `linear-gradient(135deg, ${color} 0%, ${color}99 100%)`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                position: 'relative',
                cursor: 'pointer'
            }}
            title={`${displayName} - ${getStateLabel(state)}`}
        >
            <StateIcon />

            {/* مؤشر الحالة الصغير */}
            <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                style={{
                    position: 'absolute',
                    bottom: -2,
                    right: -2,
                    width: size * 0.3,
                    height: size * 0.3,
                    borderRadius: '50%',
                    background: getStateColor(state),
                    border: '2px solid #0a0a0f'
                }}
            />
        </motion.div>
    );
};

// دالة مساعدة لألوان الحالات
function getStateColor(state: AgentState): string {
    switch (state) {
        case 'thinking': return '#fbbf24'; // أصفر
        case 'typing': return '#3b82f6';   // أزرق
        case 'done': return '#22c55e';     // أخضر
        case 'error': return '#ef4444';    // أحمر
        case 'idle':
        default: return '#64748b';         // رمادي
    }
}

// Helper function for state labels in English
function getStateLabel(state: AgentState): string {
    switch (state) {
        case 'thinking': return 'Thinking...';
        case 'typing': return 'Typing...';
        case 'done': return 'Done';
        case 'error': return 'Error!';
        case 'idle':
        default: return 'Idle';
    }
}

export default AgentAvatar;
