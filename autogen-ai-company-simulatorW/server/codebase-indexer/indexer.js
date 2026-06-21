// codebase-indexer/indexer.js
// ═══════════════════════════════════════════════════════════════════
// 🧠 Codebase Indexer — يقرأ الملفات ويقسمها إلى chunks ذكية
// ═══════════════════════════════════════════════════════════════════

import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';

// مجلدات وملفات يتم تجاهلها
const IGNORE_DIRS = new Set([
	'node_modules', '.git', 'dist', 'build', '.next', '.cache',
	'__pycache__', '.vscode', 'coverage', 'out', 'vendor',
	'.turbo', '.svelte-kit', '.angular', '.nuxt', 'tmp', '.tmp'
]);

const IGNORE_FILES = new Set([
	'.DS_Store', 'package-lock.json', 'yarn.lock', 'pnpm-lock.yaml',
	'.gitignore', '.env', 'thumbs.db'
]);

const CODE_EXTENSIONS = new Set([
	'.js', '.jsx', '.ts', '.tsx', '.css', '.html', '.json', '.md',
	'.py', '.java', '.go', '.rs', '.vue', '.svelte', '.rb', '.php',
	'.c', '.cpp', '.h', '.hpp', '.cs', '.swift', '.kt', '.scala',
	'.sh', '.bash', '.zsh', '.yaml', '.yml', '.toml', '.xml',
	'.sql', '.graphql', '.prisma', '.proto'
]);

// حجم أقصى لكل ملف (100KB)
const MAX_FILE_SIZE = 100 * 1024;

/**
 * 🧠 تقسيم الكود إلى chunks ذكية بناءً على البنية
 * بدل تقسيم عشوائي كل N سطر، نقسم على حدود الدوال والكلاسات
 */
export function chunkCode(content, filePath, language) {
	const lines = content.split('\n');
	const chunks = [];
	const ext = path.extname(filePath).toLowerCase();

	// للملفات الصغيرة (أقل من 50 سطر) — chunk واحد
	if (lines.length <= 50) {
		chunks.push({
			content: content,
			startLine: 1,
			endLine: lines.length,
			type: 'full_file',
			name: path.basename(filePath)
		});
		return chunks;
	}

	// تقسيم ذكي بناءً على اللغة
	const isJSLike = ['.js', '.jsx', '.ts', '.tsx', '.vue', '.svelte'].includes(ext);
	const isPython = ext === '.py';
	const isCLike = ['.c', '.cpp', '.h', '.hpp', '.cs', '.java', '.go', '.rs', '.kt', '.swift', '.scala'].includes(ext);
	const isMarkdown = ['.md', '.mdx'].includes(ext);

	if (isJSLike || isCLike) {
		return chunkByBraces(lines, filePath);
	} else if (isPython) {
		return chunkByIndentation(lines, filePath);
	} else if (isMarkdown) {
		return chunkByHeadings(lines, filePath);
	} else {
		// Fallback: تقسيم كل 40 سطر مع overlap 5 أسطر
		return chunkByLines(lines, filePath, 40, 5);
	}
}

/**
 * تقسيم بناءً على الأقواس (JS/TS/C/Java/etc.)
 */
function chunkByBraces(lines, filePath) {
	const chunks = [];
	let currentChunk = [];
	let currentStart = 1;
	let braceDepth = 0;
	let inTopLevel = true;

	// أولاً: imports/requires في chunk واحد
	let importEnd = 0;
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i].trim();
		if (line.startsWith('import ') || line.startsWith('const ') && line.includes('require(') ||
			line.startsWith('export ') && !line.includes('{') && !line.includes('function') && !line.includes('class') ||
			line === '' || line.startsWith('//') || line.startsWith('/*') || line.startsWith('*')) {
			importEnd = i;
		} else {
			break;
		}
	}

	if (importEnd > 0) {
		chunks.push({
			content: lines.slice(0, importEnd + 1).join('\n'),
			startLine: 1,
			endLine: importEnd + 1,
			type: 'imports',
			name: 'imports'
		});
		currentStart = importEnd + 2;
	}

	// ثم نمشي على الأسطر نبحث عن function/class/export
	let blockStart = currentStart - 1;
	let blockName = '';

	for (let i = (currentStart - 1); i < lines.length; i++) {
		const line = lines[i];
		const trimmed = line.trim();

		// كشف بداية block جديد
		const funcMatch = trimmed.match(/^(?:export\s+)?(?:async\s+)?(?:function|class|const|let|var)\s+(\w+)/);
		const methodMatch = trimmed.match(/^\s*(?:async\s+)?(\w+)\s*\(/);
		const arrowMatch = trimmed.match(/^(?:export\s+)?(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s+)?\(?/);

		if (braceDepth === 0 && (funcMatch || arrowMatch)) {
			// حفظ الـ chunk السابق لو موجود
			if (currentChunk.length > 0 && currentChunk.some(l => l.trim())) {
				chunks.push({
					content: currentChunk.join('\n'),
					startLine: blockStart + 1,
					endLine: blockStart + currentChunk.length,
					type: 'code_block',
					name: blockName || 'anonymous'
				});
			}
			currentChunk = [];
			blockStart = i;
			blockName = (funcMatch?.[1] || arrowMatch?.[1] || '').substring(0, 50);
		}

		currentChunk.push(line);

		// تتبع عمق الأقواس
		for (const ch of line) {
			if (ch === '{') braceDepth++;
			if (ch === '}') braceDepth--;
		}

		// نهاية block (الأقواس اتقفلت)
		if (braceDepth === 0 && currentChunk.length > 3 && trimmed.endsWith('}')) {
			chunks.push({
				content: currentChunk.join('\n'),
				startLine: blockStart + 1,
				endLine: i + 1,
				type: 'function',
				name: blockName || 'anonymous'
			});
			currentChunk = [];
			blockStart = i + 1;
			blockName = '';
		}

		// failsafe: لو الـ chunk أصبح كبير جداً
		if (currentChunk.length > 100) {
			chunks.push({
				content: currentChunk.join('\n'),
				startLine: blockStart + 1,
				endLine: i + 1,
				type: 'code_block',
				name: blockName || 'large_block'
			});
			currentChunk = [];
			blockStart = i + 1;
			blockName = '';
		}
	}

	// الباقي
	if (currentChunk.length > 0 && currentChunk.some(l => l.trim())) {
		chunks.push({
			content: currentChunk.join('\n'),
			startLine: blockStart + 1,
			endLine: blockStart + currentChunk.length,
			type: 'code_block',
			name: blockName || 'remaining'
		});
	}

	return chunks.length > 0 ? chunks : chunkByLines(lines, filePath, 40, 5);
}

/**
 * تقسيم بناءً على المسافات البادئة (Python)
 */
function chunkByIndentation(lines, filePath) {
	const chunks = [];
	let currentChunk = [];
	let blockStart = 0;
	let blockName = '';

	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		const trimmed = line.trim();

		// بداية def/class جديدة على مستوى top-level
		if (/^(?:def |class |async def )/.test(trimmed)) {
			if (currentChunk.length > 0) {
				chunks.push({
					content: currentChunk.join('\n'),
					startLine: blockStart + 1,
					endLine: blockStart + currentChunk.length,
					type: trimmed.startsWith('class') ? 'class' : 'function',
					name: blockName
				});
			}
			currentChunk = [];
			blockStart = i;
			blockName = trimmed.match(/(?:def|class|async def)\s+(\w+)/)?.[1] || 'anonymous';
		}

		currentChunk.push(line);
	}

	if (currentChunk.length > 0) {
		chunks.push({
			content: currentChunk.join('\n'),
			startLine: blockStart + 1,
			endLine: blockStart + currentChunk.length,
			type: 'code_block',
			name: blockName || 'remaining'
		});
	}

	return chunks.length > 0 ? chunks : chunkByLines(lines, filePath, 40, 5);
}

/**
 * تقسيم بناءً على العناوين (Markdown)
 */
function chunkByHeadings(lines, filePath) {
	const chunks = [];
	let currentChunk = [];
	let blockStart = 0;
	let blockName = path.basename(filePath);

	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		if (/^#{1,3}\s/.test(line) && currentChunk.length > 0) {
			chunks.push({
				content: currentChunk.join('\n'),
				startLine: blockStart + 1,
				endLine: blockStart + currentChunk.length,
				type: 'section',
				name: blockName
			});
			currentChunk = [];
			blockStart = i;
			blockName = line.replace(/^#+\s*/, '').trim().substring(0, 60);
		}
		currentChunk.push(line);
	}

	if (currentChunk.length > 0) {
		chunks.push({
			content: currentChunk.join('\n'),
			startLine: blockStart + 1,
			endLine: blockStart + currentChunk.length,
			type: 'section',
			name: blockName
		});
	}

	return chunks;
}

/**
 * Fallback: تقسيم كل N سطر
 */
function chunkByLines(lines, filePath, chunkSize = 40, overlap = 5) {
	const chunks = [];
	for (let i = 0; i < lines.length; i += (chunkSize - overlap)) {
		const end = Math.min(i + chunkSize, lines.length);
		chunks.push({
			content: lines.slice(i, end).join('\n'),
			startLine: i + 1,
			endLine: end,
			type: 'lines',
			name: `lines_${i + 1}_${end}`
		});
		if (end >= lines.length) break;
	}
	return chunks;
}

/**
 * 📂 مسح مجلد المشروع واستخراج كل الملفات القابلة للفهرسة
 */
export async function scanWorkspace(workspacePath, maxDepth = 6) {
	const files = [];

	async function scan(dir, depth) {
		if (depth > maxDepth) return;
		try {
			const entries = await fs.readdir(dir, { withFileTypes: true });
			for (const entry of entries) {
				if (entry.name.startsWith('.') && entry.name !== '.env.example') continue;

				const fullPath = path.join(dir, entry.name);
				const relativePath = path.relative(workspacePath, fullPath).replace(/\\/g, '/');

				if (entry.isDirectory()) {
					if (!IGNORE_DIRS.has(entry.name)) {
						await scan(fullPath, depth + 1);
					}
				} else if (entry.isFile()) {
					if (IGNORE_FILES.has(entry.name)) continue;
					const ext = path.extname(entry.name).toLowerCase();
					if (!CODE_EXTENSIONS.has(ext)) continue;

					try {
						const stat = await fs.stat(fullPath);
						if (stat.size > MAX_FILE_SIZE) continue;
						if (stat.size === 0) continue;

						files.push({
							path: relativePath,
							fullPath,
							size: stat.size,
							ext,
							mtime: stat.mtimeMs
						});
					} catch (e) { /* skip */ }
				}
			}
		} catch (e) { /* skip inaccessible */ }
	}

	await scan(workspacePath, 0);
	return files;
}

/**
 * 🔑 حساب hash لملف (للكشف عن التغييرات)
 */
export function fileHash(content) {
	return crypto.createHash('md5').update(content).digest('hex');
}

/**
 * 🧩 فهرسة ملف واحد → إرجاع chunks مع metadata
 */
export async function indexFile(filePath, relativePath) {
	try {
		const content = await fs.readFile(filePath, 'utf8');
		const hash = fileHash(content);
		const ext = path.extname(filePath).toLowerCase();
		const language = extToLanguage(ext);

		const chunks = chunkCode(content, filePath, language);

		return {
			file: relativePath,
			hash,
			language,
			totalLines: content.split('\n').length,
			chunks: chunks.map((chunk, index) => ({
				id: `${relativePath}::${index}`,
				content: chunk.content,
				metadata: {
					file: relativePath,
					language,
					startLine: chunk.startLine,
					endLine: chunk.endLine,
					type: chunk.type,
					name: chunk.name,
					chunkIndex: index
				}
			}))
		};
	} catch (e) {
		console.warn(`[Indexer] ⚠️ Failed to index ${relativePath}: ${e.message}`);
		return null;
	}
}

/**
 * امتداد → لغة
 */
function extToLanguage(ext) {
	const map = {
		'.js': 'javascript', '.jsx': 'javascript', '.ts': 'typescript', '.tsx': 'typescript',
		'.py': 'python', '.java': 'java', '.go': 'go', '.rs': 'rust',
		'.css': 'css', '.html': 'html', '.json': 'json', '.md': 'markdown',
		'.vue': 'vue', '.svelte': 'svelte', '.rb': 'ruby', '.php': 'php',
		'.c': 'c', '.cpp': 'cpp', '.cs': 'csharp', '.swift': 'swift',
		'.kt': 'kotlin', '.scala': 'scala', '.sh': 'shell',
		'.yaml': 'yaml', '.yml': 'yaml', '.xml': 'xml', '.sql': 'sql',
		'.graphql': 'graphql', '.prisma': 'prisma', '.proto': 'protobuf'
	};
	return map[ext] || 'text';
}

export default { chunkCode, scanWorkspace, indexFile, fileHash };
