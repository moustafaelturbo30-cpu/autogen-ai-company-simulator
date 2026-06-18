// utils/constants.ts
// Theme color definitions (standalone for the extension)

import type { ThemeColors } from '../types';

export const THEMES: Record<string, ThemeColors> = {
	dark: {
		name: 'Dark',
		primary: '#6366f1',
		secondary: '#8b5cf6',
		accent: '#06b6d4',
		background: '#0a0a0f',
		surface: '#12121a',
		surfaceHover: '#1a1a24',
		text: '#f1f5f9',
		textSecondary: '#94a3b8',
		textMuted: '#64748b',
		border: '#1e293b',
		borderLight: '#334155',
		success: '#10b981',
		warning: '#f59e0b',
		error: '#ef4444',
		info: '#3b82f6'
	},
	light: {
		name: 'Light',
		primary: '#4f46e5',
		secondary: '#7c3aed',
		accent: '#0891b2',
		background: '#f8fafc',
		surface: '#ffffff',
		surfaceHover: '#f1f5f9',
		text: '#0f172a',
		textSecondary: '#475569',
		textMuted: '#94a3b8',
		border: '#e2e8f0',
		borderLight: '#cbd5e1',
		success: '#059669',
		warning: '#d97706',
		error: '#dc2626',
		info: '#2563eb'
	},
	cyberpunk: {
		name: 'Cyberpunk',
		primary: '#f472b6',
		secondary: '#22d3ee',
		accent: '#facc15',
		background: '#040b15',
		surface: '#0f172a',
		surfaceHover: '#1e293b',
		text: '#e2e8f0',
		textSecondary: '#94a3b8',
		textMuted: '#64748b',
		border: '#334155',
		borderLight: '#475569',
		success: '#34d399',
		warning: '#fbbf24',
		error: '#f87171',
		info: '#60a5fa'
	}
};
