import React, { useState } from 'react';
import { Play, X, Check, Terminal, AlertTriangle } from 'lucide-react';
import { ChatService } from './data/chatService';

interface TerminalCardProps {
    cmdId: string;
    command: string;
    cwd?: string;
    agentColor?: string;
}

export const TerminalCard: React.FC<TerminalCardProps> = ({ cmdId, command, cwd, agentColor }) => {
    const [status, setStatus] = useState<'pending' | 'approved' | 'rejected' | 'running' | 'completed' | 'failed'>('pending');
    const [output, setOutput] = useState<string>('');

    const handleDecision = async (approved: boolean) => {
        setStatus(approved ? 'running' : 'rejected');
        try {
            const res = await ChatService.approveTerminal(cmdId, approved);
            if (approved) {
                if (res.success) {
                    setStatus('completed');
                    if (res.output) setOutput(res.output);
                } else {
                    setStatus('failed');
                    if (res.error) setOutput(res.error);
                }
            }
        } catch (err: any) {
            console.error('[TerminalCard] Error:', err);
            // Only mark as failed if the user approved execution;
            // a network error during a rejection must not show "failed".
            if (approved) {
                setStatus('failed');
                setOutput(err.message || 'Failed to execute command.');
            }
        }
    };

    return (
        <div style={{
            background: '#0d0d11',
            border: '1px solid #2d2d3d',
            borderRadius: '10px',
            margin: '12px 0',
            overflow: 'hidden',
            fontFamily: 'system-ui, -apple-system, sans-serif',
            boxShadow: '0 8px 30px rgba(0,0,0,0.5)',
            transition: 'all 0.3s ease',
            borderLeft: '3px solid ' + (agentColor || '#6366f1')
        }}>
            {/* Header */}
            <div style={{
                padding: '10px 14px',
                background: '#13131a',
                borderBottom: '1px solid #20202d',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px'
            }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Terminal size={14} style={{ color: agentColor || '#6366f1' }} />
                    <span style={{ fontSize: '12px', fontWeight: 600, color: '#a5a5cc', fontFamily: 'monospace' }}>
                        bash terminal
                    </span>
                </div>
                {cwd && (
                    <span 
                        style={{ fontSize: '10px', color: '#68688a', maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', direction: 'rtl' }}
                        title={cwd}
                    >
                        {cwd.split('/').pop() || cwd}
                    </span>
                )}
            </div>

            {/* Content & Command Box */}
            <div style={{ padding: '14px' }}>
                <div style={{
                    background: '#040406',
                    padding: '10px 12px',
                    borderRadius: '6px',
                    border: '1px solid #1a1a24',
                    fontFamily: '"Fira Code", "Consolas", monospace',
                    fontSize: '12.5px',
                    color: '#e4e4ed',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-all',
                    lineHeight: '1.5',
                    marginBottom: status === 'pending' ? '12px' : '0'
                }}>
                    <span style={{ color: agentColor || '#6366f1', marginRight: '6px', fontWeight: 'bold' }}>$</span>
                    {command}
                </div>

                {/* Actions (Pending State) */}
                {status === 'pending' && (
                    <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                        <button
                            onClick={() => handleDecision(false)}
                            style={{
                                background: '#1c1c24',
                                border: '1px solid #2d2d3d',
                                color: '#e4e4ed',
                                borderRadius: '6px',
                                padding: '6px 12px',
                                fontSize: '12px',
                                fontWeight: 500,
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px',
                                transition: 'all 0.2s'
                            }}
                            onMouseEnter={e => { e.currentTarget.style.background = '#282835'; }}
                            onMouseLeave={e => { e.currentTarget.style.background = '#1c1c24'; }}
                        >
                            <X size={12} />
                            Reject
                        </button>
                        <button
                            onClick={() => handleDecision(true)}
                            style={{
                                background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                                border: 'none',
                                color: '#fff',
                                borderRadius: '6px',
                                padding: '6px 14px',
                                fontSize: '12px',
                                fontWeight: 600,
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px',
                                boxShadow: '0 2px 10px rgba(16, 185, 129, 0.2)',
                                transition: 'all 0.2s'
                            }}
                            onMouseEnter={e => { e.currentTarget.style.filter = 'brightness(1.15)'; }}
                            onMouseLeave={e => { e.currentTarget.style.filter = 'none'; }}
                        >
                            <Play size={11} fill="#fff" />
                            Run Command
                        </button>
                    </div>
                )}

                {/* Status indicator after action */}
                {status !== 'pending' && (
                    <div style={{ 
                        marginTop: '10px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        fontSize: '12px',
                        color: status === 'completed' ? '#4ade80' : status === 'rejected' ? '#fb7171' : status === 'running' ? '#38bdf8' : '#ef4444'
                    }}>
                        {status === 'running' && (
                            <>
                                {/* Local keyframes: 'spin' was previously undefined, so the loader never animated */}
                                <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
                                <span style={{
                                    display: 'inline-block',
                                    width: '10px',
                                    height: '10px',
                                    border: '2px solid rgba(56, 189, 248, 0.3)',
                                    borderTopColor: '#38bdf8',
                                    borderRadius: '50%',
                                    animation: 'spin 0.8s linear infinite'
                                }} />
                                <span>Running command...</span>
                            </>
                        )}
                        {status === 'completed' && (
                            <>
                                <Check size={12} />
                                <span>Command completed successfully</span>
                            </>
                        )}
                        {status === 'rejected' && (
                            <>
                                <X size={12} />
                                <span>Command rejected by user</span>
                            </>
                        )}
                        {status === 'failed' && (
                            <>
                                <AlertTriangle size={12} />
                                <span>Command failed or returned an error</span>
                            </>
                        )}
                    </div>
                )}

                {/* Output log if available */}
                {output && (
                    <div style={{
                        marginTop: '12px',
                        background: '#040406',
                        border: '1px solid #1a1a24',
                        borderRadius: '6px',
                        padding: '10px',
                        fontFamily: '"Fira Code", monospace',
                        fontSize: '11px',
                        color: status === 'failed' ? '#fb7171' : '#a5a5cc',
                        maxHeight: '150px',
                        overflowY: 'auto',
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-all'
                    }}>
                        {output}
                    </div>
                )}
            </div>
        </div>
    );
};
