import { execSync } from 'child_process';

const SAFE_READ_COMMANDS = [
    'cat ', 'cat\t', 'grep ', 'grep\t', 'find ', 'find\t',
    'ls ', 'ls\t', 'ls\n', 'wc ', 'wc\t', 'head ', 'head\t', 'tail ', 'tail\t',
    'sed -n', 'file ', 'stat ', 'tree ', 'pwd', 'echo ',
    'du ', 'du\t', 'sort ', 'sort\t', 'awk ', 'awk\t', 'cut ', 'cut\t', 'uniq '
];

const DANGEROUS_PATTERNS = [
    'rm ', 'rm\t', 'rmdir', 'mv ', 'cp ', 'chmod', 'chown',
    'sudo', 'npm ', 'npx ', 'yarn ', 'pnpm ', 'pip ', 'apt', 'brew ',
    'docker ', 'git push', 'git reset', 'git rebase', 'git checkout',
    'curl ', 'wget ', '>', '>>', '&&', ';', 'kill ', 'pkill',
    'xargs rm', 'xargs mv', 'xargs cp', 'xargs chmod'
];

export function isDangerousCommand(cmd) {
    const cmdLower = cmd.toLowerCase().trim();
    const hasPipe = cmdLower.includes('|');
    
    if (hasPipe) {
        const segments = cmdLower.split('|').map(s => s.trim());
        if (!SAFE_READ_COMMANDS.some(safe => segments[0].startsWith(safe))) return true;
        for (const seg of segments) {
            if (DANGEROUS_PATTERNS.some(danger => seg.includes(danger))) return true;
            if (seg.includes('>') && !seg.includes('/dev/null')) return true;
        }
        const SAFE_PIPE_TARGETS = ['sort', 'head', 'tail', 'grep', 'wc', 'awk', 'cut', 'uniq', 'sed', 'tr ', 'tee ', 'less', 'more', 'cat', 'xargs'];
        for (const seg of segments.slice(1)) {
            if (!SAFE_PIPE_TARGETS.some(safe => seg.startsWith(safe))) return true;
        }
        return false;
    }

    return !(SAFE_READ_COMMANDS.some(safe => cmdLower.startsWith(safe))) ||
           DANGEROUS_PATTERNS.some(danger => cmdLower.includes(danger)) ||
           (cmdLower.includes('>') && !cmdLower.includes('/dev/null'));
}

export async function executeSafeCommand(cmd, workspacePath) {
    return new Promise((resolve, reject) => {
        try {
            const output = execSync(cmd, {
                cwd: workspacePath || process.cwd(),
                encoding: 'utf8',
                timeout: 10000, 
                maxBuffer: 512 * 1024
            });
            resolve(output);
        } catch (e) {
            reject(e);
        }
    });
}
