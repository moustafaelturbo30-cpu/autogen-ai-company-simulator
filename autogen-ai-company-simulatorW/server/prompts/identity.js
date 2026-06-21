// server/prompts/identity.js
// ═══════════════════════════════════════════════════════════════════
// 🆔 IDENTITY — Agent Identity Injection
// ═══════════════════════════════════════════════════════════════════

/**
 * Returns the identity section for a given agent.
 * @param {object} agent - The agent object from the team definition
 * @returns {string}
 */
export function getIdentityPrompt(agent, agentKey) {
	if (!agent) return "You are an AI assistant.";

	let systemPrompt = agent.systemPrompt || '';

	// Remove sections with tool instructions and legacy command rules on-the-fly
	const sectionsToRemove = [
		/═══ 🔧 أدواتك ═══[\s\S]*?(?=\n═══|\`)/g,
		/═══ التيرمنال \(يحتاج موافقة المستخدم\) ═══[\s\S]*?(?=\n═══|\`)/g,
		/═══ التيرمنال ═══[\s\S]*?(?=\n═══|\`)/g,
		/═══ قواعد تعديل الملفات ═══[\s\S]*?(?=\n═══|\`)/g,
		/═══ منهجية الاختبار ═══[\s\S]*?(?=\n═══|\`)/g,
		/═══ قواعد تعديل الكود ═══[\s\S]*?(?=\n═══|\`)/g,
		/🔧 أدواتك \(Tools\)[\s\S]*?(?=\n\s*═══|\`)/g,
		/═══ قواعد عامة ═══[\s\S]*?(?=\n═══|\`)/g,
		/═══ تنسيق الردود ═══[\s\S]*?(?=\n═══|\`)/g,
		/🚫 ممنوعات ═══[\s\S]*?(?=\n═══|\`)/g,
		/═══ مستويات الأمان ═══[\s\S]*?(?=\n═══|\`)/g,
		/═══ إدارة السياق ═══[\s\S]*?(?=\n═══|\`)/g,
		/═══ منهجية العمل ═══[\s\S]*?(?=\n═══|\`)/g
	];

	for (const regex of sectionsToRemove) {
		systemPrompt = systemPrompt.replace(regex, '');
	}

	// Remove any remaining <cmd> or manual touch/cat command examples to prevent formatting leaks
	systemPrompt = systemPrompt.replace(/<cmd>[\s\S]*?<\/cmd>/gi, 'tool call');
	systemPrompt = systemPrompt.replace(/<\/?cmd>/gi, '');

	return `<identity>
${systemPrompt.trim()}
</identity>`;
}

// Backward-compatible alias
export const buildIdentity = getIdentityPrompt;

