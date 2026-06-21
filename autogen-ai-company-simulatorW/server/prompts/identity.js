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

	// Clean up legacy/conflicting instructions dynamically
	const lines = systemPrompt.split('\n');
	const cleanedLines = [];
	let skipSection = false;

	// Keywords in headings that indicate we should strip the section
	const stripKeywords = [
		'أدوات', 'تيرمنال', 'تعديل', 'أخطاء', 'أمان', 'سياق', 
		'حالات خاصة', 'قرار', 'ممنوعات', 'تنسيق', 'قواعد عامة', 
		'منهجية', 'معايير', 'silent', 'language rule'
	];

	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		const trimmed = line.trim();

		// Detect divider lines (heavy or light double borders, or dashes/equals)
		const isDivider = /^[═=\-_]{3,}$/.test(trimmed);

		// Detect heading surrounded by ═══
		const matchBorderHeading = trimmed.match(/^═══\s*(.*?)\s*═══$/);
		
		let headingText = '';
		if (matchBorderHeading) {
			headingText = matchBorderHeading[1];
		} else if (isDivider && i + 1 < lines.length && i + 2 < lines.length && /^[═=\-_]{3,}$/.test(lines[i+2].trim())) {
			// Heading surrounded by divider blocks:
			// ══════════════
			//   Heading
			// ══════════════
			headingText = lines[i+1].trim();
			// Skip the heading line and closing divider in the loop
			i += 2;
		} else if (trimmed && (trimmed.startsWith('■') || trimmed.startsWith('●') || trimmed.startsWith('★') || trimmed.startsWith('🚨') || trimmed.startsWith('⚠️')) && i > 0 && /^[═=\-_]{3,}$/.test(lines[i-1].trim())) {
			// Bullet headings or warnings immediately after a divider
			headingText = trimmed;
		}

		if (headingText) {
			const lowerHeading = headingText.toLowerCase();
			// Check if any strip keyword is present in the heading
			const shouldStrip = stripKeywords.some(kw => lowerHeading.includes(kw));
			if (shouldStrip) {
				skipSection = true;
			} else {
				skipSection = false;
				// Add the heading back cleanly
				cleanedLines.push('');
				cleanedLines.push(`### ${headingText}`);
				cleanedLines.push('');
			}
			continue;
		}

		// If it's a raw divider and we're not skipping, skip it (no need to pollute prompt with decorative lines)
		if (isDivider) {
			continue;
		}

		// Add line if we are not skipping
		if (!skipSection) {
			cleanedLines.push(line);
		}
	}

	let resultPrompt = cleanedLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();

	// Remove any residual <cmd> tag references or code block examples
	resultPrompt = resultPrompt.replace(/<cmd>[\s\S]*?<\/cmd>/gi, 'tool call');
	resultPrompt = resultPrompt.replace(/<\/?cmd>/gi, '');

	return `<identity>
${resultPrompt}
</identity>`;
}

// Backward-compatible alias
export const buildIdentity = getIdentityPrompt;

