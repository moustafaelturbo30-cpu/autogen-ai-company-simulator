// src/types/message.types.ts
// Message and Chat related types

export interface Message {
    id: string;
    role: "user" | "assistant";
    content: string;
    ts: number;
    reactions?: Reaction[];
    edited?: boolean;
    editedAt?: number;
    isStreaming?: boolean;
    thinking?: string;
}

export interface Reaction {
    emoji: string;
    count: number;
    users?: string[];
}

export interface ChatState {
    messages: Message[];
    isTyping?: boolean;
}
