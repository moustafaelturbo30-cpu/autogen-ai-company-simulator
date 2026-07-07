
import React, { memo } from 'react';
import { useTheme } from '../../context/ThemeContext';
import { cn } from '../../utils';

interface SpinnerProps {
    size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
    color?: string;
    thickness?: number;
    className?: string;
}

export const Spinner: React.FC<SpinnerProps> = memo(({
    size = 'md',
    color,
    thickness = 3,
    className
}) => {
    const { colors } = useTheme();

    const sizes: Record<string, number> = {
        xs: 12,
        sm: 16,
        md: 24,
        lg: 36,
        xl: 48
    };

    const spinnerSize = sizes[size];
    const spinnerColor = color || colors.primary;

    return (
        <div
            className={cn('animate-spin', className)}
            style={{
                width: spinnerSize,
                height: spinnerSize,
                border: `${thickness}px solid ${colors.border}`,
                borderTopColor: spinnerColor,
                borderRadius: '50%',
                flexShrink: 0
            }}
            role="status"
            aria-label="Loading..."
        />
    );
});
