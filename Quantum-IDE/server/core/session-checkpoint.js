// server/core/session-checkpoint.js
// ═══════════════════════════════════════════════════════════════════
// 🔖 SESSION CHECKPOINT — Persist agent state across model switches
// Solves: agent amnesia when switching models mid-task, and "Continue"
// / "اكمل" not resuming the correct goal.
//
// Storage: server/data/checkpoints/<sid>.json  (one file per session)
// The file is written after every successful tool call (non-blocking).
//
// Schema v2 (Phase 55): Added workflowPhase, hypothesis, confidence,
// completedSteps, pendingSteps so resume context is fully meaningful.
// ═══════════════════════════════════════════════════════════════════

import fs from 'fs';
import path from 'path';
import { log } from '../utils/logging.js';

const CHECKPOINT_DIR = path.join(process.cwd(), 'server', 'data', 'checkpoints');

function _ensureDir() {
	try { fs.mkdirSync(CHECKPOINT_DIR, { recursive: true }); } catch { /* exists */ }
}

function _filePath(sid) {
	const safe = String(sid || 'unknown').replace(/[^a-zA-Z0-9_\-.]/g, '_');
	return path.join(CHECKPOINT_DIR, safe + '.json');
}

/**
 * Save a checkpoint for the given session.
 * Called after every successful tool call — runs non-blocking (fire and forget).
 * Merges with the existing checkpoint so partial saves never erase already-set fields.
 *
 * @param {string} sid
 * @param {{
 *   goal?: string,
 *   workflowPhase?: 'discovery'|'planning'|'implementation'|'verification'|null,
 *   hypothesis?: string,
 *   confidence?: 'high'|'medium'|'low'|null,
 *   completedSteps?: string[],
 *   pendingSteps?: string[],
 *   lastTool?: string,
 *   lastFile?: string,
 *   modelId?: string,
 *   agentKey?: string
 * }} data
 */
export function saveCheckpoint(sid, data) {
	if (!sid) return;
	_ensureDir();

	// Merge with existing checkpoint so partial saves preserve prior fields
	let existing = {};
	try {
		const raw = fs.readFileSync(_filePath(sid), 'utf8');
		existing = JSON.parse(raw);
	} catch { /* no prior checkpoint — start fresh */ }

	const checkpoint = {
		sid,
		savedAt: Date.now(),
		// Core identity — prefer incoming data, fall back to existing
		goal:           data.goal           !== undefined ? (data.goal           || null) : (existing.goal           || null),
		workflowPhase:  data.workflowPhase  !== undefined ? (data.workflowPhase  || null) : (existing.workflowPhase  || null),
		hypothesis:     data.hypothesis     !== undefined ? (data.hypothesis     || null) : (existing.hypothesis     || null),
		confidence:     data.confidence     !== undefined ? (data.confidence     || null) : (existing.confidence     || null),
		// Step tracking — prefer incoming arrays, fall back to existing
		completedSteps: Array.isArray(data.completedSteps) ? data.completedSteps : (Array.isArray(existing.completedSteps) ? existing.completedSteps : []),
		pendingSteps:   Array.isArray(data.pendingSteps)   ? data.pendingSteps   : (Array.isArray(existing.pendingSteps)   ? existing.pendingSteps   : []),
		// Tool tracking
		lastTool:  data.lastTool  || existing.lastTool  || null,
		lastFile:  data.lastFile  || existing.lastFile  || null,
		modelId:   data.modelId   || existing.modelId   || null,
		agentKey:  data.agentKey  || existing.agentKey  || null,
	};

	// Write asynchronously — never block the agent loop
	fs.writeFile(_filePath(sid), JSON.stringify(checkpoint, null, 2), 'utf8', (err) => {
		if (err) log(`[Checkpoint] ⚠️ Failed to save for ${sid}: ${err.message}`);
	});
}

/**
 * Load the last checkpoint for a session.
 * Returns null if not found.
 *
 * @param {string} sid
 * @returns {{ goal, workflowPhase, hypothesis, confidence, completedSteps, pendingSteps, lastTool, lastFile, modelId, agentKey, savedAt } | null}
 */
export function loadCheckpoint(sid) {
	if (!sid) return null;
	try {
		const raw = fs.readFileSync(_filePath(sid), 'utf8');
		return JSON.parse(raw);
	} catch {
		return null;
	}
}

/**
 * Delete a checkpoint (call on new-chat to clean up).
 * @param {string} sid
 */
export function deleteCheckpoint(sid) {
	if (!sid) return;
	try { fs.unlinkSync(_filePath(sid)); } catch { /* ok if missing */ }
}

/**
 * Build a resume prompt fragment to inject when "Continue" / "اكمل" is detected.
 * Returns an empty string if no checkpoint is found.
 * Includes all v2 fields: workflowPhase, hypothesis, confidence, completedSteps, pendingSteps.
 *
 * @param {string} sid
 * @returns {string}
 */
export function buildResumePrompt(sid) {
	const cp = loadCheckpoint(sid);
	if (!cp) return '';

	const age = Math.round((Date.now() - (cp.savedAt || 0)) / 1000);
	const ageStr = age < 60 ? `${age}s ago` : `${Math.round(age / 60)}m ago`;

	let prompt = `\n\n⚡ [RESUME CONTEXT — saved ${ageStr}]\n`;

	if (cp.goal)          prompt += `📌 Goal: ${cp.goal}\n`;
	if (cp.workflowPhase) prompt += `🔄 Phase: ${cp.workflowPhase}\n`;
	if (cp.hypothesis)    prompt += `🧠 Hypothesis: ${cp.hypothesis}\n`;
	if (cp.confidence)    prompt += `📊 Confidence: ${cp.confidence}\n`;

	if (cp.completedSteps?.length) {
		prompt += `✅ Completed steps:\n${cp.completedSteps.map(s => `  - ${s}`).join('\n')}\n`;
	}
	if (cp.pendingSteps?.length) {
		prompt += `📋 Pending steps:\n${cp.pendingSteps.map(s => `  - ${s}`).join('\n')}\n`;
	}

	if (cp.lastTool) prompt += `🔧 Last tool used: ${cp.lastTool}\n`;
	if (cp.lastFile) prompt += `📄 Last file touched: ${cp.lastFile}\n`;

	prompt += `\nContinue exactly where you left off. Do NOT re-explain what you already did.\n`;
	return prompt;
}

/**
 * Detect if a message is a "continue" intent.
 * Matches: "continue", "اكمل", "تابع", "resume", "go on", "keep going", "#continue"
 *
 * @param {string} message
 * @returns {boolean}
 */
export function isContinueIntent(message) {
	if (!message) return false;
	const trimmed = message.trim();
	const lower = trimmed.toLowerCase();

	// 1. Disqualifiers
	// Question patterns (e.g. "Should I continue using React?")
	if ((trimmed.endsWith('?') || trimmed.endsWith('؟')) && trimmed.split(/\s+/).length > 3) {
		return false;
	}

	// 2. Score calculation
	let score = 0;

	// Indicator A: Length
	const wordCount = trimmed.split(/\s+/).length;
	if (wordCount <= 5) {
		score += 1;
	}
	if (trimmed.length <= 35) {
		score += 1;
	}

	// Indicator B: Technical/Specific Content Absence
	const hasTechnical =
		/\b(npm|run|git|install|project|code|import|const|function|class|return|api|route|stream|port|localhost)\b/i.test(lower) ||
		/\b\w+\.(js|ts|tsx|jsx|css|html|json|py|go|rs|vue|md)\b/i.test(lower) ||
		/https?:\/\/[^\s]+/i.test(lower) ||
		/[{}<>=;]/.test(lower);

	if (!hasTechnical) {
		score += 2; // high weight for no technical keywords/syntax
	}

	// Indicator C: Semantic continuity patterns (in any language/phrasing)
	// English: continue, resume, proceed, go ahead, keep, go on, next, ok, okay
	// Arabic: اكمل, كمل, تابع, استمر, واصل, اخلص, يلا, تمام, ماشي
	const semanticRegex = /\b(continue|resume|proceed|go\s+ahead|keep\s+going|go\s+on|next|ok|okay)\b|[\u0600-\u06FF]*\b(اكمل|كمل|تابع|استمر|واصل|اخلص|يلا|تمام|ماشي)\b/i;
	if (semanticRegex.test(lower)) {
		score += 2;
	}

	// Threshold: needs score >= 4 to trigger
	return score >= 4;
}
