import React, { useRef, useEffect, useCallback } from 'react';

interface RichMentionsEditorProps {
    value: string;
    onChange: (value: string) => void;
    onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>) => void;
    placeholder?: string;
    disabled?: boolean;
    autoFocus?: boolean;
    style?: React.CSSProperties;
    attachedFiles: Array<{ name: string, path: string }>;
    onPaste?: (e: React.ClipboardEvent<HTMLDivElement>) => void;
}

export const RichMentionsEditor: React.FC<RichMentionsEditorProps> = ({
    value,
    onChange,
    onKeyDown,
    placeholder,
    disabled = false,
    autoFocus = false,
    style = {},
    attachedFiles,
    onPaste
}) => {
    const editorRef = useRef<HTMLDivElement>(null);

    const generateHTML = useCallback(() => {
        if (!value) return '';
        
        let html = value;
        html = html.replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br/>');

        attachedFiles.forEach(file => {
            const mentionStr = `@${file.name}`;
            const badge = `<span contenteditable="false" style="background:var(--vscode-badge-background, rgba(96, 165, 250, 0.2)); border-radius: 4px; padding: 2px 6px; font-weight: 500; font-family:var(--vscode-editor-font-family); font-size: 13px; color: var(--vscode-badge-foreground, #60a5fa); cursor: pointer; user-select: all; display: inline-flex; align-items: center; line-height: 1.2; margin: 0 2px;"><span style="color:var(--vscode-symbolIcon-fileForeground, #d4d4d4); margin-right: 4px; display:inline-flex; align-items:center;">📄</span>${file.name}</span>`;
            
            html = html.split(mentionStr + ' ').join(badge + ' ');
            html = html.split(mentionStr + '&nbsp;').join(badge + '&nbsp;');
            html = html.split(mentionStr + '<br/>').join(badge + '<br/>');
            
            if (html.endsWith(mentionStr)) {
                html = html.substring(0, html.length - mentionStr.length) + badge;
            }
        });

        return html;
    }, [value, attachedFiles]);

    useEffect(() => {
        if (editorRef.current && document.activeElement !== editorRef.current) {
            editorRef.current.innerHTML = generateHTML();
        } else if (editorRef.current) {
            const currentHTML = editorRef.current.innerHTML;
            const newHTML = generateHTML();
            if (currentHTML !== newHTML) {
                const selection = window.getSelection();
                const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
                
                editorRef.current.innerHTML = newHTML;
                
                if (selection && editorRef.current) {
                    const newRange = document.createRange();
                    newRange.selectNodeContents(editorRef.current);
                    newRange.collapse(false);
                    selection.removeAllRanges();
                    selection.addRange(newRange);
                }
            }
        }
    }, [generateHTML, attachedFiles]);

    const handleInput = (e: React.FormEvent<HTMLDivElement>) => {
        if (disabled) return;
        
        const el = e.currentTarget;
        let textResult = '';
        
        Array.from(el.childNodes).forEach(node => {
            if (node.nodeType === Node.TEXT_NODE) {
                textResult += node.textContent;
            } else if (node.nodeType === Node.ELEMENT_NODE) {
                const element = node as HTMLElement;
                if (element.tagName === 'BR') {
                    textResult += '\n';
                } else if (element.tagName === 'SPAN' && element.getAttribute('contenteditable') === 'false') {
                    const fullText = element.textContent || '';
                    const name = fullText.replace('📄', '').trim();
                    textResult += `@${name} `;
                } else {
                    textResult += element.textContent;
                }
            }
        });

        onChange(textResult);
    };

    const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
        const target = e.target as HTMLElement;
        const spanTarget = target.closest('span[contenteditable="false"]');
        if (spanTarget) {
            const fullText = spanTarget.textContent || '';
            const name = fullText.replace('📄', '').trim();
            const file = attachedFiles.find(f => f.name === name);
            if (file && (window as any).__vscodeApi) {
                (window as any).__vscodeApi.postMessage({
                    type: 'open-file',
                    path: file.path
                });
            }
        }
    };

    return (
        <div
            ref={editorRef}
            contentEditable={!disabled}
            onInput={handleInput}
            onKeyDown={onKeyDown}
            onClick={handleClick}
            onPaste={onPaste}
            suppressContentEditableWarning={true}
            data-placeholder={placeholder}
            style={{
                ...style,
                outline: 'none',
                minHeight: '20px',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                overflowWrap: 'break-word',
                wordWrap: 'break-word',
                cursor: disabled ? 'not-allowed' : 'text',
                position: 'relative',
                boxSizing: 'border-box',
                overflowX: 'hidden',
            }}
            className="rich-editor"
        />
    );
};
