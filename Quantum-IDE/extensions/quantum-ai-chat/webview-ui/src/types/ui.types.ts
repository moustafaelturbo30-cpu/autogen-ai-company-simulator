// src/types/ui.types.ts
// UI and Theme related types

export type ThemeMode = 'dark' | 'light' | 'auto' | 'cyberpunk';

export interface ThemeColors {
    primary: string;
    secondary: string;
    accent: string;
    background: string;
    surface: string;
    surfaceHover: string;
    text: string;
    textSecondary: string;
    textMuted: string;
    border: string;
    borderLight: string;
    success: string;
    warning: string;
    error: string;
    info: string;
    name?: string;
}

export interface NotificationItem {
    id: string;
    type: 'success' | 'error' | 'info' | 'warning';
    message: string;
    duration?: number;
    timestamp: number;
}

export interface Achievement {
    id: string;
    title: string;
    description: string;
    icon: string;
    unlocked: boolean;
    unlockedAt?: number;
    progress?: number;
    target?: number;
}

export interface UserProgress {
    xp: number;
    level: number;
    achievements: Achievement[];
    stats: {
        projectsBuilt: number;
        messagesExchanged: number;
        codeGenerated: number;
        errorsFixed: number;
        qualityAverage: number;
        totalBuildTime: number;
    };
}
