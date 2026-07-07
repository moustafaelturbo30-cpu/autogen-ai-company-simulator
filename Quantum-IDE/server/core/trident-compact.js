// server/core/trident-compact.js
// ═══════════════════════════════════════════════════════════════════
// 🔱 TRIDENT COMPACTION PIPELINE
// مستوحى من claw-code/rust/crates/runtime/src/trident.rs
// 3-stage context compaction: Supersede → Collapse → Cluster
// ═══════════════════════════════════════════════════════════════════

// Constants من claw-code (compact.rs + trident.rs)
const COMPACT_PREAMBLE = "This session is being continued from a previous conversation that ran out of context. The summary below covers the earlier portion of the conversation.";
const COMPACT_RESUME_INSTRUCTION = "Continue the conversation from where it left off without asking the user any further questions. Resume directly — do not acknowledge the summary, do not recap what was happening, and do not preface with continuation text.";

const COMPACTION_CONFIG = {
	preserveRecentMessages: 4,      // preserve tail messages verbatim
	maxEstimatedTokens: 10_000,     // chars/4 ≈ tokens
	collapseThreshold: 4,           // min chatty messages to collapse
	clusterMinSize: 3,              // min similar tool calls to cluster
	clusterSimilarityThreshold: 0.6, // jaccard similarity threshold
};

/**
 * تقدير عدد الـ tokens (chars / 4)
 */
function estimateTokens(messages) {
	return messages.reduce((sum, m) => {
		const text = typeof m === 'string' ? m : (m.content || m.text || JSON.stringify(m));
		return sum + Math.ceil(text.length / 4);
	}, 0);
}

/**
 * هل المحادثة تحتاج compaction؟
 */
export function shouldCompact(messages, config = COMPACTION_CONFIG) {
	if (!messages || messages.length <= config.preserveRecentMessages) return false;
	const compactable = messages.slice(0, -config.preserveRecentMessages);
	return estimateTokens(compactable) >= config.maxEstimatedTokens;
}

// ─────────────────────────────────────────────────────────────────
// STAGE 1: SUPERSEDE — Zero-cost factual pruning
// يحذف read_file اللي جه قبل edit_file على نفس الملف (obsolete)
// مأخوذ من: stage1_supersede() في claw-code/trident.rs
// ─────────────────────────────────────────────────────────────────

const FILE_READ_PATTERNS = /read_file|view_file|Read/;
const FILE_WRITE_PATTERNS = /edit_file|write_file|replace_file|multi_replace|Edit|Write/;

function extractFilePath(message) {
	const text = typeof message === 'string' ? message : JSON.stringify(message);
	// يستخرج path من tool calls
	const patterns = [
		/"path"\s*:\s*"([^"]+)"/,
		/file_path['"]\s*:\s*['"]([^'"]+)['"]/,
		/path:\s*([^\s,}\n]+)/,
	];
	for (const pattern of patterns) {
		const m = text.match(pattern);
		if (m) return m[1];
	}
	return null;
}

function stage1Supersede(messages) {
	const fileOps = new Map(); // path → [{index, isWrite}]
	messages.forEach((msg, index) => {
		const text = typeof msg === 'string' ? msg : JSON.stringify(msg);
		const path = extractFilePath(msg);
		if (!path) return;
		const isWrite = FILE_WRITE_PATTERNS.test(text);
		const isRead = FILE_READ_PATTERNS.test(text);
		if (isWrite || isRead) {
			if (!fileOps.has(path)) fileOps.set(path, []);
			fileOps.get(path).push({ index, isWrite });
		}
	});

	const obsolete = new Set();
	for (const [, ops] of fileOps) {
		if (ops.length < 2) continue;
		const lastWrite = [...ops].reverse().find(op => op.isWrite);
		if (!lastWrite) continue;
		for (const op of ops) {
			if (op.index < lastWrite.index) {
				obsolete.add(op.index); // read/write superseded by later write
			}
		}
	}

	const kept = messages.filter((_, i) => !obsolete.has(i));
	return { messages: kept, supersededCount: obsolete.size };
}

// ─────────────────────────────────────────────────────────────────
// STAGE 2: COLLAPSE — Summarize chatty exchanges
// يلخّص سلاسل من الرسائل القصيرة (< 200 chars) بدون tool calls
// مأخوذ من: stage2_collapse() في claw-code/trident.rs
// ─────────────────────────────────────────────────────────────────

function isChattyMessage(msg) {
	const text = typeof msg === 'string' ? msg : JSON.stringify(msg);
	const hasTool = /tool_calls|tool_call_id|tool_use|tool_result|function_call/.test(text);
	if (hasTool) return false;
	return text.length < 200;
}

function generateCollapseSummary(messages, count) {
	return `[Collapsed Conversation — ${messages.length} short exchanges]\nContinuing from previous ${count} messages.`;
}

function stage2Collapse(messages, threshold = COMPACTION_CONFIG.collapseThreshold) {
	if (messages.length < threshold) return { messages, collapsedChains: 0, messagesCollapsed: 0 };

	const result = [];
	let buffer = [];
	let totalChains = 0;
	let totalCollapsed = 0;

	function flushBuffer() {
		if (buffer.length >= threshold) {
			result.push({
				role: 'system',
				content: `[Collapsed Conversation]\n${generateCollapseSummary(buffer, buffer.length)}`,
			});
			totalChains++;
			totalCollapsed += buffer.length;
		} else {
			result.push(...buffer);
		}
		buffer = [];
	}

	for (const msg of messages) {
		if (isChattyMessage(msg)) {
			buffer.push(msg);
		} else {
			flushBuffer();
			result.push(msg);
		}
	}
	flushBuffer();

	return { messages: result, collapsedChains: totalChains, messagesCollapsed: totalCollapsed };
}

// ─────────────────────────────────────────────────────────────────
// STAGE 3: CLUSTER — Group similar tool calls
// يجمّع مجموعات من tool calls متشابهة (Jaccard > 0.6)
// مأخوذ من: stage3_cluster() في claw-code/trident.rs
// ─────────────────────────────────────────────────────────────────

function extractToolName(msg) {
	const text = typeof msg === 'string' ? msg : JSON.stringify(msg);
	const m = text.match(/"name"\s*:\s*"([^"]+)"/);
	return m ? m[1] : null;
}

function jaccardSimilarity(a, b) {
	const setA = new Set(a.split(/\s+/));
	const setB = new Set(b.split(/\s+/));
	const intersection = [...setA].filter(x => setB.has(x)).length;
	const union = new Set([...setA, ...setB]).size;
	return union > 0 ? intersection / union : 0;
}

function generateClusterSummary(messages) {
	const tools = messages.map(m => extractToolName(m)).filter(Boolean);
	const unique = [...new Set(tools)];
	return `[Clustered Tool Calls — ${messages.length} similar operations]\nTools: ${unique.join(', ')}`;
}

function stage3Cluster(messages, minSize = COMPACTION_CONFIG.clusterMinSize, threshold = COMPACTION_CONFIG.clusterSimilarityThreshold) {
	if (messages.length < minSize * 2) return { messages, clustersFound: 0, messagesClustered: 0 };

	const result = [];
	const clustered = new Set();
	let clustersFound = 0;
	let messagesClustered = 0;

	for (let i = 0; i < messages.length; i++) {
		if (clustered.has(i)) continue;
		const toolI = extractToolName(messages[i]);
		if (!toolI) { result.push(messages[i]); continue; }

		const group = [i];
		const textI = typeof messages[i] === 'string' ? messages[i] : JSON.stringify(messages[i]);

		for (let j = i + 1; j < messages.length && group.length < 10; j++) {
			if (clustered.has(j)) continue;
			const toolJ = extractToolName(messages[j]);
			if (toolJ !== toolI) continue;
			const textJ = typeof messages[j] === 'string' ? messages[j] : JSON.stringify(messages[j]);
			const sim = jaccardSimilarity(textI, textJ);
			if (sim >= threshold) group.push(j);
		}

		if (group.length >= minSize) {
			group.forEach(idx => clustered.add(idx));
			result.push({
				role: 'system',
				content: generateClusterSummary(group.map(idx => messages[idx])),
			});
			clustersFound++;
			messagesClustered += group.length;
		} else {
			result.push(messages[i]);
		}
	}

	return { messages: result, clustersFound, messagesClustered };
}

// ─────────────────────────────────────────────────────────────────
// MAIN: tridentCompact(messages, config?)
// الـ pipeline الكامل: Stage 1 → 2 → 3 → summary prefix
// مأخوذ من: trident_compact_session() في claw-code/trident.rs
// ─────────────────────────────────────────────────────────────────

/**
 * 🔱 tridentCompact(messages, config?)
 * يشغّل الـ 3-stage pipeline وبعدين يضيف الـ preamble
 *
 * @param {Array} messages - الرسائل الكاملة
 * @param {Object} config - override config (اختياري)
 * @returns {{ messages: Array, stats: Object, summary: string }}
 */
export function tridentCompact(messages, config = {}) {
	const cfg = { ...COMPACTION_CONFIG, ...config };
	if (!shouldCompact(messages, cfg)) {
		return { messages, stats: { didCompact: false }, summary: '' };
	}

	const originalCount = messages.length;
	// احفظ الـ tail قبل الـ pipeline
	const tail = messages.slice(-cfg.preserveRecentMessages);
	const head = messages.slice(0, -cfg.preserveRecentMessages);

	// Stage 1: Supersede
	const s1 = stage1Supersede(head);
	// Stage 2: Collapse
	const s2 = stage2Collapse(s1.messages, cfg.collapseThreshold);
	// Stage 3: Cluster
	const s3 = stage3Cluster(s2.messages, cfg.clusterMinSize, cfg.clusterSimilarityThreshold);

	const stats = {
		didCompact: true,
		originalCount,
		finalCount: s3.messages.length + tail.length,
		supersededCount: s1.supersededCount,
		collapsedChains: s2.collapsedChains,
		messagesCollapsed: s2.messagesCollapsed,
		clustersFound: s3.clustersFound,
		messagesClustered: s3.messagesClustered,
	};

	// بناء الـ summary message (prefix)
	const summaryParts = [COMPACT_PREAMBLE];
	if (s1.supersededCount > 0) summaryParts.push(`Stage 1 (Supersede): ${s1.supersededCount} obsolete reads removed.`);
	if (s2.collapsedChains > 0) summaryParts.push(`Stage 2 (Collapse): ${s2.messagesCollapsed} messages → ${s2.collapsedChains} summaries.`);
	if (s3.clustersFound > 0) summaryParts.push(`Stage 3 (Cluster): ${s3.messagesClustered} tool calls → ${s3.clustersFound} clusters.`);
	summaryParts.push(COMPACT_RESUME_INSTRUCTION);

	const summaryMessage = {
		role: 'system',
		content: summaryParts.join('\n'),
	};

	const compactedMessages = [summaryMessage, ...s3.messages, ...tail];

	return { messages: compactedMessages, stats, summary: summaryParts.join('\n') };
}

export { COMPACTION_CONFIG };
