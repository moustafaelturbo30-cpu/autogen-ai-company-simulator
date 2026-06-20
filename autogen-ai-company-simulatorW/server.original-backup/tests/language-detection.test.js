// server/tests/language-detection.test.js
import { describe, test, expect } from 'vitest';
import { buildModularSystemPrompt } from '../prompts/builder.js';

describe('buildModularSystemPrompt Language Auto-Detection', () => {
    const mockAgent = {
        systemPrompt: 'You are a professional assistant.'
    };
    const agentKey = 'genius';

    test('detects pure Arabic message', async () => {
        const prompt = await buildModularSystemPrompt(mockAgent, agentKey, {
            userMessage: 'السلام عليكم ورحمة الله وبركاته، كيف يمكنني مساعدتك اليوم؟'
        });
        expect(prompt).toContain('STRICT ARABIC CONTEXT PRESERVATION');
        expect(prompt).not.toContain('STRICT ENGLISH CONTEXT PRESERVATION');
    });

    test('detects pure English message', async () => {
        const prompt = await buildModularSystemPrompt(mockAgent, agentKey, {
            userMessage: 'Can you please write a quicksort algorithm in python?'
        });
        expect(prompt).toContain('STRICT ENGLISH CONTEXT PRESERVATION');
        expect(prompt).not.toContain('STRICT ARABIC CONTEXT PRESERVATION');
    });

    test('detects Arabic message containing English code blocks/inline code', async () => {
        const prompt = await buildModularSystemPrompt(mockAgent, agentKey, {
            userMessage: 'صلح الكود ده يسطا `console.log("hello world");` عشان مش شغال خالص.'
        });
        expect(prompt).toContain('STRICT ARABIC CONTEXT PRESERVATION');
        expect(prompt).not.toContain('STRICT ENGLISH CONTEXT PRESERVATION');
    });

    test('detects Arabic message containing file paths', async () => {
        const prompt = await buildModularSystemPrompt(mockAgent, agentKey, {
            userMessage: 'ممكن تبص على ملف الإعدادات في server/prompts/builder.js وتعدل فيه؟'
        });
        expect(prompt).toContain('STRICT ARABIC CONTEXT PRESERVATION');
        expect(prompt).not.toContain('STRICT ENGLISH CONTEXT PRESERVATION');
    });

    test('detects Arabic message with tech terms like npm run dev', async () => {
        const prompt = await buildModularSystemPrompt(mockAgent, agentKey, {
            userMessage: 'شغلت npm run dev وجاب error في الـ server'
        });
        expect(prompt).toContain('STRICT ARABIC CONTEXT PRESERVATION');
        expect(prompt).not.toContain('STRICT ENGLISH CONTEXT PRESERVATION');
    });

    test('detects English message with Arabic fragments inside code blocks or queries', async () => {
        const prompt = await buildModularSystemPrompt(mockAgent, agentKey, {
            userMessage: 'How can I output the text "مرحبا بك يا صديقي" in Javascript?'
        });
        expect(prompt).toContain('STRICT ENGLISH CONTEXT PRESERVATION');
        expect(prompt).not.toContain('STRICT ARABIC CONTEXT PRESERVATION');
    });

    test('detects extremely short Arabic message', async () => {
        const prompt = await buildModularSystemPrompt(mockAgent, agentKey, {
            userMessage: 'كمل'
        });
        expect(prompt).toContain('STRICT ARABIC CONTEXT PRESERVATION');
        expect(prompt).not.toContain('STRICT ENGLISH CONTEXT PRESERVATION');
    });
});
