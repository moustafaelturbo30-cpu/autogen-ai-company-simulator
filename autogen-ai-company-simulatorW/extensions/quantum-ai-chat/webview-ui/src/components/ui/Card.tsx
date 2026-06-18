
import React, { memo } from 'react';
import { useTheme } from '../../context/ThemeContext';
import { Spinner } from './Spinner';

interface CardProps {
    children: React.ReactNode;
    title?: string;
    subtitle?: string;
    icon?: React.ReactNode;
    headerAction?: React.ReactNode;
    footer?: React.ReactNode;
    padding?: string;
    hoverable?: boolean;
    clickable?: boolean;
    selected?: boolean;
    loading?: boolean;
    onClick?: () => void;
    className?: string;
    style?: React.CSSProperties;
    bodyStyle?: React.CSSProperties;
}

export const Card: React.FC<CardProps> = memo(({
    children,
    title,
    subtitle,
    icon,
    headerAction,
    footer,
    padding = '16px',
    hoverable = false,
    clickable = false,
    selected = false,
    loading = false,
    onClick,
    className,
    style,
    bodyStyle
}) => {
    const { colors } = useTheme();

    const isInteractive = hoverable || clickable || !!onClick;

    return (
        <div
            onClick={onClick}
            className={className}
            style={{
                background: colors.surface,
                border: `1px solid ${selected ? colors.primary : colors.border}`,
                borderRadius: '14px',
                overflow: 'hidden',
                cursor: isInteractive ? 'pointer' : 'default',
                transition: 'all 0.2s ease',
                position: 'relative',
                boxShadow: selected ? `0 0 0 2px ${colors.primary}30` : 'none',
                ...style
            }}
            onMouseEnter={(e) => {
                if (isInteractive) {
                    e.currentTarget.style.borderColor = colors.primary;
                    e.currentTarget.style.transform = 'translateY(-2px)';
                    e.currentTarget.style.boxShadow = `0 8px 25px ${colors.primary}15`;
                }
            }}
            onMouseLeave={(e) => {
                if (isInteractive && !selected) {
                    e.currentTarget.style.borderColor = colors.border;
                    e.currentTarget.style.transform = 'translateY(0)';
                    e.currentTarget.style.boxShadow = 'none';
                }
            }}
        >
            {/* Loading Overlay */}
            {loading && (
                <div
                    style={{
                        position: 'absolute',
                        inset: 0,
                        background: 'rgba(0,0,0,0.4)',
                        backdropFilter: 'blur(2px)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        zIndex: 10
                    }}
                >
                    <Spinner size="md" />
                </div>
            )}

            {/* Header */}
            {(title || icon || headerAction) && (
                <div
                    style={{
                        padding,
                        borderBottom: `1px solid ${colors.border}`,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '12px'
                    }}
                >
                    {icon && (
                        <div style={{ fontSize: '20px', flexShrink: 0 }}>
                            {icon}
                        </div>
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                        {title && (
                            <h3 style={{
                                margin: 0,
                                fontSize: '15px',
                                fontWeight: 600,
                                color: colors.text,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap'
                            }}>
                                {title}
                            </h3>
                        )}
                        {subtitle && (
                            <p style={{
                                margin: title ? '2px 0 0 0' : 0,
                                fontSize: '12px',
                                color: colors.textSecondary
                            }}>
                                {subtitle}
                            </p>
                        )}
                    </div>
                    {headerAction && (
                        <div style={{ flexShrink: 0 }}>
                            {headerAction}
                        </div>
                    )}
                </div>
            )}

            {/* Body */}
            <div style={{ padding, ...bodyStyle }}>
                {children}
            </div>

            {/* Footer */}
            {footer && (
                <div
                    style={{
                        padding,
                        borderTop: `1px solid ${colors.border}`,
                        background: colors.background
                    }}
                >
                    {footer}
                </div>
            )}
        </div>
    );
});
