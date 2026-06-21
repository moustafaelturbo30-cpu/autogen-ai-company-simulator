import fs from 'fs/promises';
import path from 'path';

const MEMORY_DIR = path.join(process.cwd(), 'server', 'data', 'agent-memories');

async function wipeGlobalMemories() {
  try {
    const files = await fs.readdir(MEMORY_DIR);
    let deletedCount = 0;
    for (const file of files) {
      if (file.endsWith('.json') && !file.includes('__')) {
        await fs.unlink(path.join(MEMORY_DIR, file));
        deletedCount++;
      }
    }
    console.log('[MemoryWipe] Wiped ' + deletedCount + ' global memory files.');
  } catch (err) {
    console.error('[MemoryWipe] Failed: ' + err.message);
  }
}

wipeGlobalMemories();
