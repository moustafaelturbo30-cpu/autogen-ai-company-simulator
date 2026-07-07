
import React, { memo } from 'react';
import { useTheme } from '../../context/ThemeContext';
import { clamp } from '../../utils';

interface ProgressBarProps {
    value: number;
    max?: number;
    showLabel?: boolean;
    showPercentage?: boolean;
    label?: string;
    color?: string;
    height?: number;
    animated?: boolean;
    striped?: boolean;
    className?: string;
    style?: React.CSSProperties;
}

export const ProgressBar: React.FC<ProgressBarProps> = memo(({
    value,
    max = 100,
    showLabel = false,
    showPercentage = false,
    label,
    color,
    height = 8,
    animated = true,
    striped = false,
    className,
    style
}) => {
    const { colors } = useTheme();

    const percentage = max > 0 ? clamp((value / max) * 100, 0, 100) : 0;
    const barColor = color || colors.primary;

    return (
        <div className={className} style={style}>
            {(showLabel || label) && (
                <div
                    style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        marginBottom: '6px',
                        fontSize: '12px'
                    }}
                >
                    <span style={{ color: colors.text }}>{label}</span>
                    {showPercentage && (
                        <span style={{ color: colors.textSecondary }}>{percentage.toFixed(0)}%</span>
                    )}
                </div>
            )}

            <div
                style={{
                    width: '100%',
                    height,
                    background: colors.border,
                    borderRadius: height / 2,
                    overflow: 'hidden'
                }}
            >
                <div
                    style={{
                        height: '100%',
                        width: `${percentage}%`,
                        background: striped
                            ? `repeating-linear-gradient(
                  45deg,
                  ${barColor},
                  ${barColor} 10px,
                  ${barColor}cc 10px,
                  ${barColor}cc 20px
                )`
                            : barColor,
                        borderRadius: height / 2,
                        transition: animated ? 'width 0.5s ease' : 'none',
                        backgroundSize: striped ? '28px 28px' : 'auto'
                    }}
                />
            </div>

            {showLabel && !label && (
                <div
                    style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        marginTop: '4px',
                        fontSize: '11px',
                        color: colors.textSecondary
                    }}
                >
                    <span>{value}</span>
                    <span>{max}</span>
                </div>
            )}
        </div>
    );
});
