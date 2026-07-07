// core/llm.js
// ═══════════════════════════════════════════════════════════════════
// 🧠 LLM COMMUNICATION — Ollama or OpenAI-Compatible
// ═══════════════════════════════════════════════════════════════════

import { log } from '../utils/logging.js';
import {
	MODELS, USE_OPENAI_COMPATIBLE,
	OPENAI_BASE_URL, OPENAI_MODEL_ID,
	rotateAPIKey, rotateOpenRouterKey, rotateModel, resolveProvider, CUSTOM_PROVIDERS,
	state
} from '../config/models.config.js';
import { AGENT_DEFINITIONS } from '../agents/AgentRegistry.js';
import { smartSearch, isWebSearchConfigured, webFetch, webSearch } from './webSearch.js';
import { buildModularSystemPrompt } from '../prompts/index.js';
import { compressForLLM } from './context-compressor.js';
import timeAwareness from '../systems/time_awareness.js';
import { toolManager } from '../tools/ToolManager.js';

// ═══════════════════════════════════════════════════════════════════
// 📌 Constants
// ═══════════════════════════════════════════════════════════════════
const AGENTS = AGENT_DEFINITIONS;
const MAX_RETRY_ATTEMPTS = 5; // 🔧 Reduced from 25
const STREAM_TIMEOUT_MS = 15 * 60 * 1000; // 🔧 Increased to 15 minutes
const REQUEST_TIMEOUT_MS = 600_000; // 🔧 Increased to 10 minutes — Puter API proxy needs more time
const CACHE_TTL_MS = 5 * 60 * 1000;        // 5 دقائق
const CIRCUIT_BREAKER_THRESHOLD = 3;        // 3 فشل → افتح الدائرة
const CIRCUIT_BREAKER_RESET_MS = 60_000;   // دقيقة ثم أعد المحاولة

// ═══════════════════════════════════════════════════════════════════
// 🔴 Custom Error Types
// ═══════════════════════════════════════════════════════════════════
export class LLMError extends Error {
	constructor(message, code, retryable = false) {
		super(message);
		this.name = 'LLMError';
		this.code = code;
		this.retryable = retryable;
		this.timestamp = Date.now();
	}
}

export class RateLimitError extends LLMError {
	constructor(keyHint) {
		super(`Rate limit exceeded for key [...${keyHint}]`, 'RATE_LIMIT', true);
		this.name = 'RateLimitError';
	}
}

export class QuotaExhaustedError extends LLMError {
	constructor() {
		super('All API keys exhausted', 'QUOTA_EXHAUSTED', false);
		this.name = 'QuotaExhaustedError';
	}
}

export class ModelUnavailableError extends LLMError {
	constructor(model) {
		super(`Model unavailable: ${model}`, 'MODEL_UNAVAILABLE', true);
		this.name = 'ModelUnavailableError';
	}
}

// ═══════════════════════════════════════════════════════════════════
// 🔌 Circuit Breaker
// يمنع إرسال طلبات لمفاتيح/نماذج فاشلة مراراً
// ═══════════════════════════════════════════════════════════════════
class CircuitBreaker {
	constructor() {
		// Map<key, { failures, openedAt, state: 'closed'|'open'|'half-open' }>
		this._circuits = new Map();
	}

	_getCircuit(key) {
		if (!this._circuits.has(key)) {
			this._circuits.set(key, { failures: 0, openedAt: null, state: 'closed' });
		}
		return this._circuits.get(key);
	}

	isOpen(key) {
		const c = this._getCircuit(key);
		if (c.state === 'open') {
			// هل انتهت فترة الانتظار؟
			if (Date.now() - c.openedAt > CIRCUIT_BREAKER_RESET_MS) {
				c.state = 'half-open';
				log(`[CircuitBreaker] 🟡 Half-open: ${key}`);
				return false;
			}
			return true;
		}
		return false;
	}

	recordSuccess(key) {
		const c = this._getCircuit(key);
		c.failures = 0;
		c.state = 'closed';
	}

	recordFailure(key) {
		const c = this._getCircuit(key);
		c.failures++;
		if (c.failures >= CIRCUIT_BREAKER_THRESHOLD) {
			c.state = 'open';
			c.openedAt = Date.now();
			log(`[CircuitBreaker] 🔴 Circuit OPEN for: ${key} (${c.failures} failures)`);
		}
	}

	getStats() {
		const stats = {};
		for (const [key, val] of this._circuits) {
			stats[key] = { ...val };
		}
		return stats;
	}
}

export const circuitBreaker = new CircuitBreaker();

// ═══════════════════════════════════════════════════════════════════
// 💾 Response Cache — تخزين مؤقت للردود المتكررة
// ═══════════════════════════════════════════════════════════════════
class ResponseCache {
	constructor() {
		this._store = new Map(); // Map<hash, { value, expiresAt }>
		this._hits = 0;
		this._misses = 0;
	}

	_hash(messages, options) {
		const key = JSON.stringify({ messages, options });
		// بسيط وسريع — يمكن استبداله بـ murmurhash لاحقاً
		let hash = 0;
		for (let i = 0; i < key.length; i++) {
			hash = (Math.imul(31, hash) + key.charCodeAt(i)) | 0;
		}
		return hash.toString(36);
	}

	get(messages, options) {
		const key = this._hash(messages, options);
		const entry = this._store.get(key);
		if (!entry) { this._misses++; return null; }
		if (Date.now() > entry.expiresAt) {
			this._store.delete(key);
			this._misses++;
			return null;
		}
		this._hits++;
		log(`[Cache] ✅ HIT (ratio: ${(this._hits / (this._hits + this._misses) * 100).toFixed(1)}%)`);
		return entry.value;
	}

	set(messages, options, value, ttl = CACHE_TTL_MS) {
		// لا نخزّن الردود الطويلة جداً أو التي تحتوي أدوات
		if (value?.length > 10_000 || options?.tools) return;
		const key = this._hash(messages, options);
		this._store.set(key, { value, expiresAt: Date.now() + ttl });
	}

	invalidate() {
		this._store.clear();
		log('[Cache] 🗑️ Cache cleared');
	}

	get stats() {
		return {
			size: this._store.size,
			hits: this._hits,
			misses: this._misses,
			hitRate: this._hits + this._misses > 0
				? `${(this._hits / (this._hits + this._misses) * 100).toFixed(1)}%`
				: '0%'
		};
	}
}

export const responseCache = new ResponseCache();

// ═══════════════════════════════════════════════════════════════════
// 📊 Health Monitor — يتابع أداء النماذج
// ═══════════════════════════════════════════════════════════════════
class HealthMonitor {
	constructor() {
		this._metrics = new Map();
	}

	_get(model) {
		if (!this._metrics.has(model)) {
			this._metrics.set(model, {
				requests: 0, successes: 0, failures: 0,
				totalLatency: 0, avgLatency: 0, lastUsed: null
			});
		}
		return this._metrics.get(model);
	}

	record(model, { success, latencyMs }) {
		const m = this._get(model);
		m.requests++;
		m.lastUsed = Date.now();
		if (success) {
			m.successes++;
			m.totalLatency += latencyMs;
			m.avgLatency = Math.round(m.totalLatency / m.successes);
		} else {
			m.failures++;
		}
	}

	getAll() {
		const result = {};
		for (const [model, data] of this._metrics) {
			result[model] = {
				...data,
				successRate: data.requests > 0
					? `${(data.successes / data.requests * 100).toFixed(1)}%`
					: 'N/A'
			};
		}
		return result;
	}
}

export const healthMonitor = new HealthMonitor();

// ═══════════════════════════════════════════════════════════════════
// 🔍 Tool-Capable Model Detection
// NOTE: Only list models that support NATIVE OpenAI-style function
// calling (JSON schema). Do NOT add Gemini/OpenAI-compatible models
// here — our system uses XML <tool_call> tags parsed by TagParser,
// not native tool calling. Adding them causes MALFORMED_FUNCTION_CALL.
// ═══════════════════════════════════════════════════════════════════
const TOOL_CAPABLE_MODELS = new Set([
	'qwen3', 'qwen2.5', 'qwen2',
	'llama3', 'llama3.1', 'llama3.2', 'llama3.3',
	'mistral', 'mistral-nemo', 'mistral-small',
	'deepseek-v3', 'deepseek-r1',
	'hermes3', 'command-r', 'firefunction',
	'gemma', 'gemma2', 'gemma3', 'gemma4',
	// ⛔ Gemini models intentionally excluded — they go through the
	// OpenAI-compatible endpoint which uses XML <tool_call> tags.
	// Enabling native tools for them triggers MALFORMED_FUNCTION_CALL.
]);

export function isToolCapable(modelName) {
	if (!modelName) return false;
	const lower = modelName.toLowerCase();
	return [...TOOL_CAPABLE_MODELS].some(m => lower.includes(m));
}

/** True when the model ID routes through Google Gemini (native tools path). */
export function isGeminiModel(modelName) {
	if (!modelName) return false;
	const lower = modelName.toLowerCase();
	return lower.includes('gemini') || lower.startsWith('gemma');
}

/** Check whether a model ID is known to support vision (image input). */
export function supportsVision(modelName) {
	if (!modelName) return false;
	const lower = modelName.toLowerCase();
	// Gemini family: all models support vision natively
	if (lower.includes('gemini') || lower.startsWith('gemma')) return true;
	// Claude 3+ : all support vision
	if (lower.includes('claude')) return true;
	// GPT-4o / GPT-4.1 / GPT-5+ support vision
	if (lower.includes('gpt-4o') || lower.includes('gpt-4.1') || lower.startsWith('gpt-5')) return true;
	// Qwen2-VL / Qwen2.5-VL
	if (lower.includes('qwen') && (lower.includes('vl') || lower.includes('vision'))) return true;
	// Llama 3.2+ vision variants
	if (lower.includes('llama') && lower.includes('vision')) return true;
	// Nova (AWS) vision models
	if (lower.includes('nova') && lower.includes('vision')) return true;
	// Default: assume vision capable (safer to send than to silently drop)
	return true;
}

/** Map internal message objects to OpenAI chat/completions format (incl. tool rounds). */
export function mapMessagesForOpenAI(messages) {
	return (messages || []).map(m => {
		if (m.role === 'tool') {
			return {
				role: 'tool',
				tool_call_id: m.tool_call_id,
				content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? '')
			};
		}
		if (m.tool_calls?.length) {
			return {
				role: 'assistant',
				content: m.content ?? null,
				tool_calls: m.tool_calls
			};
		}
		let content = m.content ?? '';
		if (m.images && m.images.length > 0) {
			content = [
				{ type: 'text', text: m.content ?? '' },
				...m.images.map(img => {
					const base64Data = img.startsWith('data:') ? img : `data:image/jpeg;base64,${img}`;
					return {
						type: 'image_url',
						image_url: { url: base64Data }
					};
				})
			];
		}
		return { role: m.role, content };
	});
}


// ═══════════════════════════════════════════════════════════════════
// 🛡️ Retry Helper — Exponential backoff with jitter
// ═══════════════════════════════════════════════════════════════════
async function withRetry(fn, maxAttempts = MAX_RETRY_ATTEMPTS, label = '') {
	let lastError;
	for (let attempt = 1; attempt <= maxAttempts; attempt++) {
		try {
			return await fn(attempt);
		} catch (err) {
			lastError = err;
			// لا نعيد المحاولة للأخطاء غير القابلة للإعادة
			if (err instanceof LLMError && !err.retryable) throw err;

			const isLast = attempt === maxAttempts;
			if (isLast) break;

			let delay;
			if (err instanceof RateLimitError) {
				// We rotated to a fresh key, so retry quickly without exponential backoff penalty!
				delay = 200 + Math.random() * 100;
				log(`[Retry] 🔄 ${label} switched to fresh key (attempt ${attempt}/${maxAttempts}). Retrying in ${Math.round(delay)}ms…`);
			} else {
				// Exponential backoff + jitter for server errors / network errors
				const base = Math.min(1000 * Math.pow(2, attempt - 1), 16_000);
				const jitter = Math.random() * 500;
				delay = Math.round(base + jitter);
				log(`[Retry] ⏳ ${label} attempt ${attempt}/${maxAttempts} failed. Retrying in ${delay}ms…`);
			}
			await new Promise(r => setTimeout(r, delay));
		}
	}
	throw lastError;
}

// ═══════════════════════════════════════════════════════════════════
// 🔑 Key-Aware Fetch — فحص Circuit Breaker + تدوير المفاتيح
// ═══════════════════════════════════════════════════════════════════
async function keyAwareFetch(url, fetchOptions, attempt) {
	const authHeader = fetchOptions?.headers?.Authorization || '';
	const isGoogleKey = state.OPENAI_API_KEY && (authHeader.includes(state.OPENAI_API_KEY) || fetchOptions?.headers?.['x-goog-api-key'] === state.OPENAI_API_KEY);
	const isOpenRouterKey = url.includes('openrouter.ai');

	const keyHint = isGoogleKey ? (state.OPENAI_API_KEY?.slice(-6) ?? 'N/A') : (isOpenRouterKey ? 'OR-Key' : 'Custom');
	const cbKey = isGoogleKey ? `key:${keyHint}` : (isOpenRouterKey ? 'openrouter' : 'custom-provider');

	if (isGoogleKey && circuitBreaker.isOpen(cbKey)) {
		log(`[CircuitBreaker] ⛔ Skipping open circuit for key: ...${keyHint}`);
		const rotated = rotateAPIKey('circuit_breaker');
		if (!rotated) throw new QuotaExhaustedError();
		if (fetchOptions?.headers?.Authorization) {
			fetchOptions.headers.Authorization = `Bearer ${state.OPENAI_API_KEY}`;
		}
		if (fetchOptions?.headers?.['x-goog-api-key']) {
			fetchOptions.headers['x-goog-api-key'] = state.OPENAI_API_KEY;
		}
	}

	if (isOpenRouterKey && circuitBreaker.isOpen(cbKey)) {
		log(`[CircuitBreaker] ⛔ OpenRouter circuit open — rotating key`);
		const rotated = rotateOpenRouterKey('circuit_breaker');
		if (!rotated) throw new QuotaExhaustedError();
		if (fetchOptions?.headers?.Authorization) {
			fetchOptions.headers.Authorization = `Bearer ${CUSTOM_PROVIDERS.openrouter.apiKey}`;
		}
	}

	const controller = new AbortController();
	const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

	let response;
	try {
		response = await fetch(url, { ...fetchOptions, signal: controller.signal });
	} catch (netErr) {
		if (netErr.name === 'AbortError') {
			log(`[LLM] ⏱️ Timeout (attempt ${attempt}) — retrying.`);
			throw new LLMError('Request timed out — retrying', 'TIMEOUT', true);
		}
		if (isGoogleKey) {
			circuitBreaker.recordFailure(cbKey);
			log(`[LLM] ⚠️ Network error (attempt ${attempt}): ${netErr.message}`);
			const rotated = rotateAPIKey('network_error');
			if (!rotated) throw new LLMError(netErr.message, 'NETWORK_ERROR', false);
		}
		if (isOpenRouterKey) {
			circuitBreaker.recordFailure(cbKey);
			log(`[LLM] ⚠️ OpenRouter network error (attempt ${attempt}): ${netErr.message}`);
			const rotated = rotateOpenRouterKey('network_error');
			if (rotated && fetchOptions?.headers?.Authorization) {
				fetchOptions.headers.Authorization = `Bearer ${CUSTOM_PROVIDERS.openrouter.apiKey}`;
			}
		}
		throw new LLMError(netErr.message, 'NETWORK_ERROR', true);
	} finally {
		clearTimeout(timeoutId);
	}

	if (response.status === 429 || response.status === 403) {
		if (isGoogleKey) {
			const body = await response.text();
			const bodyLower = body.toLowerCase();
			const isDailyQuota = bodyLower.includes('daily') || (bodyLower.includes('quota') && !bodyLower.includes('minute'));
			const reason = isDailyQuota ? 'quota_exceeded' : 'rate_limited';
			log(`[KeyRotator] ⚠️ Key [...${keyHint}] rate-limited/forbidden (${reason}) → rotating`);
			const rotated = rotateAPIKey(reason);
			if (!rotated) throw new QuotaExhaustedError();
			throw new RateLimitError(keyHint);
		} else if (isOpenRouterKey) {
			const body = await response.text();
			const bodyLower = body.toLowerCase();
			const isDailyQuota = bodyLower.includes('daily') || (bodyLower.includes('quota') && !bodyLower.includes('minute')) || bodyLower.includes('credit');
			const orReason = isDailyQuota ? 'quota_exceeded' : 'rate_limited';
			log(`[OpenRouterKeys] ⚠️ Rate-limited/quota (${orReason}) → rotating`);
			circuitBreaker.recordFailure(cbKey);
			const rotated = rotateOpenRouterKey(orReason);
			if (rotated && fetchOptions?.headers?.Authorization) {
				fetchOptions.headers.Authorization = `Bearer ${CUSTOM_PROVIDERS.openrouter.apiKey}`;
			}
			if (!rotated) throw new QuotaExhaustedError();
			throw new RateLimitError('OR-Key');
		} else {
			const body = await response.text();
			throw new LLMError(`Custom provider rate-limited (HTTP ${response.status}): ${body}`, 'RATE_LIMIT', true);
		}
	}

	if (response.status === 502 || response.status === 503) {
		throw new LLMError(`Server ${response.status}`, 'SERVER_ERROR', true);
	}

	if (!response.ok) {
		const body = await response.text();
		const clean = body.includes('<html') ? 'Unexpected HTML response from server' : body;
		if (isGoogleKey && response.status >= 500) {
			circuitBreaker.recordFailure(cbKey);
		}
		throw new LLMError(`HTTP ${response.status}: ${clean}`, 'HTTP_ERROR', false);
	}

	if (isGoogleKey) {
		circuitBreaker.recordSuccess(cbKey);
	}
	if (isOpenRouterKey) {
		circuitBreaker.recordSuccess(cbKey);
	}
	return response;
}

// ═══════════════════════════════════════════════════════════════════
// 📨 chatWithModel — Non-streaming (full response)
// ═══════════════════════════════════════════════════════════════════
export async function chatWithModel(model, messages, options = {}) {
	// Gemini-only: always route through Google AI Studio (OpenAI-compatible endpoint)
	return _chatOpenAISync(model, messages, options);
}

// ── OpenAI-compatible sync ──────────────────────────────────────────
async function _chatOpenAISync(model, messages, options = {}) {
	// Cache check
	const cached = responseCache.get(messages, options);
	if (cached) return cached;

	const compressedMessages = compressForLLM(messages);

	// 🔀 Resolve provider based on model ID
	const requestModel = model || options._customModel || OPENAI_MODEL_ID;
	const resolved = resolveProvider(requestModel);
	const isCustom = resolved.provider !== 'google';
	const isGemini = resolved.provider === 'google';

	// Gemini models fully support image_url via the OpenAI-compatible endpoint in AI Studio
	const cleanMessages = compressedMessages;

	let oaiMessages = mapMessagesForOpenAI(cleanMessages);

	// Strip image_url parts if model doesn't support vision
	if (!supportsVision(requestModel)) {
		oaiMessages = oaiMessages.map(msg => {
			if (msg.content && Array.isArray(msg.content)) {
				const textParts = msg.content.filter(p => p.type === 'text');
				msg.content = textParts.map(p => p.text).join('\n');
			}
			return msg;
		});
		log(`[LLM] 🖼️ Model ${requestModel} does not support vision — stripped image_url parts`);
	}

	const chatUrl = `${resolved.baseUrl}/chat/completions`;

	if (isCustom) {
		log(`[LLM] 🌐 Using custom provider: ${resolved.provider} | Model: ${resolved.model}`);
	}

	const startTime = Date.now();

	const response = await withRetry(
		(attempt) => {
			const payload = JSON.stringify({
				model: resolved.model,
				messages: oaiMessages,
				stream: false,
				max_tokens: options.max_tokens ?? 65536,
				temperature: options.temperature ?? 0.7
			});

			const headers = {
				'Content-Type': 'application/json',
				'Authorization': `Bearer ${isCustom ? resolved.apiKey : state.OPENAI_API_KEY}`,
				...resolved.extraHeaders
			};

			return keyAwareFetch(
				chatUrl,
				{ method: 'POST', headers, body: payload },
				attempt
			);
		},
		isCustom ? 5 : MAX_RETRY_ATTEMPTS,
		`[${resolved.provider} Sync]`
	);

	const data = await response.json();
	const msg = data.choices?.[0]?.message ?? {};
	// Thinking models (e.g. kimi-k2.6) return response in reasoning_content when content is null
	const content = msg.content ?? msg.reasoning_content ?? '';

	healthMonitor.record(resolved.model, { success: true, latencyMs: Date.now() - startTime });
	responseCache.set(messages, options, content);
	return content;
}

// ═══════════════════════════════════════════════════════════════════
// 🔧 chatCompletionWithTools — Non-streaming with native function calling
// ═══════════════════════════════════════════════════════════════════
export async function chatCompletionWithTools(model, messages, tools, options = {}) {
	const compressedMessages = options.skipCompress
		? messages
		: compressForLLM(messages);
	const oaiMessages = mapMessagesForOpenAI(compressedMessages);

	const requestModel = model || options._customModel || OPENAI_MODEL_ID;
	const resolved = resolveProvider(requestModel);
	const isCustom = resolved.provider !== 'google';
	const chatUrl = `${resolved.baseUrl}/chat/completions`;
	const startTime = Date.now();

	const response = await withRetry(
		(attempt) => {
			const payload = JSON.stringify({
				model: resolved.model,
				messages: oaiMessages,
				stream: false,
				max_tokens: options.max_tokens ?? 65536,
				temperature: options.temperature ?? 0.7,
				tools: tools ?? [],
				tool_choice: options.tool_choice ?? 'auto'
			});

			const headers = {
				'Content-Type': 'application/json',
				'Authorization': `Bearer ${isCustom ? resolved.apiKey : state.OPENAI_API_KEY}`,
				...resolved.extraHeaders
			};

			return keyAwareFetch(chatUrl, { method: 'POST', headers, body: payload }, attempt);
		},
		isCustom ? 5 : MAX_RETRY_ATTEMPTS,
		`[${resolved.provider} Tools]`
	);

	const data = await response.json();

	if (data.error) {
		const errMsg = data.error.message || JSON.stringify(data.error);
		const isMalformed = /MALFORMED_FUNCTION_CALL/i.test(errMsg);
		throw new LLMError(errMsg, isMalformed ? 'MALFORMED_FUNCTION_CALL' : 'API_ERROR', isMalformed);
	}

	const choice = data.choices?.[0];
	if (!choice?.message && choice?.finish_reason === 'MALFORMED_FUNCTION_CALL') {
		throw new LLMError('MALFORMED_FUNCTION_CALL', 'MALFORMED_FUNCTION_CALL', true);
	}

	healthMonitor.record(resolved.model, { success: true, latencyMs: Date.now() - startTime });
	return data;
}



// ═══════════════════════════════════════════════════════════════════
// 📡 chatWithModelStream — Streaming
// ═══════════════════════════════════════════════════════════════════
export async function chatWithModelStream(model, messages, onChunk, streamOpts = {}) {
	// Gemini-only: always route through Google AI Studio (OpenAI-compatible endpoint)
	return _chatOpenAIStream(model, messages, onChunk, streamOpts);
}

// ── OpenAI stream ──────────────────────────────────────────────────
async function _chatOpenAIStream(model, messages, onChunk, streamOpts = {}) {
	const compressedMessages = compressForLLM(messages);

	// 🔀 Resolve provider based on model ID
	const requestModel = model || streamOpts._customModel || OPENAI_MODEL_ID;
	const resolved = resolveProvider(requestModel);
	const isCustom = resolved.provider !== 'google';
	const isGemini = resolved.provider === 'google';

	// Gemini models fully support image_url via the OpenAI-compatible endpoint in AI Studio
	const cleanMessages = compressedMessages;

	let oaiMessages = mapMessagesForOpenAI(cleanMessages);

	// Strip image_url parts if model doesn't support vision
	if (!supportsVision(requestModel)) {
		oaiMessages = oaiMessages.map(msg => {
			if (msg.content && Array.isArray(msg.content)) {
				const textParts = msg.content.filter(p => p.type === 'text');
				msg.content = textParts.map(p => p.text).join('\n');
			}
			return msg;
		});
		log(`[LLM] 🖼️ Model ${requestModel} does not support vision — stripped image_url parts`);
	}

	const chatUrl = `${resolved.baseUrl}/chat/completions`;

	if (isCustom) {
		log(`[LLM] 🌐 Streaming via: ${resolved.provider} | Model: ${resolved.model}`);
	} else {
		log('[LLM] 🪄 OpenAI stream starting…');
	}

	return await withRetry(
		async (attempt) => {
			const payload = JSON.stringify({
				model: resolved.model,
				messages: oaiMessages,
				stream: true,
				max_tokens: streamOpts.max_tokens ?? 65536,
				temperature: streamOpts.temperature ?? 0.7
			});

			const headers = {
				'Content-Type': 'application/json',
				'Authorization': `Bearer ${isCustom ? resolved.apiKey : state.OPENAI_API_KEY}`,
				...resolved.extraHeaders
			};

			const response = await keyAwareFetch(
				chatUrl,
				{ method: 'POST', headers, body: payload },
				attempt
			);
			return await _consumeOpenAIStream(response, onChunk, streamOpts);
		},
		isCustom ? 5 : MAX_RETRY_ATTEMPTS,
		`[${resolved.provider} Stream]`
	);
}

// ── SSE consumer (reusable) ────────────────────────────────────────
async function _consumeOpenAIStream(response, onChunk, streamOpts = {}) {
	const reader = response.body.getReader();
	const decoder = new TextDecoder('utf-8');

	let fullText = '';
	let fullThinking = '';
	let buffer = '';

	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;

			buffer += decoder.decode(value, { stream: true });
			const lines = buffer.split('\n');
			buffer = lines.pop() ?? '';

			for (const line of lines) {
				const trimmed = line.trim();
				if (!trimmed) continue;
				console.log("[Raw SSE Line]:", trimmed);
				if (!trimmed.startsWith('data:')) continue;

				const jsonStr = trimmed.slice(5).trim();
				if (jsonStr === '[DONE]') continue;

				let json;
				try { json = JSON.parse(jsonStr); } catch { continue; }

				const choice = json.choices?.[0];
				if (choice?.finish_reason && choice.finish_reason.includes('MALFORMED_FUNCTION_CALL')) {
					const hasSentContent = fullText.length > 0 || fullThinking.length > 0;
					log(`[LLM] ⚠️ Malformed function call finish reason detected (hasSentContent: ${hasSentContent}).`);
					throw new LLMError(
						'Malformed function call from Gemini API gateway',
						'MALFORMED_FUNCTION_CALL',
						!hasSentContent
					);
				}

				const delta = choice?.delta;
				if (!delta) continue;

				if (delta.thinking) {
					fullThinking += delta.thinking;
					streamOpts.onThinkingChunk?.(delta.thinking);
				}

				if (delta.content) {
					fullText += delta.content;
					await onChunk?.(delta.content);
				}
			}
		}
	} finally {
		reader.releaseLock();
	}

	return { text: fullText, thinking: fullThinking };
}



// ═══════════════════════════════════════════════════════════════════
// 🧩 Agent Context Builder
// ═══════════════════════════════════════════════════════════════════
async function _prepareAgentContext(agentKey, messages, options) {
	let agent = { ...AGENTS[agentKey] };
	const custom = globalThis.agentCustomizations?.[agentKey];
	if (custom) {
		if (custom.model) agent.model = custom.model;
		if (custom.systemPrompt) {
			agent.systemPrompt = `${agent.systemPrompt}\n\n[Custom Directives]\n${custom.systemPrompt}`;
		}
		if (custom.skills && custom.skills.length > 0) {
			agent.specialties = [...new Set([...(agent.specialties || []), ...custom.skills])];
			agent.systemPrompt = `${agent.systemPrompt}\n\n[Assigned Skills & Capabilities]\nYou have been assigned the following capabilities/skills: ${custom.skills.join(', ')}`;
		}
	}
	const intent = options.intent || 'chat';
	const chatMode = options.mode || 'planning';

	// Phase 2026.07: Removed legacy <tool_code>/<tool_output> strips.
	// These tags were emitted by an older LLM wrapper that has been replaced
	// by native function calling (see builder.js + native-tool-loop.js).
	// The cleanup is a no-op now and would only hide real bugs if introduced again.
	let finalMessages = [...messages];
	let searchHappened = false;
	let searchQuery = '';

	const hasWorkspaceContext = !!(
		options.workspacePath || options.projectFiles?.length > 0
	);

	// ── Web search enrichment
	if (isWebSearchConfigured() && (!hasWorkspaceContext || options.deepSearch)) {
		try {
			const lastUserMsg = finalMessages.filter(m => m.role === 'user').pop();
			if (lastUserMsg) {
				const searchResult = await smartSearch(lastUserMsg.content, options.deepSearch);
				if (searchResult.needed && searchResult.formatted) {
					searchHappened = true;
					searchQuery = searchResult.query ?? '';

					// أدخل نتائج البحث في آخر رسالة مستخدم
					const lastIdx = finalMessages
						.map((m, i) => m.role === 'user' ? i : -1)
						.filter(i => i !== -1)
						.pop();

					if (lastIdx !== undefined) {
						finalMessages[lastIdx] = {
							...finalMessages[lastIdx],
							content: `${finalMessages[lastIdx].content}\n\n🔍 [Search: "${searchQuery}"]\n${searchResult.formatted}`,
							...(searchResult.image && {
								images: [...(finalMessages[lastIdx].images ?? []), searchResult.image]
							})
						};
					}
				}
			}
		} catch (e) {
			log(`[LLM] ⚠️ Web search failed: ${e.message}`);
		}
	}

	// ── Memory / flow / editor context
	let memoryCtx = '', flowCtx = '', editorCtx = '';
	const userMsg = finalMessages.filter(m => m.role === 'user').pop()?.content ?? '';
	try {
		const [{ agentMemory }, { flowAwareness }] = await Promise.all([
			import('./agent-memory.js'),
			import('./flow-awareness.js')
		]);

		// Import editorState from dedicated module (avoids circular dependency with server.js)
		const { editorState } = await import('../state/editor-state.js');

		// 🔒 PHASE FIX — عزل الذاكرة لكل مشروع:
		// نمرّر projectId (مسار الـ workspace) لـ buildMemoryContext عشان
		// الوكيل يجيب ذاكرته من المشروع الحالي فقط، مش من مشاريع قديمة.
		const projectId = options.workspacePath || options.sessionId || null;
		memoryCtx = agentMemory.buildMemoryContext(agentKey, userMsg, projectId);
		const sid = options.sessionId || options.sid || 'default-session';
		flowCtx = flowAwareness.buildFlowContext(sid);

		if (editorState.openFile) {
			editorCtx = [
				'\n[Editor State]',
				`Open File: ${editorState.openFile}`,
				`Cursor Line: ${editorState.cursorLine}`,
				`Selected Text: ${editorState.selectedText}`
			].join('\n') + '\n';
		}
	} catch { /* non-critical */ }


	// ── Phase 44: Smart Context Injection (CLAUDE.md pattern)
	// Pulls the most relevant sections from PROJECT_MEMORY.md based on
	// the user's message and (optionally) recent errors from logs/errors.log.
	let smartContext = '';
	try {
		const { buildSmartContext } = await import('./smart-context-injector.js');
		smartContext = await buildSmartContext(agentKey, options.originalMessage || userMsg, {
			intent: options.intent,
			workspacePath: options.workspacePath
		});
	} catch (e) {
		log(`[LLM] ⚠️ Smart context injection skipped: ${e.message}`);
	}

	// ── System prompt
	const nativeToolsMode = options.nativeToolsMode === true;

	// Phase 46: Intelligent Context Pruning and Deduplication
	let optimizedKnowledgeCtx = (options.knowledgeContext ?? '') + editorCtx + smartContext;
	let optimizedAmbientCtx = options.ambientContext ?? null;
	try {
		const { deduplicateContext, optimizeCodeContext } = await import('./intelligent-token-optimizer.js');
		optimizedKnowledgeCtx = deduplicateContext(optimizedKnowledgeCtx);
		if (options.projectFiles) {
			for (const file of options.projectFiles) {
				if (file.content) {
					file.content = optimizeCodeContext(file.path, file.content);
				}
			}
		}
		if (optimizedAmbientCtx && typeof optimizedAmbientCtx === 'string') {
			optimizedAmbientCtx = deduplicateContext(optimizedAmbientCtx);
		}
	} catch (optErr) {
		log(`[LLM] ⚠️ Token optimization failed: ${optErr.message}`);
	}

	let systemContent = await buildModularSystemPrompt(agent, agentKey, {
		intent, searchHappened, searchQuery,
		projectFiles: options.projectFiles ?? [],
		knowledgeContext: optimizedKnowledgeCtx,
		workspacePath: options.workspacePath ?? '',
		ambientContext: optimizedAmbientCtx,
		diagnostics: options.diagnostics ?? null,
		memoryContext: memoryCtx,
		flowContext: flowCtx,
		mode: chatMode,
		userMessage: options.originalMessage || userMsg,
		nativeToolsMode
	});

	// Inject dynamic real-time host system clock time context
	systemContent += '\n' + timeAwareness.generateTimePromptInjection();

	// ── Dynamic Prompt Builder (Claude Code-grade context injection)
	// Injects real-time git status, project structure, and rules files.
	try {
		const { buildDynamicPrompt } = await import('./dynamic-prompt-builder.js');
		const dynamicCtx = await buildDynamicPrompt(options.workspacePath);
		if (dynamicCtx) {
			systemContent += dynamicCtx;
		}
	} catch (dpErr) {
		log(`[LLM] ⚠️ Dynamic prompt builder skipped: ${dpErr.message}`);
	}

	// ── Phase 41: Intelligent History Compaction
	// Compress old messages into a summary if the history has grown too large.
	try {
		const { shouldCompact, compactHistory } = await import('./history-compactor.js');
		if (shouldCompact(finalMessages)) {
			const before = finalMessages.length;
			finalMessages = await compactHistory(finalMessages, agentKey);
			log(`[LLM] 🗜️ History compacted: ${before} → ${finalMessages.length} messages`);
		}
	} catch (compactErr) {
		log(`[LLM] ⚠️ History compaction skipped: ${compactErr.message}`);
	}


	finalMessages = [{ role: 'system', content: systemContent }, ...finalMessages];
	return { finalMessages, chatMode };
}

// ═══════════════════════════════════════════════════════════════════
// 🚀 Public Agent APIs
// ═══════════════════════════════════════════════════════════════════

/**
 * Stream response from an agent.
 * @param {string}   agentKey   - Agent identifier
 * @param {object[]} messages   - Conversation history
 * @param {object}   options    - { intent, mode, enableNativeTools, streamOpts, … }
 * @param {Function} onChunk    - Called for each text chunk
 */
export async function chatAgentStream(agentKey, messages, options = {}, onChunk) {
	const agent = AGENTS[agentKey];
	if (!agent) {
		log(`[LLM] ⚠️ Unknown agent "${agentKey}" — falling back`);
		return chatWithModelStream(MODELS.FALLBACK, messages, onChunk);
	}

	const { finalMessages, chatMode } = await _prepareAgentContext(
		agentKey, messages, { ...options, isStream: true }
	);

	const model = OPENAI_MODEL_ID || MODELS.FALLBACK || MODELS.CHAT || agent.model;

	const useNativeTools = isToolCapable(model) && options.enableNativeTools !== false;

	const streamOpts = {
		temperature: chatMode === 'fast' ? 0.7 : 0.3,
		...options.streamOpts,
		...(useNativeTools && { tools: toolManager.getOpenAITools() })
	};

	if (useNativeTools) {
		log(`[LLM] 🔧 Native tools ENABLED for: ${model}`);
	}

	return chatWithModelStream(model, finalMessages, onChunk, streamOpts);
}

/** Build agent system prompt + message array (exported for native tool loop). */
export async function prepareAgentContext(agentKey, messages, options = {}) {
	return _prepareAgentContext(agentKey, messages, options);
}

/**
 * Non-streaming response from an agent.
 * @param {string}   agentKey - Agent identifier
 * @param {object[]} messages - Conversation history
 * @param {object}   options  - Extra options
 */
export async function chatAgent(agentKey, messages, options = {}) {
	const agent = AGENTS[agentKey];
	if (!agent) {
		log(`[LLM] ⚠️ Unknown agent "${agentKey}" — falling back`);
		return chatWithModel(MODELS.FALLBACK, messages, options);
	}

	const { finalMessages } = await _prepareAgentContext(agentKey, messages, options);

	const model = OPENAI_MODEL_ID || MODELS.FALLBACK || MODELS.CHAT || agent.model;

	try {
		return await chatWithModel(model, finalMessages, {
			...options,
			temperature: options.temperature ?? agent.temperature
		});
	} catch (error) {
		log(`[LLM] ❌ chatAgent failed for "${agentKey}": ${error.message}`);
		throw error;
	}
}

// ═══════════════════════════════════════════════════════════════════
// 📊 Diagnostics — لعرض حالة النظام عبر API
// ═══════════════════════════════════════════════════════════════════
export function getLLMDiagnostics() {
	return {
		timestamp: new Date().toISOString(),
		cache: responseCache.stats,
		circuitBreaker: circuitBreaker.getStats(),
		models: healthMonitor.getAll(),
		config: {
			provider: 'google-gemini',
			model: OPENAI_MODEL_ID || MODELS.FALLBACK,
			maxRetries: MAX_RETRY_ATTEMPTS
		}
	};
}

// ═══════════════════════════════════════════════════════════════════
// 🔧 Gemini Native REST API Helpers
// ═══════════════════════════════════════════════════════════════════

/**
 * Convert OpenAPI parameter schema (lowercase type names)
 * to strict Gemini native format (uppercase type names, recursive).
 */
export function convertToGeminiSchema(openAISchema) {
	if (!openAISchema || typeof openAISchema !== 'object') {
		return { type: 'OBJECT', properties: {} };
	}

	const geminiSchema = {
		type: (openAISchema.type || 'object').toUpperCase()
	};

	if (openAISchema.description) {
		geminiSchema.description = openAISchema.description;
	}

	if (openAISchema.properties) {
		geminiSchema.properties = {};
		for (const [key, prop] of Object.entries(openAISchema.properties)) {
			geminiSchema.properties[key] = convertToGeminiSchema(prop);
		}
	}

	if (openAISchema.required) {
		geminiSchema.required = openAISchema.required;
	}

	if (geminiSchema.type === 'ARRAY') {
		geminiSchema.items = openAISchema.items ? convertToGeminiSchema(openAISchema.items) : { type: 'STRING' };
	} else if (openAISchema.items) {
		geminiSchema.items = convertToGeminiSchema(openAISchema.items);
	}

	if (openAISchema.enum) {
		geminiSchema.enum = openAISchema.enum;
	}

	return geminiSchema;
}

/**
 * Translate standard OpenAI-format messages into native Gemini content structures.
 * Also parses out the system instruction from system messages.
 */
export function mapMessagesToGeminiNative(messages) {
	const contents = [];
	let systemInstruction = null;

	const toolCallIdMap = new Map();

	// First pass: scan for tool call definitions to match call IDs to function names
	for (const msg of messages) {
		if (msg.tool_calls?.length) {
			for (const tc of msg.tool_calls) {
				if (tc.id && tc.function?.name) {
					toolCallIdMap.set(tc.id, tc.function.name);
				}
			}
		}
	}

	let pendingFunctionParts = [];

	for (let i = 0; i < messages.length; i++) {
		const msg = messages[i];

		if (msg.role === 'system') {
			systemInstruction = {
				parts: [{ text: typeof msg.content === 'string' ? msg.content : String(msg.content ?? '') }]
			};
			continue;
		}

		// Group consecutive function responses into a single message
		if (msg.role === 'tool') {
			let responseData = {};
			try {
				responseData = typeof msg.content === 'string' ? JSON.parse(msg.content) : (msg.content ?? {});
			} catch (e) {
				responseData = { output: String(msg.content) };
			}
			if (typeof responseData !== 'object' || responseData === null || Array.isArray(responseData)) {
				responseData = { output: responseData };
			}

			const resolvedToolName = toolCallIdMap.get(msg.tool_call_id) || msg.name || 'unknown_tool';

			pendingFunctionParts.push({
				functionResponse: {
					name: resolvedToolName,
					response: responseData
				}
			});

			const nextMsg = messages[i + 1];
			if (!nextMsg || nextMsg.role !== 'tool') {
				contents.push({
					role: 'function',
					parts: pendingFunctionParts
				});
				pendingFunctionParts = [];
			}
			continue;
		}

		const parts = [];
		const sig = msg.thoughtSignature || msg.thought_signature;

		if (msg.tool_calls?.length) {
			// Preserve assistant reasoning/thought content if present
			if (msg.content) {
				const textPart = { text: msg.content };
				if (sig) {
					textPart.thought_signature = sig;
					textPart.thoughtSignature = sig;
				}
				parts.push(textPart);
			}

			for (let idx = 0; idx < msg.tool_calls.length; idx++) {
				const tc = msg.tool_calls[idx];
				let args = {};
				try {
					args = typeof tc.function?.arguments === 'string'
						? JSON.parse(tc.function.arguments)
						: (tc.function?.arguments ?? {});
				} catch (e) {
					args = {};
				}
				const part = {
					functionCall: {
						name: tc.function?.name,
						args
					}
				};
				if (sig && !msg.content && idx === 0) {
					part.thought_signature = sig;
					part.thoughtSignature = sig;
				}
				parts.push(part);
			}
			contents.push({
				role: 'model',
				parts
			});
			continue;
		}

		const role = msg.role === 'assistant' ? 'model' : 'user';
		const part = {
			text: typeof msg.content === 'string' ? msg.content : String(msg.content ?? '')
		};
		if (role === 'model' && sig) {
			part.thought_signature = sig;
			part.thoughtSignature = sig;
		}
		parts.push(part);

		// Gemini inlineData for images
		if (msg.images && msg.images.length > 0) {
			for (const img of msg.images) {
				let base64Data = img;
				let mimeType = 'image/jpeg';
				if (img.startsWith('data:')) {
					const parts = img.split(',');
					base64Data = parts[1] || parts[0];
					const header = parts[0];
					const mimeMatch = header.match(/data:([^;]+)/);
					if (mimeMatch) mimeType = mimeMatch[1];
				}
				parts.push({
					inlineData: { mimeType, data: base64Data }
				});
			}
		}

		contents.push({
			role,
			parts
		});
	}

	return { contents, systemInstruction };
}

/**
 * Execute native generateContent REST call for Gemini.
 * Converts input schemas to uppercase parameters and translates output back to standard OpenAI choices format.
 */
export async function chatCompletionWithGeminiNative(model, messages, tools, options = {}) {
	const { contents, systemInstruction } = mapMessagesToGeminiNative(messages);

	const geminiTools = [];
	if (tools?.length) {
		const functionDeclarations = tools.map(t => {
			const fn = t.function || t;
			return {
				name: fn.name,
				description: fn.description || '',
				parameters: convertToGeminiSchema(fn.parameters)
			};
		});
		geminiTools.push({ functionDeclarations });
	}

	const requestModel = model || OPENAI_MODEL_ID;
	const nativeUrl = `https://generativelanguage.googleapis.com/v1beta/models/${requestModel}:generateContent`;
	const startTime = Date.now();

	const response = await withRetry(
		(attempt) => {
			const payload = JSON.stringify({
				contents,
				...(systemInstruction && { systemInstruction }),
				...(geminiTools.length > 0 && { tools: geminiTools })
			});

			const headers = {
				'Content-Type': 'application/json',
				'x-goog-api-key': state.OPENAI_API_KEY
			};

			return keyAwareFetch(nativeUrl, { method: 'POST', headers, body: payload }, attempt);
		},
		MAX_RETRY_ATTEMPTS,
		`[Gemini Native Tools]`
	);

	const data = await response.json();

	if (data.error) {
		const errMsg = data.error.message || JSON.stringify(data.error);
		throw new LLMError(errMsg, 'API_ERROR', false);
	}

	const candidate = data.candidates?.[0];
	const nativeContent = candidate?.content;
	const parts = nativeContent?.parts || [];

	let content = '';
	const toolCalls = [];
	let thoughtSignature = null;

	for (const part of parts) {
		if (part.text) {
			content += part.text;
		}
		if (part.thoughtSignature) {
			thoughtSignature = part.thoughtSignature;
		}
		if (part.thought_signature) {
			thoughtSignature = part.thought_signature;
		}
		if (part.functionCall) {
			const fc = part.functionCall;
			toolCalls.push({
				id: `call_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
				type: 'function',
				function: {
					name: fc.name,
					arguments: JSON.stringify(fc.args || {})
				}
			});
		}
	}

	let finishReason = 'stop';
	if (toolCalls.length > 0) {
		finishReason = 'tool_calls';
	} else if (candidate?.finishReason) {
		finishReason = candidate.finishReason.toLowerCase();
	}

	healthMonitor.record(requestModel, { success: true, latencyMs: Date.now() - startTime });

	return {
		choices: [
			{
				message: {
					role: 'assistant',
					content: content || null,
					...(toolCalls.length > 0 && { tool_calls: toolCalls }),
					...(thoughtSignature && { thoughtSignature })
				},
				finish_reason: finishReason
			}
		]
	};
}

