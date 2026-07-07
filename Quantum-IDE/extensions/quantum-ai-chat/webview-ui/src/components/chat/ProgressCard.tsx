import React, { memo, useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronRight, ChevronDown, Search, FileText, Edit3, Globe, Bug, Zap, CheckCircle2, Loader2 } from 'lucide-react';
import { ExtBadge } from './SafeMessage';

// ═══════════════════════════════════════════════
// 📊 Progress Step Type
// ═══════════════════════════════════════════════
export interface ProgressStep {
	label: string;
	detail?: string;
	type?: 'searched' | 'analyzed' | 'edited' | 'created' | 'web_search' | 'diagnostics' | 'activity' | 'file_streaming';
	file?: string;
	query?: string;
	resultsCount?: number;
	linesAdded?: number;
	linesRemoved?: number;
}

// ═══════════════════════════════════════════════
// 🎴 Progress Card Type
// ═══════════════════════════════════════════════
export interface ProgressCardData {
	id: string;
	title: string;
	steps: ProgressStep[];
	isOpen: boolean;
	isDone: boolean;
}

// ═══════════════════════════════════════════════
// 🎨 Step Icon
// ═══════════════════════════════════════════════
const StepIcon = ({ type }: { type?: string }) => {
	const size = 12;
	const glowStyle = { flexShrink: 0 as const, filter: 'drop-shadow(0 0 2px rgba(255,255,255,0.12))' };
	switch (type) {
		case 'searched': return <Search size={size} color="#fff" style={glowStyle} />;
		case 'analyzed': return <FileText size={size} color="#fff" style={glowStyle} />;
		case 'edited': return <Edit3 size={size} color="#fff" style={glowStyle} />;
		case 'created': return <FileText size={size} color="#fff" style={glowStyle} />;
		case 'web_search': return <Globe size={size} color="#fff" style={glowStyle} />;
		case 'diagnostics': return <Bug size={size} color="#fff" style={glowStyle} />;
		default: return <Zap size={size} color="#9ca3af" style={{ flexShrink: 0 }} />;
	}
};



// ═══════════════════════════════════════════════
// 🎴 Single Progress Card Component
// ═══════════════════════════════════════════════
interface ProgressCardProps {
	card: ProgressCardData;
	onToggle: () => void;
	onOpenFile?: (path: string) => void;
}

const _ProgressCard: React.FC<ProgressCardProps> = ({ card, onToggle, onOpenFile }) => {
	// Build summary text from steps
	const searches = card.steps.filter(s => s.type === 'searched' || s.type === 'web_search');
	const analyzed = card.steps.filter(s => s.type === 'analyzed');
	const edits = card.steps.filter(s => s.type === 'edited' || s.type === 'created');

	const summaryParts: React.ReactNode[] = [];
	if (searches.length > 0) summaryParts.push(
		<span key="search" style={{display: 'inline-flex', alignItems: 'center', gap: '4px'}}><Search size={10} color="#9cdcfe" /> {searches.length} location{searches.length > 1 ? 's' : ''}</span>
	);
	if (analyzed.length > 0) summaryParts.push(
		<span key="analyze" style={{display: 'inline-flex', alignItems: 'center', gap: '4px'}}><FileText size={10} color="#60a5fa" /> {analyzed.length} file{analyzed.length > 1 ? 's' : ''}</span>
	);
	if (edits.length > 0) summaryParts.push(
		<span key="edit" style={{display: 'inline-flex', alignItems: 'center', gap: '4px'}}><Edit3 size={10} color="#facc15" /> {edits.length} edit{edits.length > 1 ? 's' : ''}</span>
	);
	const totalResults = searches.reduce((sum, s) => sum + (s.resultsCount || 0), 0);

	return (
		<div style={{
			margin: '2px 0',
			border: 'none',
			borderRadius: '4px',
			background: 'transparent',
			overflow: 'hidden'
		}}>
			{/* Header — clickable to toggle */}
			<div
				onClick={onToggle}
				style={{
					padding: '5px 8px',
					fontSize: '12px',
					color: '#888',
					cursor: 'pointer',
					userSelect: 'none',
					display: 'flex',
					alignItems: 'center',
					gap: '6px'
				}}
				onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.03)'}
				onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
			>
				{/* Chevron */}
				<motion.div
					animate={{ rotate: card.isOpen ? 90 : 0 }}
					transition={{ duration: 0.15 }}
					style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}
				>
					<ChevronRight size={12} color="#666" />
				</motion.div>

				{/* Status indicator */}
				{!card.isDone ? (
					<Loader2 size={11} color="#6366f1" style={{ animation: 'spin 1s linear infinite', flexShrink: 0 }} />
				) : (
					<CheckCircle2 size={11} color="#4ade80" style={{ flexShrink: 0 }} />
				)}

				{/* Summary text */}
				<span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: '6px' }}>
					{summaryParts.length > 0 ? (
						summaryParts.map((part, idx) => (
							<React.Fragment key={`sp-${part}-${idx}`}>
								{idx > 0 && <span style={{ opacity: 0.5 }}>·</span>}
								{part}
							</React.Fragment>
						))
					) : (
						`${card.steps.length} activities`
					)}
				</span>

				{/* Results count */}
				{totalResults > 0 && (
					<span style={{ color: '#555', marginLeft: 'auto', fontSize: '10px', flexShrink: 0 }}>
						{totalResults} results
					</span>
				)}
			</div>

			{/* Expanded content */}
			<AnimatePresence>
				{card.isOpen && (
					<motion.div
						initial={{ height: 0, opacity: 0 }}
						animate={{ height: 'auto', opacity: 1 }}
						exit={{ height: 0, opacity: 0 }}
						transition={{ duration: 0.15 }}
						style={{ overflow: 'hidden' }}
					>
						<div style={{ padding: '2px 0' }}>
							{card.steps.map((step, i) => {
								const fileName = (step.file || '').split('/').pop() || '';
								const isCreate = step.type === 'created';

								return (
									<div
										key={`${step.file ?? ''}-${step.type}-${i}`}
										style={{
											display: 'flex',
											alignItems: 'center',
											justifyContent: 'space-between',
											padding: '3px 12px',
											fontSize: '11px',
											color: '#aaa',
											gap: '6px'
										}}
									>
										<div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden', flex: 1 }}>
											<StepIcon type={step.type} />

											{/* Label — neon white */}
											<span style={{ color: '#fff', fontWeight: 600, flexShrink: 0, textShadow: '0 0 4px rgba(255,255,255,0.12)' }}>{step.label}</span>

											{/* File name (clickable) */}
											{fileName && (
												<span
													onClick={() => onOpenFile?.(step.file || fileName)}
													style={{
														cursor: 'pointer',
														display: 'inline-flex',
														alignItems: 'center',
														gap: '6px',
														overflow: 'hidden',
														textOverflow: 'ellipsis',
														whiteSpace: 'nowrap',
														fontStyle: 'italic',
														color: isCreate ? '#4ade80' : 'var(--vscode-textLink-foreground, #3794ff)'
													}}
													onMouseEnter={e => e.currentTarget.style.textDecoration = 'underline'}
													onMouseLeave={e => e.currentTarget.style.textDecoration = 'none'}
												>
													<ExtBadge lang={fileName} size={12} />
													<strong>{fileName}</strong>
												</span>
											)}

											{/* Query (for search steps) */}
											{step.query && !fileName && (
												<strong style={{ color: '#888', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
													{step.query.substring(0, 40)}
												</strong>
											)}
										</div>

										{/* Right side — results/stats */}
										<span style={{ fontSize: '10px', fontFamily: "'Consolas', monospace", flexShrink: 0, display: 'flex', gap: '4px' }}>
											{step.resultsCount !== undefined && step.resultsCount > 0 && (
												<span style={{ color: '#666' }}>{step.resultsCount}</span>
											)}
											{(step.linesAdded || 0) > 0 && (
												<span style={{ color: '#3fb950' }}>+{step.linesAdded}</span>
											)}
											{(step.linesRemoved || 0) > 0 && (
												<span style={{ color: '#f85149' }}>-{step.linesRemoved}</span>
											)}
										</span>
									</div>
								);
							})}
						</div>
					</motion.div>
				)}
			</AnimatePresence>
		</div>
	);
};

// ═══════════════════════════════════════════════
// 🎛️ Progress Cards Container — Expand/Collapse All
// ═══════════════════════════════════════════════
interface ProgressCardsGroupProps {
	cards: ProgressCardData[];
	onToggleCard: (cardId: string) => void;
	onExpandAll: () => void;
	onCollapseAll: () => void;
	onOpenFile?: (path: string) => void;
}

export const ProgressCardsGroup: React.FC<ProgressCardsGroupProps> = ({
	cards, onToggleCard, onExpandAll, onCollapseAll, onOpenFile
}) => {
	if (cards.length === 0) return null;

	const anyOpen = cards.some(c => c.isOpen);
	const allDone = cards.every(c => c.isDone);

	return (
		<div style={{ margin: '2px 0' }}>
			{/* Expand/Collapse All Button — only when all cards are done */}
			{allDone && cards.length > 0 && cards.reduce((sum, c) => sum + c.steps.length, 0) >= 2 && (
				<div style={{
					display: 'flex',
					justifyContent: 'flex-end',
					marginBottom: '4px',
					paddingRight: '4px'
				}}>
					<button
						onClick={anyOpen ? onCollapseAll : onExpandAll}
						style={{
							background: 'transparent',
							border: 'none',
							color: '#666',
							fontSize: '10px',
							cursor: 'pointer',
							display: 'flex',
							alignItems: 'center',
							gap: '4px',
							padding: '2px 6px',
							borderRadius: '4px',
							transition: 'color 0.15s'
						}}
						onMouseEnter={e => e.currentTarget.style.color = '#aaa'}
						onMouseLeave={e => e.currentTarget.style.color = '#666'}
					>
						{anyOpen ? (
							<><ChevronDown size={12} /> Collapse all</>
						) : (
							<><ChevronRight size={12} /> Expand all</>
						)}
					</button>
				</div>
			)}

			{/* Render cards */}
			{cards.map(card => (
				<ProgressCard
					key={card.id}
					card={card}
					onToggle={() => onToggleCard(card.id)}
					onOpenFile={onOpenFile}
				/>
			))}
		</div>
	);
};

export default ProgressCard;

// PERF-2: Memoized — prevents re-render when parent re-renders with unchanged props
export const ProgressCard = memo(_ProgressCard);
