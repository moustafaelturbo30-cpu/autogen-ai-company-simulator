import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Globe, Camera, Terminal, AlertTriangle, CheckCircle, XCircle, ChevronDown, ChevronUp, Play, Eye, Clock, Brain, Palette, Lock, FlaskConical, PenTool, BarChart2, MousePointer2, Keyboard, ScrollText, Hand, Hourglass, Zap, Check, MapPin, Film, Clipboard, Lightbulb, AlertCircle } from 'lucide-react';

interface BrowserStep {
	step: number;
	action: {
		type: string;
		selector?: string;
		text?: string;
		reason?: string;
		summary?: string;
		findings?: string[];
		direction?: string;
	};
	consoleLogs?: number;
	networkErrors?: number;
}

interface BrowserReport {
	success: boolean;
	task: string;
	url: string;
	agent: string;
	summary: string;
	stepsCount: number;
	steps: BrowserStep[];
	finalScreenshot?: string | null;
	videoPath?: string | null;
	consoleErrors?: Array<{ type: string; text: string; timestamp: number }>;
	analysis?: string;
}

interface BrowserCardProps {
	data: BrowserReport;
}

// Agent name mapping
const AGENT_NAMES: Record<string, { name: string; icon: React.ReactNode; color: string }> = {
	genius: { name: 'Genius', icon: <Brain size={18} />, color: '#8b5cf6' },
	layla: { name: 'Layla', icon: <Palette size={18} />, color: '#ec4899' },
	khalid: { name: 'Khalid', icon: <Lock size={18} />, color: '#f59e0b' },
	yasser: { name: 'Yasser', icon: <FlaskConical size={18} />, color: '#10b981' },
	huda: { name: 'Huda', icon: <PenTool size={18} />, color: '#3b82f6' },
	ahmed: { name: 'Ahmed', icon: <BarChart2 size={18} />, color: '#6366f1' },
};

// Action type icons
const ACTION_ICONS: Record<string, React.ReactNode> = {
	click: <MousePointer2 size={12} />,
	type: <Keyboard size={12} />,
	scroll: <ScrollText size={12} />,
	hover: <Hand size={12} />,
	wait: <Hourglass size={12} />,
	evaluate: <Zap size={12} />,
	done: <Check size={12} />,
};

export const BrowserCard: React.FC<BrowserCardProps> = ({ data }) => {
	const [showSteps, setShowSteps] = useState(false);
	const [showScreenshot, setShowScreenshot] = useState(false);
	const [showErrors, setShowErrors] = useState(false);

	const agentInfo = AGENT_NAMES[data.agent] || AGENT_NAMES.genius;
	const hasErrors = (data.consoleErrors?.length || 0) > 0;

	return (
		<motion.div
			initial={{ opacity: 0, y: 10 }}
			animate={{ opacity: 1, y: 0 }}
			transition={{ duration: 0.3 }}
			style={{
				background: 'linear-gradient(135deg, rgba(20, 20, 35, 0.95), rgba(30, 30, 50, 0.9))',
				border: `1px solid ${data.success ? 'rgba(16, 185, 129, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`,
				borderRadius: '12px',
				padding: '16px',
				margin: '8px 0',
				fontFamily: "'Segoe UI', system-ui, sans-serif",
				color: '#e5e7eb',
				overflow: 'hidden',
			}}
		>
			{/* Header */}
			<div style={{
				display: 'flex',
				alignItems: 'center',
				gap: '10px',
				marginBottom: '12px',
				paddingBottom: '10px',
				borderBottom: '1px solid rgba(255,255,255,0.1)'
			}}>
				<div style={{
					width: '36px', height: '36px',
					borderRadius: '10px',
					background: `linear-gradient(135deg, ${agentInfo.color}33, ${agentInfo.color}11)`,
					display: 'flex', alignItems: 'center', justifyContent: 'center',
					fontSize: '18px',
					border: `1px solid ${agentInfo.color}44`
				}}>
					{agentInfo.icon}
				</div>

				<div style={{ flex: 1 }}>
					<div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
						<Globe size={14} color={agentInfo.color} />
						<span style={{ fontWeight: 600, fontSize: '13px', color: '#fff' }}>
							Browser Agent — {agentInfo.name}
						</span>
					</div>
					<div style={{ fontSize: '11px', color: '#9ca3af', marginTop: '2px' }}>
						{data.url}
					</div>
				</div>

				{/* Status Badge */}
				<div style={{
					padding: '3px 10px',
					borderRadius: '12px',
					fontSize: '11px',
					fontWeight: 600,
					background: data.success ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
					color: data.success ? '#10b981' : '#ef4444',
					border: `1px solid ${data.success ? 'rgba(16, 185, 129, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`,
					display: 'flex', alignItems: 'center', gap: '4px'
				}}>
					{data.success ? <CheckCircle size={12} /> : <XCircle size={12} />}
					{data.success ? 'Success' : 'Failed'}
				</div>
			</div>

			{/* Task & Summary */}
			<div style={{ marginBottom: '12px' }}>
				<div style={{ fontSize: '12px', color: '#9ca3af', marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '4px' }}>
					<Clipboard size={12} /> Task:
				</div>
				<div style={{ fontSize: '13px', color: '#d1d5db', lineHeight: 1.5 }}>
					{data.task}
				</div>
			</div>

			{data.summary && (
				<div style={{
					background: 'rgba(139, 92, 246, 0.08)',
					border: '1px solid rgba(139, 92, 246, 0.2)',
					borderRadius: '8px',
					padding: '10px',
					marginBottom: '12px',
					fontSize: '12px',
					color: '#c4b5fd',
					lineHeight: 1.6
				}}>
					<Lightbulb size={12} style={{display: 'inline-block', verticalAlign: 'middle', marginRight: '4px'}}/> {data.summary}
				</div>
			)}

			{/* Analysis (from visual analysis) */}
			{data.analysis && (
				<div style={{
					background: 'rgba(16, 185, 129, 0.08)',
					border: '1px solid rgba(16, 185, 129, 0.2)',
					borderRadius: '8px',
					padding: '10px',
					marginBottom: '12px',
					fontSize: '12px',
					color: '#6ee7b7',
					lineHeight: 1.6,
					whiteSpace: 'pre-wrap',
					maxHeight: '300px',
					overflowY: 'auto'
				}}>
					{data.analysis}
				</div>
			)}

			{/* Stats Row */}
			<div style={{
				display: 'flex',
				gap: '12px',
				marginBottom: '12px',
				flexWrap: 'wrap'
			}}>
				<StatBadge icon={<MapPin size={12} />} label="Steps" value={data.stepsCount} />
				{hasErrors && <StatBadge icon={<AlertCircle size={12} />} label="Errors" value={data.consoleErrors!.length} isError />}
				{data.videoPath && <StatBadge icon={<Film size={12} />} label="Video" value="Available" />}
			</div>

			{/* Screenshot */}
			{data.finalScreenshot && (
				<div style={{ marginBottom: '12px' }}>
					<button
						onClick={() => setShowScreenshot(!showScreenshot)}
						style={{
							background: 'rgba(59, 130, 246, 0.1)',
							border: '1px solid rgba(59, 130, 246, 0.3)',
							borderRadius: '8px',
							padding: '8px 12px',
							color: '#60a5fa',
							fontSize: '12px',
							cursor: 'pointer',
							display: 'flex',
							alignItems: 'center',
							gap: '6px',
							width: '100%',
							justifyContent: 'center',
							transition: 'all 0.2s'
						}}
					>
						<Camera size={14} />
						{showScreenshot ? 'Hide Screenshot' : '📸 Show Screenshot'}
						{showScreenshot ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
					</button>

					<AnimatePresence>
						{showScreenshot && (
							<motion.div
								initial={{ height: 0, opacity: 0 }}
								animate={{ height: 'auto', opacity: 1 }}
								exit={{ height: 0, opacity: 0 }}
								transition={{ duration: 0.3 }}
								style={{ overflow: 'hidden' }}
							>
								<img
									src={`data:image/png;base64,${data.finalScreenshot}`}
									alt="Browser Screenshot"
									style={{
										width: '100%',
										borderRadius: '8px',
										marginTop: '8px',
										border: '1px solid rgba(255,255,255,0.1)',
										cursor: 'zoom-in'
									}}
									onClick={() => {
										// Open in new window for full view
										const win = window.open('', '_blank');
										if (win) {
											win.document.write(`<img src="data:image/png;base64,${data.finalScreenshot}" style="max-width:100%;background:#111;">`);
										}
									}}
								/>
							</motion.div>
						)}
					</AnimatePresence>
				</div>
			)}

			{/* Steps Timeline */}
			{data.steps && data.steps.length > 0 && (
				<div style={{ marginBottom: '8px' }}>
					<button
						onClick={() => setShowSteps(!showSteps)}
						style={{
							background: 'rgba(139, 92, 246, 0.1)',
							border: '1px solid rgba(139, 92, 246, 0.3)',
							borderRadius: '8px',
							padding: '8px 12px',
							color: '#a78bfa',
							fontSize: '12px',
							cursor: 'pointer',
							display: 'flex',
							alignItems: 'center',
							gap: '6px',
							width: '100%',
							justifyContent: 'center'
						}}
					>
						<Play size={14} />
						{showSteps ? 'Hide Steps' : `📝 Show ${data.stepsCount} Steps`}
						{showSteps ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
					</button>

					<AnimatePresence>
						{showSteps && (
							<motion.div
								initial={{ height: 0, opacity: 0 }}
								animate={{ height: 'auto', opacity: 1 }}
								exit={{ height: 0, opacity: 0 }}
								transition={{ duration: 0.3 }}
								style={{ overflow: 'hidden' }}
							>
								<div style={{
									marginTop: '8px',
									borderLeft: '2px solid rgba(139, 92, 246, 0.3)',
									paddingLeft: '12px'
								}}>
									{data.steps.map((step, i) => (
										<div key={i} style={{
											display: 'flex',
											alignItems: 'flex-start',
											gap: '8px',
											marginBottom: '8px',
											fontSize: '11px',
											color: '#d1d5db'
										}}>
											<div style={{
												width: '20px', height: '20px',
												borderRadius: '50%',
												background: step.action.type === 'done' ? 'rgba(16, 185, 129, 0.2)' : 'rgba(139, 92, 246, 0.2)',
												display: 'flex', alignItems: 'center', justifyContent: 'center',
												fontSize: '10px', flexShrink: 0
											}}>
												{ACTION_ICONS[step.action.type] || <AlertTriangle size={10} />}
											</div>
											<div style={{ flex: 1 }}>
												<span style={{ color: '#a78bfa', fontWeight: 600 }}>
													{step.action.type}
												</span>
												{step.action.selector && (
													<span style={{ color: '#9ca3af' }}> → {step.action.selector}</span>
												)}
												{step.action.text && (
													<span style={{ color: '#6ee7b7' }}> "{step.action.text.substring(0, 30)}"</span>
												)}
												{step.action.reason && (
													<div style={{ color: '#6b7280', marginTop: '2px', fontStyle: 'italic' }}>
														{step.action.reason}
													</div>
												)}
											</div>
										</div>
									))}
								</div>
							</motion.div>
						)}
					</AnimatePresence>
				</div>
			)}

			{/* Console Errors */}
			{hasErrors && (
				<div>
					<button
						onClick={() => setShowErrors(!showErrors)}
						style={{
							background: 'rgba(239, 68, 68, 0.1)',
							border: '1px solid rgba(239, 68, 68, 0.3)',
							borderRadius: '8px',
							padding: '8px 12px',
							color: '#f87171',
							fontSize: '12px',
							cursor: 'pointer',
							display: 'flex',
							alignItems: 'center',
							gap: '6px',
							width: '100%',
							justifyContent: 'center'
						}}
					>
						<AlertTriangle size={14} />
						{showErrors ? 'Hide Errors' : <span style={{display: 'flex', alignItems: 'center', gap: '4px'}}><AlertCircle size={14}/> {data.consoleErrors!.length} Console Errors</span>}
					</button>

					<AnimatePresence>
						{showErrors && (
							<motion.div
								initial={{ height: 0, opacity: 0 }}
								animate={{ height: 'auto', opacity: 1 }}
								exit={{ height: 0, opacity: 0 }}
								style={{ overflow: 'hidden' }}
							>
								<div style={{
									marginTop: '8px',
									background: 'rgba(239, 68, 68, 0.05)',
									borderRadius: '6px',
									padding: '8px',
									maxHeight: '200px',
									overflowY: 'auto'
								}}>
									{data.consoleErrors!.map((err, i) => (
										<div key={i} style={{
											fontSize: '10px',
											color: '#fca5a5',
											fontFamily: 'monospace',
											padding: '4px 0',
											borderBottom: i < data.consoleErrors!.length - 1 ? '1px solid rgba(239,68,68,0.1)' : 'none'
										}}>
											{err.text.substring(0, 200)}
										</div>
									))}
								</div>
							</motion.div>
						)}
					</AnimatePresence>
				</div>
			)}
		</motion.div>
	);
};

// Small stat badge component
const StatBadge: React.FC<{
	icon: React.ReactNode;
	label: string;
	value: string | number;
	isError?: boolean;
}> = ({ icon, label, value, isError }) => (
	<div style={{
		display: 'flex',
		alignItems: 'center',
		gap: '4px',
		padding: '4px 8px',
		borderRadius: '6px',
		background: isError ? 'rgba(239, 68, 68, 0.1)' : 'rgba(255,255,255,0.05)',
		fontSize: '11px',
		color: isError ? '#f87171' : '#9ca3af',
		border: `1px solid ${isError ? 'rgba(239,68,68,0.2)' : 'rgba(255,255,255,0.1)'}`,
	}}>
		<span>{icon}</span>
		<span>{label}: <strong style={{ color: isError ? '#f87171' : '#d1d5db' }}>{value}</strong></span>
	</div>
);

export default BrowserCard;
