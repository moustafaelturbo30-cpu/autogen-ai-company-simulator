// core/webSearch.js
// ═══════════════════════════════════════════════════════════════════
// 🌐 WEB SEARCH & FETCH ENGINE — محرك البحث والتصفح الذكي
// ═══════════════════════════════════════════════════════════════════
// Primary: DuckDuckGo Instant Answers + allorigins/direct fetch
import { WEB_SEARCH_ENABLED } from '../config/models.config.js';

// ─── Cache ────────────────────────────────────────────────────────
const searchCache = new Map();
const CACHE_TTL = 10 * 60 * 1000; // 10 minutes

// ─── Smart Detection Keywords ─────────────────────────────────────
const SEARCH_TRIGGERS_AR = [
    'ابحث', 'ابحثلي', 'دور', 'دورلي',
    'بحث عن', 'ابحث عن', 'دور على',
    'آخر أخبار', 'أخبار',
    'معلومات عن', 'اعرف عن', 'اعرفلي',
    'أحتاج معلومات', 'اديني معلومات',
    'من الانترنت', 'من النت', 'من الويب',
    'اخر تحديث', 'احدث اصدار', 'أحدث إصدار',
    'مقارنة بين', 'عصر الانترنت', 'اعصر النت',
    'على الانترنت', 'على النت', 'على الويب',
    'اونلاين', 'أون لاين'
];

const SEARCH_TRIGGERS_EN = [
    'search for', 'search about', 'look up', 'find info',
    'find information', 'recent news', 'news about',
    'current version', 'latest version', 'newest version',
    'compare', 'best practices',
    'from the internet', 'from the web', 'online',
    'documentation for', 'docs for',
    'search the web', 'search online', 'google'
];

// 🚫 مضادات البحث — لو موجودة يبقى المستخدم عايز بحث محلي مش إنترنت
const ANTI_WEB_TRIGGERS = [
    'في الملفات', 'في الكود', 'في المشروع', 'في الفولدر',
    'في الملف', 'في السورس', 'في السيرفر', 'في الكونفج',
    'في ملفاتنا', 'عندنا', 'عندي', 'في كودنا',
    'in the file', 'in the code', 'in the project', 'in our code',
    'in this file', 'in the codebase', 'locally',
    'هنا', 'قدامك', 'اللي فاتح', 'الملف دا', 'الملف ده'
];

const TECH_CONTEXT_TRIGGERS = [
    'react', 'vue', 'angular', 'next.js', 'nuxt', 'svelte',
    'tailwind', 'bootstrap', 'typescript',
    'node.js', 'deno', 'bun',
    'python', 'django', 'flask', 'fastapi',
    'api', 'sdk', 'library', 'framework', 'مكتبة'
];

// ═══════════════════════════════════════════════════════════════════
// 🧠 shouldSearch — هل الرسالة تحتاج بحث؟
// ═══════════════════════════════════════════════════════════════════
export function shouldSearch(message) {
    if (!WEB_SEARCH_ENABLED) return false;
    const lower = message.toLowerCase();

    // 🚫 أولاً: تحقق إن المستخدم مش عايز بحث محلي
    const wantsLocalSearch = ANTI_WEB_TRIGGERS.some(t => lower.includes(t));
    if (wantsLocalSearch) {
        console.log(`[WebSearch] 🚫 Local search detected (anti-trigger matched) — skipping web search`);
        return false;
    }

    // 🚫 تحقق إن المستخدم مش عايز تشغيل المتصفح (Browser automation)
    const browserTriggers = [
        'متصفح', 'المتصفح', 'بالمتصفح', 'شغل المتصفح', 'افتح المتصفح',
        'browser', 'open browser', 'playwright', 'puppeteer', 'test website',
        'اختبر الموقع', 'شغل الموقع', 'افتح الموقع بالمتصفح'
    ];
    const wantsBrowserAutomation = browserTriggers.some(t => lower.includes(t));
    if (wantsBrowserAutomation) {
        console.log(`[WebSearch] 🚫 Browser automation request detected — skipping web search`);
        return false;
    }

    // URL detected → always fetch
    if (/https?:\/\/[^\s]+/.test(lower)) return true;

    // Direct trigger words
    const hasDirectTrigger = [...SEARCH_TRIGGERS_AR, ...SEARCH_TRIGGERS_EN]
        .some(t => lower.includes(t));
    if (hasDirectTrigger) return true;

    // Question + tech keyword
    const isQuestion = /[؟?]/.test(message) ||
        /^(هل|ما|كيف|لماذا|أين|متى|is |what |how |why |where |when )/i.test(lower);
    const hasTechContext = TECH_CONTEXT_TRIGGERS.some(t => lower.includes(t));
    if (isQuestion && hasTechContext) return true;

    return false;
}

export function isWebSearchConfigured() {
    return WEB_SEARCH_ENABLED;
}

// ═══════════════════════════════════════════════════════════════════
// 🔗 extractURL
// ═══════════════════════════════════════════════════════════════════
export function extractURL(message) {
    const match = message.match(/https?:\/\/[^\s]+/);
    return match ? match[0] : null;
}

// ═══════════════════════════════════════════════════════════════════
// 📥 webFetch — جلب محتوى أي رابط
// Strategy 1: allorigins proxy
// Strategy 2: Direct fetch
// Strategy 3: Ollama Web Fetch API (optional fallback)
// ═══════════════════════════════════════════════════════════════════
export async function webFetch(url) {
    const cacheKey = `fetch_${url}`;
    const cached = searchCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
        console.log(`[WebFetch] 📋 Cache hit: "${url.substring(0, 60)}"`);
        return cached.data;
    }

    console.log(`[WebFetch] 📥 Fetching: "${url.substring(0, 80)}"`);

    // ── Strategy 1: allorigins proxy ──────────────────────────────
    try {
        const proxyUrl = `https://api.allorigins.win/get?url=${encodeURIComponent(url)}`;
        const response = await fetch(proxyUrl, {
            signal: AbortSignal.timeout(12000)
        });

        if (response.ok) {
            const data = await response.json();
            const html = data.contents || '';
            if (html) {
                const cleaned = extractTextFromHTML(html);
                const result = {
                    url,
                    title: extractTitle(html),
                    content: cleaned.substring(0, 8000),
                    length: cleaned.length,
                    source: 'proxy'
                };
                searchCache.set(cacheKey, { data: result, timestamp: Date.now() });
                console.log(`[WebFetch] ✅ Proxy: ${result.content.length} chars`);
                return result;
            }
        }
    } catch (e) {
        console.warn(`[WebFetch] ⚠️ Proxy failed: ${e.message}`);
    }

    // ── Strategy 3: Direct fetch ──────────────────────────────────
    try {
        const response = await fetch(url, {
            headers: { 'User-Agent': 'Mozilla/5.0 (compatible; QuantumAI/1.0)' },
            signal: AbortSignal.timeout(8000)
        });

        if (response.ok) {
            const html = await response.text();
            const cleaned = extractTextFromHTML(html);
            const imgUrl = extractImage(html, url);
            let imageBase64 = null;
            if (imgUrl) {
                imageBase64 = await fetchImageAsBase64(imgUrl);
                if (imageBase64) console.log(`[WebFetch] 🖼️ Extracted image: ${imgUrl.substring(0, 50)}`);
            }

            const result = {
                url,
                title: extractTitle(html),
                content: cleaned.substring(0, 8000),
                length: cleaned.length,
                source: 'direct',
                image: imageBase64
            };
            searchCache.set(cacheKey, { data: result, timestamp: Date.now() });
            console.log(`[WebFetch] ✅ Direct: ${result.content.length} chars`);
            return result;
        }
    } catch (e) {
        console.warn(`[WebFetch] ⚠️ Direct fetch failed: ${e.message}`);
    }

    console.error(`[WebFetch] ❌ All strategies failed for: ${url}`);
    return null;
}

// ═══════════════════════════════════════════════════════════════════
// 🔍 webSearch — البحث على الإنترنت
// Strategy 1: DuckDuckGo Instant Answers
// Strategy 2: Ollama Web Search API (optional fallback)
// Strategy 3: Fallback links
// ═══════════════════════════════════════════════════════════════════
export async function webSearch(query, maxResults = 5) {
    const cacheKey = `search_${query}_${maxResults}`;
    const cached = searchCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
        console.log(`[WebSearch] 📋 Cache hit: "${query.substring(0, 50)}"`);
        return cached.data;
    }

    console.log(`[WebSearch] 🔍 Searching: "${query.substring(0, 80)}"`);

    // ── Strategy 1: DuckDuckGo Instant Answers ────────────────────
    try {
        const response = await fetch(
            `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1`,
            { signal: AbortSignal.timeout(8000) }
        );

        if (response.ok) {
            const data = await response.json();
            const results = [];

            if (data.Abstract) {
                results.push({
                    title: data.Heading || query,
                    url: data.AbstractURL,
                    snippet: data.Abstract.substring(0, 400)
                });
            }

            (data.RelatedTopics || []).slice(0, maxResults - 1).forEach(topic => {
                if (topic.Text && topic.FirstURL) {
                    results.push({
                        title: topic.Text.substring(0, 80),
                        url: topic.FirstURL,
                        snippet: topic.Text.substring(0, 300)
                    });
                }
            });

            if (results.length > 0) {
                const finalData = { results, source: 'duckduckgo' };
                searchCache.set(cacheKey, { data: finalData, timestamp: Date.now() });
                console.log(`[WebSearch] ✅ DDG: ${results.length} results`);
                return finalData;
            }
        }
    } catch (e) {
        console.warn(`[WebSearch] ⚠️ DuckDuckGo failed: ${e.message}`);
    }

    // ── Strategy 2: DuckDuckGo HTML Page Scraping ─────────────────
    try {
        console.log(`[WebSearch] 🌐 Falling back to DDG HTML scraping...`);
        const htmlUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
        const response = await fetch(htmlUrl, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
            },
            signal: AbortSignal.timeout(8000)
        });

        if (response.ok) {
            const html = await response.text();
            const results = [];
            
            // Match result titles and urls
            const aRegex = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
            // Match snippets
            const snippetRegex = /<a[^>]*class="result__snippet"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
            
            // Extract titles and urls
            let match;
            while ((match = aRegex.exec(html)) !== null) {
                let rawUrl = match[1];
                let cleanUrl = rawUrl;
                if (rawUrl.startsWith('//')) {
                    cleanUrl = 'https:' + rawUrl;
                }
                if (cleanUrl.includes('uddg=')) {
                    const parts = cleanUrl.split('uddg=');
                    if (parts[1]) {
                        cleanUrl = decodeURIComponent(parts[1].split('&')[0]);
                    }
                }
                const title = match[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
                results.push({ url: cleanUrl, title });
            }
            
            // Extract snippets
            const snippets = {};
            while ((match = snippetRegex.exec(html)) !== null) {
                let rawUrl = match[1];
                let cleanUrl = rawUrl;
                if (rawUrl.startsWith('//')) {
                    cleanUrl = 'https:' + rawUrl;
                }
                if (cleanUrl.includes('uddg=')) {
                    const parts = cleanUrl.split('uddg=');
                    if (parts[1]) {
                        cleanUrl = decodeURIComponent(parts[1].split('&')[0]);
                    }
                }
                const snippet = match[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
                snippets[cleanUrl] = snippet;
            }
            
            // Map snippets back to results
            const mappedResults = results.slice(0, maxResults).map((r, idx) => {
                const snippet = snippets[r.url] || snippets[Object.keys(snippets)[idx]] || '';
                return {
                    title: r.title,
                    url: r.url,
                    snippet: snippet.substring(0, 300)
                };
            });
            
            if (mappedResults.length > 0) {
                const finalData = { results: mappedResults, source: 'duckduckgo-html' };
                searchCache.set(cacheKey, { data: finalData, timestamp: Date.now() });
                console.log(`[WebSearch] ✅ DDG HTML: ${mappedResults.length} results`);
                return finalData;
            }
        }
    } catch (e) {
        console.warn(`[WebSearch] ⚠️ DuckDuckGo HTML scraping failed: ${e.message}`);
    }

    // ── Strategy 3: Fallback search links ─────────────────────────
    const finalData = {
        results: [
            {
                title: `Google: ${query}`,
                url: `https://www.google.com/search?q=${encodeURIComponent(query)}`,
                snippet: `Search results for "${query}" on Google`
            },
            {
                title: `Bing: ${query}`,
                url: `https://www.bing.com/search?q=${encodeURIComponent(query)}`,
                snippet: `Search results for "${query}" on Bing`
            }
        ],
        source: 'fallback'
    };
    searchCache.set(cacheKey, { data: finalData, timestamp: Date.now() });
    return finalData;
}

// ═══════════════════════════════════════════════════════════════════
// 🎯 extractSearchQuery
// ═══════════════════════════════════════════════════════════════════
function extractSearchQueryBasic(message) {
    let query = message;
    const prefixes = [
        /^(ابحث ?عن|ابحثلي ?عن|دور ?على|دورلي ?على|بحث ?عن)\s*/i,
        /^(search for|find info about|look up|find information about)\s*/i,
        /^(اديني معلومات عن|اعرف عن|اعرفلي عن)\s*/i
    ];
    for (const prefix of prefixes) query = query.replace(prefix, '');
    query = query.replace(/[؟?!.,،؛:]+/g, ' ').trim();
    if (query.length > 60) query = query.substring(0, 60).trim();
    if (query.length < 3) query = message.replace(/[؟?!.,،]/g, '').trim().substring(0, 40);
    return query;
}

export async function extractSearchQuery(message) {
    // 🎯 أولاً: حاول تستخرج الكويري مباشرة من كلام المستخدم بدون LLM
    // لأن المستخدم لما يقول "ابحث عن X" — هو عايز بالظبط X مش حاجة تانية!
    const directQuery = extractSearchQueryBasic(message);
    
    // لو طلع كويري واضح (مش قصير أوي) — استخدمه مباشرة بدون LLM
    if (directQuery && directQuery.length >= 5 && directQuery.length <= 80) {
        console.log(`[WebSearch] 🎯 Direct query extraction: "${directQuery}"`);
        return directQuery;
    }

    // Fallback: استخدم LLM بس مع تعليمات صارمة
    try {
        const { chatWithModel } = await import('./llm.js');
        const { MODELS } = await import('../config/models.config.js');
        const response = await chatWithModel(MODELS.FALLBACK, [
            { role: 'system', content: `You are a search query extractor. Extract EXACTLY what the user wants to search for.
RULES:
1. If the user mentions a specific product name, version, or technology — keep it EXACTLY as they said it
2. If the user says "latest version of X" — include "latest" and the EXACT name
3. NEVER substitute or change the user's search terms
4. Output ONLY the search query, nothing else
5. Keep the query in the SAME language the user used
6. Maximum 10 words` },
            { role: 'user', content: message }
        ], { max_tokens: 30, temperature: 0.0 });

        const query = response.trim().replace(/^["']|["']$/g, '');
        if (query && query.length >= 3 && query.length <= 80) {
            console.log(`[WebSearch] 🤖 LLM query: "${query}"`);
            return query;
        }
    } catch (e) {
        console.warn(`[WebSearch] ⚠️ LLM query extraction failed: ${e.message}`);
    }
    return directQuery || message.trim().substring(0, 50);
}

// ═══════════════════════════════════════════════════════════════════
// 📋 formatSearchResults
// ═══════════════════════════════════════════════════════════════════
export function formatSearchResults(searchData) {
    if (!searchData) return '';
    const results = searchData.results || searchData;
    if (!Array.isArray(results) || results.length === 0) return '';

    let formatted = '\n═══ [نتائج البحث من الإنترنت] ═══\n';
    formatted += `📡 المصدر: ${searchData.source || 'web'}\n\n`;

    for (let i = 0; i < results.length; i++) {
        const r = results[i];
        formatted += `📌 [${i + 1}] ${r.title || `Result ${i + 1}`}\n`;
        if (r.snippet) formatted += `   ${r.snippet.substring(0, 300)}\n`;
        if (r.url) formatted += `   🔗 ${r.url}\n`;
        formatted += '\n';
    }

    formatted += '═══ [/ نهاية نتائج البحث] ═══\n';
    return formatted;
}

// ═══════════════════════════════════════════════════════════════════
// 🚀 smartSearch — Full pipeline
// ═══════════════════════════════════════════════════════════════════
export async function smartSearch(userMessage, isDeep = false) {
    if (!isDeep && !shouldSearch(userMessage)) {
        return { needed: false, query: null, results: null, formatted: '' };
    }

    let resultsData = null;
    let queryUsed = null;
    let fetchResult = null;

    // 1. URL detected → fetch its content
    const url = extractURL(userMessage);
    if (url) {
        console.log(`[WebSearch] 🔗 URL found: ${url}`);
        fetchResult = await webFetch(url);
    }

    // 2. Extract query and search
    let query = await extractSearchQuery(userMessage);
    if (isDeep && (!query || query.length < 3)) query = userMessage.trim().substring(0, 50);

    if (query && query.length > 2 && !userMessage.startsWith('http')) {
        if (isDeep) {
            const results1 = await webSearch(query, 5);
            const techKeywords = TECH_CONTEXT_TRIGGERS.filter(k => query.toLowerCase().includes(k));
            let results2 = null;
            if (techKeywords.length > 0) {
                results2 = await webSearch(`${techKeywords.join(' ')} latest ${query}`, 3);
            }
            resultsData = results1 || { results: [] };
            if (results2?.results) {
                resultsData.results = [...(resultsData.results || []), ...results2.results];
            }
        } else {
            resultsData = await webSearch(query, 5);
        }
        queryUsed = query;
    }

    // 3. Format with date
    const now = new Date();
    const dateStr = now.toLocaleDateString('ar-EG', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    let hijriStr = '١٤٤٧ هـ';
    try {
        hijriStr = new Intl.DateTimeFormat('ar-SA-u-ca-islamic', { day: 'numeric', month: 'long', year: 'numeric' }).format(now);
    } catch (e) {}

    let formatted = `\n═══ [بيانات من الإنترنت] ═══\n`;
    formatted += `📅 التاريخ: ${dateStr}\n`;
    formatted += `🌙 الهجري: ${hijriStr}\n\n`;

    if (fetchResult) {
        formatted += `📄 [محتوى الرابط: ${fetchResult.title || url}]\n`;
        formatted += `🔗 ${url}\n`;
        formatted += `📝 المحتوى:\n${fetchResult.content?.substring(0, 5000) || 'لا يمكن قراءة المحتوى'}\n\n---\n\n`;
    }

    if (resultsData) formatted += formatSearchResults(resultsData);

    formatted += '═══ [/ نهاية بيانات الويب] ═══\n';
    formatted += '💡 استخدم هذه البيانات الحديثة في إجابتك.\n';

    return {
        needed: true,
        query: queryUsed || url,
        results: resultsData,
        fetchResult,
        formatted,
        image: fetchResult?.image || null, // 🖼️ Pass image base64 if found
        resultsCount: (resultsData?.results?.length || 0) + (fetchResult ? 1 : 0)
    };
}

// ─── Helpers ──────────────────────────────────────────────────────
function extractTextFromHTML(html) {
    return html
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<style[\s\S]*?<\/style>/gi, '')
        .replace(/<nav[\s\S]*?<\/nav>/gi, '')
        .replace(/<footer[\s\S]*?<\/footer>/gi, '')
        .replace(/<header[\s\S]*?<\/header>/gi, '')
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/\s{2,}/g, ' ').trim();
}

function extractTitle(html) {
    const match = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    return match ? match[1].trim() : 'Untitled';
}

function extractTitleFromText(text) {
    return text.split('\n').find(l => l.trim().length > 3)?.trim().substring(0, 80) || 'Untitled';
}

function extractImage(html, baseUrl) {
    let match = html.match(/<meta[^>]*property=["']og:image["'][^>]*content=["']([^"']+)["']/i);
    if (!match) match = html.match(/<meta[^>]*content=["']([^"']+)["'][^>]*property=["']og:image["']/i);
    if (!match) match = html.match(/<img[^>]*src=["']([^"']+)["']/i);
    
    if (match && match[1]) {
        let imgUrl = match[1];
        if (imgUrl.startsWith('data:')) return null; // Skip data URIs
        if (imgUrl.startsWith('//')) imgUrl = 'https:' + imgUrl;
        else if (imgUrl.startsWith('/')) {
            try {
                const base = new URL(baseUrl);
                imgUrl = `${base.origin}${imgUrl}`;
            } catch (e) {}
        } else if (!imgUrl.startsWith('http')) {
             try {
                const base = new URL(baseUrl);
                imgUrl = `${base.origin}/${imgUrl}`;
            } catch (e) {}
        }
        return imgUrl;
    }
    return null;
}

async function fetchImageAsBase64(imgUrl) {
    try {
        const response = await fetch(imgUrl, { signal: AbortSignal.timeout(5000) });
        if (response.ok) {
            const arrayBuffer = await response.arrayBuffer();
            return Buffer.from(arrayBuffer).toString('base64');
        }
    } catch (e) {}
    return null;
}

// ─── Cache Management ─────────────────────────────────────────────
export function clearSearchCache() {
    searchCache.clear();
    console.log('[WebSearch] 🧹 Cache cleared');
}

console.log(`🌐 WebSearch Engine loaded | Enabled: ${WEB_SEARCH_ENABLED}`);
