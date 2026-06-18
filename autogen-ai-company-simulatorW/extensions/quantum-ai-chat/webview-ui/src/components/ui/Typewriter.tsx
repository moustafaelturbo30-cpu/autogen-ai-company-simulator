
import React, { memo, useState, useEffect, useRef } from 'react';
import { useTheme } from '../../context/ThemeContext';
import { renderMarkdown } from '../../utils';

interface TypewriterProps {
    text: string;
    speed?: number;
    onComplete?: () => void;
    enabled?: boolean;
    className?: string;
    style?: React.CSSProperties;
}

export const Typewriter: React.FC<TypewriterProps> = memo(({
    text,
    speed = 20,
    onComplete,
    enabled = true,
    className,
    style
}) => {
    const { colors } = useTheme();
    const [displayedText, setDisplayedText] = useState(enabled ? '' : text);
    const [isTyping, setIsTyping] = useState(enabled);
    const [skipped, setSkipped] = useState(false);

    useEffect(() => {
        if (!enabled || skipped) {
            setDisplayedText(text);
            setIsTyping(false);
            return;
        }

        setDisplayedText('');
        setIsTyping(true);

        let currentIndex = 0;
        const words = text.split(/(\s+)/);
        let currentText = '';

        const typeNextWord = () => {
            if (currentIndex >= words.length) {
                setIsTyping(false);
                onComplete?.();
                return;
            }

            currentText += words[currentIndex];
            setDisplayedText(currentText);
            currentIndex++;

            // تأخير ديناميكي
            let delay = speed;
            const word = words[currentIndex - 1] || '';
            if (/[.،؟!:;]/.test(word)) delay += 80;
            if (word.includes('\n')) delay += 100;

            setTimeout(typeNextWord, delay + Math.random() * 15);
        };

        const timeoutId = setTimeout(typeNextWord, 50);
        return () => clearTimeout(timeoutId);
    }, [text, speed, enabled, skipped, onComplete]);

    const handleSkip = () => {
        if (isTyping) {
            setSkipped(true);
            setDisplayedText(text);
            setIsTyping(false);
            onComplete?.();
        }
    };

    return (
        <div
            className={className}
            style={{
                cursor: isTyping ? 'pointer' : 'default',
                ...style
            }}
            onClick={handleSkip}
            title={isTyping ? 'Click to skip' : undefined}
        >
            {renderMarkdown(displayedText, colors)}

            {isTyping && (
                <span
                    style={{
                        display: 'inline-block',
                        width: '2px',
                        height: '1em',
                        background: colors.primary,
                        marginRight: '2px',
                        animation: 'typing 0.8s step-end infinite',
                        verticalAlign: 'text-bottom'
                    }}
                />
            )}
        </div>
    );
});
