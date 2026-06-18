// server/prompts/index.js
// ═══════════════════════════════════════════════════════════════════
// 📦 PROMPTS — نقطة التصدير الموحدة
// ═══════════════════════════════════════════════════════════════════

export { buildModularSystemPrompt } from './builder.js';
export { buildIdentity } from './identity.js';
export { buildCoreBehaviors, buildAgentRestrictions } from './behaviors.js';

export { buildContextPrompt } from './context.js';
export { buildSystemReminders } from './reminders/system-reminders.js';
export { buildAgentIntelligence, buildAgentIntelligenceForRole } from './core/agent-intelligence.js';

