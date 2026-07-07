
import React, { memo } from 'react';
import { useTheme } from '../../context/ThemeContext';
import { cn } from '../../utils';

type BadgeVariant = 'default' | 'primary' | 'success' | 'warning' | 'danger' | 'info';
type BadgeSize = 'xs' | 'sm' | 'md';

interface BadgeProps {
    children: React.ReactNode;
    variant?: BadgeVariant;
    size?: BadgeSize;
    dot?: boolean;
    pulse?: boolean;
    rounded?: boolean;
    icon?: React.ReactNode;
    className?: string;
    style?: React.CSSProperties;
}

export const Badge: React.FC<BadgeProps> = memo(({
    children,
    variant = 'default',
    size = 'sm',
    dot = false,
    pulse = false,
    rounded = true,
    icon,
    className,
    style
}) => {
    const { colors } = useTheme();

    const variantColors: Record<BadgeVariant, { bg: string; text: string }> = {
        default: { bg: colors.border, text: colors.text },
        primary: { bg: `${colors.primary}25`, text: colors.primary },
        success: { bg: `${colors.success}25`, text: colors.success },
        warning: { bg: `${colors.warning}25`, text: colors.warning },
        danger: { bg: `${colors.error}25`, text: colors.error },
        info: { bg: `${colors.info}25`, text: colors.info }
    };

    const sizeStyles: Record<BadgeSize, React.CSSProperties> = {
        xs: { padding: '2px 6px', fontSize: '10px' },
        sm: { padding: '3px 8px', fontSize: '11px' },
        md: { padding: '4px 10px', fontSize: '12px' }
    };

    const { bg, text } = variantColors[variant];

    return (
        <span
            className={cn(pulse && 'animate-pulse', className)}
            style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                background: bg,
                color: text,
                borderRadius: rounded ? '999px' : '6px',
                fontWeight: 500,
                whiteSpace: 'nowrap',
                ...sizeStyles[size],
                ...style
            }}
        >
            {dot && (
                <span
                    style={{
                        width: '6px',
                        height: '6px',
                        borderRadius: '50%',
                        background: text,
                        flexShrink: 0
                    }}
                />
            )}
            {icon && <span style={{ display: 'flex' }}>{icon}</span>}
            {children}
        </span>
    );
});
