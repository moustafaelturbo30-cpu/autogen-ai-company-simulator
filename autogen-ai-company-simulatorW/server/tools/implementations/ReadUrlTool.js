// server/tools/implementations/ReadUrlTool.js
// ═══════════════════════════════════════════════════════════════════
// 🌍 READ URL TOOL — Fetch and read web content
// Powered by Web Fetch Engine with multi-strategy fallback
// (allorigins proxy → direct fetch).
// ═══════════════════════════════════════════════════════════════════

import { BaseTool } from '../BaseTool.js';
import { webFetch } from '../../core/webSearch.js';

// ─── Constants ───────────────────────────────────────────────────────────────

const MAX_CONTENT_SIZE = 100_000;   // 100 KB — protect context window
const MAX_TITLE_LENGTH = 200;       // truncate long titles
const FETCH_TIMEOUT = 10_000;    // ms — abort slow requests

const BLOCKED_HOSTS = new Set([
	'localhost',
	'127.0.0.1',
	'0.0.0.0',
	'::1',
]);

// ─── Tool Definition ─────────────────────────────────────────────────────────

export class ReadUrlTool extends BaseTool {
	constructor() {
		super({
			name: 'read_url_content',

			description: [
				'Fetch and read content from any public URL.',
				'',
				'Supported content types:',
				'  • Documentation sites (React docs, MDN, etc.)',
				'  • API responses (JSON, XML)',
				'  • Articles and blog posts',
				'  • GitHub repositories and files',
				'  • Package registry pages (npm, PyPI)',
				'',
				'The tool automatically:',
				'  • Converts HTML to clean, readable text',
				'  • Extracts page titles',
				'  • Uses multiple fetch strategies (proxy + direct) for reliability',
				'',
				'⚠️  Limitations:',
				'  • For JavaScript-heavy interactive pages (SPAs, dashboards),',
				'    use the browser tool instead — this tool only reads the',
				'    initial HTML without executing JavaScript.',
				'  • Maximum content size: 100 KB (larger content is truncated).',
				'  • Does not support authentication or sessions.',
			].join('\n'),

			category: 'web',

			whenToUse: [
				'User provides a URL and asks for its content.',
				'After web_search returns a relevant link you need to read.',
				'To fetch documentation, API schemas, or README files.',
			].join('\n'),

			whenNotToUse: [
				'For interactive web apps that require JavaScript → use browser tool.',
				'For local files → use view_file.',
				'For searching the web → use search_web first to find URLs.',
			].join('\n'),

			parameters: {
				type: 'object',
				required: ['url'],
				properties: {
					url: {
						type: 'string',
						description:
							'Full URL to fetch (must start with http:// or https://). ' +
							'Examples: "https://react.dev", "https://api.github.com/repos/..."',
					},
				},
			},

			examples: [
				'// Read documentation\n' +
				'<tool_call name="read_url_content"> { "url": "https://react.dev" } </tool_call>',

				'// Fetch a GitHub API response\n' +
				'<tool_call name="read_url_content"> { "url": "https://api.github.com/repos/facebook/react" } </tool_call>',

				'// Read an npm package page\n' +
				'<tool_call name="read_url_content"> { "url": "https://www.npmjs.com/package/express" } </tool_call>',

				'// Read a blog post or article\n' +
				'<tool_call name="read_url_content"> { "url": "https://web.dev/articles/vitals" } </tool_call>',
			],
		});
	}

	// ─── Execute ─────────────────────────────────────────────────────────────

	async execute(params, context) {

		// ── Input validation ────────────────────────────────────────────────

		const urlString = (params.url ?? '').trim();

		if (!urlString) {
			return this._error("Missing required parameter 'url'.");
		}

		// ── URL parsing and security checks ─────────────────────────────────

		let url;
		try {
			url = new URL(urlString);
		} catch (err) {
			return this._error(
				`Invalid URL: "${urlString}".\n\n` +
				`Make sure it starts with http:// or https:// and is properly formatted.`
			);
		}

		if (!['http:', 'https:'].includes(url.protocol)) {
			return this._error(
				`Unsupported protocol: ${url.protocol}\n\n` +
				`Only http:// and https:// URLs are allowed.`
			);
		}

		if (BLOCKED_HOSTS.has(url.hostname)) {
			return this._error(
				`Blocked URL: "${url.hostname}" is not allowed.\n\n` +
				`Fetching from localhost or internal IPs is prohibited for security.`
			);
		}

		// Check for private IP ranges (192.168.x.x, 10.x.x.x, 172.16-31.x.x)
		if (this._isPrivateIP(url.hostname)) {
			return this._error(
				`Blocked URL: "${url.hostname}" appears to be a private IP address.\n\n` +
				`Fetching from internal network addresses is prohibited.`
			);
		}

		// ── Emit activity ───────────────────────────────────────────────────

		this._emitActivity(context, url.hostname);

		// ── Fetch the content with timeout ──────────────────────────────────

		let result;
		try {
			const fetchPromise = webFetch(urlString);
			const timeoutPromise = new Promise((_, reject) =>
				setTimeout(
					() => reject(new Error(`Request timed out after ${FETCH_TIMEOUT}ms`)),
					FETCH_TIMEOUT
				)
			);

			result = await Promise.race([fetchPromise, timeoutPromise]);
		} catch (err) {
			context.logger?.warn?.(
				`[ReadUrlTool] Failed to fetch "${urlString}": ${err.message}`
			);
			return this._error(
				`Failed to fetch content from "${urlString}".\n\n` +
				`Error: ${err.message}\n\n` +
				`The page may:\n` +
				`  • Be inaccessible or blocked\n` +
				`  • Require authentication\n` +
				`  • Need JavaScript to load (use browser tool instead)`
			);
		}

		// ── Validate result ─────────────────────────────────────────────────

		if (!result || !result.content) {
			return this._error(
				`No content retrieved from "${urlString}".\n\n` +
				`The page may be empty, require JavaScript, or be behind a paywall.`
			);
		}

		// ── Truncate large content ──────────────────────────────────────────

		let content = result.content;
		let truncated = false;

		if (content.length > MAX_CONTENT_SIZE) {
			content = content.substring(0, MAX_CONTENT_SIZE);
			truncated = true;
		}

		// ── Format response ─────────────────────────────────────────────────

		const title = result.title
			? result.title.substring(0, MAX_TITLE_LENGTH)
			: null;

		const lines = [
			`🌍 Content from: ${urlString}`,
		];

		if (title) {
			lines.push(`📌 Title: ${title}${title.length === MAX_TITLE_LENGTH ? '…' : ''}`);
		}

		lines.push(
			`📏 Size: ${result.content.length.toLocaleString()} chars ` +
			`(fetched via ${result.source || 'proxy'})`
		);

		if (truncated) {
			lines.push(
				`\n⚠️  Content truncated to ${MAX_CONTENT_SIZE.toLocaleString()} chars ` +
				`to protect context window.`
			);
		}

		lines.push('', content);

		return {
			success: true,
			output: lines.join('\n'),
		};
	}

	// ─── Security helpers ────────────────────────────────────────────────────

	/**
	 * Check if a hostname is a private IP address.
	 * Returns true for 192.168.x.x, 10.x.x.x, 172.16-31.x.x ranges.
	 */
	_isPrivateIP(hostname) {
		// IPv4 regex for private ranges
		const privateIPv4 = /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/;
		return privateIPv4.test(hostname);
	}

	// ─── Helpers ─────────────────────────────────────────────────────────────

	/**
	 * Emit a lightweight UI activity event (best-effort — never throws).
	 */
	_emitActivity(context, hostname) {
		try {
			context.sendSSE?.({
				type: 'agent_web_search',
				agentId: context.agentId,
				agentName: context.agentName,
				query: hostname,
				label: `📄 Reading: ${hostname}`,
			});
		} catch (err) {
			context.logger?.warn?.(
				`[ReadUrlTool] Failed to emit SSE: ${err.message}`
			);
		}
	}

	/**
	 * Uniform error response shape.
	 */
	_error(message) {
		return { success: false, output: message };
	}
}
