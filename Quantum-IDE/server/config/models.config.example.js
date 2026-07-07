// server/config/models.config.example.js
// ═════════════════════════════════════════════════════════════════
// ⚠️ TEMPLATE — copy to models.config.js and fill in your values.
//
// AUDIT NOTE: the real models.config.js is imported all over the server
// (stream.routes.js, native-tool-loop.js, gemini-native-loop.js, llm.js,
// misc.routes.js) but was never committed — a fresh clone of this repo
// cannot start. This template documents every export the codebase uses.
// Keep secrets in environment variables, never hardcoded.
// ═════════════════════════════════════════════════════════════════

// ── Mutable runtime state (misc.routes.js reads cfg.state.OPENAI_MODEL_ID) ──
export const state = {
	OPENAI_MODEL_ID: process.env.OPENAI_MODEL_ID || 'gemini-2.5-flash',
	OPENAI_API_KEY: process.env.OPENAI_API_KEY || '',
};

// ── Active model id (imported as a value in several modules) ──
export const OPENAI_MODEL_ID = state.OPENAI_MODEL_ID;

// ── Model roles used across the codebase ──
// MODELS.CHAT / MODELS.FALLBACK / MODELS.VISION / MODELS.BRAIN are all read.
export const MODELS = {
	CHAT: process.env.MODEL_CHAT || 'gemini-2.5-flash',
	BRAIN: process.env.MODEL_BRAIN || 'gemini-2.5-pro',
	FALLBACK: process.env.MODEL_FALLBACK || 'gemini-2.5-flash',
	VISION: process.env.MODEL_VISION || 'gemini-2.5-flash',
};

// ── Fallback model list shown in the model switcher (misc.routes.js) ──
export const OPENAI_MODELS_FALLBACK = [
	'gemini-2.5-flash',
	'gemini-2.5-pro',
];

// ── Custom OpenAI-compatible providers (misc.routes.js model switcher) ──
// Shape: { providerKey: { baseUrl, apiKey, models: [{ id, name }], extraHeaders? } }
export const CUSTOM_PROVIDERS = {
	// openrouter: {
	// 	baseUrl: 'https://openrouter.ai/api/v1',
	// 	apiKey: process.env.OPENROUTER_API_KEY,
	// 	models: [{ id: 'some/model', name: 'Some Model' }],
	// },
};

/**
 * Resolve a model id to its provider connection details.
 * Consumed by native-tool-loop.js (_chatWithTools) and llm.js.
 * Must return: { provider, baseUrl, model, apiKey, extraHeaders? }
 */
export function resolveProvider(modelId) {
	for (const [providerKey, cfg] of Object.entries(CUSTOM_PROVIDERS)) {
		if ((cfg.models || []).some(m => m.id === modelId)) {
			return {
				provider: providerKey,
				baseUrl: cfg.baseUrl,
				model: modelId,
				apiKey: cfg.apiKey,
				extraHeaders: cfg.extraHeaders || {},
			};
		}
	}
	// Default provider fallback
	return {
		provider: 'default',
		baseUrl: process.env.OPENAI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta/openai',
		model: modelId,
		apiKey: state.OPENAI_API_KEY,
		extraHeaders: {},
	};
}

/** Live model switch (misc.routes.js /api/models/switch). */
export function setOpenAIModelID(model) {
	state.OPENAI_MODEL_ID = model;
}

// Some modules read the config via globalThis._modelsConfig — register it.
globalThis._modelsConfig = {
	state,
	MODELS,
	OPENAI_MODEL_ID: state.OPENAI_MODEL_ID,
	OPENAI_MODELS_FALLBACK,
	CUSTOM_PROVIDERS,
	setOpenAIModelID,
	resolveProvider,
};
