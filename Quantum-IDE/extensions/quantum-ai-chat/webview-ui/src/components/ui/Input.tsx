
import React, { memo, useRef, useState, useEffect } from 'react';
import { useTheme } from '../../context/ThemeContext';

interface InputProps {
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    type?: 'text' | 'email' | 'password' | 'number' | 'search' | 'url';
    label?: string;
    error?: string;
    hint?: string;
    icon?: React.ReactNode;
    iconPosition?: 'left' | 'right';
    disabled?: boolean;
    readOnly?: boolean;
    fullWidth?: boolean;
    autoFocus?: boolean;
    maxLength?: number;
    onEnter?: () => void;
    onEscape?: () => void;
    onFocus?: () => void;
    onBlur?: () => void;
    className?: string;
    style?: React.CSSProperties;
    inputStyle?: React.CSSProperties;
}

export const Input: React.FC<InputProps> = memo(({
    value,
    onChange,
    placeholder,
    type = 'text',
    label,
    error,
    hint,
    icon,
    iconPosition = 'left',
    disabled = false,
    readOnly = false,
    fullWidth = false,
    autoFocus = false,
    maxLength,
    onEnter,
    onEscape,
    onFocus,
    onBlur,
    className,
    style,
    inputStyle
}) => {
    const { colors } = useTheme();
    const inputRef = useRef<HTMLInputElement>(null);
    const [isFocused, setIsFocused] = useState(false);

    useEffect(() => {
        if (autoFocus && inputRef.current) {
            inputRef.current.focus();
        }
    }, [autoFocus]);

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter' && onEnter) {
            e.preventDefault();
            onEnter();
        }
        if (e.key === 'Escape' && onEscape) {
            e.preventDefault();
            onEscape();
        }
    };

    const borderColor = error ? colors.error : isFocused ? colors.primary : colors.border;

    return (
        <div className={className} style={{ width: fullWidth ? '100%' : 'auto', ...style }}>
            {label && (
                <label
                    style={{
                        display: 'block',
                        marginBottom: '6px',
                        fontSize: '13px',
                        fontWeight: 500,
                        color: colors.text
                    }}
                >
                    {label}
                </label>
            )}

            <div style={{ position: 'relative' }}>
                {icon && (
                    <div
                        style={{
                            position: 'absolute',
                            top: '50%',
                            transform: 'translateY(-50%)',
                            [iconPosition === 'left' ? 'left' : 'right']: '12px',
                            color: colors.textMuted,
                            pointerEvents: 'none',
                            display: 'flex',
                            alignItems: 'center'
                        }}
                    >
                        {icon}
                    </div>
                )}

                <input
                    ref={inputRef}
                    type={type}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    onKeyDown={handleKeyDown}
                    onFocus={() => {
                        setIsFocused(true);
                        onFocus?.();
                    }}
                    onBlur={() => {
                        setIsFocused(false);
                        onBlur?.();
                    }}
                    placeholder={placeholder}
                    disabled={disabled}
                    readOnly={readOnly}
                    maxLength={maxLength}
                    style={{
                        width: '100%',
                        padding: icon
                            ? iconPosition === 'left' ? '10px 12px 10px 40px' : '10px 40px 10px 12px'
                            : '10px 12px',
                        fontSize: '14px',
                        fontFamily: 'inherit',
                        color: colors.text,
                        background: colors.surface,
                        border: `1px solid ${borderColor}`,
                        borderRadius: '10px',
                        outline: 'none',
                        transition: 'all 0.2s ease',
                        boxShadow: isFocused ? `0 0 0 3px ${colors.primary}25` : 'none',
                        ...inputStyle
                    }}
                />
            </div>

            {(error || hint || maxLength) && (
                <div
                    style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        marginTop: '4px',
                        fontSize: '12px'
                    }}
                >
                    <span style={{ color: error ? colors.error : colors.textMuted }}>
                        {error || hint}
                    </span>
                    {maxLength && (
                        <span style={{ color: colors.textMuted }}>
                            {value.length}/{maxLength}
                        </span>
                    )}
                </div>
            )}
        </div>
    );
});

// ╔═══════════════════════════════════════════════════════════════════════════╗
// ║                          📝 TEXTAREA                                       ║
// ╚═══════════════════════════════════════════════════════════════════════════╝

interface TextareaProps {
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    label?: string;
    error?: string;
    rows?: number;
    minRows?: number;
    maxRows?: number;
    disabled?: boolean;
    readOnly?: boolean;
    fullWidth?: boolean;
    autoFocus?: boolean;
    maxLength?: number;
    autoResize?: boolean;
    onCtrlEnter?: () => void;
    className?: string;
    style?: React.CSSProperties;
}

export const Textarea: React.FC<TextareaProps> = memo(({
    value,
    onChange,
    placeholder,
    label,
    error,
    rows = 3,
    minRows = 2,
    maxRows = 10,
    disabled = false,
    readOnly = false,
    fullWidth = false,
    autoFocus = false,
    maxLength,
    autoResize = true,
    onCtrlEnter,
    className,
    style
}) => {
    const { colors } = useTheme();
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const [isFocused, setIsFocused] = useState(false);

    // Auto-resize
    useEffect(() => {
        if (!autoResize || !textareaRef.current) return;

        const el = textareaRef.current;
        el.style.height = 'auto';
        const lineHeight = parseInt(getComputedStyle(el).lineHeight) || 20;
        const minHeight = minRows * lineHeight + 20;
        const maxHeight = maxRows * lineHeight + 20;
        const newHeight = Math.min(Math.max(el.scrollHeight, minHeight), maxHeight);
        el.style.height = `${newHeight}px`;
    }, [value, autoResize, minRows, maxRows]);

    useEffect(() => {
        if (autoFocus && textareaRef.current) {
            textareaRef.current.focus();
        }
    }, [autoFocus]);

    const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && onCtrlEnter) {
            e.preventDefault();
            onCtrlEnter();
        }
    };

    const borderColor = error ? colors.error : isFocused ? colors.primary : colors.border;

    return (
        <div className={className} style={{ width: fullWidth ? '100%' : 'auto', ...style }}>
            {label && (
                <label
                    style={{
                        display: 'block',
                        marginBottom: '6px',
                        fontSize: '13px',
                        fontWeight: 500,
                        color: colors.text
                    }}
                >
                    {label}
                </label>
            )}

            <textarea
                ref={textareaRef}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                onKeyDown={handleKeyDown}
                onFocus={() => setIsFocused(true)}
                onBlur={() => setIsFocused(false)}
                placeholder={placeholder}
                disabled={disabled}
                readOnly={readOnly}
                rows={rows}
                maxLength={maxLength}
                style={{
                    width: '100%',
                    padding: '12px',
                    fontSize: '14px',
                    fontFamily: 'inherit',
                    color: colors.text,
                    background: colors.surface,
                    border: `1px solid ${borderColor}`,
                    borderRadius: '10px',
                    outline: 'none',
                    resize: autoResize ? 'none' : 'vertical',
                    transition: 'all 0.2s ease',
                    boxShadow: isFocused ? `0 0 0 3px ${colors.primary}25` : 'none',
                    lineHeight: '1.5'
                }}
            />

            {(error || maxLength) && (
                <div
                    style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        marginTop: '4px',
                        fontSize: '12px'
                    }}
                >
                    <span style={{ color: error ? colors.error : 'transparent' }}>
                        {error || ''}
                    </span>
                    {maxLength && (
                        <span style={{ color: colors.textMuted }}>
                            {value.length}/{maxLength}
                        </span>
                    )}
                </div>
            )}
        </div>
    );
});
