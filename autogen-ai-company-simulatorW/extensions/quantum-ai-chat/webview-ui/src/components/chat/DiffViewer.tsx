import React, { useState, useMemo } from 'react';
import { Check, X, ChevronDown, ChevronRight, CheckCheck, XCircle, FilePlus, Edit3 } from 'lucide-react';

// 📊 Phase 12: Smart DiffViewer — Granular Line-by-Line Accept/Reject
// Mimics VS Code's native diff editor with green/red highlighting
// + Per-hunk and per-line accept/reject buttons on hover

interface DiffLine {
	type: 'added' | 'removed' | 'context';
	line: number;
	content: string;
}

interface DiffViewerProps {
	path: string;
	diff: DiffLine[];
	stats: { added: number; removed: number };
	isNewFile?: boolean;
	onApprove: () => void;
	onReject: () => void;
	onPartialApprove?: (acceptedLines: number[], rejectedLines: number[]) => void;
}

// Inject keyframes
const STYLE_ID = '__diff-viewer-keyframes__';
if (typeof document !== 'undefined' && !document.getElementById(STYLE_ID)) {
	const style = document.createElement('style');
	style.id = STYLE_ID;
	style.textContent = `
		@keyframes dv-fadeIn { from{opacity:0;transform:translateY(4px)} to{opacity:1;transform:translateY(0)} }
		.dv-line:hover { background: rgba(255,255,255,0.03) !important; }
		.dv-line:hover .dv-line-actions { opacity: 1 !important; }
		.dv-hunk-actions { opacity: 0; transition: opacity 0.15s; }
		.dv-hunk-header:hover .dv-hunk-actions { opacity: 1; }
	`;
	document.head.appendChild(style);
}

// ═══════════════════════════════════════════════════════
// 🧩 Group diff lines into hunks (contiguous changes)
// ═══════════════════════════════════════════════════════
interface Hunk {
	id: number;
	lines: (DiffLine | { type: 'separator' })[];
	startLine: number;
	endLine: number;
	addedCount: number;
	removedCount: number;
}

const groupIntoHunks = (diff: DiffLine[]): Hunk[] => {
	if (!diff || diff.length === 0) return [];

	const hunks: Hunk[] = [];
	let currentHunk: Hunk | null = null;
	let contextBuffer: DiffLine[] = [];
	const CONTEXT_LINES = 2;

	for (let i = 0; i < diff.length; i++) {
		const line = diff[i];

		if (line.type === 'context') {
			contextBuffer.push(line);
			// If we have too many context lines, close the hunk
			if (contextBuffer.length > CONTEXT_LINES * 2 && currentHunk) {
				// Add trailing context to current hunk
				const trailing = contextBuffer.slice(0, CONTEXT_LINES);
				currentHunk.lines.push(...trailing);
				currentHunk.endLine = trailing[trailing.length - 1].line;
				hunks.push(currentHunk);
				currentHunk = null;
				contextBuffer = contextBuffer.slice(CONTEXT_LINES);
			}
		} else {
			if (!currentHunk) {
				currentHunk = {
					id: hunks.length,
					lines: [],
					startLine: line.line,
					endLine: line.line,
					addedCount: 0,
					removedCount: 0
				};
				// Add leading context
				const leading = contextBuffer.slice(-CONTEXT_LINES);
				if (leading.length > 0) {
					currentHunk.lines.push(...leading);
					currentHunk.startLine = leading[0].line;
				}
			} else {
				// Add accumulated context if not too many
				currentHunk.lines.push(...contextBuffer);
			}
			contextBuffer = [];

			currentHunk.lines.push(line);
			currentHunk.endLine = line.line;
			if (line.type === 'added') currentHunk.addedCount++;
			if (line.type === 'removed') currentHunk.removedCount++;
		}
	}

	// Close last hunk
	if (currentHunk) {
		const trailing = contextBuffer.slice(0, CONTEXT_LINES);
		currentHunk.lines.push(...trailing);
		if (trailing.length > 0) currentHunk.endLine = trailing[trailing.length - 1].line;
		hunks.push(currentHunk);
	}

	return hunks;
};

// ═══════════════════════════════════════════════════════
// 🎯 Main DiffViewer Component
// ═══════════════════════════════════════════════════════
export const DiffViewer: React.FC<DiffViewerProps> = ({ path, diff, stats, isNewFile, onApprove, onReject, onPartialApprove }) => {
	const [collapsed, setCollapsed] = useState(false);
	const [hunkDecisions, setHunkDecisions] = useState<Record<number, 'accepted' | 'rejected' | null>>({});
	const [lineDecisions, setLineDecisions] = useState<Record<string, 'accepted' | 'rejected' | null>>({});
	const fileName = path.split('/').pop() || path;

	const hunks = useMemo(() => groupIntoHunks(diff), [diff]);

	// Count decisions
	const totalHunks = hunks.length;
	const decidedHunks = Object.values(hunkDecisions).filter(v => v !== null).length;
	const allDecided = decidedHunks === totalHunks && totalHunks > 0;

	const handleHunkDecision = (hunkId: number, decision: 'accepted' | 'rejected') => {
		setHunkDecisions(prev => ({
			...prev,
			[hunkId]: prev[hunkId] === decision ? null : decision
		}));
	};

	const handleLineDecision = (lineKey: string, decision: 'accepted' | 'rejected') => {
		setLineDecisions(prev => ({
			...prev,
			[lineKey]: prev[lineKey] === decision ? null : decision
		}));
	};

	const handleApplyDecisions = () => {
		// Build lists of accepted/rejected line numbers
		const accepted: number[] = [];
		const rejected: number[] = [];

		hunks.forEach(hunk => {
			const hunkDec = hunkDecisions[hunk.id];
			hunk.lines.forEach(line => {
				if ('type' in line && (line.type === 'added' || line.type === 'removed')) {
					const lineKey = `${line.type}-${line.line}`;
					const lineDec = lineDecisions[lineKey];
					const finalDec = lineDec || hunkDec;

					if (finalDec === 'accepted') {
						accepted.push(line.line);
					} else if (finalDec === 'rejected') {
						rejected.push(line.line);
					} else {
						accepted.push(line.line); // default: accept
					}
				}
			});
		});

		if (onPartialApprove) {
			onPartialApprove(accepted, rejected);
		} else {
			onApprove();
		}
	};

	const handleAcceptAll = () => {
		const newDecisions: Record<number, 'accepted'> = {};
		hunks.forEach(h => { newDecisions[h.id] = 'accepted'; });
		setHunkDecisions(newDecisions);
	};

	const handleRejectAll = () => {
		const newDecisions: Record<number, 'rejected'> = {};
		hunks.forEach(h => { newDecisions[h.id] = 'rejected'; });
		setHunkDecisions(newDecisions);
	};

	return (
		<div style={{
			margin: '8px 0',
			background: 'var(--vscode-editor-background, #1e1e1e)',
			border: '1px solid var(--vscode-panel-border, #2b2b2b)',
			borderRadius: '6px',
			overflow: 'hidden',
			fontFamily: "var(--vscode-editor-font-family, 'Consolas', monospace)",
			fontSize: 'var(--vscode-editor-font-size, 13px)',
			boxShadow: '0 2px 8px rgba(0, 0, 0, 0.25)',
			animation: 'dv-fadeIn 0.2s ease-out',
			direction: 'ltr',
			textAlign: 'left'
		}}>
			{/* Header */}
			<div
				style={{
					display: 'flex',
					alignItems: 'center',
					justifyContent: 'space-between',
					padding: '5px 12px',
					background: 'var(--vscode-titleBar-activeBackground, #1e1e1e)',
					borderBottom: '1px solid var(--vscode-panel-border, #2b2b2b)',
					cursor: 'pointer',
					minHeight: '28px'
				}}
				onClick={() => setCollapsed(!collapsed)}
			>
				<div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
					<span style={{ fontSize: '13px', display: 'flex', alignItems: 'center' }}>
						{isNewFile ? <FilePlus size={14} color="#60a5fa" /> : <Edit3 size={14} color="#facc15" />}
					</span>
					<span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--vscode-foreground, #cccccc)' }}>
						{isNewFile ? 'NEW FILE' : 'CHANGES'}
					</span>
					<span style={{ fontSize: '12px', color: 'var(--vscode-foreground, #cccccc)' }}>
						{fileName}
					</span>
					{totalHunks > 1 && (
						<span style={{ fontSize: '10px', color: '#888', background: '#2d2d2d', padding: '1px 6px', borderRadius: '8px' }}>
							{totalHunks} hunks
						</span>
					)}
				</div>
				<div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
					{decidedHunks > 0 && (
						<span style={{ fontSize: '10px', color: '#818cf8' }}>
							{decidedHunks}/{totalHunks} reviewed
						</span>
					)}
					{stats.added > 0 && (
						<span style={{ fontSize: '11px', color: 'var(--vscode-gitDecoration-addedResourceForeground, #81b88b)', fontWeight: 600 }}>
							+{stats.added}
						</span>
					)}
					{stats.removed > 0 && (
						<span style={{ fontSize: '11px', color: 'var(--vscode-gitDecoration-deletedResourceForeground, #c74e39)', fontWeight: 600 }}>
							-{stats.removed}
						</span>
					)}
					<span style={{ fontSize: '10px', color: '#858585', transition: 'transform 0.2s', transform: collapsed ? 'rotate(-90deg)' : 'rotate(0)' }}>▼</span>
				</div>
			</div>

			{/* Diff Content */}
			{!collapsed && (
				<>
					{/* Per-Hunk Diff */}
					<div style={{ maxHeight: '400px', overflowY: 'auto' }}>
						{hunks.map((hunk, hi) => {
							const hunkDec = hunkDecisions[hunk.id];
							const isAccepted = hunkDec === 'accepted';
							const isRejected = hunkDec === 'rejected';

							return (
								<div key={hunk.id} style={{
									borderBottom: hi < hunks.length - 1 ? '1px solid #2b2b2b' : 'none',
									opacity: isRejected ? 0.4 : 1,
									transition: 'opacity 0.2s'
								}}>
									{/* Hunk header with Accept/Reject */}
									{totalHunks > 1 && (
										<div className="dv-hunk-header" style={{
											display: 'flex',
											alignItems: 'center',
											justifyContent: 'space-between',
											padding: '3px 12px',
											background: '#1a1a2e',
											fontSize: '10px',
											color: '#666',
											borderBottom: '1px solid #2b2b2b'
										}}>
											<span>@@ L{hunk.startLine}–{hunk.endLine} — <span style={{ color: '#3fb950' }}>+{hunk.addedCount}</span> <span style={{ color: '#f85149' }}>-{hunk.removedCount}</span></span>
											<div className="dv-hunk-actions" style={{ display: 'flex', gap: '4px', opacity: 0 }}>
												<button
													onClick={(e) => { e.stopPropagation(); handleHunkDecision(hunk.id, 'accepted'); }}
													style={{
														background: isAccepted ? 'rgba(63,185,80,0.2)' : 'transparent',
														border: `1px solid ${isAccepted ? '#3fb950' : '#444'}`,
														borderRadius: '3px', padding: '1px 6px', cursor: 'pointer',
														color: isAccepted ? '#3fb950' : '#888', fontSize: '9px',
														display: 'flex', alignItems: 'center', gap: '3px'
													}}
												><Check size={9} /> Accept</button>
												<button
													onClick={(e) => { e.stopPropagation(); handleHunkDecision(hunk.id, 'rejected'); }}
													style={{
														background: isRejected ? 'rgba(248,81,73,0.2)' : 'transparent',
														border: `1px solid ${isRejected ? '#f85149' : '#444'}`,
														borderRadius: '3px', padding: '1px 6px', cursor: 'pointer',
														color: isRejected ? '#f85149' : '#888', fontSize: '9px',
														display: 'flex', alignItems: 'center', gap: '3px'
													}}
												><X size={9} /> Reject</button>
											</div>
										</div>
									)}

									{/* Lines */}
									{hunk.lines.map((line, li) => {
										if (!('content' in line)) return null;
										const diffLine = line as DiffLine;
										const lineKey = `${diffLine.type}-${diffLine.line}`;
										const lineDec = lineDecisions[lineKey];
										const isLineAccepted = lineDec === 'accepted';
										const isLineRejected = lineDec === 'rejected';
										const isChange = diffLine.type !== 'context';

										const bgColor = isLineRejected ? 'rgba(248, 81, 73, 0.05)'
											: diffLine.type === 'added' ? 'rgba(35, 134, 54, 0.15)'
												: diffLine.type === 'removed' ? 'rgba(248, 81, 73, 0.15)'
													: 'transparent';
										const gutterColor = diffLine.type === 'added' ? 'rgba(35, 134, 54, 0.4)'
											: diffLine.type === 'removed' ? 'rgba(248, 81, 73, 0.4)'
												: 'transparent';
										const prefix = diffLine.type === 'added' ? '+' : diffLine.type === 'removed' ? '-' : ' ';

										return (
											<div
												key={`${lineKey}-${li}`}
												className="dv-line"
												style={{
													display: 'flex',
													alignItems: 'stretch',
													background: bgColor,
													borderLeft: `3px solid ${gutterColor}`,
													minHeight: '20px',
													lineHeight: '20px',
													textDecoration: isLineRejected ? 'line-through' : 'none',
													position: 'relative'
												}}
											>
												{/* Line number */}
												<span style={{
													display: 'inline-block', width: '40px', textAlign: 'right',
													padding: '0 8px 0 0', color: '#585858', fontSize: '11px',
													userSelect: 'none', flexShrink: 0
												}}>
													{diffLine.line}
												</span>
												{/* Prefix */}
												<span style={{
													display: 'inline-block', width: '14px',
													color: diffLine.type === 'added' ? '#3fb950' : diffLine.type === 'removed' ? '#f85149' : '#585858',
													fontWeight: 700, userSelect: 'none', flexShrink: 0
												}}>
													{prefix}
												</span>
												{/* Content */}
												<span style={{
													color: 'var(--vscode-editor-foreground, #d4d4d4)',
													whiteSpace: 'pre', overflow: 'hidden', textOverflow: 'ellipsis',
													flex: 1, paddingRight: '60px'
												}}>
													{diffLine.content}
												</span>
												{/* Per-line accept/reject on hover */}
												{isChange && (
													<div className="dv-line-actions" style={{
														position: 'absolute', right: '8px', top: '1px',
														display: 'flex', gap: '2px', opacity: 0,
														transition: 'opacity 0.1s'
													}}>
														<button
															onClick={() => handleLineDecision(lineKey, 'accepted')}
															style={{
																background: isLineAccepted ? 'rgba(63,185,80,0.3)' : '#2d2d2d',
																border: 'none', borderRadius: '2px', padding: '1px 3px',
																cursor: 'pointer', color: isLineAccepted ? '#3fb950' : '#888',
																fontSize: '9px', display: 'flex', alignItems: 'center'
															}}
															title="Accept this line"
														><Check size={9} /></button>
														<button
															onClick={() => handleLineDecision(lineKey, 'rejected')}
															style={{
																background: isLineRejected ? 'rgba(248,81,73,0.3)' : '#2d2d2d',
																border: 'none', borderRadius: '2px', padding: '1px 3px',
																cursor: 'pointer', color: isLineRejected ? '#f85149' : '#888',
																fontSize: '9px', display: 'flex', alignItems: 'center'
															}}
															title="Reject this line"
														><X size={9} /></button>
													</div>
												)}
											</div>
										);
									})}
								</div>
							);
						})}
					</div>

					{/* Action Buttons */}
					<div style={{
						display: 'flex',
						gap: '8px',
						justifyContent: 'space-between',
						alignItems: 'center',
						padding: '8px 12px',
						borderTop: '1px solid var(--vscode-panel-border, #2b2b2b)',
						background: 'var(--vscode-titleBar-activeBackground, #1e1e1e)'
					}}>
						{/* Left: bulk actions */}
						<div style={{ display: 'flex', gap: '4px' }}>
							{totalHunks > 1 && (
								<>
									<button onClick={handleAcceptAll} style={{
										background: 'transparent', border: '1px solid #3c3c3c',
										borderRadius: '3px', padding: '3px 8px', cursor: 'pointer',
										color: '#3fb950', fontSize: '10px', display: 'flex', alignItems: 'center', gap: '3px',
										transition: 'all 0.15s'
									}}><CheckCheck size={10} /> Accept All</button>
									<button onClick={handleRejectAll} style={{
										background: 'transparent', border: '1px solid #3c3c3c',
										borderRadius: '3px', padding: '3px 8px', cursor: 'pointer',
										color: '#f85149', fontSize: '10px', display: 'flex', alignItems: 'center', gap: '3px',
										transition: 'all 0.15s'
									}}><XCircle size={10} /> Reject All</button>
								</>
							)}
						</div>

						{/* Right: main actions */}
						<div style={{ display: 'flex', gap: '6px' }}>
							<button
								onClick={onReject}
								style={{
									background: 'transparent',
									color: 'var(--vscode-foreground, #cccccc)',
									border: '1px solid var(--vscode-input-border, #3c3c3c)',
									padding: '4px 12px', borderRadius: '3px', cursor: 'pointer',
									fontSize: '12px', transition: 'all 0.15s',
									display: 'flex', alignItems: 'center', gap: '4px'
							}}
								onMouseEnter={e => { (e.target as HTMLElement).style.background = 'var(--vscode-toolbar-hoverBackground, #2a2d2e)'; }}
								onMouseLeave={e => { (e.target as HTMLElement).style.background = 'transparent'; }}
							><X size={12}/> Discard</button>
							<button
								onClick={allDecided ? handleApplyDecisions : onApprove}
								style={{
									background: 'var(--vscode-button-background, #0e639c)',
									color: 'var(--vscode-button-foreground, #ffffff)',
									border: 'none', padding: '4px 12px', borderRadius: '3px',
									cursor: 'pointer', fontSize: '12px', fontWeight: 600,
									transition: 'all 0.15s',
									display: 'flex', alignItems: 'center', gap: '4px'
								}}
								onMouseEnter={e => { (e.target as HTMLElement).style.background = 'var(--vscode-button-hoverBackground, #1177bb)'; }}
								onMouseLeave={e => { (e.target as HTMLElement).style.background = 'var(--vscode-button-background, #0e639c)'; }}
							><Check size={12}/> {allDecided ? 'Apply Selected' : 'Apply All'}</button>
						</div>
					</div>
				</>
			)}
		</div>
	);
};
