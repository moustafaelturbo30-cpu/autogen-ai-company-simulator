import React from 'react';
import { ExtBadge } from './SafeMessage';

/**
 * 🔗 FileReference - Clickable file references in chat messages
 * Detects file patterns and makes them interactive
 */

interface FileReferenceProps {
    fileName: string;
    lineRange?: string; // e.g. "45-52"
    onClick?: (fileName: string, lineRange?: string) => void;
}

export const FileReference: React.FC<FileReferenceProps> = ({ fileName, lineRange, onClick }) => (
    <span
        className="file-reference"
        onClick={() => onClick?.(fileName, lineRange)}
        title={`فتح ${fileName}${lineRange ? ` سطر ${lineRange}` : ''}`}
        style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            color: 'var(--vscode-textLink-foreground, #4fc1ff)',
            cursor: 'pointer',
            fontFamily: '"Cascadia Code", "Fira Code", monospace',
            fontSize: '11px',
            padding: '1px 4px',
            borderRadius: '4px',
            background: 'transparent',
            border: '1px solid transparent',
            transition: 'all 0.15s ease',
            verticalAlign: 'middle',
            lineHeight: '18px',
            textDecoration: 'none'
        }}
        onMouseEnter={(e) => {
            e.currentTarget.style.background = 'rgba(255,255,255,0.06)';
            e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)';
        }}
        onMouseLeave={(e) => {
            e.currentTarget.style.background = 'transparent';
            e.currentTarget.style.borderColor = 'transparent';
        }}
    >
        <ExtBadge lang={fileName} />
        <span style={{ fontWeight: 500, fontStyle: 'italic' }}>{fileName}{lineRange ? `:${lineRange}` : ''}</span>
    </span>
);

/**
 * 🔗 parseFileReferences - Parse file references from text
 * Detects patterns like: `app.js`, `app.js:45-52`, `src/utils.ts`
 * Returns React elements with clickable file references
 */
export function parseFileReferences(
    text: string,
    onFileClick?: (fileName: string, lineRange?: string) => void
): React.ReactNode[] {
    // Match backtick-wrapped filenames with optional line range
    const fileRegex = /`([a-zA-Z0-9_\-./]+\.[a-zA-Z]{1,5})(?::(\d+(?:-\d+)?))?`/g;
    const parts: React.ReactNode[] = [];
    let lastIndex = 0;
    let match;

    while ((match = fileRegex.exec(text)) !== null) {
        // Add text before the match
        if (match.index > lastIndex) {
            parts.push(text.slice(lastIndex, match.index));
        }

        const fileName = match[1];
        const lineRange = match[2];

        parts.push(
            <FileReference
                key={`${fileName}-${match.index}`}
                fileName={fileName}
                lineRange={lineRange}
                onClick={onFileClick}
            />
        );

        lastIndex = match.index + match[0].length;
    }

    // Add remaining text
    if (lastIndex < text.length) {
        parts.push(text.slice(lastIndex));
    }

    // If no matches found, return original text
    if (parts.length === 0) {
        return [text];
    }

    return parts;
}

export default FileReference;
