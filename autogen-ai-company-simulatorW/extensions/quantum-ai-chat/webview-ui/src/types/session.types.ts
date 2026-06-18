// src/types/session.types.ts
// Session related types

import { ChatState } from './message.types';
import { ProjectState, ProjectDNA } from './project.types';

export interface Session {
    id: string;
    title: string;
    chat: ChatState;
    project: ProjectState;
    logs: string[];
    createdAt: number;
    updatedAt: number;
    dna?: ProjectDNA;
}

export interface SessionSummary {
    id: string;
    title: string;
    createdAt: number;
    updatedAt: number;
    messagesCount: number;
    versionsCount: number;
    lastQuality?: number;
    type?: 'chat' | 'project';
}
