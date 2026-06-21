// server/tests/agent-gates.test.js
// Unit tests for agent-gates.js behavioural control gates
import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import { promises as fs } from 'fs';
import path from 'path';
import os from 'os';
import {
    recordPlan,
    getPlan,
    extractImportedModules,
    checkAndInstallDeps,
    verifyReasoningGate,
    checkPlanAdherence,
    verifyStepOutput,
    verifyTaskCompletion,
} from '../utils/agent-gates.js';

let tmpDir;

beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-gates-test-'));
    await fs.writeFile(
        path.join(tmpDir, 'package.json'),
        JSON.stringify({ name: 'test-ws', dependencies: { lodash: '^4.17.21' } }, null, 2)
    );
});

afterAll(async () => {
    if (tmpDir) {
        await fs.rm(tmpDir, { recursive: true, force: true });
    }
});

describe('extractImportedModules', () => {
    test('extracts ESM imports and resolves scoped packages', () => {
        const code = [
            "import lodash from 'lodash';",
            "import { foo } from '@scope/pkg';",
            "import path from 'node:path';",
            "import local from './local.js';"
        ].join('\n');
        const mods = extractImportedModules(code);
        expect(mods).toContain('lodash');
        expect(mods).toContain('@scope/pkg');
        expect(mods).not.toContain('path');
        expect(mods).not.toContain('./local.js');
    });

    test('extracts CommonJS require calls', () => {
        const code = "const express = require('express'); const local = require('./local');";
        const mods = extractImportedModules(code);
        expect(mods).toContain('express');
        expect(mods).not.toContain('./local');
    });
});

describe('checkAndInstallDeps', () => {
    test('skips when content has no external imports', async () => {
        const code = "import path from 'path';\nconst x = 1;";
        await expect(
            checkAndInstallDeps('write_to_file', { content: code }, tmpDir)
        ).resolves.toBeUndefined();
    });

    test('skips when params is empty', async () => {
        await expect(
            checkAndInstallDeps('write_to_file', {}, tmpDir)
        ).resolves.toBeUndefined();
    });
});

describe('recordPlan / getPlan', () => {
    test('stores and retrieves plan by sid + docType', () => {
        const sid = `test_sid_${Date.now()}_${Math.random()}`;
        recordPlan(sid, 'implementation_plan', '# My plan\n- [ ] Step 1');
        const got = getPlan(sid, 'implementation_plan');
        expect(got).toBe('# My plan\n- [ ] Step 1');
    });

    test('returns null for unknown sid', () => {
        expect(getPlan('nonexistent_sid_xyz_999', 'implementation_plan')).toBeNull();
    });
});

describe('verifyReasoningGate', () => {
    test('allows view_file on first read of a file', async () => {
        const filePath = path.join(tmpDir, 'first-read.txt');
        await fs.writeFile(filePath, 'hello');
        const result = await verifyReasoningGate({
            toolName: 'view_file',
            params: { path: filePath },
            messages: [],
            context: { sid: `first_${Date.now()}`, workspacePath: tmpDir },
        });
        expect(result.allowed).toBe(true);
    });

    test('does not block non-read tools', async () => {
        const result = await verifyReasoningGate({
            toolName: 'write_to_file',
            params: { path: '/tmp/x.js', content: 'x=1' },
            messages: [],
            context: { sid: `write_sid_${Date.now()}`, workspacePath: tmpDir },
        });
        expect(result.allowed).toBe(true);
    });

    test('blocks view_file on third read of same file and range', async () => {
        const filePath = path.join(tmpDir, 'block-read.txt');
        await fs.writeFile(filePath, 'hello');
        const sid = `block_${Date.now()}`;
        const context = { sid, workspacePath: tmpDir };

        const r1 = await verifyReasoningGate({
            toolName: 'view_file',
            params: { path: filePath },
            messages: [],
            context,
        });
        expect(r1.allowed).toBe(true);

        const r2 = await verifyReasoningGate({
            toolName: 'view_file',
            params: { path: filePath },
            messages: [],
            context,
        });
        expect(r2.allowed).toBe(true);

        const r3 = await verifyReasoningGate({
            toolName: 'view_file',
            params: { path: filePath },
            messages: [],
            context,
        });
        expect(r3.allowed).toBe(false);
        expect(r3.reason).toContain('CRITICAL CONTEXT TRAP PREVENTION');
    });

    test('resets read count after an edit tool is run', async () => {
        const filePath = path.join(tmpDir, 'reset-read.txt');
        await fs.writeFile(filePath, 'hello');
        const sid = `reset_${Date.now()}`;
        const context = { sid, workspacePath: tmpDir };

        const r1 = await verifyReasoningGate({
            toolName: 'view_file',
            params: { path: filePath },
            messages: [],
            context,
        });
        expect(r1.allowed).toBe(true);

        const r2 = await verifyReasoningGate({
            toolName: 'view_file',
            params: { path: filePath },
            messages: [],
            context,
        });
        expect(r2.allowed).toBe(true);

        // Edit the file to reset read count
        const editResult = await verifyReasoningGate({
            toolName: 'replace_file_content',
            params: { path: filePath },
            messages: [],
            context,
        });
        expect(editResult.allowed).toBe(true);

        // Should be allowed to read again now
        const r3 = await verifyReasoningGate({
            toolName: 'view_file',
            params: { path: filePath },
            messages: [],
            context,
        });
    });

    test('blocks consecutive diagnostic tool execution exceeding threshold and resets count after edit tool', async () => {
        const sid = `diagnostic_consecutive_${Date.now()}`;
        const context = { sid, workspacePath: tmpDir };

        // Make 14 diagnostic calls (should be allowed with no warning)
        for (let i = 0; i < 14; i++) {
            const r = await verifyReasoningGate({
                toolName: 'list_dir',
                params: { DirectoryPath: tmpDir },
                messages: [],
                context
            });
            expect(r.allowed).toBe(true);
            expect(r.warning).toBeUndefined();
        }

        // The 15th call should be allowed but trigger a soft warning
        const rSoft = await verifyReasoningGate({
            toolName: 'list_dir',
            params: { DirectoryPath: tmpDir },
            messages: [],
            context
        });
        expect(rSoft.allowed).toBe(true);
        console.log('rSoft result:', rSoft);
        expect(rSoft.warning).toBeDefined();
        expect(rSoft.warning).toContain('Consecutive');

        // Make 5 more calls to reach the DECISIVE_MUTATION_THRESHOLD (20)
        for (let i = 0; i < 5; i++) {
            const r = await verifyReasoningGate({
                toolName: 'list_dir',
                params: { DirectoryPath: tmpDir },
                messages: [],
                context
            });
            expect(r.allowed).toBe(true);
        }

        // The 21st call should be blocked by DECISIVE MUTATION LAW
        const rBlocked = await verifyReasoningGate({
            toolName: 'list_dir',
            params: { DirectoryPath: tmpDir },
            messages: [],
            context
        });
        expect(rBlocked.allowed).toBe(false);
        expect(rBlocked.reason).toContain('DECISIVE MUTATION LAW');

        // Edit tool call should reset the diagnostic count
        const rEdit = await verifyReasoningGate({
            toolName: 'write_to_file',
            params: { path: 'some-file.txt', content: 'test' },
            messages: [],
            context
        });
        expect(rEdit.allowed).toBe(true);

        // A new diagnostic call should be allowed again
        const rAllowedAgain = await verifyReasoningGate({
            toolName: 'list_dir',
            params: { DirectoryPath: tmpDir },
            messages: [],
            context
        });
        expect(rAllowedAgain.allowed).toBe(true);
        expect(rAllowedAgain.warning).toBeUndefined();
    });

    test('blocks consecutive duplicate search queries and resets after non-search tool', async () => {
        const sid = `search_duplicate_${Date.now()}`;
        const context = { sid, workspacePath: tmpDir };

        const r1 = await verifyReasoningGate({
            toolName: 'grep_search',
            params: { query: 'same_query' },
            messages: [],
            context
        });
        expect(r1.allowed).toBe(true);

        const r2 = await verifyReasoningGate({
            toolName: 'grep_search',
            params: { query: 'same_query' },
            messages: [],
            context
        });
        expect(r2.allowed).toBe(false);
        expect(r2.reason).toContain('DUPLICATE SEARCH PREVENTION');

        const rNonSearch = await verifyReasoningGate({
            toolName: 'view_file',
            params: { path: 'file.txt' },
            messages: [],
            context
        });
        expect(rNonSearch.allowed).toBe(true);

        const r3 = await verifyReasoningGate({
            toolName: 'grep_search',
            params: { query: 'same_query' },
            messages: [],
            context
        });
        expect(r3.allowed).toBe(true);
    });
});

describe('checkPlanAdherence', () => {
    test('aligned when no plan recorded', async () => {
        const result = await checkPlanAdherence(
            'write_to_file',
            { path: '/tmp/x.js' },
            [],
            { sid: `no_plan_${Date.now()}_${Math.random()}`, workspacePath: tmpDir }
        );
        expect(result.aligned).toBe(true);
    });

    test('skips check for plan_document itself', async () => {
        const result = await checkPlanAdherence(
            'plan_document',
            { title: 'x', content: 'y' },
            [],
            { sid: `plan_sid_${Date.now()}_${Math.random()}`, workspacePath: tmpDir }
        );
        expect(result.aligned).toBe(true);
    });
});

describe('verifyStepOutput', () => {
    test('returns output unchanged when no plan recorded', async () => {
        const out = 'Tool output here';
        const result = await verifyStepOutput(
            'run_command',
            { command: 'ls' },
            out,
            { sid: `step_sid_${Date.now()}_${Math.random()}`, workspacePath: tmpDir }
        );
        expect(result).toBe(out);
    });
});

describe('verifyTaskCompletion', () => {
    test('returns a decision object with verified boolean', async () => {
        const result = await verifyTaskCompletion(
            [{ role: 'user', content: 'Do a thing' }],
            { sid: `task_sid_${Date.now()}_${Math.random()}`, workspacePath: tmpDir }
        );
        expect(result).toHaveProperty('verified');
        expect(typeof result.verified).toBe('boolean');
    }, 30000);
});
