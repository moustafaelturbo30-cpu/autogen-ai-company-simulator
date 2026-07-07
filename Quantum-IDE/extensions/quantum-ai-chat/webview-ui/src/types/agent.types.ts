// src/types/agent.types.ts
// Agent and Config related types

export interface Agent {
    key: string;
    name: string;
    role: string;
    model: string;
    status: 'idle' | 'working' | 'done' | 'error';
    specialties?: string[];
}

export interface ConfigResponse {
    ok: boolean;
    mode?: string;
    provider?: string;
    version?: string;
    models?: Record<string, string>;
    features?: string[];
    agents?: Agent[];
}

export interface UsageResponse {
    ok: boolean;
    sessions?: number;
    uptime?: number;
    memoryUsage?: {
        rss: number;
        heapUsed: number;
        heapTotal: number;
    };
    knowledgeGraph?: {
        nodes: number;
        successes: number;
        failures: number;
    };
}
