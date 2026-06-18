
import React, { memo } from 'react';
import { useTheme } from '../../context/ThemeContext';
import { Spinner } from './Spinner';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success' | 'warning';
type ButtonSize = 'xs' | 'sm' | 'md' | 'lg';

interface ButtonProps {
    children: React.ReactNode;
    variant?: ButtonVariant;
    size?: ButtonSize;
    icon?: React.ReactNode;
    iconPosition?: 'left' | 'right';
    loading?: boolean;
    disabled?: boolean;
    fullWidth?: boolean;
    rounded?: boolean;
    onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
    type?: 'button' | 'submit' | 'reset';
    title?: string;
    className?: string;
    style?: React.CSSProperties;
    id?: string;
    'data-testid'?: string;
    'aria-label'?: string;
}

export const Button: React.FC<ButtonProps> = memo(({
    children,
    variant = 'primary',
    size = 'md',
    icon,
    iconPosition = 'left',
    loading = false,
    disabled = false,
    fullWidth = false,
    rounded = false,
    onClick,
    type = 'button',
    title,
    className,
    style,
    id,
    'data-testid': dataTestId,
    'aria-label': ariaLabel
}) => {
    const { colors } = useTheme();

    const isDisabled = disabled || loading;

    // Variant Styles
    const variantStyles: Record<ButtonVariant, React.CSSProperties> = {
        primary: {
            background: `linear-gradient(135deg, ${colors.primary}, ${colors.secondary})`,
            color: '#ffffff',
            border: 'none',
            boxShadow: `0 4px 15px ${colors.primary}40`
        },
        secondary: {
            background: colors.surface,
            color: colors.text,
            border: `1px solid ${colors.border}`
        },
        ghost: {
            background: 'transparent',
            color: colors.text,
            border: '1px solid transparent'
        },
        danger: {
            background: colors.error,
            color: '#ffffff',
            border: 'none',
            boxShadow: `0 4px 15px ${colors.error}40`
        },
        success: {
            background: colors.success,
            color: '#ffffff',
            border: 'none',
            boxShadow: `0 4px 15px ${colors.success}40`
        },
        warning: {
            background: colors.warning,
            color: '#000000',
            border: 'none',
            boxShadow: `0 4px 15px ${colors.warning}40`
        }
    };

    // Size Styles
    const sizeStyles: Record<ButtonSize, React.CSSProperties> = {
        xs: { padding: '4px 10px', fontSize: '12px', gap: '4px' },
        sm: { padding: '6px 14px', fontSize: '13px', gap: '6px' },
        md: { padding: '10px 20px', fontSize: '14px', gap: '8px' },
        lg: { padding: '14px 28px', fontSize: '16px', gap: '10px' }
    };

    const buttonStyle: React.CSSProperties = {
        ...variantStyles[variant],
        ...sizeStyles[size],
        width: fullWidth ? '100%' : 'auto',
        borderRadius: rounded ? '999px' : '10px',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontWeight: 500,
        cursor: isDisabled ? 'not-allowed' : 'pointer',
        opacity: isDisabled ? 0.6 : 1,
        transition: 'all 0.2s ease',
        outline: 'none',
        fontFamily: 'inherit',
        whiteSpace: 'nowrap',
        flexDirection: iconPosition === 'right' ? 'row-reverse' : 'row',
        ...style
    };

    return (
        <button
            type={type}
            onClick={isDisabled ? undefined : onClick}
            disabled={isDisabled}
            title={title}
            className={className}
            style={buttonStyle}
            id={id}
            data-testid={dataTestId}
            aria-label={ariaLabel}
            onMouseEnter={(e) => {
                if (!isDisabled) {
                    e.currentTarget.style.transform = 'translateY(-2px)';
                    e.currentTarget.style.filter = 'brightness(1.1)';
                }
            }}
            onMouseLeave={(e) => {
                e.currentTarget.style.transform = 'translateY(0)';
                e.currentTarget.style.filter = 'brightness(1)';
            }}
            onMouseDown={(e) => {
                if (!isDisabled) {
                    e.currentTarget.style.transform = 'translateY(0) scale(0.98)';
                }
            }}
            onMouseUp={(e) => {
                if (!isDisabled) {
                    e.currentTarget.style.transform = 'translateY(-2px) scale(1)';
                }
            }}
        >
            {loading ? (
                <Spinner size="sm" color="currentColor" />
            ) : icon ? (
                <span style={{ display: 'flex', alignItems: 'center', fontSize: '1.1em' }}>
                    {icon}
                </span>
            ) : null}
            <span>{children}</span>
        </button>
    );
});

// ╔═══════════════════════════════════════════════════════════════════════════╗
// ║                          🔘 ICON BUTTON                                    ║
// ╚═══════════════════════════════════════════════════════════════════════════╝

interface IconButtonProps {
    icon: React.ReactNode;
    onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
    size?: 'sm' | 'md' | 'lg';
    variant?: 'ghost' | 'filled' | 'outlined';
    disabled?: boolean;
    loading?: boolean;
    title?: string;
    className?: string;
    style?: React.CSSProperties;
}

export const IconButton: React.FC<IconButtonProps> = memo(({
    icon,
    onClick,
    size = 'md',
    variant = 'ghost',
    disabled = false,
    loading = false,
    title,
    className,
    style
}) => {
    const { colors } = useTheme();

    const sizes: Record<string, { size: number; fontSize: number }> = {
        sm: { size: 28, fontSize: 14 },
        md: { size: 36, fontSize: 18 },
        lg: { size: 44, fontSize: 22 }
    };

    const { size: btnSize, fontSize } = sizes[size];

    const variantStyles: Record<string, React.CSSProperties> = {
        ghost: {
            background: 'transparent',
            border: 'none',
            color: colors.textSecondary
        },
        filled: {
            background: colors.surface,
            border: `1px solid ${colors.border}`,
            color: colors.text
        },
        outlined: {
            background: 'transparent',
            border: `1px solid ${colors.border}`,
            color: colors.text
        }
    };

    return (
        <button
            onClick={disabled || loading ? undefined : onClick}
            disabled={disabled || loading}
            title={title}
            className={className}
            style={{
                ...variantStyles[variant],
                width: btnSize,
                height: btnSize,
                borderRadius: '10px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize,
                cursor: disabled ? 'not-allowed' : 'pointer',
                opacity: disabled ? 0.5 : 1,
                transition: 'all 0.2s ease',
                flexShrink: 0,
                ...style
            }}
            onMouseEnter={(e) => {
                if (!disabled) {
                    e.currentTarget.style.background = colors.surfaceHover;
                    e.currentTarget.style.color = colors.text;
                }
            }}
            onMouseLeave={(e) => {
                if (!disabled) {
                    e.currentTarget.style.background = variantStyles[variant].background as string;
                    e.currentTarget.style.color = variantStyles[variant].color as string;
                }
            }}
        >
            {loading ? <Spinner size="sm" /> : icon}
        </button>
    );
});
