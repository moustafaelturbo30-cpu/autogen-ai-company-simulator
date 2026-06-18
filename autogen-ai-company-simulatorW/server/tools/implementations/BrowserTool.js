// server/tools/implementations/BrowserTool.js
// ═══════════════════════════════════════════════════════════════════
// 🌐 BROWSER TOOL — Launch headless browser for visual testing
// Wraps browser-agent.js (Puppeteer + Visual Inspector + Dual-Sensing)
// ═══════════════════════════════════════════════════════════════════

import { BaseTool } from '../BaseTool.js';

export class BrowserTool extends BaseTool {
	constructor() {
		super({
			name: 'browser',
			description: 'Open a headless browser to test a running web application. Takes a screenshot, runs the Visual Inspector for UI/UX analysis, and returns a detailed report. Use after starting a dev server to verify the UI.',
			category: 'browser',
			capability: 'Visual and interaction verification for running web apps.',
			whenToUse: 'Use after starting a local app or when UI behavior/layout must be verified by seeing the rendered page.',
			whenNotToUse: 'Do not use for static documentation pages or code search.',
			parameters: {
				type: 'object',
				required: ['url', 'task'],
				properties: {
					url: {
						type: 'string',
						description: 'Full URL to navigate to (e.g., "http://localhost:3000").'
					},
					task: {
						type: 'string',
						description: 'What to test or verify on the page (e.g., "verify the login form renders correctly").'
					}
				}
			},
			examples: [
				'<tool_call name="browser"> { "url": "http://localhost:3000", "task": "check if the homepage loads and verify the navbar is visible" } </tool_call>'
			]
		});
	}

	async execute(params, context) {
		if (!params.url || typeof params.url !== 'string') {
			return { success: false, output: 'Missing or invalid "url" parameter.' };
		}
		if (!params.task || typeof params.task !== 'string') {
			return { success: false, output: 'Missing or invalid "task" parameter.' };
		}

		try {
			// Notify the UI that browser is opening
			if (context.streamChunk) {
				context.streamChunk(`\n🌐 **Opening browser and analyzing:** \`${params.url}\`...\n`, 'response_chunk');
			}
			if (context.sendSSE) {
				context.sendSSE({
					type: 'agent_activity',
					agentId: context.agentId,
					agentName: context.agentName,
					label: `🌐 Browser: ${params.url}`
				});
			}

			// Import and run the browser agent
			const { getOrCreateAgent } = await import('../../browser-agent/browser-agent.js');
			const agent = getOrCreateAgent(context.agentId || 'genius');
			const report = await agent.executeTask(params.task, params.url, (step) => {
				if (context.sendSSE) {
					context.sendSSE({
						type: 'agent_activity',
						agentId: context.agentId,
						agentName: context.agentName,
						label: `📍 Step ${step.step}: ${step.action?.type || '...'}`
					});
				}
			});

			// Send browser report event to UI
			if (context.sendSSE) {
				context.sendSSE({
					type: 'browser_report',
					report: {
						success: report.success,
						task: report.task,
						url: report.url,
						agent: report.agent,
						summary: report.summary,
						stepsCount: report.stepsCount,
						steps: report.steps,
						finalScreenshot: report.finalScreenshot,
						videoPath: report.videoPath,
						consoleErrors: report.consoleErrors
					}
				});
			}

			// Build text output
			const statusEmoji = report.success ? '✅' : '❌';
			let output = `${statusEmoji} **Browser Report:**\n`;
			output += `- URL: ${params.url}\n`;
			output += `- Task: ${params.task}\n`;
			output += `- Result: ${report.summary}\n`;
			output += `- Steps: ${report.stepsCount}\n`;

			if (report.consoleErrors?.length > 0) {
				output += `\n🔴 **Console Errors (${report.consoleErrors.length}):**\n`;
				report.consoleErrors.slice(0, 5).forEach(err => {
					output += `- \`${err.text?.substring(0, 150) || err}\`\n`;
				});
			}

			if (context.streamChunk) {
				context.streamChunk(`\n${output}\n`, 'response_chunk');
			}

			return { success: report.success, output };

		} catch (err) {
			const errorMsg = `Browser error: ${err.message}`;
			if (context.streamChunk) {
				context.streamChunk(`\n⚠️ ${errorMsg}\n`, 'response_chunk');
			}
			return { success: false, output: errorMsg };
		}
	}
}
