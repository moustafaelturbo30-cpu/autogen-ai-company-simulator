// src/types/project.types.ts
// Project and Version related types

export interface Version {
    version: number;
    previewUrl: string;
    downloadUrl: string;
    createdAt: number;
    quality?: number;
    buildTime?: number;
    filesCount?: number;
}

export interface ProjectState {
    prompt?: string;
    versions: Version[];
    currentVersion?: number;
    status: 'idle' | 'building' | 'success' | 'error';
    error?: string;
}

export interface ProjectDNA {
    id: string;
    timestamp: number;
    technologies: string[];
    patterns: string[];
    complexity: number;
    metrics: {
        quality: number;
        totalFiles: number;
        totalLines: number;
    };
}
