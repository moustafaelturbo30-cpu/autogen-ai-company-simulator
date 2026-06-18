// @ts-nocheck
import React, { memo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';
// @ts-ignore
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
// @ts-ignore
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { Copy, Check, ExternalLink } from 'lucide-react';

interface SafeMessageProps {
    content: string;
    isStreaming?: boolean;
    onOpenFile?: (path: string) => void;
}

// ═══════════════════════════════════════════════════════════════
// 🏷️ File Extension Badge — shows language logo (TS, JS, HTML...)
// ═══════════════════════════════════════════════════════════════
const EXT_BADGE_COLORS: Record<string, { bg: string; fg: string; label: string }> = {
    'ts': { bg: '#3178c6', fg: '#fff', label: 'TS' },
    'tsx': { bg: '#3178c6', fg: '#fff', label: 'TSX' },
    'js': { bg: '#f7df1e', fg: '#000', label: 'JS' },
    'jsx': { bg: '#61dafb', fg: '#000', label: 'JSX' },
    'html': { bg: '#e34f26', fg: '#fff', label: 'HTML' },
    'css': { bg: '#264de4', fg: '#fff', label: 'CSS' },
    'scss': { bg: '#c6538c', fg: '#fff', label: 'SCSS' },
    'json': { bg: '#6d6d6d', fg: '#fff', label: 'JSON' },
    'md': { bg: '#083fa1', fg: '#fff', label: 'MD' },
    'py': { bg: '#3572A5', fg: '#fff', label: 'PY' },
    'java': { bg: '#b07219', fg: '#fff', label: 'JAVA' },
    'cpp': { bg: '#f34b7d', fg: '#fff', label: 'C++' },
    'c': { bg: '#555555', fg: '#fff', label: 'C' },
    'go': { bg: '#00ADD8', fg: '#fff', label: 'GO' },
    'rs': { bg: '#dea584', fg: '#000', label: 'RS' },
    'rb': { bg: '#701516', fg: '#fff', label: 'RB' },
    'php': { bg: '#4F5D95', fg: '#fff', label: 'PHP' },
    'vue': { bg: '#41b883', fg: '#fff', label: 'VUE' },
    'svelte': { bg: '#ff3e00', fg: '#fff', label: 'SVT' },
    'sql': { bg: '#e38c00', fg: '#fff', label: 'SQL' },
    'sh': { bg: '#89e051', fg: '#000', label: 'SH' },
    'bash': { bg: '#89e051', fg: '#000', label: 'SH' },
    'yaml': { bg: '#cb171e', fg: '#fff', label: 'YML' },
    'yml': { bg: '#cb171e', fg: '#fff', label: 'YML' },
    'xml': { bg: '#0060ac', fg: '#fff', label: 'XML' },
    'txt': { bg: '#6d6d6d', fg: '#fff', label: 'TXT' },
    'env': { bg: '#ecd53f', fg: '#000', label: 'ENV' },
};

const getExtBadge = (langOrFile: string) => {
    // Extract extension from filename or use language directly
    const ext = langOrFile.includes('.')
        ? langOrFile.split('.').pop()?.toLowerCase() || ''
        : langOrFile.toLowerCase();
    return EXT_BADGE_COLORS[ext] || { bg: '#6d6d6d', fg: '#fff', label: ext.toUpperCase().substring(0, 4) || '?' };
};

const normalizeIconCharacter = (value: any) => {
    if (typeof value !== 'string' || !value.trim()) return '';

    const raw = value.trim();
    if ([...raw].length === 1) return raw;

    const hex =
        raw.match(/^\\u\{?([0-9a-fA-F]{4,6})\}?$/)?.[1] ||
        raw.match(/^\\([0-9a-fA-F]{4,6})$/)?.[1] ||
        raw.match(/^U\+([0-9a-fA-F]{4,6})$/i)?.[1] ||
        raw.match(/^&#x([0-9a-fA-F]{4,6});$/i)?.[1] ||
        raw.match(/^([0-9a-fA-F]{4,6})$/)?.[1];

    if (!hex) return raw;

    const codePoint = Number.parseInt(hex, 16);
    if (!Number.isFinite(codePoint)) return raw;

    try {
        return String.fromCodePoint(codePoint);
    } catch {
        return raw;
    }
};

const ExtBadge = ({ lang, size = 16 }: { lang: string; size?: number }) => {
    const localIconMap = (window as any).__fileIconMap || {};

    // Extract both filename and extension for lookup
    const fileName = lang.includes('/') ? lang.split('/').pop()!.toLowerCase() : lang.toLowerCase();
    const ext = fileName.includes('.') ? fileName.split('.').pop()?.toLowerCase() || '' : fileName;

    // 🎨 Helper to render the actual icon (String URL, SVG object, or Font object)
    const renderResolvedIcon = (iconDef: any, altName: string) => {
        if (!iconDef) return null;
        if (typeof iconDef === 'string') {
            return <img src={iconDef} width={size} height={size} alt={altName} style={{ flexShrink: 0 }} />;
        }
        if (iconDef.type === 'image') {
            return <img src={iconDef.uri} width={size} height={size} alt={altName} style={{ flexShrink: 0 }} />;
        }
        if (iconDef.type === 'font') {
            const character = normalizeIconCharacter(iconDef.character);
            if (!character) return null;

            return (
                <span style={{
                    fontFamily: iconDef.fontFamily ? `'${iconDef.fontFamily}'` : 'inherit',
                    color: iconDef.color,
                    fontSize: `${size}px`,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: `${size}px`,
                    height: `${size}px`,
                    flexShrink: 0,
                    lineHeight: 1,
                    overflow: 'hidden',
                    whiteSpace: 'nowrap',
                    fontVariant: 'normal',
                    fontFeatureSettings: 'normal'
                }}>
                    {character}
                </span>
            );
        }
        return null;
    };

    // 🎨 VS Code icon resolution order (same as Explorer):
    // 1. Exact filename match (e.g., "package.json", "tsconfig.json")
    const filenameIcon = localIconMap[`__filename__${fileName}`];
    if (filenameIcon) return renderResolvedIcon(filenameIcon, fileName);

    // 2. Compound extension match (e.g., "d.ts", "spec.ts", "test.js")
    const parts = fileName.split('.');
    if (parts.length > 2) {
        // Try "spec.ts", "test.js", "module.css" etc.
        const compoundExt = parts.slice(-2).join('.');
        if (localIconMap[compoundExt]) return renderResolvedIcon(localIconMap[compoundExt], compoundExt);
    }

    // 3. Simple extension match (e.g., "ts", "py", "go")
    if (localIconMap[ext]) return renderResolvedIcon(localIconMap[ext], ext);

    // 4. Default file icon from the active theme
    if (localIconMap['__default__']) return renderResolvedIcon(localIconMap['__default__'], 'file');

    // 5. CDN fallback (Material Icon Theme from GitHub)
    const materialMapping: Record<string, string> = {
        'ts': 'typescript', 'tsx': 'react_ts', 'js': 'javascript', 'jsx': 'react',
        'html': 'html', 'css': 'css', 'json': 'json', 'md': 'markdown',
        'py': 'python', 'java': 'java', 'go': 'go', 'rs': 'rust',
        'sh': 'console', 'bash': 'console', 'yml': 'yaml', 'yaml': 'yaml',
        'xml': 'xml', 'sql': 'database', 'db': 'database', 'rb': 'ruby',
        'php': 'php', 'swift': 'swift', 'kt': 'kotlin', 'dart': 'dart',
        'lua': 'lua', 'c': 'c', 'cpp': 'cpp', 'h': 'h',
        'vue': 'vue', 'svelte': 'svelte', 'astro': 'astro',
        'prisma': 'prisma', 'graphql': 'graphql', 'lock': 'lock',
        'env': 'tune', 'pdf': 'pdf', 'txt': 'document',
        'csv': 'table', 'xlsx': 'excel', 'gif': 'image',
        'mp4': 'video', 'mp3': 'audio', 'mdx': 'mdx', 'less': 'less',
        'dockerignore': 'docker', 'dockerfile': 'docker'
    };

    const iconName = materialMapping[ext] || ext;
    const iconUrl = `https://cdn.jsdelivr.net/gh/PKief/vscode-material-icon-theme@main/icons/${iconName}.svg`;

    return (
        <span style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: getExtBadge(lang).bg,
            color: getExtBadge(lang).fg,
            fontSize: `${Math.max(8, Math.round(size * 0.55))}px`,
            fontWeight: 800,
            padding: '1px 5px',
            borderRadius: '3px',
            fontFamily: "'Consolas', 'Fira Code', monospace",
            letterSpacing: '0.5px',
            lineHeight: 1.2,
            height: `${size}px`,
            minWidth: `${Math.round(size * 1.25)}px`,
            textAlign: 'center',
            flexShrink: 0
        }}>
            {getExtBadge(lang).label}
        </span>
    );
};

// ═══════════════════════════════════════════════════════════════
// 📄 File Link Component — with Extension Badge
// ═══════════════════════════════════════════════════════════════
const FileLink = ({ path, info, onOpenFile }: {
    path: string;
    info?: string;
    onOpenFile?: (path: string) => void;
}) => {
    const fileName = path.split('/').pop() || path;
    return (
        <span
            onClick={() => onOpenFile?.(path)}
            spellCheck={false}
            className="quantum-file-link"
            style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                background: 'transparent',
                border: '1px solid transparent',
                borderRadius: '4px',
                padding: '1px 4px',
                margin: '0 1px',
                cursor: onOpenFile ? 'pointer' : 'default',
                fontSize: '11px',
                fontFamily: "'Consolas', 'Fira Code', monospace",
                color: 'var(--vscode-foreground, #cccccc)',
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
            title={`Open ${path} in editor`}
        >
            <ExtBadge lang={fileName} />
            <span style={{ fontWeight: 500, fontStyle: 'italic' }}>{path}</span>
            {info && <span style={{ color: '#6e7681', marginLeft: '2px', fontSize: '10px' }}>{info}</span>}
        </span>
    );
};

// ═══════════════════════════════════════════════════════════════
// 📊 Diff Stats Badge — green for added, red for removed
// ═══════════════════════════════════════════════════════════════
const DiffBadge = ({ added, removed }: { added?: number; removed?: number }) => (
    <span style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        fontSize: '11px',
        fontFamily: "'Consolas', 'Fira Code', monospace",
        fontWeight: 700,
        marginLeft: '6px'
    }}>
        {added !== undefined && added > 0 && (
            <span style={{ color: '#3fb950' }}>+{added}</span>
        )}
        {removed !== undefined && removed > 0 && (
            <span style={{ color: '#f85149' }}>-{removed}</span>
        )}
    </span>
);

// ═══════════════════════════════════════════════════════════════
// 📋 Copy Button for Code Blocks
// ═══════════════════════════════════════════════════════════════
const CopyButton = ({ text }: { text: string }) => {
    const [copied, setCopied] = useState(false);
    return (
        <button
            onClick={() => {
                navigator.clipboard.writeText(text);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
            }}
            style={{
                position: 'absolute',
                top: '6px',
                right: '6px',
                background: '#333',
                border: '1px solid #555',
                borderRadius: '4px',
                padding: '3px 6px',
                cursor: 'pointer',
                color: copied ? '#4ec9b0' : '#aaa',
                fontSize: '10px',
                display: 'flex',
                alignItems: 'center',
                gap: '3px',
                transition: 'all 0.2s',
                zIndex: 1
            }}
        >
            {copied ? <><Check size={10} /> Copied</> : <><Copy size={10} /> Copy</>}
        </button>
    );
};




// ═══════════════════════════════════════════════════════════════
// 🌟 MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════
export const SafeMessage: React.FC<SafeMessageProps> = memo(({ content, isStreaming, onOpenFile }) => {
    // تنظيف أولي للنص
    let cleanContent = content
        .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
        .replace(/<\/?thinking>/gi, '')
        // 🔑 Strip <file> tags completely — content is written to editor, not displayed in chat
        .replace(/<file\s+path="[^"]*">[\s\S]*?<\/file>/gi, '')
        .replace(/<FILE\s+path="([^"]+)">/gi, '\n📄 **File: $1**\n')
        .replace(/<\/FILE>/gi, '\n')
        // 🔑 Strip <edit> tags completely — edits are applied to editor, not displayed in chat
        .replace(/<edit\s+path="[^"]*"\s+startLine="\d+"\s+endLine="\d+">[\s\S]*?<\/edit>/gi, '')
        // 🔑 Strip <cmd> tags — commands are executed via terminal, not displayed raw
        .replace(/<cmd>[\s\S]*?<\/cmd>/gi, '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/\[📄 الملف المفتوح حالياً:[\s\S]*?\[نهاية الملف\]\s*/g, '')
        .replace(/⚠️ مهم: لو طلبت تعديل[\s\S]*?تلقائياً على الملف في المحرر\.\s*/g, '')
        .replace(/رسالة المستخدم:\s*/g, '')
        // Convert [/] in-progress markers to a data attribute trick:
        // - [/] → - [x] <!-- in-progress -->
        .replace(/^(\s*[-*+]\s*)\[\/\]/gm, '$1[x]<!-- inprogress -->')
        // 🔧 FIX: Literal \n appearing as text (model writes "\\n" instead of actual newline)
        .replace(/\\n/g, '\n')
        // 🔧 FIX: De-duplicate repeated blocks (model loops & repeats same paragraph 2+ times)
        .replace(/(.{80,}?)\1{1,}/g, '$1');

    // Convert standalone file paths in text (not inside links, tags, or code blocks) to clickable markdown links
    cleanContent = cleanContent.replace(
        /(?<![\[`"'])(?:\.?\.?\/)?\b([\w\-_/\\+]+?\.(?:html|css|js|jsx|ts|tsx|json|md|py|java|cpp|c|h|go|rs|rb|php|vue|svelte|yml|yaml|toml|xml|sql|sh|bat|env|txt|cfg|ini|log|csv))\b(?![\]`"'])/gi,
        (match) => {
            const cleanPath = match.replace(/^[\.\/]+/, '');
            return `[${match}](file://${cleanPath})`;
        }
    );


    if (isStreaming) {
        cleanContent = cleanContent
            .replace(/#{1,6}\s*$/g, '')
            .replace(/\*{1,3}$/g, '')
            .replace(/_{1,3}$/g, '')
            .replace(/^[\s]*[-*+]\s*$/gm, '')
            .replace(/^\d+\.\s*$/gm, '');
    }

    return (
        <div className="markdown-content" dir="auto" style={{ fontSize: '14px', lineHeight: '1.7', color: '#d4d4d4', overflowWrap: 'anywhere', wordBreak: 'break-word', fontFamily: "'Inter', 'Segoe UI', system-ui, -apple-system, sans-serif", fontWeight: 400, letterSpacing: '0.01em' }}>
            <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                rehypePlugins={[rehypeRaw]}
                urlTransform={(url) => url}
                components={{
                    code({ node, inline, className, children, ...props }: any) {
                        const match = /language-(\w+)/.exec(className || '');
                        const codeString = String(children).replace(/\n$/, '');

                        // 🖥️ Fenced code blocks → simple highlighted code (no card)
                        if (!inline && (match || codeString.includes('\n'))) {
                            const lang = match?.[1] || 'text';
                            return (
                                <div style={{ position: 'relative', margin: '6px 0' }}>
                                    <CopyButton text={codeString} />
                                    <SyntaxHighlighter
                                        style={vscDarkPlus}
                                        language={lang}
                                        PreTag="div"
                                        customStyle={{
                                            fontSize: '11px',
                                            borderRadius: '6px',
                                            border: '1px solid #333',
                                            margin: 0,
                                            padding: '10px 12px',
                                            maxHeight: '400px',
                                            overflow: 'auto',
                                            background: '#1a1a1f'
                                        }}
                                    >
                                        {codeString}
                                    </SyntaxHighlighter>
                                </div>
                            );
                        }

                        // Inline code
                        const text = String(children);
                        const FILE_PATTERN = /^[\w/\\.-]+\.(html|css|js|jsx|ts|tsx|json|md|py|java|cpp|c|h|go|rs|rb|php|vue|svelte|yml|yaml|toml|xml|sql|sh|bat|env|txt|cfg|ini|log|csv)$/i;
                        const isFilePath = FILE_PATTERN.test(text);

                        if (isFilePath) {
                            return (
                                <FileLink
                                    path={text}
                                    onOpenFile={onOpenFile}
                                />
                            );
                        }

                        return (
                            <code
                                className={className}
                                dir="auto"
                                spellCheck={false}
                                style={{
                                    background: '#2a2d2e',
                                    padding: '1px 5px',
                                    borderRadius: '3px',
                                    color: '#ce9178',
                                    fontSize: '11px',
                                    fontFamily: 'Consolas, monospace',
                                    border: '1px solid #3c3c3c',
                                    unicodeBidi: 'isolate'
                                }}
                                {...props}
                            >
                                {children}
                            </code>
                        );
                    },
                    // Headers with proper spacing
                    h1: ({ node, ...props }) => <h1 dir="auto" style={{ fontSize: '1.2em', borderBottom: '1px solid #333', paddingBottom: '4px', marginTop: '16px', marginBottom: '8px', color: '#fff' }} {...props} />,
                    h2: ({ node, ...props }) => <h2 dir="auto" style={{ fontSize: '1.1em', borderBottom: '1px solid #333', paddingBottom: '4px', marginTop: '14px', marginBottom: '6px', color: '#e1e1e1' }} {...props} />,
                    h3: ({ node, ...props }) => <h3 dir="auto" style={{ fontSize: '1em', marginTop: '12px', marginBottom: '4px', color: '#ccc' }} {...props} />,
                    // Paragraphs with proper spacing
                    p: ({ node, ...props }) => <p dir="auto" style={{ margin: '6px 0', lineHeight: '1.65' }} {...props} />,
                    // Lists with proper indentation
                    ul: ({ node, ...props }) => <ul dir="auto" style={{ paddingInlineStart: '16px', margin: '4px 0', listStyle: 'none' }} {...props} />,
                    ol: ({ node, ...props }) => <ol dir="auto" style={{ paddingInlineStart: '16px', margin: '4px 0' }} {...props} />,
                    li: ({ node, children, ...props }: any) => {
                        // Detect task list items
                        const firstChild = node?.children?.[0];
                        const isTaskItem = firstChild?.tagName === 'input' && firstChild?.properties?.type === 'checkbox';
                        const isChecked = firstChild?.properties?.checked;
                        // Check for in-progress marker
                        const textContent = node?.children?.map((c: any) => c.value || '').join('') || '';
                        const isInProgress = textContent.includes('<!-- inprogress -->');

                        if (isTaskItem) {
                            // Remove the default checkbox from children
                            const filteredChildren = React.Children.toArray(children).filter(
                                (child: any) => !(child?.props?.type === 'checkbox')
                            );
                            // Clean inprogress comment from display text
                            const cleanChildren = filteredChildren.map((child: any) =>
                                typeof child === 'string' ? child.replace(/<!-- inprogress -->/g, '') : child
                            );

                            return (
                                <li style={{
                                    margin: '3px 0',
                                    fontSize: '12px',
                                    display: 'flex',
                                    alignItems: 'flex-start',
                                    gap: '8px',
                                    opacity: (isChecked && !isInProgress) ? 0.45 : 1,
                                    textDecoration: (isChecked && !isInProgress) ? 'line-through' : 'none',
                                    color: (isChecked && !isInProgress) ? '#666' : '#d4d4d4',
                                }} {...props}>
                                    {/* Custom SVG checkbox */}
                                    <span style={{ flexShrink: 0, marginTop: '2px' }}>
                                        {isChecked && !isInProgress ? (
                                            // ✓ Done — checkmark
                                            <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                                                <rect x="0.5" y="0.5" width="15" height="15" rx="2.5" stroke="#3fb950" strokeWidth="1" fill="#3fb95020" />
                                                <path d="M4 8l3 3 5-6" stroke="#3fb950" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
                                            </svg>
                                        ) : isInProgress ? (
                                            // ● In progress — subtle pulsing white dot
                                            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" style={{ animation: 'taskDotPulse 2.5s ease-in-out infinite' }}>
                                                <rect x="0.5" y="0.5" width="15" height="15" rx="2.5" stroke="#666" strokeWidth="1" />
                                                <circle cx="8" cy="8" r="2.5" fill="#e0e0e0" />
                                            </svg>
                                        ) : (
                                            // □ Not started — empty
                                            <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                                                <rect x="0.5" y="0.5" width="15" height="15" rx="2.5" stroke="#555" strokeWidth="1" />
                                            </svg>
                                        )}
                                    </span>
                                    <span>{cleanChildren}</span>
                                </li>
                            );
                        }

                        return <li dir="auto" style={{ margin: '2px 0', fontSize: '12px' }} {...props}>{children}</li>;
                    },
                    // Blockquotes (for status cards)
                    blockquote: ({ node, ...props }) => (
                        <blockquote dir="auto" style={{
                            borderInlineStart: '3px solid #007acc',
                            margin: '6px 0',
                            padding: '6px 10px',
                            background: '#1e2a3a',
                            borderRadius: '4px',
                            color: '#b0c4de',
                            fontSize: '11px'
                        }} {...props} />
                    ),
                    // Tables — with subtle section border
                    table: ({ node, ...props }) => (
                        <div style={{ overflowX: 'auto', margin: '8px 0', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '8px', padding: '2px' }}>
                            <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: '11px' }} {...props} />
                        </div>
                    ),
                    th: ({ node, ...props }) => <th style={{ border: '1px solid #3c3c3c', padding: '5px 8px', background: '#2d2d2d', fontSize: '11px', fontWeight: 600, textAlign: 'right' }} {...props} />,
                    td: ({ node, ...props }) => <td style={{ border: '1px solid #3c3c3c', padding: '5px 8px', fontSize: '11px' }} {...props} />,
                    // Horizontal rules as section dividers
                    hr: ({ node, ...props }) => <hr style={{ border: 'none', borderTop: '1px solid #333', margin: '10px 0' }} {...props} />,
                    // Strong text
                    strong: ({ node, ...props }) => <strong style={{ color: '#e1e1e1', fontWeight: 600 }} {...props} />,
                    // Links (file links)
                    a: ({ node, href, children, ...props }) => {
                        const linkText = typeof children === 'string' ? children : (Array.isArray(children) && typeof children[0] === 'string' ? children[0] : '');
                        const FILE_PATTERN = /^[\w/\\.-]+\.(html|css|js|jsx|ts|tsx|json|md|py|java|cpp|c|h|go|rs|rb|php|vue|svelte|yml|yaml|toml|xml|sql|sh|bat|env|txt|cfg|ini|log|csv)$/i;
                        const isFileHref = href && (href.startsWith('file://') || FILE_PATTERN.test(href.replace('file://', '')));
                        const isFileText = FILE_PATTERN.test(linkText);

                        if (isFileHref || isFileText) {
                            const filePath = (href && href.startsWith('file://') ? href.replace('file://', '') : (href || linkText));
                            return (
                                <FileLink
                                    path={filePath}
                                    onOpenFile={onOpenFile}
                                />
                            );
                        }
                        return (
                            <a href={href} style={{ color: '#4fc1ff', textDecoration: 'none' }} target="_blank" rel="noopener noreferrer" {...props}>
                                {children}
                            </a>
                        );
                    },
                }}
            >
                {cleanContent}
            </ReactMarkdown>
            {isStreaming && (
                <span style={{
                    display: 'inline-block',
                    width: '6px',
                    height: '14px',
                    background: '#007acc',
                    marginLeft: '3px',
                    verticalAlign: 'text-bottom',
                    animation: 'blink 1s infinite',
                    borderRadius: '1px'
                }} />
            )}
            <style>{`
                @keyframes blink { 50% { opacity: 0; } }
                @keyframes taskDotPulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.15); } }
                .markdown-content > *:first-child { margin-top: 0 !important; }
                .markdown-content > *:last-child { margin-bottom: 0 !important; }
                .markdown-content input[type="checkbox"] { display: none; }
            `}</style>
        </div>
    );
});

SafeMessage.displayName = 'SafeMessage';

// Re-export useful components for use in CommunicationHub
export { ExtBadge, getExtBadge, FileLink, DiffBadge };
