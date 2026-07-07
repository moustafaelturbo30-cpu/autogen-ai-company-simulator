import React from 'react';
import { motion } from 'framer-motion';
import { Spinner } from './ui/Spinner';

export const LoadingScreen: React.FC = () => {
	return (
		<div style={{
			display: 'flex',
			flexDirection: 'column',
			justifyContent: 'center',
			alignItems: 'center',
			height: '100vh',
			background: '#0a0a0f',
			color: '#fff'
		}}>
			<Spinner size="lg" color="#6366f1" />
			<motion.p
				initial={{ opacity: 0 }}
				animate={{ opacity: 1 }}
				transition={{ delay: 0.5 }}
				style={{ marginTop: '20px', color: '#94a3b8' }}
			>
				Initializing Quantum System...
			</motion.p>
		</div>
	);
};
