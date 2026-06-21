import React, { useState } from 'react';
import { TerminalSquare, X, Check, Lightbulb, Play } from 'lucide-react';

// 🖥️ Terminal Card Component — VS Code Integrated Terminal Style
// States: REQUEST → RUNNING → RESULT | REJECTED

interface TerminalCardProps {
	content: string;
	onApprove: (cmdId: string) => void;
	onReject: (cmdId: string) => void;
	onRunSuggestion?: (command: string) => void;
	isStreaming?: boolean;
	// 🆕 حالة خارجية ثابتة لمنع فقدان حالة الموافقة عند إعادة render
	externalStatus?: 'approved' | 'rejected';
}

// Shared terminal container styles
const terminalContainer: React.CSSProperties = {
	margin: '8px 0',
	background: 'var(--vscode-terminal-background, #1e1e1e)',
	border: '1px solid var(--vscode-panel-border, #2b2b2b)',
	borderRadius: '6px',
	overflow: 'hidden',
	fontFamily: "var(--vscode-editor-font-family, 'Cascadia Code', 'Fira Code', 'Consolas', monospace)",
	fontSize: 'var(--vscode-editor-font-size, 13px)',
	color: 'var(--vscode-terminal-foreground, #cccccc)',
	boxShadow: '0 2px 8px rgba(0, 0, 0, 0.3)',
	direction: 'ltr' as const,
	textAlign: 'left' as const
};

const headerBar: React.CSSProperties = {
	display: 'flex',
	alignItems: 'center',
	justifyContent: 'space-between',
	background: 'var(--vscode-titleBar-activeBackground, #1e1e1e)',
	padding: '5px 12px',
	borderBottom: '1px solid var(--vscode-panel-border, #2b2b2b)',
	minHeight: '28px'
};

const bodyStyle: React.CSSProperties = {
	padding: '10px 14px',
	background: 'var(--vscode-terminal-background, #1e1e1e)',
	lineHeight: '1.5'
};

const promptStyle: React.CSSProperties = {
	display: 'flex',
	alignItems: 'flex-start',
	gap: '6px'
};

const chevronStyle: React.CSSProperties = {
	color: 'var(--vscode-terminal-ansiGreen, #4ec9b0)',
	fontWeight: 700,
	userSelect: 'none',
	flexShrink: 0
};

const commandStyle: React.CSSProperties = {
	color: 'var(--vscode-terminal-ansiWhite, #e5e5e5)',
	wordBreak: 'break-all',
	whiteSpace: 'pre-wrap'
};

const preStyle: React.CSSProperties = {
	margin: '8px 0 0 0',
	padding: '0',
	background: 'transparent',
	border: 'none',
	color: 'var(--vscode-terminal-foreground, #cccccc)',
	fontSize: 'inherit',
	maxHeight: '300px',
	overflow: 'auto',
	whiteSpace: 'pre-wrap',
	wordBreak: 'break-all',
	fontFamily: 'inherit',
	lineHeight: '1.4'
};

// ─── Keyframe injection (once) ───
const STYLE_ID = '__terminal-card-keyframes__';
if (typeof document !== 'undefined' && !document.getElementById(STYLE_ID)) {
	const style = document.createElement('style');
	style.id = STYLE_ID;
	style.textContent = `
		@keyframes tc-pulse { 0%,100%{opacity:.4} 50%{opacity:1} }
		@keyframes tc-cursor { 0%,100%{opacity:1} 50%{opacity:0} }
		@keyframes tc-spin { 0%{transform:rotate(0deg)} 100%{transform:rotate(360deg)} }
	`;
	document.head.appendChild(style);
}

export const TerminalCard: React.FC<TerminalCardProps> = ({ content, onApprove, onReject, onRunSuggestion, isStreaming = true, externalStatus }) => {
	const [collapsed, setCollapsed] = useState(false);
	// 🔒 إذا كان externalStatus موجوداً، يُستخدم كقيمة ابتدائية ثابتة
	const [status, setStatus] = useState<'awaiting' | 'approved' | 'running' | 'rejected'>(
		externalStatus === 'approved' ? 'running'
		: externalStatus === 'rejected' ? 'rejected'
		: 'awaiting'
	);

	// 🔄 مزامنة مع externalStatus لو تغير بعد الـ mount
	const prevExternalRef = React.useRef(externalStatus);
	React.useEffect(() => {
		if (externalStatus !== prevExternalRef.current) {
			prevExternalRef.current = externalStatus;
			if (externalStatus === 'approved' && status === 'awaiting') setStatus('running');
			if (externalStatus === 'rejected' && status === 'awaiting') setStatus('rejected');
		}
	}, [externalStatus]);

	// ─── REQUEST STATE ───
	if (content.startsWith('__TERMINAL_REQUEST__:')) {
		try {
			const data = JSON.parse(content.replace('__TERMINAL_REQUEST__:', ''));
			const isActuallyAwaiting = status === 'awaiting' && isStreaming;
			const displayStatus = status !== 'awaiting' ? status : (isStreaming ? 'awaiting' : 'executed');

			return (
				<div style={terminalContainer}>
					<div style={headerBar}>
						<div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
							<TerminalSquare size={14} color="var(--vscode-terminal-ansiGreen, #4ec9b0)" />
							<span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--vscode-foreground, #cccccc)' }}>
								TERMINAL
							</span>
							<span style={{ fontSize: '11px', color: 'var(--vscode-descriptionForeground, #858585)' }}>
								— {data.agentName || 'Agent'}
							</span>
						</div>
						<span style={{
							fontSize: '10px',
							padding: '1px 6px',
							borderRadius: '3px',
							background: displayStatus === 'awaiting' ? 'var(--vscode-badge-background, #4d4d4d)' : (displayStatus === 'approved' ? 'rgba(74, 222, 128, 0.2)' : (displayStatus === 'running' ? 'rgba(59, 142, 234, 0.2)' : (displayStatus === 'executed' ? 'rgba(133, 133, 133, 0.2)' : 'rgba(248, 113, 113, 0.2)'))),
							color: displayStatus === 'awaiting' ? 'var(--vscode-badge-foreground, #ffffff)' : (displayStatus === 'approved' ? '#4ade80' : (displayStatus === 'running' ? '#3b8eea' : (displayStatus === 'executed' ? '#858585' : '#f87171'))),
							fontWeight: 600
						}}>
							{displayStatus.toUpperCase()}
						</span>
					</div>

					<div style={bodyStyle}>
						<div style={promptStyle}>
							<span style={chevronStyle}>❯</span>
							<span style={commandStyle}>{data.command}</span>
							{isActuallyAwaiting && (
								<span style={{
									display: 'inline-block',
									width: '7px',
									height: '15px',
									background: 'var(--vscode-terminalCursor-foreground, #aeafad)',
									animation: 'tc-cursor 1s step-end infinite',
									marginLeft: '2px',
									verticalAlign: 'middle'
								}} />
							)}
						</div>

						{/* Action Buttons — below the command */}
						{isActuallyAwaiting && (
							<div style={{ display: 'flex', gap: '8px', marginTop: '14px', paddingTop: '10px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
								<button
									onClick={() => {
										setStatus('rejected');
										onReject(data.cmdId);
									}}
									style={{
										flex: 1,
										background: 'rgba(241, 76, 76, 0.12)',
										color: '#f14c4c',
										border: '1px solid rgba(241, 76, 76, 0.35)',
										padding: '6px 12px',
										borderRadius: '4px',
										cursor: 'pointer',
										fontSize: '12px',
										fontWeight: 600,
										fontFamily: 'inherit',
										display: 'flex',
										alignItems: 'center',
										justifyContent: 'center',
										gap: '5px',
										transition: 'all 0.15s'
									}}
									onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = 'rgba(241, 76, 76, 0.22)'; }}
									onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = 'rgba(241, 76, 76, 0.12)'; }}
								><X size={12} /> Reject</button>
								<button
									onClick={() => {
										setStatus('running');
										onApprove(data.cmdId);
									}}
									style={{
										flex: 1,
										background: '#007aff',
										color: '#ffffff',
										border: 'none',
										padding: '6px 12px',
										borderRadius: '4px',
										cursor: 'pointer',
										fontSize: '12px',
										fontWeight: 600,
										fontFamily: 'inherit',
										display: 'flex',
										alignItems: 'center',
										justifyContent: 'center',
										gap: '5px',
										transition: 'all 0.15s'
									}}
									onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = '#0066d6'; }}
									onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = '#007aff'; }}
								><Play size={10} fill="currentColor" /> Run</button>
							</div>
						)}

						{/* Progress Bar when Running */}
						{status === 'running' && isStreaming && data.timeoutMs > 0 && (
							<div style={{ marginTop: '14px', paddingTop: '10px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
								<div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: '#858585', marginBottom: '4px' }}>
									<span>Executing command...</span>
									<span>Timeout: {data.timeoutMs / 1000}s</span>
								</div>
								<div style={{ width: '100%', height: '4px', background: 'rgba(255,255,255,0.1)', borderRadius: '2px', overflow: 'hidden', position: 'relative' }}>
									<div style={{ 
										position: 'absolute', left: 0, top: 0, bottom: 0, background: '#007aff',
										animation: `tc-progress ${data.timeoutMs}ms linear forwards`
									}} />
								</div>
								<style>{`
									@keyframes tc-progress { 0% { width: 0%; } 100% { width: 100%; } }
								`}</style>
							</div>
						)}

						{/* 🧠 Phase 13: AI Suggested Commands */}
						{data.suggestions && data.suggestions.length > 0 && (
							<div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '10px', paddingTop: '8px', borderTop: '1px solid var(--vscode-panel-border, #2b2b2b)' }}>
								<span style={{ fontSize: '10px', color: '#686868', width: '100%', display: 'flex', alignItems: 'center', gap: '4px' }}><Lightbulb size={10} /> AI Suggestions:</span>
								{data.suggestions.map((cmd: string, i: number) => (
									<button key={i} onClick={() => onRunSuggestion?.(cmd)} style={{
										background: 'rgba(59, 142, 234, 0.08)', border: '1px solid rgba(59, 142, 234, 0.25)',
										borderRadius: '4px', padding: '3px 10px', cursor: 'pointer',
										color: 'var(--vscode-terminal-ansiBrightBlue, #3b8eea)', fontSize: '11px',
										fontFamily: 'inherit', transition: 'all 0.15s'
									}}
										onMouseEnter={e => { (e.target as HTMLElement).style.background = 'rgba(59, 142, 234, 0.18)'; }}
										onMouseLeave={e => { (e.target as HTMLElement).style.background = 'rgba(59, 142, 234, 0.08)'; }}
									>❯ {cmd}</button>
								))}
							</div>
						)}
					</div>
				</div>
			);
		} catch { return null; }
	}

	// ─── RUNNING STATE ───
	if (content.startsWith('__TERMINAL_RUNNING__:')) {
		try {
			const data = JSON.parse(content.replace('__TERMINAL_RUNNING__:', ''));
			return (
				<div style={{ ...terminalContainer, borderColor: 'var(--vscode-terminal-ansiBrightBlue, #3b8eea)' }}>
					<div style={headerBar}>
						<div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
							<div style={{
								width: '12px', height: '12px',
								border: '2px solid var(--vscode-terminal-ansiBrightBlue, #3b8eea)',
								borderTop: '2px solid transparent',
								borderRadius: '50%',
								animation: 'tc-spin 0.8s linear infinite'
							}} />
							<span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--vscode-foreground, #cccccc)' }}>
								TERMINAL
							</span>
						</div>
						<span style={{
							fontSize: '10px', padding: '1px 6px', borderRadius: '3px',
							background: 'var(--vscode-terminal-ansiBrightBlue, #3b8eea)',
							color: '#fff', fontWeight: 600,
							animation: 'tc-pulse 1.5s ease-in-out infinite'
						}}>
							RUNNING
						</span>
					</div>
					<div style={bodyStyle}>
						<div style={promptStyle}>
							<span style={chevronStyle}>❯</span>
							<span style={commandStyle}>{data.command}</span>
						</div>
					</div>
				</div>
			);
		} catch { return null; }
	}

	// ─── RESULT STATE ───
	if (content.startsWith('__TERMINAL_RESULT__:')) {
		try {
			const data = JSON.parse(content.replace('__TERMINAL_RESULT__:', ''));
			const isSuccess = data.success;
			const borderColor = isSuccess
				? 'var(--vscode-terminal-ansiGreen, #4ec9b0)'
				: 'var(--vscode-terminal-ansiRed, #f14c4c)';

			return (
				<div style={{ ...terminalContainer, borderColor }}>
					<div style={{ ...headerBar, cursor: 'pointer' }} onClick={() => setCollapsed(!collapsed)}>
						<div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
							<span style={{ color: borderColor, display: 'flex', alignItems: 'center' }}>
								{isSuccess ? <Check size={14}/> : <X size={14}/>}
							</span>
							<span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--vscode-foreground, #cccccc)' }}>
								TERMINAL
							</span>
							<span style={{ fontSize: '11px', color: 'var(--vscode-descriptionForeground, #858585)' }}>
								— {data.command?.substring(0, 40)}{data.command?.length > 40 ? '...' : ''}
							</span>
						</div>
						<div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
							<span style={{
								fontSize: '10px', padding: '1px 6px', borderRadius: '3px',
								background: isSuccess ? 'rgba(78, 201, 176, 0.15)' : 'rgba(241, 76, 76, 0.15)',
								color: borderColor, fontWeight: 600
							}}>
								{isSuccess ? 'SUCCESS' : `EXIT ${data.exitCode ?? 1}`}
							</span>
							<span style={{ fontSize: '10px', color: '#858585', transition: 'transform 0.2s', transform: collapsed ? 'rotate(-90deg)' : 'rotate(0)' }}>▼</span>
						</div>
					</div>

					{!collapsed && (
						<div style={bodyStyle}>
							<div style={promptStyle}>
								<span style={chevronStyle}>❯</span>
								<span style={commandStyle}>{data.command}</span>
							</div>

							{data.output && (
								<pre style={preStyle}>{data.output.substring(0, 5000)}</pre>
							)}
							{data.error && !data.success && (
								<pre style={{
									...preStyle,
									color: 'var(--vscode-terminal-ansiRed, #f14c4c)',
									marginTop: data.output ? '4px' : '8px'
								}}>{data.error.substring(0, 3000)}</pre>
							)}
							{/* 🧠 Phase 13: Smart Follow-up Suggestions */}
							{data.success && data.followUp && data.followUp.length > 0 && (
								<div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '8px', paddingTop: '8px', borderTop: '1px solid var(--vscode-panel-border, #2b2b2b)' }}>
									{data.followUp.map((cmd: string, i: number) => (
										<button key={i} onClick={() => onRunSuggestion?.(cmd)} style={{
											background: 'rgba(78, 201, 176, 0.08)', border: '1px solid rgba(78, 201, 176, 0.25)',
											borderRadius: '4px', padding: '2px 8px', cursor: 'pointer',
											color: 'var(--vscode-terminal-ansiGreen, #4ec9b0)', fontSize: '10px',
											fontFamily: 'inherit', transition: 'all 0.15s'
										}}
											onMouseEnter={e => { (e.target as HTMLElement).style.background = 'rgba(78, 201, 176, 0.18)'; }}
											onMouseLeave={e => { (e.target as HTMLElement).style.background = 'rgba(78, 201, 176, 0.08)'; }}
										>❯ {cmd}</button>
									))}
								</div>
							)}
						</div>
					)}
				</div>
			);
		} catch { return null; }
	}

	// ─── REJECTED STATE ───
	if (content.startsWith('__TERMINAL_REJECTED__:')) {
		try {
			const data = JSON.parse(content.replace('__TERMINAL_REJECTED__:', ''));
			return (
				<div style={{
					display: 'flex',
					alignItems: 'center',
					gap: '8px',
					padding: '4px 14px',
					margin: '4px 0',
					fontSize: '12px',
					color: 'var(--vscode-descriptionForeground, #858585)',
					fontFamily: "var(--vscode-editor-font-family, 'Consolas', monospace)",
					opacity: 0.6,
					direction: 'ltr',
					textAlign: 'left'
				}}>
					<X size={12} color="var(--vscode-terminal-ansiRed, #f14c4c)" />
					<span style={{ textDecoration: 'line-through' }}>{data.command}</span>
					<span style={{ color: 'var(--vscode-terminal-ansiRed, #f14c4c)', fontSize: '10px', fontStyle: 'italic' }}>rejected</span>
				</div>
			);
		} catch { return null; }
	}

	return null;
};
