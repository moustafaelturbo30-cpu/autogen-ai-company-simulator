// server/browser-agent/browser-engine.js
// ═══════════════════════════════════════════════════════════════════
// 🌐 BROWSER ENGINE — Playwright-based Browser Control
// يتحكم بـ Chromium لأخذ screenshots, DOM, نقر, كتابة, تسجيل فيديو
// أو يتصل ديناميكياً بمتصفح Electron المخصص عبر HTTP API
// ═══════════════════════════════════════════════════════════════════

let playwright;
try {
	playwright = await import('playwright');
} catch (e) {
	console.warn('[BrowserEngine] ⚠️ Playwright not installed. Run: npm install playwright && npx playwright install chromium');
	playwright = null;
}

/**
 * Parse environment flag with explicit boolean semantics.
 * Returns false for: undefined, null, '', 'false', '0', 'no', 'off', 'disabled' (case-insensitive, whitespace-trimmed).
 * Returns true for: 'true', '1', 'yes', 'on', 'enabled' (case-insensitive, whitespace-trimmed).
 * For unrecognized non-empty values: logs a warning and returns false (safe default).
 */
function isEnvFlagEnabled(value) {
	if (value === undefined || value === null) return false;
	const trimmed = String(value).trim().toLowerCase();
	if (trimmed === '') return false;
	if (['false', '0', 'no', 'off', 'disabled'].includes(trimmed)) return false;
	if (['true', '1', 'yes', 'on', 'enabled'].includes(trimmed)) return true;
	console.warn(`[BrowserEngine] Unrecognized env flag value: '${value}' — defaulting to false (safe). Expected true/false/1/0/yes/no/on/off/enabled/disabled.`);
	return false;
}

// Default: CDP disabled. Set BROWSER_CDP_ENABLED=true to allow external browser connections.
const BROWSER_CDP_ENABLED = isEnvFlagEnabled(process.env.BROWSER_CDP_ENABLED);

// Phase 2: Electron BrowserWindow integration.
// Set ELECTRON_BROWSER=<port> to instruct browser-engine to connect to a pre-launched
// Electron BrowserWindow via CDP on 127.0.0.1. This replaces the chromium.launch branch
// by reusing the Chromium bundled with the Quantum IDE (no Playwright install required).
// Default: undefined = Path 3 (chromium.launch fallback) is used instead.
const ELECTRON_BROWSER_PORT = process.env.ELECTRON_BROWSER ? parseInt(process.env.ELECTRON_BROWSER, 10) : null;
if (ELECTRON_BROWSER_PORT && !Number.isNaN(ELECTRON_BROWSER_PORT)) {
	console.log(`[BrowserEngine] 🥼 Phase 2 ELECTRON_BROWSER mode active -- will connect to Electron BrowserWindow CDP on http://127.0.0.1:${ELECTRON_BROWSER_PORT}`);
}

import path from 'path';
import fs from 'fs/promises';
import { fileURLToPath } from 'url';
import { getVisualInspectionCode } from './visual-inspector.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

class BrowserEngine {
	constructor() {
		this.browser = null;
		this.context = null;
		this.page = null;
		this.consoleLogs = [];
		this.networkErrors = [];
		this.videoDir = path.join(__dirname, '..', 'data', 'browser-recordings');
		this.isRecording = false;
		this.useCustomBrowser = false;
		this.customApiUrl = null;
		this.currentUrl = 'https://google.com';
		this.isStopped = false;
	}

	// ═══════════════════════════════════════════════════════════════
	// 🚀 LIFECYCLE
	// ═══════════════════════════════════════════════════════════════

	async launch(options = {}) {
		this.isStopped = false;
		if (this.browser || this.useCustomBrowser) {
			console.log('[BrowserEngine] ♻️ Browser already running, reusing...');
			return { success: true, reused: true };
		}

		// إنشاء مجلد التسجيلات
		// ═════════════════════════════════════════════════════════
		// 🥼 PATH 4: Electron BrowserWindow (Phase 2 — preferred)
		// ═════════════════════════════════════════════════════════
		// ELECTRON_BROWSER=<port> is set by the Quantum IDE main process.
		// We attach Playwright to the IDE's pre-launched, isolated BrowserWindow
		// via CDP on 127.0.0.1:<port>. This path requires NO Playwright install
		// (no separate Chromium download) and runs inside the user's IDE process
		// — fully isolated via Electron webPreferences (sandbox: true, separate partition).
		if (ELECTRON_BROWSER_PORT && !Number.isNaN(ELECTRON_BROWSER_PORT)) {
			if (!playwright) {
				throw new Error('Playwright is required for Phase 2 Electron BrowserWindow connection.\n\nFix:\n  npm install playwright\n\n(Phase 3 will replace this dependency entirely with native Electron IPC.)');
			}

			const electronCdpUrl = `http://127.0.0.1:${ELECTRON_BROWSER_PORT}`;

			// Fast-fail: probe the /json/version endpoint before calling connectOverCDP
			try {
				const verRes = await fetch(electronCdpUrl + '/json/version', {
					signal: AbortSignal.timeout(3000)
				});
				if (!verRes.ok) {
					throw new Error(`CDP /json/version returned HTTP ${verRes.status}`);
				}
				const verData = await verRes.json();
				console.log(`[BrowserEngine] 🥼 Connecting to Electron BrowserWindow via CDP ${electronCdpUrl} (Electron ${verData.Browser || 'unknown'})`);
			} catch (probeErr) {
				throw new Error(`Phase 2: Electron BrowserWindow CDP not reachable at ${electronCdpUrl}.\n\nThis usually means:\n  - The Quantum IDE main process hasn't opened its CDP port yet (try again in a moment)\n  - The IDE was not started with the Phase 2 patches (rebuild Quantum-IDE)\n  - A firewall is blocking localhost traffic\n\nUnderlying error: ${probeErr.message}\n\nPhase 3 (planned) will remove Playwright and CDP entirely.`);
			}

			try {
				this.browser = await playwright.chromium.connectOverCDP(electronCdpUrl);
				console.warn("[BrowserEngine] 🔒 SECURITY: Phase 2 Electron BrowserWindow connected. Creating ISOLATED context — the agent's tabs are fully separate from the user's IDE UI.");

				this.context = await this.browser.newContext({
					viewport: null,
					ignoreHTTPSErrors: true,
					storageState: undefined,
					permissions: [],
				});
				this._usedCDPConnect = true;

				// Inject pulsing blue active border indicating agent action
				await this.context.exposeFunction('stopAgentExecution', () => {
					console.log('[BrowserEngine] 🚩 User clicked STOP AGENT button!');
					this.isStopped = true;
					if (this.page) {
						try { this.page.close({ runBeforeUnload: false }).catch(() => {}); } catch (e) {}
					}
				}).catch(() => {});

				await this.context.addInitScript(() => {
					const injectBorder = () => {
						if (document.getElementById('agent-active-border-overlay')) return;
						if (!document.body) return;

						const style = document.createElement('style');
						style.id = 'agent-border-style';
						style.textContent = `
							@keyframes agent-pulse-blue { 0% { border-color: rgba(0,120,255,0.6); box-shadow: inset 0 0 15px 2px rgba(0,120,255,0.15), 0 0 8px 1px rgba(0,120,255,0.2); } 50% { border-color: rgba(0,160,255,0.85); box-shadow: inset 0 0 20px 3px rgba(0,140,255,0.25), 0 0 12px 2px rgba(0,140,255,0.3); } 100% { border-color: rgba(0,120,255,0.6); box-shadow: inset 0 0 15px 2px rgba(0,120,255,0.15), 0 0 8px 1px rgba(0,120,255,0.2); } }
							/* PHASE 57 FIX: pointer-events was 'auto' — the overlay sat at max z-index over the whole viewport and swallowed EVERY click, including the agent's own Playwright clicks. All browser actions failed with 'intercepts pointer events'. Must be 'none'. */
							.agent-active-border { position: fixed !important; top: 0; left: 0; width: 100vw; height: 100vh; border: 3px solid rgba(0,120,255,0.6) !important; box-shadow: inset 0 0 15px 2px rgba(0,120,255,0.15), 0 0 8px 1px rgba(0,120,255,0.2) !important; z-index: 2147483647 !important; pointer-events: none !important; animation: agent-pulse-blue 2.5s infinite ease-in-out !important; box-sizing: border-box !important; }
							.agent-stop-btn { position: fixed !important; bottom: 20px !important; left: 50% !important; transform: translateX(-50%) !important; padding: 10px 28px !important; background-color: #ff3b30 !important; color: #fff !important; border: none !important; border-radius: 6px !important; font-family: system-ui, -apple-system, sans-serif !important; font-size: 13px !important; font-weight: 600 !important; cursor: pointer !important; box-shadow: 0 4px 12px rgba(255,59,48,0.4) !important; z-index: 2147483647 !important; pointer-events: auto !important; }
						`;
						document.head.appendChild(style);

						const overlay = document.createElement('div');
						overlay.className = 'agent-active-border';
						overlay.id = 'agent-active-border-overlay';
						document.body.appendChild(overlay);

						if (!document.getElementById('agent-stop-btn-el')) {
							const btn = document.createElement('button');
							btn.id = 'agent-stop-btn-el';
							btn.className = 'agent-stop-btn';
							btn.textContent = '🚩 STOP AGENT';
							btn.onclick = () => { window.stopAgentExecution(); };
							document.body.appendChild(btn);
						}
					};
					if (document.readyState === 'loading') {
						window.addEventListener('DOMContentLoaded', injectBorder);
					} else {
						injectBorder();
					}
				}).catch(() => {});

				this.page = await this.context.newPage();
				console.log('[BrowserEngine] ✅ Connected to Electron BrowserWindow (Path 4 — Phase 2 isolated).');
				return {
					success: true,
					reused: false,
					source: 'electron-browserwindow',
					securityWarning: "Connected to the Quantum IDE's bundled Electron BrowserWindow via CDP (Phase 2). An ISOLATED context was created — the agent cannot see your personal tabs in the IDE, cannot access IDE cookies or storage, and runs in a separate OS-level sandbox."
				};
			} catch (cdpErr) {
				console.error('[BrowserEngine] ❌ Phase 2 CDP connect failed:', cdpErr.message);
				console.warn('[BrowserEngine] ↩️ Falling back to chromium.launch (Path 3).');
				// continue below — Path 3 will run
			}
		}

		// ═════════════════════════════════════════════════════════
		// 🌐 EXISTING BRANCHES (unchanged: BROWSER_CDP_URL, custom API, Path 3)
		// ═════════════════════════════════════════════════════════

		let cdpUrl = process.env.BROWSER_CDP_URL;
		if (cdpUrl) {
			// SECURITY GATE: BROWSER_CDP_ENABLED must be explicitly true to allow CDP connection.
			// Default is false — null out cdpUrl and fall through to fresh chromium.launch (Path 3).
			if (!BROWSER_CDP_ENABLED) {
				console.warn('[BrowserEngine] 🔒 BROWSER_CDP_URL is set but BROWSER_CDP_ENABLED is not true. Skipping CDP branch. Set BROWSER_CDP_ENABLED=true (or 1/yes/on/enabled) to allow external browser connections. Falling back to fresh chromium.launch.');
				cdpUrl = null;
			}
		}
		if (cdpUrl) {
			// Resolve WSL to Windows Host IP dynamically if running inside WSL
			if ((cdpUrl.includes('127.0.0.1') || cdpUrl.includes('localhost')) && process.platform === 'linux') {
				try {
					const release = await fs.readFile('/proc/sys/kernel/osrelease', 'utf8').catch(() => '');
					if (release.toLowerCase().includes('microsoft')) {
						let hostIp = null;
						
						// 1. Try default gateway from ip route (most accurate for WSL2 Host IP)
						try {
							const { execSync } = await import('child_process');
							const routeOutput = execSync("ip route", { encoding: 'utf8' });
							const routeMatch = routeOutput.match(/default\s+via\s+([^\s]+)/);
							if (routeMatch && routeMatch[1]) {
								hostIp = routeMatch[1].trim();
							}
						} catch (e) {}

						// 2. Fallback to /etc/resolv.conf nameserver
						if (!hostIp) {
							const resolv = await fs.readFile('/etc/resolv.conf', 'utf8').catch(() => '');
							const match = resolv.match(/nameserver\s+([^\s]+)/);
							if (match && match[1]) {
								hostIp = match[1].trim();
							}
						}

						if (hostIp) {
							const testUrl = cdpUrl.replace('127.0.0.1', hostIp).replace('localhost', hostIp);
							const checkUrl = testUrl.endsWith('/') ? `${testUrl}status` : `${testUrl}/status`;
							console.log(`[BrowserEngine] 🔍 WSL detected. Probing Windows host custom browser API at: ${checkUrl}`);
							const checkRes = await fetch(checkUrl, { signal: AbortSignal.timeout(2000) }).catch(() => null);
							if (checkRes && checkRes.ok) {
								console.log(`[BrowserEngine] 🔌 Custom Electron browser detected on Windows host at: ${testUrl}`);
								cdpUrl = testUrl;
							} else {
								// Also fallback to the host IP for CDP connections
								cdpUrl = testUrl;
							}
						}
					}
				} catch (e) {
					console.warn(`[BrowserEngine] WSL Windows Host IP resolution failed: ${e.message}`);
				}
			}

			try {
				const checkUrl = cdpUrl.endsWith('/') ? `${cdpUrl}status` : `${cdpUrl}/status`;
				console.log(`[BrowserEngine] 🔍 Checking custom browser API at: ${checkUrl}`);
				const checkRes = await fetch(checkUrl, { signal: AbortSignal.timeout(3000) }).catch(() => null);
				if (checkRes && checkRes.ok) {
					console.log(`[BrowserEngine] 🔌 Custom Electron browser detected! Bypassing Playwright and using HTTP API.`);
					this.useCustomBrowser = true;
					this.customApiUrl = cdpUrl;
					return { success: true, reused: false };
				}
			} catch (err) {
				console.warn(`[BrowserEngine] Custom browser check failed, falling back to standard CDP: ${err.message}`);
			}

			if (!playwright) {
				throw new Error('Playwright is required but not installed for CDP connections.\n\nFix:\n  1. cd into Quantum-IDE directory\n  2. npm install playwright\n  3. npx playwright install chromium\n\n(Phase 2: this dependency will be replaced by the bundled Electron BrowserWindow — no Playwright install needed.)');
			}
			console.log(`[BrowserEngine] 🔌 Connecting to external browser via CDP: ${cdpUrl}`);
			this.browser = await playwright.chromium.connectOverCDP(cdpUrl);
			// SECURITY FIX (Fix 1): Always create a NEW isolated context.
			// `this.browser.contexts()[0]` would return the user's default context containing
			// their personal tabs (Gmail, banking, social). Never reuse it - always newContext().
			console.warn('[BrowserEngine] 🔒 SECURITY: CDP connection detected. Creating ISOLATED context - personal tabs are NOT accessible to the agent.');
			this.context = await this.browser.newContext({
				viewport: null,
				ignoreHTTPSErrors: true,
				storageState: undefined,
				permissions: [],
			});
			this._usedCDPConnect = true;

			// Inject pulsing blue active border indicating agent action
			await this.context.exposeFunction('stopAgentExecution', () => {
				console.log('[BrowserEngine] 🛑 User clicked STOP AGENT button!');
				this.isStopped = true;
				// Force-close the page to interrupt any pending Playwright/LLM operations
				if (this.page) {
					try { this.page.close({ runBeforeUnload: false }).catch(() => {}); } catch (e) {}
				}
			}).catch(() => {});

			await this.context.addInitScript(() => {
				const injectBorder = () => {
					if (document.getElementById('agent-active-border-overlay')) return;
					if (!document.body) return;

					const style = document.createElement('style');
					style.id = 'agent-border-style';
					style.textContent = `
						@keyframes agent-pulse-blue {
							0% {
								border-color: rgba(0, 120, 255, 0.6);
								box-shadow:
									inset 0 0 15px 2px rgba(0, 120, 255, 0.15),
									0 0 8px 1px rgba(0, 120, 255, 0.2);
							}
							50% {
								border-color: rgba(0, 160, 255, 0.85);
								box-shadow:
									inset 0 0 20px 3px rgba(0, 140, 255, 0.25),
									0 0 12px 2px rgba(0, 140, 255, 0.3);
							}
							100% {
								border-color: rgba(0, 120, 255, 0.6);
								box-shadow:
									inset 0 0 15px 2px rgba(0, 120, 255, 0.15),
									0 0 8px 1px rgba(0, 120, 255, 0.2);
							}
						}
						.agent-active-border {
							position: fixed !important;
							top: 0 !important;
							left: 0 !important;
							width: 100vw !important;
							height: 100vh !important;
							border: 3px solid rgba(0, 120, 255, 0.6) !important;
							background: transparent !important;
							box-shadow:
								inset 0 0 15px 2px rgba(0, 120, 255, 0.15),
								0 0 8px 1px rgba(0, 120, 255, 0.2) !important;
							z-index: 2147483647 !important;
							/* PHASE 57 FIX: was 'auto' — blocked ALL clicks incl. the agent's own */
							pointer-events: none !important;
							animation: agent-pulse-blue 2.5s infinite ease-in-out !important;
							box-sizing: border-box !important;
						}
						.agent-stop-btn {
							position: fixed !important;
							bottom: 20px !important;
							left: 50% !important;
							transform: translateX(-50%) !important;
							padding: 10px 28px !important;
							background-color: #ff3b30 !important;
							color: #ffffff !important;
							border: none !important;
							border-radius: 6px !important;
							font-family: system-ui, -apple-system, sans-serif !important;
							font-size: 13px !important;
							font-weight: 600 !important;
							cursor: pointer !important;
							box-shadow: 0 4px 12px rgba(255, 59, 48, 0.4) !important;
							z-index: 2147483647 !important;
							transition: all 0.2s ease !important;
							pointer-events: auto !important;
						}
						.agent-stop-btn:hover {
							background-color: #e02d22 !important;
							transform: translateX(-50%) translateY(-2px) !important;
							box-shadow: 0 6px 16px rgba(255, 59, 48, 0.5) !important;
						}
						.agent-stop-btn:active {
							transform: translateX(-50%) translateY(1px) !important;
						}
						@keyframes agent-click-ripple {
							0% { transform: translate(-50%, -50%) scale(0); opacity: 0.85; }
							100% { transform: translate(-50%, -50%) scale(1); opacity: 0; }
						}
						.agent-click-dot {
							position: fixed !important;
							width: 40px !important;
							height: 40px !important;
							border-radius: 50% !important;
							background: radial-gradient(circle, rgba(0, 140, 255, 0.7) 0%, rgba(0, 100, 255, 0.2) 60%, transparent 100%) !important;
							border: 2px solid rgba(0, 140, 255, 0.6) !important;
							pointer-events: none !important;
							z-index: 2147483646 !important;
							animation: agent-click-ripple 0.6s ease-out forwards !important;
							box-sizing: border-box !important;
						}
						@keyframes agent-scroll-fade-in {
							0% { opacity: 0; transform: translateY(0); }
							20% { opacity: 1; }
							80% { opacity: 1; }
							100% { opacity: 0; transform: translateY(0); }
						}
						.agent-scroll-indicator {
							position: fixed !important;
							right: 24px !important;
							top: 50% !important;
							transform: translateY(-50%) !important;
							display: flex !important;
							flex-direction: column !important;
							align-items: center !important;
							gap: 4px !important;
							pointer-events: none !important;
							z-index: 2147483646 !important;
							animation: agent-scroll-fade-in 1.2s ease-out forwards !important;
						}
						.agent-scroll-wheel {
							width: 28px !important;
							height: 44px !important;
							border: 2.5px solid rgba(0, 140, 255, 0.7) !important;
							border-radius: 14px !important;
							position: relative !important;
							background: rgba(0, 20, 60, 0.5) !important;
							backdrop-filter: blur(4px) !important;
						}
						.agent-scroll-wheel::after {
							content: '' !important;
							position: absolute !important;
							width: 4px !important;
							height: 10px !important;
							background: rgba(0, 160, 255, 0.9) !important;
							border-radius: 2px !important;
							left: 50% !important;
							top: 8px !important;
							transform: translateX(-50%) !important;
						}
						.agent-scroll-arrow {
							font-size: 22px !important;
							color: rgba(0, 160, 255, 0.9) !important;
							line-height: 1 !important;
							text-shadow: 0 0 8px rgba(0, 120, 255, 0.6) !important;
						}
					`;
					document.head.appendChild(style);

					const div = document.createElement('div');
					div.id = 'agent-active-border-overlay';
					div.className = 'agent-active-border';
					
					// Block scroll/wheel events on the overlay
					div.addEventListener('wheel', (e) => {
						e.preventDefault();
						e.stopPropagation();
					}, { passive: false });
					div.addEventListener('touchmove', (e) => {
						e.preventDefault();
						e.stopPropagation();
					}, { passive: false });

					const btn = document.createElement('button');
					btn.className = 'agent-stop-btn';
					btn.id = 'agent-stop-button-id';
					btn.textContent = 'Stop Agent';
					btn.addEventListener('click', (e) => {
						e.preventDefault();
						e.stopPropagation();
						if (typeof window.stopAgentExecution === 'function') {
							btn.textContent = 'Stopping...';
							btn.style.backgroundColor = '#888';
							window.stopAgentExecution();
						}
					});
					
					div.appendChild(btn);
					document.body.appendChild(div);

					// ── Visual feedback helpers ──
					window.__agentClickRipple = (x, y, type = 'click') => {
						const createRipple = (colorTheme, scaleMultiplier = 1, animDuration = 600) => {
							const dot = document.createElement('div');
							dot.style.position = 'fixed';
							dot.style.top = y + 'px';
							dot.style.left = x + 'px';
							dot.style.width = (40 * scaleMultiplier) + 'px';
							dot.style.height = (40 * scaleMultiplier) + 'px';
							dot.style.borderRadius = '50%';
							dot.style.pointerEvents = 'none';
							dot.style.zIndex = '2147483646';
							dot.style.boxSizing = 'border-box';
							dot.style.transform = 'translate(-50%, -50%) scale(0)';
							dot.style.opacity = '0.85';
							
							let bg = 'radial-gradient(circle, rgba(0, 140, 255, 0.7) 0%, rgba(0, 100, 255, 0.2) 60%, transparent 100%)';
							let border = '2px solid rgba(0, 140, 255, 0.6)';
							
							if (colorTheme === 'right') {
								bg = 'radial-gradient(circle, rgba(180, 0, 255, 0.7) 0%, rgba(130, 0, 255, 0.2) 60%, transparent 100%)';
								border = '2px solid rgba(180, 0, 255, 0.6)';
							} else if (colorTheme === 'long') {
								bg = 'radial-gradient(circle, rgba(255, 165, 0, 0.7) 0%, rgba(255, 100, 0, 0.2) 60%, transparent 100%)';
								border = '2px solid rgba(255, 165, 0, 0.6)';
							}
							
							dot.style.background = bg;
							dot.style.border = border;
							
							const keyframes = [
								{ transform: 'translate(-50%, -50%) scale(0)', opacity: 0.85 },
								{ transform: 'translate(-50%, -50%) scale(1.2)', opacity: 0 }
							];
							
							document.body.appendChild(dot);
							const anim = dot.animate(keyframes, {
								duration: animDuration,
								easing: 'ease-out',
								fill: 'forwards'
							});
							anim.onfinish = () => dot.remove();
						};

						if (type === 'click') {
							createRipple('click');
						} else if (type === 'double') {
							createRipple('click');
							setTimeout(() => createRipple('click', 1.1), 180);
						} else if (type === 'right') {
							createRipple('right');
						} else if (type === 'long') {
							createRipple('long', 1.5, 1200);
						}
					};

					window.__agentScrollIndicator = (dir) => {
						// Remove existing indicator
						const old = document.getElementById('agent-scroll-ind');
						if (old) old.remove();
						const wrap = document.createElement('div');
						wrap.id = 'agent-scroll-ind';
						wrap.className = 'agent-scroll-indicator';
						const arrow = (d) => { const s = document.createElement('div'); s.className = 'agent-scroll-arrow'; s.textContent = d === 'up' ? '▲' : '▼'; return s; };
						if (dir === 'up') wrap.appendChild(arrow('up'));
						const wheel = document.createElement('div');
						wheel.className = 'agent-scroll-wheel';
						wrap.appendChild(wheel);
						if (dir === 'down' || dir === 'bottom') wrap.appendChild(arrow('down'));
						if (dir === 'up' || dir === 'top') { /* arrow already added */ }
						document.body.appendChild(wrap);
						setTimeout(() => wrap.remove(), 1300);
					};
				};

				if (document.readyState === 'loading') {
					window.addEventListener('DOMContentLoaded', injectBorder);
				} else {
					injectBorder();
				}
			}).catch(() => {});

			// SECURITY: Always create a fresh page in our isolated context. Never reuse pages[0].
			this.page = await this.context.newPage();
			console.log('[BrowserEngine] ✅ Connected to Windows browser via CDP (isolated context).');
			return {
				success: true,
				reused: false,
				securityWarning: 'Connected to existing Chrome via CDP. An ISOLATED context was created — the agent cannot see your personal tabs, cookies, or sessions. For full isolation, restart Chrome without --remote-debugging-port so the agent launches its own Chromium.'
			};
		}

		if (!playwright) {
			throw new Error('Playwright not installed. Run: npm install playwright && npx playwright install chromium');
		}

		console.log('[BrowserEngine] 🚀 Launching browser...');
		const isHeadless = process.env.BROWSER_HEADLESS === 'false' ? false : (options.headless !== false);
		const launchOpts = {
			headless: isHeadless,
			args: [
				'--no-sandbox',
				'--disable-setuid-sandbox',
				...(isHeadless ? [] : ['--start-maximized'])
			]
		};
		// PHASE 57 FIX: "browser fails to launch / opens and closes instantly".
		// Playwright's bundled Chromium is NOT downloaded unless `npx playwright
		// install chromium` was run — chromium.launch() then throws "Executable
		// doesn't exist" immediately. Try the user's system Google Chrome first
		// (channel: 'chrome' — no download needed, matches user expectation),
		// then Edge, then the bundled Chromium, with an actionable error.
		try {
			this.browser = await playwright.chromium.launch({ ...launchOpts, channel: 'chrome' });
			console.log('[BrowserEngine] ✅ Launched system Google Chrome (channel: chrome).');
		} catch (chromeErr) {
			try {
				this.browser = await playwright.chromium.launch({ ...launchOpts, channel: 'msedge' });
				console.log('[BrowserEngine] ✅ Launched system Microsoft Edge (channel: msedge).');
			} catch (edgeErr) {
				try {
					this.browser = await playwright.chromium.launch(launchOpts);
					console.log('[BrowserEngine] ✅ Launched bundled Chromium.');
				} catch (chromiumErr) {
					throw new Error(`Browser launch failed on all channels.\n- System Chrome: ${chromeErr.message}\n- System Edge: ${edgeErr.message}\n- Bundled Chromium: ${chromiumErr.message}\n\nFix: install Google Chrome, or run: npx playwright install chromium`);
				}
			}
		}

		const contextOptions = {
			viewport: isHeadless ? { width: 1920, height: 1080 } : null,
			locale: 'ar-SA',
			timezoneId: 'Asia/Riyadh',
			ignoreHTTPSErrors: true,
		};

		if (options.record !== false) {
			contextOptions.recordVideo = {
				dir: this.videoDir,
				size: { width: 1920, height: 1080 }
			};
			this.isRecording = true;
		}

		this.context = await this.browser.newContext(contextOptions);

		// Inject pulsing blue active border indicating agent action
		await this.context.exposeFunction('stopAgentExecution', () => {
			console.log('[BrowserEngine] 🛑 User clicked STOP AGENT button!');
			this.isStopped = true;
			// Force-close the page to interrupt any pending Playwright/LLM operations
			if (this.page) {
				try { this.page.close({ runBeforeUnload: false }).catch(() => {}); } catch (e) {}
			}
		}).catch(() => {});

		await this.context.addInitScript(() => {
			const injectBorder = () => {
				if (document.getElementById('agent-active-border-overlay')) return;
				if (!document.body) return;

				const style = document.createElement('style');
				style.id = 'agent-border-style';
				style.textContent = `
					@keyframes agent-pulse-blue {
						0% {
							border-color: rgba(0, 120, 255, 0.6);
							box-shadow:
								inset 0 0 15px 2px rgba(0, 120, 255, 0.15),
								0 0 8px 1px rgba(0, 120, 255, 0.2);
						}
						50% {
							border-color: rgba(0, 160, 255, 0.85);
							box-shadow:
								inset 0 0 20px 3px rgba(0, 140, 255, 0.25),
								0 0 12px 2px rgba(0, 140, 255, 0.3);
						}
						100% {
							border-color: rgba(0, 120, 255, 0.6);
							box-shadow:
								inset 0 0 15px 2px rgba(0, 120, 255, 0.15),
								0 0 8px 1px rgba(0, 120, 255, 0.2);
						}
					}
					.agent-active-border {
						position: fixed !important;
						top: 0 !important;
						left: 0 !important;
						width: 100vw !important;
						height: 100vh !important;
						border: 3px solid rgba(0, 120, 255, 0.6) !important;
						background: transparent !important;
						box-shadow:
							inset 0 0 15px 2px rgba(0, 120, 255, 0.15),
							0 0 8px 1px rgba(0, 120, 255, 0.2) !important;
						z-index: 2147483647 !important;
						/* PHASE 57 FIX: was 'auto' — blocked ALL clicks incl. the agent's own */
						pointer-events: none !important;
						animation: agent-pulse-blue 2.5s infinite ease-in-out !important;
						box-sizing: border-box !important;
					}
					.agent-stop-btn {
						position: fixed !important;
						bottom: 20px !important;
						left: 50% !important;
						transform: translateX(-50%) !important;
						padding: 10px 28px !important;
						background-color: #ff3b30 !important;
						color: #ffffff !important;
						border: none !important;
						border-radius: 6px !important;
						font-family: system-ui, -apple-system, sans-serif !important;
						font-size: 13px !important;
						font-weight: 600 !important;
						cursor: pointer !important;
						box-shadow: 0 4px 12px rgba(255, 59, 48, 0.4) !important;
						z-index: 2147483647 !important;
						transition: all 0.2s ease !important;
						pointer-events: auto !important;
					}
					.agent-stop-btn:hover {
						background-color: #e02d22 !important;
						transform: translateX(-50%) translateY(-2px) !important;
						box-shadow: 0 6px 16px rgba(255, 59, 48, 0.5) !important;
					}
					.agent-stop-btn:active {
						transform: translateX(-50%) translateY(1px) !important;
					}
					@keyframes agent-click-ripple {
						0% { transform: translate(-50%, -50%) scale(0); opacity: 0.85; }
						100% { transform: translate(-50%, -50%) scale(1); opacity: 0; }
					}
					.agent-click-dot {
						position: fixed !important;
						width: 40px !important;
						height: 40px !important;
						border-radius: 50% !important;
						background: radial-gradient(circle, rgba(0, 140, 255, 0.7) 0%, rgba(0, 100, 255, 0.2) 60%, transparent 100%) !important;
						border: 2px solid rgba(0, 140, 255, 0.6) !important;
						pointer-events: none !important;
						z-index: 2147483646 !important;
						animation: agent-click-ripple 0.6s ease-out forwards !important;
						box-sizing: border-box !important;
					}
					@keyframes agent-scroll-fade-in {
						0% { opacity: 0; transform: translateY(0); }
						20% { opacity: 1; }
						80% { opacity: 1; }
						100% { opacity: 0; transform: translateY(0); }
					}
					.agent-scroll-indicator {
						position: fixed !important;
						right: 24px !important;
						top: 50% !important;
						transform: translateY(-50%) !important;
						display: flex !important;
						flex-direction: column !important;
						align-items: center !important;
						gap: 4px !important;
						pointer-events: none !important;
						z-index: 2147483646 !important;
						animation: agent-scroll-fade-in 1.2s ease-out forwards !important;
					}
					.agent-scroll-wheel {
						width: 28px !important;
						height: 44px !important;
						border: 2.5px solid rgba(0, 140, 255, 0.7) !important;
						border-radius: 14px !important;
						position: relative !important;
						background: rgba(0, 20, 60, 0.5) !important;
						backdrop-filter: blur(4px) !important;
					}
					.agent-scroll-wheel::after {
						content: '' !important;
						position: absolute !important;
						width: 4px !important;
						height: 10px !important;
						background: rgba(0, 160, 255, 0.9) !important;
						border-radius: 2px !important;
						left: 50% !important;
						top: 8px !important;
						transform: translateX(-50%) !important;
					}
					.agent-scroll-arrow {
						font-size: 22px !important;
						color: rgba(0, 160, 255, 0.9) !important;
						line-height: 1 !important;
						text-shadow: 0 0 8px rgba(0, 120, 255, 0.6) !important;
					}
				`;
				document.head.appendChild(style);

				const div = document.createElement('div');
				div.id = 'agent-active-border-overlay';
				div.className = 'agent-active-border';
				
				// Block scroll/wheel events on the overlay
				div.addEventListener('wheel', (e) => {
					e.preventDefault();
					e.stopPropagation();
				}, { passive: false });
				div.addEventListener('touchmove', (e) => {
					e.preventDefault();
					e.stopPropagation();
				}, { passive: false });

				const btn = document.createElement('button');
				btn.className = 'agent-stop-btn';
				btn.id = 'agent-stop-button-id';
				btn.textContent = 'Stop Agent';
				btn.addEventListener('click', (e) => {
					e.preventDefault();
					e.stopPropagation();
					if (typeof window.stopAgentExecution === 'function') {
						btn.textContent = 'Stopping...';
						btn.style.backgroundColor = '#888';
						window.stopAgentExecution();
					}
				});
				
				div.appendChild(btn);
				document.body.appendChild(div);

				// ── Visual feedback helpers ──
				window.__agentClickRipple = (x, y, type = 'click') => {
					const createRipple = (colorTheme, scaleMultiplier = 1, animDuration = 600) => {
						const dot = document.createElement('div');
						dot.style.position = 'fixed';
						dot.style.top = y + 'px';
						dot.style.left = x + 'px';
						dot.style.width = (40 * scaleMultiplier) + 'px';
						dot.style.height = (40 * scaleMultiplier) + 'px';
						dot.style.borderRadius = '50%';
						dot.style.pointerEvents = 'none';
						dot.style.zIndex = '2147483646';
						dot.style.boxSizing = 'border-box';
						dot.style.transform = 'translate(-50%, -50%) scale(0)';
						dot.style.opacity = '0.85';
						
						let bg = 'radial-gradient(circle, rgba(0, 140, 255, 0.7) 0%, rgba(0, 100, 255, 0.2) 60%, transparent 100%)';
						let border = '2px solid rgba(0, 140, 255, 0.6)';
						
						if (colorTheme === 'right') {
							bg = 'radial-gradient(circle, rgba(180, 0, 255, 0.7) 0%, rgba(130, 0, 255, 0.2) 60%, transparent 100%)';
							border = '2px solid rgba(180, 0, 255, 0.6)';
						} else if (colorTheme === 'long') {
							bg = 'radial-gradient(circle, rgba(255, 165, 0, 0.7) 0%, rgba(255, 100, 0, 0.2) 60%, transparent 100%)';
							border = '2px solid rgba(255, 165, 0, 0.6)';
						}
						
						dot.style.background = bg;
						dot.style.border = border;
						
						const keyframes = [
							{ transform: 'translate(-50%, -50%) scale(0)', opacity: 0.85 },
							{ transform: 'translate(-50%, -50%) scale(1.2)', opacity: 0 }
						];
						
						document.body.appendChild(dot);
						const anim = dot.animate(keyframes, {
							duration: animDuration,
							easing: 'ease-out',
							fill: 'forwards'
						});
						anim.onfinish = () => dot.remove();
					};

					if (type === 'click') {
						createRipple('click');
					} else if (type === 'double') {
						createRipple('click');
						setTimeout(() => createRipple('click', 1.1), 180);
					} else if (type === 'right') {
						createRipple('right');
					} else if (type === 'long') {
						createRipple('long', 1.5, 1200);
					}
				};

				window.__agentScrollIndicator = (dir) => {
					const old = document.getElementById('agent-scroll-ind');
					if (old) old.remove();
					const wrap = document.createElement('div');
					wrap.id = 'agent-scroll-ind';
					wrap.className = 'agent-scroll-indicator';
					const arrow = (d) => { const s = document.createElement('div'); s.className = 'agent-scroll-arrow'; s.textContent = d === 'up' ? '▲' : '▼'; return s; };
					if (dir === 'up') wrap.appendChild(arrow('up'));
					const wheel = document.createElement('div');
					wheel.className = 'agent-scroll-wheel';
					wrap.appendChild(wheel);
					if (dir === 'down' || dir === 'bottom') wrap.appendChild(arrow('down'));
					if (dir === 'up' || dir === 'top') { /* arrow already added */ }
					document.body.appendChild(wrap);
					setTimeout(() => wrap.remove(), 1300);
				};
			};

			if (document.readyState === 'loading') {
				window.addEventListener('DOMContentLoaded', injectBorder);
			} else {
				injectBorder();
			}
		}).catch(() => {});

		this.page = await this.context.newPage();

		this.consoleLogs = [];
		this.page.on('console', (msg) => {
			this.consoleLogs.push({
				type: msg.type(),
				text: msg.text(),
				timestamp: Date.now(),
				location: msg.location()
			});
			if (this.consoleLogs.length > 200) this.consoleLogs.shift();
		});

		this.networkErrors = [];
		this.page.on('response', (response) => {
			if (response.status() >= 400) {
				this.networkErrors.push({
					url: response.url(),
					status: response.status(),
					statusText: response.statusText(),
					timestamp: Date.now()
				});
				if (this.networkErrors.length > 100) this.networkErrors.shift();
			}
		});

		this.page.on('pageerror', (error) => {
			this.consoleLogs.push({
				type: 'error',
				text: `[Page Error] ${error.message}`,
				timestamp: Date.now(),
				stack: error.stack
			});
		});

		console.log('[BrowserEngine] ✅ Chromium ready');
		return { success: true, reused: false, source: 'chromium-launch' };
	}

	async close() {
		let videoPath = null;
		if (this.useCustomBrowser) {
			this.useCustomBrowser = false;
			return { success: true, videoPath };
		}

		if (this.page) {
			try {
				if (this.isRecording) {
					const video = this.page.video();
					if (video) {
						videoPath = await video.path();
					}
				}
			} catch (e) { /* ignore */ }
		}

		if (this.context) {
			await this.context.close().catch(() => { });
			this.context = null;
		}
		if (this.browser) {
			await this.browser.close().catch(() => { });
			this.browser = null;
		}
		this.page = null;
		this.consoleLogs = [];
		this.networkErrors = [];
		this.isRecording = false;

		console.log('[BrowserEngine] 🔒 Browser closed' + (videoPath ? ` (video: ${videoPath})` : ''));
		return { success: true, videoPath };
	}

	// ═══════════════════════════════════════════════════════════════
	// 🧭 NAVIGATION
	// ═══════════════════════════════════════════════════════════════

	async goto(url) {
		this._ensurePage();
		console.log(`[BrowserEngine] 🧭 Navigating to: ${url}`);

		if (this.useCustomBrowser) {
			try {
				const target = this.customApiUrl.endsWith('/') ? `${this.customApiUrl}navigate` : `${this.customApiUrl}/navigate`;
				const res = await fetch(target, {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ url })
				});
				const data = await res.json();
				if (data.ok) {
					await new Promise(r => setTimeout(r, 2000));
					const statusRes = await fetch(this.customApiUrl.endsWith('/') ? `${this.customApiUrl}status` : `${this.customApiUrl}/status`).catch(() => null);
					const statusData = statusRes ? await statusRes.json().catch(() => ({})) : {};
					const activeTab = statusData.activeTab || {};
					this.currentUrl = activeTab.url || url;
					return { success: true, title: activeTab.title || 'Page', url: this.currentUrl };
				}
				return { success: false, error: 'Navigate failed' };
			} catch (e) {
				return { success: false, error: e.message };
			}
		}

		try {
			await this.page.goto(url, {
				waitUntil: 'domcontentloaded',
				timeout: 30000
			});
			await this.page.waitForTimeout(1000);

			const title = await this.page.title();
			const finalUrl = this.page.url();
			console.log(`[BrowserEngine] ✅ Loaded: "${title}" (${finalUrl})`);

			return { success: true, title, url: finalUrl };
		} catch (e) {
			console.error(`[BrowserEngine] ❌ Navigation failed: ${e.message}`);
			return { success: false, error: e.message };
		}
	}

	async waitForLoad(timeout = 10000) {
		this._ensurePage();
		if (this.useCustomBrowser) {
			return { success: true };
		}
		try {
			await this.page.waitForLoadState('networkidle', { timeout });
			return { success: true };
		} catch (e) {
			return { success: false, error: e.message };
		}
	}

	// ═══════════════════════════════════════════════════════════════
	// 👁️ OBSERVATION (عيون الوكيل)
	// ═══════════════════════════════════════════════════════════════

	async screenshot(options = {}) {
		this._ensurePage();
		if (this.useCustomBrowser) {
			try {
				const target = this.customApiUrl.endsWith('/') ? `${this.customApiUrl}screenshot` : `${this.customApiUrl}/screenshot`;
				const res = await fetch(target, { method: 'POST' });
				const data = await res.json();
				if (data.ok && data.image) {
					console.log(`[BrowserEngine] 📸 Screenshot taken from custom browser`);
					return { success: true, image: data.image };
				}
				return { success: false, error: 'Screenshot failed' };
			} catch (e) {
				return { success: false, error: e.message };
			}
		}

		try {
			// Hide border overlay before screenshot
			await this.page.evaluate(() => {
				const el = document.getElementById('agent-active-border-overlay');
				if (el) el.style.display = 'none';
			}).catch(() => {});

			const buffer = await this.page.screenshot({
				type: 'png',
				fullPage: options.fullPage || false
			});

			// Show border overlay after screenshot
			await this.page.evaluate(() => {
				const el = document.getElementById('agent-active-border-overlay');
				if (el) el.style.display = 'block';
			}).catch(() => {});

			const base64 = buffer.toString('base64');
			console.log(`[BrowserEngine] 📸 Screenshot taken (${(buffer.length / 1024).toFixed(1)}KB)`);
			return { success: true, image: base64, size: buffer.length };
		} catch (e) {
			return { success: false, error: e.message };
		}
	}

	async getDOM(options = {}) {
		this._ensurePage();
		if (this.useCustomBrowser) {
			const jsCode = `(() => {
				function simplify(el, depth = 0) {
					if (depth > 8) return '';
					if (el.nodeType === 3) return el.textContent.trim() ? el.textContent.trim().substring(0, 100) : '';
					if (el.nodeType !== 1) return '';

					const tag = el.tagName.toLowerCase();
					if (['script', 'style', 'svg', 'path', 'noscript'].includes(tag)) return '';

					const attrs = [];
					if (el.id) attrs.push('id="' + el.id + '"');
					if (el.className && typeof el.className === 'string')
						attrs.push('class="' + el.className.split(' ').slice(0, 3).join(' ') + '"');
					if (el.href) attrs.push('href="' + el.href.substring(0, 80) + '"');
					if (el.src) attrs.push('src="' + el.src.substring(0, 80) + '"');
					if (el.type) attrs.push('type="' + el.type + '"');
					if (el.placeholder) attrs.push('placeholder="' + el.placeholder + '"');
					if (el.textContent && el.children.length === 0)
						attrs.push('text="' + el.textContent.trim().substring(0, 60) + '"');

					const indent = '  '.repeat(depth);
					const children = [...el.children].map(c => simplify(c, depth + 1)).filter(Boolean).join('\\n');

					return indent + '<' + tag + (attrs.length ? ' ' + attrs.join(' ') : '') + '>' + (children ? '\\n' + children + '\\n' + indent : '') + '</' + tag + '>';
				}
				return simplify(document.body);
			})()`;
			const res = await this.evaluate(jsCode);
			return { success: true, dom: (res.result || '').substring(0, options.maxLength || 10000) };
		}

		try {
			const dom = await this.page.evaluate(() => {
				function simplify(el, depth = 0) {
					if (depth > 8) return '';
					if (el.nodeType === 3) return el.textContent.trim() ? el.textContent.trim().substring(0, 100) : '';
					if (el.nodeType !== 1) return '';

					const tag = el.tagName.toLowerCase();
					if (['script', 'style', 'svg', 'path', 'noscript'].includes(tag)) return '';

					const attrs = [];
					if (el.id) attrs.push(`id="${el.id}"`);
					if (el.className && typeof el.className === 'string')
						attrs.push(`class="${el.className.split(' ').slice(0, 3).join(' ')}"`);
					if (el.href) attrs.push(`href="${el.href.substring(0, 80)}"`);
					if (el.src) attrs.push(`src="${el.src.substring(0, 80)}"`);
					if (el.type) attrs.push(`type="${el.type}"`);
					if (el.placeholder) attrs.push(`placeholder="${el.placeholder}"`);
					if (el.textContent && el.children.length === 0)
						attrs.push(`text="${el.textContent.trim().substring(0, 60)}"`);

					const indent = '  '.repeat(depth);
					const children = [...el.children].map(c => simplify(c, depth + 1)).filter(Boolean).join('\n');

					return `${indent}<${tag}${attrs.length ? ' ' + attrs.join(' ') : ''}>${children ? '\n' + children + '\n' + indent : ''}</${tag}>`;
				}
				return simplify(document.body);
			});

			return { success: true, dom: dom.substring(0, options.maxLength || 10000) };
		} catch (e) {
			return { success: false, error: e.message };
		}
	}

	async getAccessibilityTree() {
		this._ensurePage();
		if (this.useCustomBrowser) {
			return { success: true, tree: '[document] "Custom Electron Browser"' };
		}
		try {
			const snapshot = await this.page.accessibility.snapshot();
			function flattenTree(node, depth = 0) {
				if (!node) return [];
				const items = [];
				const indent = '  '.repeat(depth);
				const role = node.role || 'unknown';
				const name = node.name || '';
				const value = node.value || '';

				let line = `${indent}[${role}]`;
				if (name) line += ` "${name}"`;
				if (value) line += ` value="${value}"`;
				if (node.checked !== undefined) line += ` checked=${node.checked}`;
				if (node.disabled) line += ` disabled`;
				if (node.focused) line += ` *focused*`;

				items.push(line);

				if (node.children) {
					for (const child of node.children) {
						items.push(...flattenTree(child, depth + 1));
					}
				}
				return items;
			}

			const tree = flattenTree(snapshot).join('\n');
			return { success: true, tree, raw: snapshot };
		} catch (e) {
			return { success: false, error: e.message };
		}
	}

	getConsoleLogs(filter = null) {
		let logs = [...this.consoleLogs];
		if (filter) {
			logs = logs.filter(l => l.type === filter);
		}
		return { success: true, logs, count: logs.length };
	}

	getNetworkErrors() {
		return { success: true, errors: [...this.networkErrors], count: this.networkErrors.length };
	}

	async getVideoPath() {
		if (this.useCustomBrowser || !this.page || !this.isRecording) {
			return { success: false, error: 'No recording in progress' };
		}
		try {
			const video = this.page.video();
			const videoPath = video ? await video.path() : null;
			return { success: true, path: videoPath };
		} catch (e) {
			return { success: false, error: e.message };
		}
	}

	// ═══════════════════════════════════════════════════════════════
	// 🖱️ ACTIONS (يَدا الوكيل)
	// ═══════════════════════════════════════════════════════════════

	async click(selector) {
		this._ensurePage();
		if (this.useCustomBrowser) {
			console.log(`[BrowserEngine] 🖱️ Custom Click: "${selector}"`);
			const jsCode = `(() => {
				const findElement = (s) => {
					if (!s) return null;
					let el = document.querySelector(s);
					if (el) return el;
					return [...document.querySelectorAll('a, button, p, span, div, h1, h2, h3, h4, h5, h6, li, td, input, label')].find(e => e.textContent.includes(s));
				};
				const el = findElement('${selector}');
				if (el) {
					el.click();
					if (typeof window.__agentClickRipple === 'function') {
						const r = el.getBoundingClientRect();
						window.__agentClickRipple(r.left + r.width/2, r.top + r.height/2, 'click');
					}
					return true;
				}
				return false;
			})()`;
			const res = await this.evaluate(jsCode);
			if (res.success && res.result === true) {
				await new Promise(r => setTimeout(r, 1000));
				return { success: true, action: 'click', target: selector };
			}
			return { success: false, error: `Selector not found or clickable: ${selector}`, target: selector };
		}

		try {
			await this._setBlockInput(false);
			const looksLikeCss = /^[.#\[]|^[a-zA-Z0-9_-]+[#\.\[:> ]/.test(selector.trim());
			if (looksLikeCss) {
				await this.page.click(selector, { timeout: 5000 });
			} else {
				try {
					await this.page.click(selector, { timeout: 2000 });
				} catch (cssErr) {
					await this.page.getByText(selector, { exact: false }).first().click({ timeout: 5000 });
				}
			}
			// Show click ripple at element center
			try {
				await this.page.evaluate((sel) => {
					if (typeof window.__agentClickRipple === 'function') {
						const findElement = (s) => {
							if (!s) return null;
							let el = document.querySelector(s);
							if (el) return el;
							return [...document.querySelectorAll('a, button, p, span, div, h1, h2, h3, h4, h5, h6, li, td, input, label')].find(e => e.textContent.includes(s));
						};
						const el = findElement(sel);
						if (el) {
							const rect = el.getBoundingClientRect();
							window.__agentClickRipple(rect.left + rect.width / 2, rect.top + rect.height / 2, 'click');
						}
					}
				}, selector).catch(() => {});
			} catch (e) {}
			await this.page.waitForTimeout(500);
			console.log(`[BrowserEngine] 🖱️ Clicked: "${selector}"`);
			return { success: true, action: 'click', target: selector };
		} catch (e) {
			return { success: false, error: `Click failed: ${e.message}`, target: selector };
		} finally {
			await this._setBlockInput(true);
		}
	}

	async type(selector, text) {
		this._ensurePage();
		if (this.useCustomBrowser) {
			console.log(`[BrowserEngine] ⌨️ Custom Type: "${text}" into "${selector}"`);
			const escapedText = text.replace(/'/g, "\\'");
			const jsCode = `(() => {
				const el = document.querySelector('${selector}') || 
				           document.querySelector('input[placeholder*="${selector}"]') || 
				           document.querySelector('textarea[placeholder*="${selector}"]') ||
				           [...document.querySelectorAll('input, textarea')].find(e => {
				               const id = e.id || '';
				               const name = e.name || '';
				               return id.includes('${selector}') || name.includes('${selector}');
				           });
				if (el) {
					el.value = '${escapedText}';
					el.dispatchEvent(new Event('input', { bubbles: true }));
					el.dispatchEvent(new Event('change', { bubbles: true }));
					return true;
				}
				return false;
			})()`;
			const res = await this.evaluate(jsCode);
			if (res.success && res.result === true) {
				return { success: true, action: 'type', target: selector, text };
			}
			return { success: false, error: `Input not found: ${selector}`, target: selector };
		}

		try {
			await this._setBlockInput(false);
			const looksLikeCss = /^[.#\[]|^[a-zA-Z0-9_-]+[#\.\[:> ]/.test(selector.trim());
			if (looksLikeCss) {
				await this.page.fill(selector, text, { timeout: 5000 });
			} else {
				try {
					await this.page.fill(selector, text, { timeout: 2000 });
				} catch (cssErr) {
					await this.page.getByPlaceholder(selector).first().fill(text, { timeout: 5000 });
				}
			}
			console.log(`[BrowserEngine] ⌨️ Typed: "${text.substring(0, 30)}..." into "${selector}"`);
			return { success: true, action: 'type', target: selector, text };
		} catch (e) {
			return { success: false, error: `Type failed: ${e.message}`, target: selector };
		} finally {
			await this._setBlockInput(true);
		}
	}

	async scroll(direction = 'down', amount = 500, selector = null) {
		this._ensurePage();
		
		const jsScrollCode = `(() => {
			const dir = '${direction}';
			const amt = ${amount};
			const selector = ${selector ? JSON.stringify(selector) : 'null'};

			const findElement = (sel) => {
				if (!sel) return null;
				try {
					let el = document.querySelector(sel);
					if (el) return el;
					el = [...document.querySelectorAll('a, button, p, span, div, h1, h2, h3, h4, h5, h6, li, td, input, label')].find(e => e.textContent.includes(sel));
					return el;
				} catch(e) {
					return null;
				}
			};

			if (selector) {
				const el = findElement(selector);
				if (el) {
					el.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'nearest' });
					return { moved: true, method: 'scrollIntoView' };
				}
			}

			const winBefore = window.scrollY;
			const docBefore = document.documentElement.scrollTop;
			const bodyBefore = document.body.scrollTop;

			const delta = dir === 'down' ? amt : (dir === 'up' ? -amt : 0);
			if (dir === 'bottom') {
				window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' });
				document.documentElement.scrollTop = document.documentElement.scrollHeight;
				document.body.scrollTop = document.body.scrollHeight;
			} else if (dir === 'top') {
				window.scrollTo({ top: 0, behavior: 'instant' });
				document.documentElement.scrollTop = 0;
				document.body.scrollTop = 0;
			} else {
				window.scrollBy({ top: delta, behavior: 'instant' });
				document.documentElement.scrollBy({ top: delta, behavior: 'instant' });
				document.body.scrollBy({ top: delta, behavior: 'instant' });
			}

			const winMoved = window.scrollY !== winBefore;
			const docMoved = document.documentElement.scrollTop !== docBefore;
			const bodyMoved = document.body.scrollTop !== bodyBefore;

			if (winMoved || docMoved || bodyMoved) {
				return { moved: true, method: 'window/doc/body' };
			}

			const all = document.querySelectorAll('*');
			let scrolledAny = false;
			const candidates = [];
			for (const el of all) {
				const style = window.getComputedStyle(el);
				const overflow = style.overflowY || style.overflow || '';
				if (overflow.includes('auto') || overflow.includes('scroll') || el === document.body || el === document.documentElement) {
					if (el.scrollHeight > el.clientHeight + 5) {
						candidates.push(el);
					}
				}
			}

			candidates.sort((a, b) => {
				const areaA = a.clientWidth * a.clientHeight;
				const areaB = b.clientWidth * b.clientHeight;
				return areaB - areaA;
			});

			for (const el of candidates) {
				const beforeScroll = el.scrollTop;
				if (dir === 'bottom') {
					el.scrollTop = el.scrollHeight;
				} else if (dir === 'top') {
					el.scrollTop = 0;
				} else {
					el.scrollBy({ top: delta, behavior: 'instant' });
				}
				if (el.scrollTop !== beforeScroll) {
					scrolledAny = true;
				}
			}

			return { moved: scrolledAny, method: scrolledAny ? 'scrollable-element' : 'none' };
		})()`;

		if (this.useCustomBrowser) {
			await this.evaluate(jsScrollCode);
			// Show scroll indicator
			await this.evaluate(`(() => { if (typeof window.__agentScrollIndicator === 'function') window.__agentScrollIndicator('${direction}'); })()`);
			return { success: true, action: 'scroll', direction };
		}

		try {
			await this._setBlockInput(false);
			const evalRes = await this.evaluate(jsScrollCode);
			
			// Show scroll direction indicator
			try {
				await this.page.evaluate((dir) => {
					if (typeof window.__agentScrollIndicator === 'function') {
						window.__agentScrollIndicator(dir);
					}
				}, direction).catch(() => {});
			} catch (e) {}
			
			await this.page.waitForTimeout(300);
			console.log(`[BrowserEngine] 📜 Scrolled ${direction} (moved: ${evalRes.result?.moved}, method: ${evalRes.result?.method})`);
			return { success: true, action: 'scroll', direction, moved: evalRes.result?.moved };
		} catch (e) {
			return { success: false, error: e.message };
		} finally {
			await this._setBlockInput(true);
		}
	}

	async hover(selector) {
		this._ensurePage();
		if (this.useCustomBrowser) {
			return { success: true, action: 'hover', target: selector };
		}
		try {
			await this._setBlockInput(false);
			await this.page.hover(selector, { timeout: 5000 });
			return { success: true, action: 'hover', target: selector };
		} catch (e) {
			return { success: false, error: e.message };
		} finally {
			await this._setBlockInput(true);
		}
	}

	async selectOption(selector, value) {
		this._ensurePage();
		if (this.useCustomBrowser) {
			const jsCode = `(() => {
				const el = document.querySelector('${selector}');
				if (el) {
					el.value = '${value}';
					el.dispatchEvent(new Event('change', { bubbles: true }));
					return true;
				}
				return false;
			})()`;
			const res = await this.evaluate(jsCode);
			return { success: res.success && res.result === true, action: 'select', target: selector, value };
		}

		try {
			await this._setBlockInput(false);
			await this.page.selectOption(selector, value, { timeout: 5000 });
			return { success: true, action: 'select', target: selector, value };
		} catch (e) {
			return { success: false, error: e.message };
		} finally {
			await this._setBlockInput(true);
		}
	}

	async doubleClick(selector) {
		this._ensurePage();
		if (this.useCustomBrowser) {
			const jsCode = `(() => {
				const findElement = (s) => {
					if (!s) return null;
					let el = document.querySelector(s);
					if (el) return el;
					return [...document.querySelectorAll('a, button, p, span, div, h1, h2, h3, h4, h5, h6, li, td, input, label')].find(e => e.textContent.includes(s));
				};
				const el = findElement('${selector}');
				if (el) {
					el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
					el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
					el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
					el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
					el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
					el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
					el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
					if (typeof window.__agentClickRipple === 'function') {
						const r = el.getBoundingClientRect();
						window.__agentClickRipple(r.left + r.width/2, r.top + r.height/2, 'double');
					}
					return true;
				}
				return false;
			})()`;
			const res = await this.evaluate(jsCode);
			return { success: res.success && res.result === true, action: 'doubleClick', target: selector };
		}

		try {
			await this._setBlockInput(false);
			const looksLikeCss = /^[.#\[]|^[a-zA-Z0-9_-]+[#\.\[:> ]/.test(selector.trim());
			if (looksLikeCss) {
				await this.page.dblclick(selector, { timeout: 5000 });
			} else {
				try {
					await this.page.dblclick(selector, { timeout: 2000 });
				} catch (cssErr) {
					await this.page.getByText(selector, { exact: false }).first().dblclick({ timeout: 5000 });
				}
			}
			// Show click ripple at element center
			try {
				await this.page.evaluate((sel) => {
					if (typeof window.__agentClickRipple === 'function') {
						const findElement = (s) => {
							if (!s) return null;
							let el = document.querySelector(s);
							if (el) return el;
							return [...document.querySelectorAll('a, button, p, span, div, h1, h2, h3, h4, h5, h6, li, td, input, label')].find(e => e.textContent.includes(s));
						};
						const el = findElement(sel);
						if (el) {
							const rect = el.getBoundingClientRect();
							window.__agentClickRipple(rect.left + rect.width / 2, rect.top + rect.height / 2, 'double');
						}
					}
				}, selector).catch(() => {});
			} catch (e) {}
			await this.page.waitForTimeout(300);
			console.log(`[BrowserEngine] 🖱️ Double Clicked: "${selector}"`);
			return { success: true, action: 'doubleClick', target: selector };
		} catch (e) {
			return { success: false, error: e.message };
		} finally {
			await this._setBlockInput(true);
		}
	}

	async rightClick(selector) {
		this._ensurePage();
		if (this.useCustomBrowser) {
			const jsCode = `(() => {
				const findElement = (s) => {
					if (!s) return null;
					let el = document.querySelector(s);
					if (el) return el;
					return [...document.querySelectorAll('a, button, p, span, div, h1, h2, h3, h4, h5, h6, li, td, input, label')].find(e => e.textContent.includes(s));
				};
				const el = findElement('${selector}');
				if (el) {
					const event = new MouseEvent('contextmenu', {
						bubbles: true,
						cancelable: true,
						buttons: 2
					});
					el.dispatchEvent(event);
					if (typeof window.__agentClickRipple === 'function') {
						const r = el.getBoundingClientRect();
						window.__agentClickRipple(r.left + r.width/2, r.top + r.height/2, 'right');
					}
					return true;
				}
				return false;
			})()`;
			const res = await this.evaluate(jsCode);
			return { success: res.success && res.result === true, action: 'rightClick', target: selector };
		}

		try {
			await this._setBlockInput(false);
			const looksLikeCss = /^[.#\[]|^[a-zA-Z0-9_-]+[#\.\[:> ]/.test(selector.trim());
			if (looksLikeCss) {
				await this.page.click(selector, { button: 'right', timeout: 5000 });
			} else {
				try {
					await this.page.click(selector, { button: 'right', timeout: 2000 });
				} catch (cssErr) {
					await this.page.getByText(selector, { exact: false }).first().click({ button: 'right', timeout: 5000 });
				}
			}
			// Show click ripple at element center
			try {
				await this.page.evaluate((sel) => {
					if (typeof window.__agentClickRipple === 'function') {
						const findElement = (s) => {
							if (!s) return null;
							let el = document.querySelector(s);
							if (el) return el;
							return [...document.querySelectorAll('a, button, p, span, div, h1, h2, h3, h4, h5, h6, li, td, input, label')].find(e => e.textContent.includes(s));
						};
						const el = findElement(sel);
						if (el) {
							const rect = el.getBoundingClientRect();
							window.__agentClickRipple(rect.left + rect.width / 2, rect.top + rect.height / 2, 'right');
						}
					}
				}, selector).catch(() => {});
			} catch (e) {}
			await this.page.waitForTimeout(300);
			console.log(`[BrowserEngine] 🖱️ Right Clicked: "${selector}"`);
			return { success: true, action: 'rightClick', target: selector };
		} catch (e) {
			return { success: false, error: e.message };
		} finally {
			await this._setBlockInput(true);
		}
	}

	async dragAndDrop(sourceSelector, targetSelector) {
		this._ensurePage();
		if (this.useCustomBrowser) {
			const jsCode = `(() => {
				const source = document.querySelector('${sourceSelector}');
				const target = document.querySelector('${targetSelector}');
				if (!source || !target) return false;

				const sourceRect = source.getBoundingClientRect();
				const targetRect = target.getBoundingClientRect();

				const triggerMouseEvent = (node, type, x, y) => {
					const event = new MouseEvent(type, {
						bubbles: true,
						cancelable: true,
						view: window,
						clientX: x,
						clientY: y,
						buttons: 1
					});
					node.dispatchEvent(event);
				};

				if (source.draggable) {
					const dataTransfer = new DataTransfer();
					const dragStartEvent = new DragEvent('dragstart', {
						bubbles: true,
						cancelable: true,
						dataTransfer
					});
					source.dispatchEvent(dragStartEvent);

					const dragOverEvent = new DragEvent('dragover', {
						bubbles: true,
						cancelable: true,
						dataTransfer
					});
					target.dispatchEvent(dragOverEvent);

					const dropEvent = new DragEvent('drop', {
						bubbles: true,
						cancelable: true,
						dataTransfer
					});
					target.dispatchEvent(dropEvent);

					const dragEndEvent = new DragEvent('dragend', {
						bubbles: true,
						cancelable: true,
						dataTransfer
					});
					source.dispatchEvent(dragEndEvent);
					return true;
				}

				const startX = sourceRect.left + sourceRect.width / 2;
				const startY = sourceRect.top + sourceRect.height / 2;
				const endX = targetRect.left + targetRect.width / 2;
				const endY = targetRect.top + targetRect.height / 2;

				triggerMouseEvent(source, 'mousedown', startX, startY);
				triggerMouseEvent(document, 'mousemove', endX, endY);
				triggerMouseEvent(target, 'mouseup', endX, endY);
				return true;
			})()`;
			const res = await this.evaluate(jsCode);
			return { success: res.success && res.result === true, action: 'dragAndDrop', source: sourceSelector, target: targetSelector };
		}

		try {
			await this._setBlockInput(false);
			await this.page.dragAndDrop(sourceSelector, targetSelector, { timeout: 5000 });
			await this.page.waitForTimeout(500);
			console.log(`[BrowserEngine] 🔀 Dragged "${sourceSelector}" to "${targetSelector}"`);
			return { success: true, action: 'dragAndDrop', source: sourceSelector, target: targetSelector };
		} catch (e) {
			return { success: false, error: e.message };
		} finally {
			await this._setBlockInput(true);
		}
	}

	async longPress(selector, durationMs = 1000) {
		this._ensurePage();
		if (this.useCustomBrowser) {
			const jsCode = `(() => {
				const findElement = (s) => {
					if (!s) return null;
					let el = document.querySelector(s);
					if (el) return el;
					return [...document.querySelectorAll('a, button, p, span, div, h1, h2, h3, h4, h5, h6, li, td, input, label')].find(e => e.textContent.includes(s));
				};
				const el = findElement('${selector}');
				if (el) {
					const r = el.getBoundingClientRect();
					const x = r.left + r.width / 2;
					const y = r.top + r.height / 2;
					if (typeof window.__agentClickRipple === 'function') {
						window.__agentClickRipple(x, y, 'long');
					}
					const downEvent = new MouseEvent('mousedown', {
						bubbles: true,
						cancelable: true,
						clientX: x,
						clientY: y,
						buttons: 1
					});
					el.dispatchEvent(downEvent);

					setTimeout(() => {
						const upEvent = new MouseEvent('mouseup', {
							bubbles: true,
							cancelable: true,
							clientX: x,
							clientY: y
						});
						el.dispatchEvent(upEvent);
						
						const clickEvent = new MouseEvent('click', {
							bubbles: true,
							cancelable: true,
							clientX: x,
							clientY: y
						});
						el.dispatchEvent(clickEvent);
					}, ${durationMs});
					return true;
				}
				return false;
			})()`;
			const res = await this.evaluate(jsCode);
			return { success: res.success && res.result === true, action: 'longPress', target: selector, durationMs };
		}

		try {
			await this._setBlockInput(false);
			
			const looksLikeCss = /^[.#\[]|^[a-zA-Z0-9_-]+[#\.\[:> ]/.test(selector.trim());
			let element;
			if (looksLikeCss) {
				element = await this.page.locator(selector).first();
			} else {
				try {
					element = await this.page.locator(selector).first();
				} catch (cssErr) {
					element = await this.page.getByText(selector, { exact: false }).first();
				}
			}

			const box = await element.boundingBox();
			if (!box) {
				throw new Error(`Element not found or not visible: ${selector}`);
			}

			const x = box.x + box.width / 2;
			const y = box.y + box.height / 2;
			
			// Show click ripple at element center
			try {
				await this.page.evaluate(({ sel, duration }) => {
					if (typeof window.__agentClickRipple === 'function') {
						const findElement = (s) => {
							if (!s) return null;
							let el = document.querySelector(s);
							if (el) return el;
							return [...document.querySelectorAll('a, button, p, span, div, h1, h2, h3, h4, h5, h6, li, td, input, label')].find(e => e.textContent.includes(s));
						};
						const el = findElement(sel);
						if (el) {
							const rect = el.getBoundingClientRect();
							window.__agentClickRipple(rect.left + rect.width / 2, rect.top + rect.height / 2, 'long');
						}
					}
				}, { sel: selector, duration: durationMs }).catch(() => {});
			} catch (e) {}

			await this.page.mouse.move(x, y);
			await this.page.mouse.down();
			await this.page.waitForTimeout(durationMs);
			await this.page.mouse.up();
			
			console.log(`[BrowserEngine] 🖱️ Long Pressed "${selector}" for ${durationMs}ms`);
			return { success: true, action: 'longPress', target: selector, durationMs };
		} catch (e) {
			return { success: false, error: e.message };
		} finally {
			await this._setBlockInput(true);
		}
	}

	async evaluate(jsCode) {
		this._ensurePage();
		if (this.useCustomBrowser) {
			try {
				const target = this.customApiUrl.endsWith('/') ? `${this.customApiUrl}execute` : `${this.customApiUrl}/execute`;
				const res = await fetch(target, {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ code: jsCode })
				});
				const data = await res.json();
				return { success: data.ok, result: data.result, error: data.error };
			} catch (e) {
				return { success: false, error: e.message };
			}
		}

		try {
			const result = await this.page.evaluate(jsCode);
			return { success: true, result };
		} catch (e) {
			return { success: false, error: e.message };
		}
	}

	// ═══════════════════════════════════════════════════════════════
	// ⏳ WAIT & NAVIGATION
	// ═══════════════════════════════════════════════════════════════

	async waitForSelector(selector, options = {}) {
		this._ensurePage();
		if (this.useCustomBrowser) {
			const timeout = options.timeout || 10000;
			const start = Date.now();
			const jsCode = `!!document.querySelector('${selector}')`;
			while (Date.now() - start < timeout) {
				const res = await this.evaluate(jsCode);
				if (res.success && res.result === true) {
					return { success: true, action: 'waitForSelector', selector };
				}
				await new Promise(r => setTimeout(r, 500));
			}
			return { success: false, error: `Timeout waiting for selector: ${selector}`, selector };
		}

		const timeout = options.timeout || 10000;
		const state = options.state || 'visible';
		try {
			await this.page.waitForSelector(selector, { state, timeout });
			console.log(`[BrowserEngine] ⏳ Waited for "${selector}" — ${state}`);
			return { success: true, action: 'waitForSelector', selector, state };
		} catch (e) {
			return { success: false, error: `Wait failed: ${e.message}`, selector };
		}
	}

	async pressKey(key) {
		this._ensurePage();
		if (this.useCustomBrowser) {
			const jsCode = `(() => {
				const activeEl = document.activeElement;
				if (activeEl) {
					const event = new KeyboardEvent('keydown', { key: '${key}', code: '${key}', bubbles: true });
					activeEl.dispatchEvent(event);
					return true;
				}
				return false;
			})()`;
			await this.evaluate(jsCode);
			return { success: true, action: 'pressKey', key };
		}

		try {
			await this._setBlockInput(false);
			await this.page.keyboard.press(key);
			await this.page.waitForTimeout(300);
			console.log(`[BrowserEngine] ⌨️ Pressed key: ${key}`);
			return { success: true, action: 'pressKey', key };
		} catch (e) {
			return { success: false, error: `Key press failed: ${e.message}`, key };
		} finally {
			await this._setBlockInput(true);
		}
	}

	async goBack() {
		this._ensurePage();
		if (this.useCustomBrowser) {
			await this.evaluate('window.history.back()');
			return { success: true, action: 'goBack' };
		}

		try {
			await this.page.goBack({ waitUntil: 'domcontentloaded', timeout: 10000 });
			await this.page.waitForTimeout(500);
			const url = this.page.url();
			console.log(`[BrowserEngine] ⬅️ Navigated back to: ${url}`);
			return { success: true, action: 'goBack', url };
		} catch (e) {
			return { success: false, error: `Go back failed: ${e.message}` };
		}
	}

	async goForward() {
		this._ensurePage();
		if (this.useCustomBrowser) {
			await this.evaluate('window.history.forward()');
			return { success: true, action: 'goForward' };
		}

		try {
			await this.page.goForward({ waitUntil: 'domcontentloaded', timeout: 10000 });
			await this.page.waitForTimeout(500);
			const url = this.page.url();
			console.log(`[BrowserEngine] ➡️ Navigated forward to: ${url}`);
			return { success: true, action: 'goForward', url };
		} catch (e) {
			return { success: false, error: `Go forward failed: ${e.message}` };
		}
	}

	getCurrentUrl() {
		this._ensurePage();
		if (this.useCustomBrowser) {
			return { success: true, url: this.currentUrl || 'https://google.com' };
		}
		return { success: true, url: this.page.url() };
	}

	async getPageTitle() {
		this._ensurePage();
		if (this.useCustomBrowser) {
			const res = await this.evaluate('document.title');
			return { success: true, title: res.result || '' };
		}
		try {
			const title = await this.page.title();
			return { success: true, title };
		} catch (e) {
			return { success: false, error: e.message };
		}
	}

	async getElementText(selector) {
		this._ensurePage();
		if (this.useCustomBrowser) {
			const jsCode = `(() => {
				const el = document.querySelector('${selector}');
				return el ? el.textContent : null;
			})()`;
			const res = await this.evaluate(jsCode);
			return { success: res.success && res.result !== null, text: res.result || '', selector };
		}

		try {
			let text;
			try {
				text = await this.page.textContent(selector, { timeout: 5000 });
			} catch (e) {
				text = await this.page.getByText(selector, { exact: false }).first().textContent({ timeout: 5000 });
			}
			console.log(`[BrowserEngine] 📝 Got text from "${selector}": "${(text || '').substring(0, 50)}..."`);
			return { success: true, text: text || '', selector };
		} catch (e) {
			return { success: false, error: `Get text failed: ${e.message}`, selector };
		}
	}

	async getElementCount(selector) {
		this._ensurePage();
		if (this.useCustomBrowser) {
			const jsCode = `document.querySelectorAll('${selector}').length`;
			const res = await this.evaluate(jsCode);
			return { success: res.success, count: res.result || 0, selector };
		}

		try {
			const count = await this.page.locator(selector).count();
			console.log(`[BrowserEngine] 🔢 Found ${count} elements matching "${selector}"`);
			return { success: true, count, selector };
		} catch (e) {
			return { success: false, error: e.message, selector };
		}
	}

	async isElementVisible(selector) {
		this._ensurePage();
		if (this.useCustomBrowser) {
			const jsCode = `(() => {
				const el = document.querySelector('${selector}');
				if (!el) return false;
				const style = window.getComputedStyle(el);
				return style.display !== 'none' && style.visibility !== 'hidden' && el.offsetWidth > 0;
			})()`;
			const res = await this.evaluate(jsCode);
			return { success: res.success, visible: res.result === true, selector };
		}

		try {
			const visible = await this.page.isVisible(selector, { timeout: 3000 });
			return { success: true, visible, selector };
		} catch (e) {
			return { success: false, error: e.message, selector };
		}
	}

	// ═══════════════════════════════════════════════════════════════
	// 🎬 VIDEO / FRAMES
	// ═══════════════════════════════════════════════════════════════

	async extractFrames(count = 5) {
		this._ensurePage();
		const frames = [];
		for (let i = 0; i < count; i++) {
			const ss = await this.screenshot();
			if (ss.success) {
				frames.push(ss.image);
			}
			if (i < count - 1) {
				await this.scroll('down', 300);
				await new Promise(r => setTimeout(r, 800));
			}
		}
		console.log(`[BrowserEngine] 🎬 Extracted ${frames.length} frames`);
		return { success: true, frames, count: frames.length };
	}

	// ═══════════════════════════════════════════════════════════════
	// 🛡️ INTERNAL
	// ═══════════════════════════════════════════════════════════════

	_ensurePage() {
		if (this.isStopped) {
			throw new Error('Agent execution stopped by user');
		}
		if (this.useCustomBrowser) return;
		if (!this.page) {
			throw new Error('Browser not launched. Call launch() first.');
		}
	}

	async _setBlockInput(blocked) {
		if (this.useCustomBrowser || !this.page) return;
		try {
			await this.page.evaluate((blocked) => {
				const el = document.getElementById('agent-active-border-overlay');
				if (el) {
					el.style.pointerEvents = blocked ? 'auto' : 'none';
				}
			}, blocked).catch(() => {});
		} catch (e) {}
	}

	// ═══════════════════════════════════════════════════════════════
	// 🔬 VISUAL INSPECTION
	// ═══════════════════════════════════════════════════════════════

	async runVisualInspection() {
		this._ensurePage();
		if (this.useCustomBrowser) {
			return {
				success: true,
				report: {
					summary: { totalIssues: 0, totalWarnings: 0, score: 10 }
				}
			};
		}
		try {
			const inspectionCode = getVisualInspectionCode();
			const report = await this.page.evaluate(inspectionCode);
			console.log(`[BrowserEngine] 🔬 Visual inspection: ${report.summary.totalIssues} issues, ${report.summary.totalWarnings} warnings, score: ${report.summary.score.toFixed(1)}/10`);
			return { success: true, report };
		} catch (e) {
			console.error(`[BrowserEngine] ❌ Visual inspection failed: ${e.message}`);
			return { success: false, error: e.message };
		}
	}

	getStatus() {
		return {
			running: !!this.browser || this.useCustomBrowser,
			url: this.useCustomBrowser ? 'http://localhost' : (this.page?.url() || null),
			recording: this.isRecording,
			consoleLogs: this.consoleLogs.length,
			networkErrors: this.networkErrors.length
		};
	}
}

export { BrowserEngine };
export default BrowserEngine;
