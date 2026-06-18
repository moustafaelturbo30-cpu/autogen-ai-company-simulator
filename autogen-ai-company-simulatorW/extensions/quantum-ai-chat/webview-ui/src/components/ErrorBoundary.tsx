import React from 'react';

interface ErrorBoundaryState {
	hasError: boolean;
	error: Error | null;
}

/**
 * React Error Boundary — catches render crashes and shows a recovery UI
 * instead of a white screen. Critical for VS Code webviews.
 */
export class ErrorBoundary extends React.Component<
	{ children: React.ReactNode },
	ErrorBoundaryState
> {
	constructor(props: { children: React.ReactNode }) {
		super(props);
		this.state = { hasError: false, error: null };
	}

	static getDerivedStateFromError(error: Error): ErrorBoundaryState {
		return { hasError: true, error };
	}

	componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
		console.error('[ErrorBoundary] React crash caught:', error, errorInfo);
	}

	render() {
		if (this.state.hasError) {
			return (
				<div style={{
					padding: '20px',
					background: '#1e1e1e',
					color: '#e0e0e0',
					height: '100%',
					display: 'flex',
					flexDirection: 'column',
					justifyContent: 'center',
					alignItems: 'center',
					gap: '12px',
					fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif'
				}}>
					<div style={{ fontSize: '32px' }}>⚠️</div>
					<h3 style={{ color: '#f59e0b', margin: 0 }}>Chat Error</h3>
					<p style={{ fontSize: '12px', color: '#94a3b8', textAlign: 'center', maxWidth: '250px' }}>
						{this.state.error?.message || 'An unexpected error occurred'}
					</p>
					<button
						onClick={() => this.setState({ hasError: false, error: null })}
						style={{
							background: '#0e639c',
							color: '#fff',
							border: 'none',
							padding: '8px 16px',
							borderRadius: '4px',
							cursor: 'pointer',
							fontSize: '12px',
							fontWeight: 600
						}}
					>
						🔄 Try Again
					</button>
				</div>
			);
		}

		return this.props.children;
	}
}
