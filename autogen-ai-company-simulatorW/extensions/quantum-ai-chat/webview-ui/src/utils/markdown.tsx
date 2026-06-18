// utils/markdown.tsx
// Markdown rendering utilities (standalone for the extension)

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

const CodeBlock: React.FC<{ code: string; language?: string }> = ({ code, language }) => {
	return (
		<pre style={{
			background: 'rgba(0,0,0,0.3)',
			padding: '12px',
			borderRadius: '8px',
			overflow: 'auto',
			fontSize: '13px',
			fontFamily: "'Fira Code', monospace"
		}}>
			<code>{code}</code>
		</pre>
	);
};

export const renderMarkdown = (text: string, colors: ThemeColors): React.ReactNode => {
	if (!text) return null;

	const parts = text.split(/(```[\s\S]*?```)/g);

	return parts.map((part, index) => {
		if (part.startsWith('```') && part.endsWith('```')) {
			const match = part.match(/```(\w+)?\n?([\s\S]*?)```/);
			if (match) {
				const [, language, code] = match;
				return <CodeBlock key={index} code={code.trim()} language={language} />;
			}
		}

		let html = part.replace(/`([^`]+)`/g,
			`<code style="background:rgba(0,0,0,0.2);padding:2px 6px;border-radius:4px;font-family:'Fira Code',monospace;font-size:0.9em;">$1</code>`
		);

		html = html.replace(/^### (.+)$/gm, `<h3 style="color:${colors.text};margin:12px 0 8px 0;font-size:1.1em;">$1</h3>`);
		html = html.replace(/^## (.+)$/gm, `<h2 style="color:${colors.text};margin:16px 0 10px 0;font-size:1.3em;">$1</h2>`);
		html = html.replace(/^# (.+)$/gm, `<h1 style="color:${colors.text};margin:20px 0 12px 0;font-size:1.5em;">$1</h1>`);

		html = html.replace(/^- (.+)$/gm,
			`<li style="margin-left:20px;list-style-type:disc;color:${colors.text};">$1</li>`
		);
		html = html.replace(/^\d+\. (.+)$/gm,
			`<li style="margin-left:20px;list-style-type:decimal;color:${colors.text};">$1</li>`
		);

		html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
		html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');

		html = html.replace(
			/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
			`<a href="$2" target="_blank" rel="noopener noreferrer" style="color:${colors.primary};text-decoration:none;">$1</a>`
		);

		html = html.replace(/\n/g, '<br/>');

		return (
			<span
				key={index}
				dangerouslySetInnerHTML={{ __html: html }}
				style={{ lineHeight: '1.7' }}
			/>
		);
	});
};
