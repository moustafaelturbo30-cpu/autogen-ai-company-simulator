// Smoke test for isEnvFlagEnabled() — the single point of protection that decides
// whether the agent connects to the user's personal browser or not.
//
// Covers:
//   - All cases user mentioned: undefined, '', 'false', '0', 'no', 'off', 'disabled' → false
//   - All positive cases: 'true', '1', 'yes', 'on', 'enabled' → true
//   - User-requested edge cases: ' TRUE ', 'True', ' yes' (whitespace + case)
//   - Unknown values: warns + defaults to false (safe default)
//   - null vs undefined distinction
//   - Empty string after trim ('   ' → '' → false)
//
// Designed to be CI-runnable: exits 0 on all-pass, 1 on any failure.
// Can be invoked: node test-isenvflagenabled.cjs

const fs = require('fs');
const path = require('path');

// Load the helper from the patched file by extracting its source.
// This avoids needing to make browser-engine.js a CommonJS module.
const ENGINE = '/home/moustafa/Quantum-IDE/Quantum-IDE/server/browser-agent/browser-engine.js';
const engineSrc = fs.readFileSync(ENGINE, 'utf8').replace(/\r\n/g, '\n');

// Extract the isEnvFlagEnabled function source.
// The function is between `function isEnvFlagEnabled(value) {` and its closing `}`.
// We use a brace-counting extractor.
const funcStart = engineSrc.indexOf('function isEnvFlagEnabled(value)');
if (funcStart === -1) {
	console.error('✗ FATAL: isEnvFlagEnabled() not found in browser-engine.js');
	process.exit(1);
}

// Find matching closing brace
let depth = 0;
let funcEnd = -1;
let inString = false;
let stringChar = null;
let escape = false;
for (let i = funcStart; i < engineSrc.length; i++) {
	const ch = engineSrc[i];
	if (escape) { escape = false; continue; }
	if (ch === '\\') { escape = true; continue; }
	if (inString) {
		if (ch === stringChar) { inString = false; }
		continue;
	}
	if (ch === '"' || ch === "'" || ch === '`') {
		inString = true;
		stringChar = ch;
		continue;
	}
	if (ch === '{') depth++;
	if (ch === '}') {
		depth--;
		if (depth === 0) { funcEnd = i + 1; break; }
	}
}

if (funcEnd === -1) {
	console.error('✗ FATAL: Could not find end of isEnvFlagEnabled()');
	process.exit(1);
}

const funcSrc = engineSrc.slice(funcStart, funcEnd);

// Evaluate the function in this scope.
const isEnvFlagEnabled = eval('(' + funcSrc + ')');

// ═══════════════════════════════════════════════════════════════
// Test cases
// ═══════════════════════════════════════════════════════════════
const cases = [
	// [description, input, expected]
	['undefined',                       undefined,           false],
	['null',                            null,                false],
	['empty string',                    '',                  false],
	['whitespace-only string',          '   ',               false],
	['tab+newline string',              '\t\n',              false],
	['"false"',                         'false',             false],
	['"FALSE" (uppercase)',             'FALSE',             false],
	['"False" (mixed case)',            'False',             false],
	['" false " (with whitespace)',     ' false ',           false],
	['"0"',                             '0',                 false],
	['"no"',                            'no',                false],
	['"NO" (uppercase)',                'NO',                false],
	['"off"',                           'off',               false],
	['"OFF" (uppercase)',               'OFF',               false],
	['"disabled"',                      'disabled',          false],
	['"DISABLED" (uppercase)',          'DISABLED',          false],

	['"true"',                          'true',              true],
	['"TRUE" (uppercase)',              'TRUE',              true],
	['"True" (mixed case)',             'True',              true],
	['" true " (with whitespace)',      ' true ',            true],
	['"1"',                             '1',                 true],
	['"yes"',                           'yes',               true],
	['"YES" (uppercase)',               'YES',               true],
	['" on " (with whitespace)',        ' on ',              true],
	['"enabled"',                       'enabled',           true],
	['"ENABLED" (uppercase)',           'ENABLED',           true],

	// Unknown values — should warn and return false (safe default)
	['unknown "maybe"',                 'maybe',             false],
	['unknown "2" (non-boolean number)', '2',                false],
	['unknown "-1"',                    '-1',                false],
	['unknown "truee" (typo)',          'truee',             false],
	['unknown "enabled " (trailing)',   'enabled ',          true],   // still valid after trim

	// Non-string types
	['numeric 0 (not string)',          0,                   false],   // JS falsy, returns false
	['numeric 1 (not string)',          1,                   true],    // JS truthy, returns true
	['boolean false',                   false,               false],
	['boolean true',                    true,                true],
	['empty object {}',                 {},                  false],
	['empty array []',                  [],                  false],
];

let passed = 0;
let failed = 0;
const failures = [];

console.log('═══════════════════════════════════════════════════════════');
console.log('  isEnvFlagEnabled() smoke test');
console.log('═══════════════════════════════════════════════════════════');

for (const [desc, input, expected] of cases) {
	let actual;
	let errored = false;
	try {
		actual = isEnvFlagEnabled(input);
	} catch (e) {
		errored = true;
		actual = 'THREW: ' + e.message;
	}

	const ok = !errored && actual === expected;
	if (ok) {
		passed++;
		console.log(`  ✓ ${desc.padEnd(40)} → ${JSON.stringify(actual)}`);
	} else {
		failed++;
		failures.push({ desc, input: JSON.stringify(input), expected, actual, errored });
		console.log(`  ✗ ${desc.padEnd(40)} → expected ${expected}, got ${JSON.stringify(actual)}`);
	}
}

console.log('');
console.log('═══════════════════════════════════════════════════════════');
console.log(`  Results: ${passed} passed, ${failed} failed (of ${cases.length})`);
console.log('═══════════════════════════════════════════════════════════');

if (failed > 0) {
	console.log('');
	console.log('FAILURES:');
	for (const f of failures) {
		console.log(`  - ${f.desc}`);
		console.log(`    input:    ${f.input}`);
		console.log(`    expected: ${f.expected}`);
		console.log(`    actual:   ${f.errored ? f.actual : JSON.stringify(f.actual)}`);
	}
	process.exit(1);
}

// Also test the BROWSER_CDP_ENABLED wiring: when env var is unset, BROWSER_CDP_ENABLED must be false.
console.log('');
console.log('═══════════════════════════════════════════════════════════');
console.log('  BROWSER_CDP_ENABLED wiring check');
console.log('═══════════════════════════════════════════════════════════');

// Extract the BROWSER_CDP_ENABLED constant
const constMatch = engineSrc.match(/const BROWSER_CDP_ENABLED\s*=\s*isEnvFlagEnabled\(process\.env\.BROWSER_CDP_ENABLED\)/);
if (!constMatch) {
	console.log('  ✗ BROWSER_CDP_ENABLED constant not found with expected pattern');
	process.exit(1);
}
console.log('  ✓ BROWSER_CDP_ENABLED constant is wired to isEnvFlagEnabled(process.env.BROWSER_CDP_ENABLED)');

// Simulate: when BROWSER_CDP_ENABLED is unset, the gate must reject
delete process.env.BROWSER_CDP_ENABLED;
const envGateResult = !isEnvFlagEnabled(process.env.BROWSER_CDP_ENABLED);
console.log('  ' + (envGateResult ? '✓' : '✗') + ' Gate rejects when env var unset (result: !BROWSER_CDP_ENABLED = ' + envGateResult + ')');

// When BROWSER_CDP_ENABLED=true, gate must allow
process.env.BROWSER_CDP_ENABLED = 'true';
const envGateAllowed = isEnvFlagEnabled(process.env.BROWSER_CDP_ENABLED);
console.log('  ' + (envGateAllowed ? '✓' : '✗') + ' Gate allows when env var = "true" (result: BROWSER_CDP_ENABLED = ' + envGateAllowed + ')');

// When BROWSER_CDP_ENABLED=false (explicit), gate must reject
process.env.BROWSER_CDP_ENABLED = 'false';
const envGateExplicit = isEnvFlagEnabled(process.env.BROWSER_CDP_ENABLED);
console.log('  ' + (!envGateExplicit ? '✓' : '✗') + ' Gate rejects when env var = "false" explicit (result: BROWSER_CDP_ENABLED = ' + envGateExplicit + ')');

// When BROWSER_CDP_ENABLED='0', gate must reject (even though '0' looks truthy in some systems)
process.env.BROWSER_CDP_ENABLED = '0';
const envGateZero = isEnvFlagEnabled(process.env.BROWSER_CDP_ENABLED);
console.log('  ' + (!envGateZero ? '✓' : '✗') + ' Gate rejects when env var = "0" (result: BROWSER_CDP_ENABLED = ' + envGateZero + ')');

if (!envGateResult || !envGateAllowed || envGateExplicit || envGateZero) {
	console.log('');
	console.log('✗ GATE WIRING FAILED');
	process.exit(1);
}

console.log('');
console.log('✓ ALL TESTS PASSED — isEnvFlagEnabled() is the trusted gate.');