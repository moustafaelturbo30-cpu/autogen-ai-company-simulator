
import React, { memo, useRef, useEffect } from 'react';
import { useTheme } from '../../context/ThemeContext';
import { motion, AnimatePresence } from 'framer-motion';
import { IconButton } from './Button';

interface ModalProps {
    isOpen: boolean;
    onClose: () => void;
    title?: string;
    children: React.ReactNode;
    footer?: React.ReactNode;
    size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
    closeOnBackdrop?: boolean;
    closeOnEscape?: boolean;
    showCloseButton?: boolean;
}

export const Modal: React.FC<ModalProps> = memo(({
    isOpen,
    onClose,
    title,
    children,
    footer,
    size = 'md',
    closeOnBackdrop = true,
    closeOnEscape = true,
    showCloseButton = true
}) => {
    const { colors } = useTheme();
    const modalRef = useRef<HTMLDivElement>(null);

    // إغلاق بـ Escape
    useEffect(() => {
        if (!isOpen || !closeOnEscape) return;

        const handleEscape = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };

        window.addEventListener('keydown', handleEscape);
        return () => window.removeEventListener('keydown', handleEscape);
    }, [isOpen, closeOnEscape, onClose]);

    // منع Scroll
    useEffect(() => {
        if (isOpen) {
            document.body.style.overflow = 'hidden';
        } else {
            document.body.style.overflow = '';
        }
        return () => {
            document.body.style.overflow = '';
        };
    }, [isOpen]);

    const sizes: Record<string, string> = {
        sm: '400px',
        md: '560px',
        lg: '720px',
        xl: '900px',
        full: '95vw'
    };

    if (!isOpen) return null;

    return (
        <AnimatePresence>
            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={closeOnBackdrop ? onClose : undefined}
                style={{
                    position: 'fixed',
                    inset: 0,
                    background: 'rgba(0,0,0,0.6)',
                    backdropFilter: 'blur(4px)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '20px',
                    zIndex: 10000
                }}
            >
                <motion.div
                    ref={modalRef}
                    initial={{ opacity: 0, scale: 0.95, y: 20 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: 20 }}
                    transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                    onClick={(e) => e.stopPropagation()}
                    style={{
                        width: '100%',
                        maxWidth: sizes[size],
                        maxHeight: '90vh',
                        background: colors.surface,
                        border: `1px solid ${colors.border}`,
                        borderRadius: '16px',
                        display: 'flex',
                        flexDirection: 'column',
                        overflow: 'hidden',
                        boxShadow: '0 25px 60px rgba(0,0,0,0.4)'
                    }}
                >
                    {/* Header */}
                    {(title || showCloseButton) && (
                        <div
                            style={{
                                padding: '16px 20px',
                                borderBottom: `1px solid ${colors.border}`,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                flexShrink: 0
                            }}
                        >
                            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 600, color: colors.text }}>
                                {title}
                            </h2>
                            {showCloseButton && (
                                <IconButton
                                    icon="✕"
                                    onClick={onClose}
                                    size="sm"
                                    title="Close"
                                />
                            )}
                        </div>
                    )}

                    {/* Body */}
                    <div
                        className="custom-scrollbar"
                        style={{
                            flex: 1,
                            padding: '20px',
                            overflowY: 'auto'
                        }}
                    >
                        {children}
                    </div>

                    {/* Footer */}
                    {footer && (
                        <div
                            style={{
                                padding: '16px 20px',
                                borderTop: `1px solid ${colors.border}`,
                                background: colors.background,
                                flexShrink: 0
                            }}
                        >
                            {footer}
                        </div>
                    )}
                </motion.div>
            </motion.div>
        </AnimatePresence>
    );
});
