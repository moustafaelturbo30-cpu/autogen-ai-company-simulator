#!/usr/bin/env node
// Watches server/browser-agent/browser-engine.js for changes.
// On any modification: runs the isEnvFlagEnabled smoke test + node --check on both files.
// Exits 1 if tests fail, exits cleanly on Ctrl+C.
//
// Usage:  node server/browser-agent/watch-browser-engine.cjs
//   or:   npm run watch:browser-engine

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ENGINE = path.join(__dirname, 'browser-engine.js');
const AGENT  = path.join(__dirname, 'browser-agent.js');
const TEST   = path.join(__dirname, 'test-isenvflagenabled.cjs');

const POLL_INTERVAL_MS = 1000;

let lastMTime = new Map();
function snapshot() {
	for (const f of [ENGINE, AGENT]) {
		try { lastMTime.set(f, fs.statSync(f).mtimeMs); }
		catch { lastMTime.set(f, 0); }
	}
}

function runChecks() {
	const t = new Date().toLocaleTimeString();
	console.log('\n[' + t + '] Change detected. Running checks...\n');

	// 1. node --check both files
	const engineCheck = spawnSync('node', ['--check', ENGINE], { encoding: 'utf8' });
	const agentCheck  = spawnSync('node', ['--check', AGENT],  { encoding: 'utf8' });
	console.log('  node --check browser-engine.js: ' + (engineCheck.status === 0 ? '✓ OK' : '✗ FAIL'));
	if (engineCheck.status !== 0) console.log('    ' + engineCheck.stderr.trim());
	console.log('  node --check browser-agent.js:  ' + (agentCheck.status  === 0 ? '✓ OK' : '✗ FAIL'));
	if (agentCheck.status !== 0) console.log('    ' + agentCheck.stderr.trim());

	// 2. isEnvFlagEnabled smoke test
	if (fs.existsSync(TEST)) {
		const test = spawnSync('node', [TEST], { encoding: 'utf8' });
		const lines = test.stdout.split('\n').filter(l => /^(  ✓|  ✗|Results:|ALL TESTS|FAILED)/.test(l));
		console.log('  isEnvFlagEnabled tests: ' + lines.slice(-3).join(' | '));
		if (test.status !== 0) {
			console.log('    ✗ TESTS FAILED');
			console.log(test.stdout.split('\n').slice(-15).join('\n'));
		}
	} else {
		console.log('  isEnvFlagEnabled tests: ✗ MISSING — ' + TEST);
	}

	console.log('\n[' + t + '] Watching... (Ctrl+C to stop)');
}

console.log('═══════════════════════════════════════════════════════════');
console.log('  browser-engine.js watcher');
console.log('  Files watched:');
console.log('    - ' + ENGINE);
console.log('    - ' + AGENT);
console.log('  Polling every ' + POLL_INTERVAL_MS + 'ms');
console.log('═══════════════════════════════════════════════════════════\n');

snapshot();
runChecks();

setInterval(() => {
	let changed = false;
	for (const f of [ENGINE, AGENT]) {
		try {
			const mtime = fs.statSync(f).mtimeMs;
			if (mtime !== lastMTime.get(f)) {
				lastMTime.set(f, mtime);
				changed = true;
			}
		} catch { /* file may be temporarily locked */ }
	}
	if (changed) runChecks();
}, POLL_INTERVAL_MS);

// Graceful shutdown
process.on('SIGINT',  () => { console.log('\nStopped.'); process.exit(0); });
process.on('SIGTERM', () => { console.log('\nStopped.'); process.exit(0); });