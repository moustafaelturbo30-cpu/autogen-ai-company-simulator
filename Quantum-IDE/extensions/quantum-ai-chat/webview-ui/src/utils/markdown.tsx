// utils/markdown.tsx
// Markdown rendering utilities (standalone for the extension)
// ✅ SEC-1 FIXED: NO dangerouslySetInnerHTML — all output is typed React elements
// User content never touches innerHTML — XSS by design impossible.

import React from 'react';

interface ThemeColors {
	primary: string;
	secondary: string;
	background: string;
	surface: string;
	text: string;
	textSecondary: string;
	border: string;
	success: string;
	warning: string;
	error: string;
}

const CodeBlock: React.FC<{ code: string; language?: string }> = ({ code }) => (
	<pre style={{
		background: 'rgba(0,0,0,0.3)',
		padding: '12px',
		borderRadius: '8px',
		overflow: 'auto',
		fontSize: '13px',
		fontFamily: "'Fira Code', monospace",
	}}>
		<code>{code}</code>
	</pre>
);

// ─── Safe inline tokeniser ────────────────────────────────────────────────────
// Splits a single line on inline markers and returns React nodes.
// NEVER constructs HTML strings — every node is a typed React element.
function renderInline(text: string, colors: ThemeColors, prefix: string): React.ReactNode[] {
	// Order matters: ** before *
	const TOKEN_RE = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g;
	const nodes: React.ReactNode[] = [];
	let last = 0;
	let i = 0;
	let m: RegExpExecArray | null;

	while ((m = TOKEN_RE.exec(text)) !== null) {
		// plain text before this token
		if (m.index > last) {
			nodes.push(
				<React.Fragment key={`${prefix}-t${i++}`}>
					{text.slice(last, m.index)}
				</React.Fragment>
			);
		}
		const tok = m[0];
		if (tok.startsWith('**')) {
			nodes.push(<strong key={`${prefix}-b${i++}`}>{tok.slice(2, -2)}</strong>);
		} else if (tok.startsWith('*')) {
			nodes.push(<em key={`${prefix}-e${i++}`}>{tok.slice(1, -1)}</em>);
		} else if (tok.startsWith('`')) {
			nodes.push(
				<code key={`${prefix}-c${i++}`} style={{
					background: 'rgba(0,0,0,0.2)',
					padding: '2px 6px',
					borderRadius: '4px',
					fontFamily: "'Fira Code',monospace",
					fontSize: '0.9em',
				}}>
					{tok.slice(1, -1)}
				</code>
			);
		} else {
			// markdown link [text](url)
			const lm = tok.match(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/);
			if (lm) {
				nodes.push(
					<a
						key={`${prefix}-a${i++}`}
						href={lm[2]}
						target="_blank"
						rel="noopener noreferrer"
						style={{ color: colors.primary, textDecoration: 'none' }}
					>
						{lm[1]}
					</a>
				);
			}
		}
		last = m.index + tok.length;
	}

	if (last < text.length) {
		nodes.push(
			<React.Fragment key={`${prefix}-t${i}`}>
				{text.slice(last)}
			</React.Fragment>
		);
	}
	return nodes;
}

// ─── Block-level line renderer ────────────────────────────────────────────────
function renderLine(line: string, colors: ThemeColors, key: string): React.ReactNode {
	if (/^### /.test(line)) {
		return (
			<h3 key={key} style={{ color: colors.text, margin: '12px 0 8px 0', fontSize: '1.1em' }}>
				{renderInline(line.slice(4), colors, key)}
			</h3>
		);
	}
	if (/^## /.test(line)) {
		return (
			<h2 key={key} style={{ color: colors.text, margin: '16px 0 10px 0', fontSize: '1.3em' }}>
				{renderInline(line.slice(3), colors, key)}
			</h2>
		);
	}
	if (/^# /.test(line)) {
		return (
			<h1 key={key} style={{ color: colors.text, margin: '20px 0 12px 0', fontSize: '1.5em' }}>
				{renderInline(line.slice(2), colors, key)}
			</h1>
		);
	}
	if (/^- /.test(line)) {
		return (
			<li key={key} style={{ marginLeft: '20px', listStyleType: 'disc', color: colors.text }}>
				{renderInline(line.slice(2), colors, key)}
			</li>
		);
	}
	if (/^\d+\. /.test(line)) {
		return (
			<li key={key} style={{ marginLeft: '20px', listStyleType: 'decimal', color: colors.text }}>
				{renderInline(line.replace(/^\d+\. /, ''), colors, key)}
			</li>
		);
	}
	if (line === '') return <br key={key} />;

	// plain paragraph
	return (
		<span key={key} style={{ lineHeight: '1.7' }}>
			{renderInline(line, colors, key)}
		</span>
	);
}

// ─── Main export ──────────────────────────────────────────────────────────────
export const renderMarkdown = (text: string, colors: ThemeColors): React.ReactNode => {
	if (!text) return null;

	// Split on fenced code blocks, handle each part separately
	const parts = text.split(/(```[\s\S]*?```)/g);

	return parts.map((part, pi) => {
		if (part.startsWith('```') && part.endsWith('```')) {
			const m = part.match(/```(\w+)?\n?([\s\S]*?)```/);
			if (m) {
				return <CodeBlock key={`p${pi}`} code={m[2].trim()} language={m[1]} />;
			}
		}
		// Inline/block content rendered line-by-line as safe React elements
		const lines = part.split('\n');
		return (
			<React.Fragment key={`p${pi}`}>
				{lines.map((line, li) => renderLine(line, colors, `p${pi}-l${li}`))}
			</React.Fragment>
		);
	});
};
