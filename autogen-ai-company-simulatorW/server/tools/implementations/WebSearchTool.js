// server/tools/implementations/WebSearchTool.js
// ═══════════════════════════════════════════════════════════════════
// 🌐 WEB SEARCH TOOL — Multi-Provider with Retry + Cache
// ═══════════════════════════════════════════════════════════════════

import { BaseTool } from '../BaseTool.js';
import { webSearch, webFetch, formatSearchResults } from '../../core/webSearch.js';

// ── Constants ───────────────────────────────────────────────────────
const DEFAULT_MAX_RESULTS = 5;
const MAX_RESULTS_CAP = 20;
const SNIPPET_MAX_CHARS = 300;
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 دقائق
const FETCH_TIMEOUT_MS = 15_000;
const MAX_QUERY_LENGTH = 500;

// ── In-memory result cache ──────────────────────────────────────────
const _cache = new Map(); // Map<cacheKey, { results, expiresAt }>

function _cacheKey(query, maxResults) {
	return `${query.toLowerCase().trim()}::${maxResults}`;
}

function _getCached(query, maxResults) {
	const key = _cacheKey(query, maxResults);
	const entry = _cache.get(key);
	if (!entry) return null;
	if (Date.now() > entry.expiresAt) { _cache.delete(key); return null; }
	return entry.results;
}

function _setCache(query, maxResults, results) {
	_cache.set(_cacheKey(query, maxResults), {
		results,
		expiresAt: Date.now() + CACHE_TTL_MS
	});
	// Evict oldest entries if cache grows too large
	if (_cache.size > 100) {
		const firstKey = _cache.keys().next().value;
		_cache.delete(firstKey);
	}
}

// ── Query sanitizer ─────────────────────────────────────────────────
function _sanitizeQuery(raw) {
	return raw
		.trim()
		.slice(0, MAX_QUERY_LENGTH)
		.replace(/\s+/g, ' ');
}

// ── Result formatter ────────────────────────────────────────────────
function _formatResults(query, results, source) {
	if (!results?.length) return `لم يتم العثور على نتائج لـ "${query}".`;

	const lines = results.map((r, i) => {
		const title = r.title || 'نتيجة';
		const url = r.url || '';
		const snippet = (r.snippet || r.description || '')
			.slice(0, SNIPPET_MAX_CHARS)
			.replace(/\n+/g, ' ');
		return `${i + 1}. **${title}**\n   🔗 ${url}\n   ${snippet}`;
	});

	return [
		`🌐 نتائج البحث عن "${query}" (المصدر: ${source}):`,
		'',
		...lines
	].join('\n');
}

// ── SSE notifier ────────────────────────────────────────────────────
function _notifyUI(context, query, extra = {}) {
	context.sendSSE?.({
		type: 'agent_web_search',
		agentId: context.agentId,
		agentName: context.agentName,
		query,
		label: `SEARCH WEB FOR "${query.slice(0, 60)}"`,
		...extra
	});
}

// ═══════════════════════════════════════════════════════════════════
// 🌐 WebSearchTool
// ═══════════════════════════════════════════════════════════════════
export class WebSearchTool extends BaseTool {
	constructor() {
		super({
			name: 'search_web',
			description: 'Search the INTERNET (Google/DuckDuckGo) for current info, docs, APIs, or news. ' +
				'⚠️ ONLY for online searches. Use grep_search/codebase_search for local files.',
			category: 'web',
			capability: 'Real-time web search with DuckDuckGo fallback + result caching.',
			whenToUse: 'Use for current information not in your training data — docs, news, packages, APIs.',
			whenNotToUse: 'Do NOT use for local code/file searches. Use grep_search or codebase_search instead.',
			parameters: {
				type: 'object',
				required: ['query'],
				properties: {
					query: {
						type: 'string',
						description: 'Search query. Be specific; use English for technical topics.'
					},
					max_results: {
						type: 'number',
						description: `Results to return (default: ${DEFAULT_MAX_RESULTS}, max: ${MAX_RESULTS_CAP})`
					},
					fetch_top_url: {
						type: 'boolean',
						description: 'If true, also fetches the full content of the top result URL.'
					},
					language: {
						type: 'string',
						description: 'Preferred result language, e.g. "ar", "en" (optional, hint only).'
					}
				}
			},
			examples: [
				'<tool_call name="web_search">{ "query": "React 19 useTransition API" }</tool_call>',
				'<tool_call name="web_search">{ "query": "fix CORS error Express.js", "max_results": 3 }</tool_call>',
				'<tool_call name="web_search">{ "query": "ollama gemma4 tool calling", "fetch_top_url": true }</tool_call>'
			]
		});
	}

	// ── Validate parameters ────────────────────────────────────────
	_validate(params) {
		if (!params.query || typeof params.query !== 'string' || !params.query.trim()) {
			return 'المعامل "query" مطلوب ويجب أن يكون نصاً غير فارغ.';
		}
		if (params.max_results !== undefined) {
			const n = Number(params.max_results);
			if (!Number.isInteger(n) || n < 1) {
				return '"max_results" يجب أن يكون عدداً صحيحاً موجباً.';
			}
		}
		return null; // valid
	}

	// ── Main execute ───────────────────────────────────────────────
	async execute(params, context = {}) {

		// 1. Validate
		const validationError = this._validate(params);
		if (validationError) {
			return { success: false, output: validationError };
		}

		const query = _sanitizeQuery(params.query);
		const maxResults = Math.min(
			Number(params.max_results) || DEFAULT_MAX_RESULTS,
			MAX_RESULTS_CAP
		);
		const fetchTopUrl = !!params.fetch_top_url;

		// 2. Check cache
		const cached = _getCached(query, maxResults);
		if (cached) {
			_notifyUI(context, query, { cached: true });
			return { success: true, output: cached, cached: true };
		}

		// 3. Notify UI — search is starting
		_notifyUI(context, query);

		// 4. Execute search
		let searchData;
		try {
			searchData = await webSearch(query, maxResults);
		} catch (err) {
			return {
				success: false,
				output: `فشل البحث على الإنترنت: ${err.message}`
			};
		}

		// 5. Validate results
		if (!searchData?.results?.length) {
			return {
				success: false,
				output: `لم يتم العثور على نتائج لـ "${query}". حاول صياغة مختلفة للاستعلام.`
			};
		}

		const topResults = searchData.results.slice(0, maxResults);
		const source = searchData.source || 'Unknown';

		// 6. Optionally fetch top URL content
		let topPageContent = '';
		if (fetchTopUrl && topResults[0]?.url) {
			topPageContent = await this._fetchTopPage(topResults[0].url, context);
		}

		// 7. Format output
		let output = _formatResults(query, topResults, source);
		if (topPageContent) {
			output += `\n\n---\n📄 **محتوى الرابط الأول:**\n${topPageContent}`;
		}

		// 8. Cache and return
		_setCache(query, maxResults, output);

		return {
			success: true,
			output,
			meta: {
				source,
				totalResults: topResults.length,
				query,
				cachedUntil: new Date(Date.now() + CACHE_TTL_MS).toISOString()
			}
		};
	}

	// ── Fetch top page with timeout ────────────────────────────────
	async _fetchTopPage(url, context) {
		try {
			context.sendSSE?.({
				type: 'agent_activity',
				agentId: context.agentId,
				agentName: context.agentName,
				label: `📄 Fetching: ${url.slice(0, 60)}`
			});

			const controller = new AbortController();
			const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

			let page;
			try {
				page = await webFetch(url, { signal: controller.signal });
			} finally {
				clearTimeout(timeoutId);
			}

			if (!page?.content) return '';

			// Trim to a reasonable size for LLM context
			const trimmed = page.content.slice(0, 4_000);
			return trimmed.length < page.content.length
				? trimmed + '\n...(truncated)'
				: trimmed;

		} catch (err) {
			// Non-critical — just skip page content
			return `(تعذّر تحميل الصفحة: ${err.message})`;
		}
	}

	// ── Cache management helpers (for external use / tests) ────────
	static clearCache() { _cache.clear(); }
	static getCacheSize() { return _cache.size; }
	static invalidate(query, n) { _cache.delete(_cacheKey(query, n ?? DEFAULT_MAX_RESULTS)); }
}
