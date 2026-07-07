import { describe, expect, test } from 'vitest';
import { toolManager } from '../tools/index.js';

describe('ToolManager native tool reliability', () => {
	test('returns an intent-scoped native tool subset', () => {
		const allTools = toolManager.getOpenAITools();
		const modifyTools = toolManager.getOpenAITools({
			intent: 'modify',
			maxTools: 8,
			nativeOnly: true,
		});

		expect(allTools.length).toBeGreaterThan(8);
		expect(modifyTools.length).toBeLessThanOrEqual(8);

		const names = modifyTools.map((tool) => tool.function.name);
		expect(names).toContain('view_file');
		expect(names).toContain('replace_file_content');
		expect(names).not.toContain('browser');
	});

	test('normalizes common aliases before schema validation', () => {
		const grep = toolManager.validateToolInput('grep_search', {
			Query: 'handleSubmit',
			SearchPath: 'src',
		});
		expect(grep.ok).toBe(true);
		expect(grep.params).toMatchObject({ query: 'handleSubmit', path: 'src' });

		const command = toolManager.validateToolInput('run_command', {
			cmd: 'npm test',
		});
		expect(command.ok).toBe(true);
		expect(command.params.command).toBe('npm test');
	});

	test('applies safe defaults for relaxed required fields', () => {
		const listDir = toolManager.validateToolInput('list_dir', {});
		expect(listDir.ok).toBe(true);
		expect(listDir.params.path).toBe('.');

		const browser = toolManager.validateToolInput('browser', {
			url: 'http://localhost:3000',
		});
		expect(browser.ok).toBe(true);
		expect(browser.params.task).toContain('Open the page');
	});

	test('returns structured validation errors for missing required params', () => {
		const read = toolManager.validateToolInput('view_file', {});
		expect(read.ok).toBe(false);
		expect(read.error).toContain('Missing required parameter');
		expect(read.error).toContain('Expected JSON example');
	});
});

import { parseLooseJSON } from '../core/llm.js';

describe('parseLooseJSON reliability', () => {
	test('successfully parses JSON containing unescaped double quotes inside values', () => {
		const badJson = '{"name": "run_command", "arguments": {"command": "ls -la \\"/mnt/c/Users/moust/OneDrive/Desktop/تجارب/New folder (4)\\"", "intent": "ReadOnly", "risk": "low"}}';
		const parsed = parseLooseJSON(badJson);
		expect(parsed).toMatchObject({
			name: 'run_command',
			arguments: {
				command: 'ls -la "/mnt/c/Users/moust/OneDrive/Desktop/تجارب/New folder (4)"',
				intent: 'ReadOnly',
				risk: 'low'
			}
		});
	});
});

import { prepareAgentContext } from '../core/llm.js';

describe('chat history sanitization', () => {
	test('successfully strips execute_tool and minimax tags from messages', async () => {
		const rawMessages = [
			{ role: 'user', content: 'hello' },
			{ role: 'assistant', content: '<execute_tool>\n_native_function_calls.list_dir()\n</execute_tool>\n]<]minimax[>[<tool_call> {"name": "run_command"} ]' }
		];
		const { finalMessages } = await prepareAgentContext('genius', rawMessages);
		expect(finalMessages[2].content).not.toContain('<execute_tool>');
		expect(finalMessages[2].content).not.toContain(']<]minimax[');
		expect(finalMessages[2].content.trim()).toBe('');
	});
});
