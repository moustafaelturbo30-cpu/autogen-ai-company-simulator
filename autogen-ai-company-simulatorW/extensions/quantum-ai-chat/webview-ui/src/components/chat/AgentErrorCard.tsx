import React, { useState } from 'react';
import { XCircle, Copy, RotateCcw } from 'lucide-react';

interface AgentErrorCardProps {
    errorName?: string;
    errorMessage?: string;
    onDismiss?: () => void;
    onRetry?: () => void;
    onCopyDebugInfo?: () => void;
    isGlobalCrash?: boolean;
}

export const AgentErrorCard: React.FC<AgentErrorCardProps> = ({
    errorName = "Agent terminated due to error",
    errorMessage = "Unknown error occurred.",
    onDismiss,
    onRetry,
    onCopyDebugInfo,
    isGlobalCrash = false
}) => {
    const [copied, setCopied] = useState(false);

    const handleCopy = () => {
        if (onCopyDebugInfo) {
            onCopyDebugInfo();
        } else {
            const debugText = `Error details:\nName: ${errorName}\nMessage: ${errorMessage}\nTimestamp: ${new Date().toISOString()}`;
            navigator.clipboard.writeText(debugText);
        }
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    return (
        <div style={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            width: '100%',
            padding: isGlobalCrash ? '24px' : '16px 0',
            backgroundColor: isGlobalCrash ? '#1e1e1e' : 'transparent',
            height: isGlobalCrash ? '100vh' : 'auto'
        }}>
            <div style={{
                backgroundColor: '#1E1E1E',
                border: '1px solid #333333',
                borderRadius: '8px',
                padding: '16px',
                width: '100%',
                maxWidth: '700px',
                color: '#CCCCCC',
                fontFamily: 'system-ui, -apple-system, sans-serif',
                textAlign: 'left',
                boxShadow: '0 4px 12px rgba(0, 0, 0, 0.2)'
            }}>
                {/* Header */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                    <XCircle size={15} color="#A3A3A3" />
                    <h3 style={{ 
                        margin: 0, 
                        fontSize: '14px', 
                        fontWeight: '600', 
                        color: '#E88B57' /* The vibrant orange from screenshot */
                    }}>
                        {errorName || "Agent terminated due to error"}
                    </h3>
                </div>

                {/* Subtitle / Description */}
                <p style={{
                    margin: '0 0 12px 0',
                    fontSize: '13px',
                    color: '#A3A3A3',
                    lineHeight: '1.4'
                }}>
                    You can prompt the model to try again or start a new conversation if the error persists.
                </p>
                <p style={{
                    margin: '0 0 16px 0',
                    fontSize: '13px',
                    color: '#A3A3A3'
                }}>
                    See our <a href="#" style={{ color: '#A3A3A3', textDecoration: 'underline' }}>troubleshooting guide</a> for more help.
                </p>

                {/* Optional Hidden Message Display */}
                {errorMessage && errorMessage !== "Unknown error occurred." && (
                   <div style={{ display: 'none' }}>Raw Error: {errorMessage}</div> 
                )}

                {/* Buttons Row */}
                <div style={{
                    display: 'flex',
                    justifyContent: 'flex-end',
                    alignItems: 'center',
                    gap: '8px',
                    marginTop: '16px'
                }}>
                    <button
                        onClick={onDismiss}
                        style={{
                            marginRight: 'auto',
                            backgroundColor: '#2D2D2D',
                            border: 'none',
                            color: '#EFEFEF',
                            padding: '6px 12px',
                            borderRadius: '4px',
                            fontSize: '12px',
                            cursor: 'pointer'
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#383838'}
                        onMouseLeave={(e) => e.currentTarget.style.backgroundColor = '#2D2D2D'}
                    >
                        Dismiss
                    </button>

                    <button
                        onClick={handleCopy}
                        style={{
                            backgroundColor: '#2D2D2D',
                            border: 'none',
                            color: '#EFEFEF',
                            padding: '6px 12px',
                            borderRadius: '4px',
                            fontSize: '12px',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px'
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#383838'}
                        onMouseLeave={(e) => e.currentTarget.style.backgroundColor = '#2D2D2D'}
                    >
                        {copied ? 'Copied!' : 'Copy debug info'}
                    </button>

                    <button
                        onClick={onRetry}
                        style={{
                            backgroundColor: '#0078D4', // VS Code Blue standard / Screenshot Blue
                            border: 'none',
                            color: '#FFFFFF',
                            padding: '6px 16px',
                            borderRadius: '4px',
                            fontSize: '12px',
                            fontWeight: '500',
                            cursor: 'pointer'
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#1085DF'}
                        onMouseLeave={(e) => e.currentTarget.style.backgroundColor = '#0078D4'}
                    >
                        Retry
                    </button>
                </div>
            </div>
        </div>
    );
};
