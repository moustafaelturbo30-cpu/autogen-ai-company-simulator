// context/ThemeContext.tsx
// Standalone ThemeContext for the VS Code Extension webview-ui
// Simplified version — does NOT depend on settingsStore or zustand

import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import type { ThemeMode, ThemeColors } from '../types';
import { THEMES } from '../utils';

interface ThemeContextValue {
	theme: ThemeMode;
	effectiveTheme: 'dark' | 'light' | 'cyberpunk';
	colors: ThemeColors;
	setTheme: (theme: ThemeMode) => void;
	toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
	const [theme, setThemeState] = useState<ThemeMode>('dark');

	const [effectiveTheme, setEffectiveTheme] = useState<'dark' | 'light' | 'cyberpunk'>(() => {
		if (theme === 'auto') {
			if (typeof window !== 'undefined') {
				return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
			}
			return 'dark';
		}
		return theme as 'dark' | 'light' | 'cyberpunk';
	});

	// Watch system theme changes when in auto mode
	useEffect(() => {
		if (theme !== 'auto') {
			setEffectiveTheme(theme as 'dark' | 'light' | 'cyberpunk');
			return;
		}
		const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
		const handler = (e: MediaQueryListEvent) => {
			setEffectiveTheme(e.matches ? 'dark' : 'light');
		};
		setEffectiveTheme(mediaQuery.matches ? 'dark' : 'light');
		mediaQuery.addEventListener('change', handler);
		return () => mediaQuery.removeEventListener('change', handler);
	}, [theme]);

	// Apply CSS variables
	useEffect(() => {
		const colors = THEMES[effectiveTheme] || THEMES.dark;
		const root = document.documentElement;
		Object.entries(colors).forEach(([key, value]) => {
			if (key !== 'name') {
				root.style.setProperty(`--color-${key}`, value as string);
			}
		});
		root.classList.remove('dark', 'light', 'cyberpunk');
		root.classList.add(effectiveTheme);
	}, [effectiveTheme]);

	const toggleTheme = useCallback(() => {
		const next = theme === 'dark' ? 'light' : theme === 'light' ? 'auto' : 'dark';
		setThemeState(next);
	}, [theme]);

	const setTheme = useCallback((newTheme: ThemeMode) => {
		setThemeState(newTheme);
	}, []);

	const value: ThemeContextValue = {
		theme,
		effectiveTheme,
		colors: THEMES[effectiveTheme] || THEMES.dark,
		setTheme,
		toggleTheme
	};

	return (
		<ThemeContext.Provider value={value}>
			{children}
		</ThemeContext.Provider>
	);
};

export function useTheme(): ThemeContextValue {
	const context = useContext(ThemeContext);
	if (!context) {
		throw new Error('useTheme must be used within ThemeProvider');
	}
	return context;
}
