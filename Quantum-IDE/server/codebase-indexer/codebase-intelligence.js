// codebase-indexer/codebase-intelligence.js
// ═══════════════════════════════════════════════════════════════════
// 🧠 Codebase Intelligence — Phase A Upgrade
// Neural Semantic Search + TF-IDF + BM25 (3-Layer Hybrid)
// ═══════════════════════════════════════════════════════════════════

import { scanWorkspace, indexFile, fileHash } from './indexer.js';
import { VectorStore, tokenize } from './embeddings.js';
import fs from 'fs/promises';
import path from 'path';

class CodebaseIntelligence {
	constructor() {
		this.store = new VectorStore();
		this.workspacePath = null;
		this.isIndexing = false;
		this.progress = { total: 0, done: 0, percent: 0 };
		this.indexCache = path.join(process.cwd(), 'server', 'data', 'codebase-index.json');
		this.lastFullIndex = null;
		this.watchers = [];
		this._neuralInitialized = false;
	}

	/**
	 * 🧬 تهيئة Neural Engine (يُستدعى مرة واحدة عند بدء السيرفر)
	 */
	async initNeural() {
		if (this._neuralInitialized) return;
		this._neuralInitialized = true;
		const ok = await this.store.initNeural();
		if (ok) {
			console.log('[CodebaseIntelligence] 🧬 Neural search engine activated!');
		} else {
			console.log('[CodebaseIntelligence] ℹ️ Running in classic mode (TF-IDF + BM25)');
		}
		return ok;
	}

	/**
	 * 🚀 فهرسة كاملة لمجلد المشروع
	 */
	async fullIndex(workspacePath, onProgress = null) {
		if (this.isIndexing) {
			console.log('[CodebaseIntelligence] ⚠️ Already indexing, skipping...');
			return this.store.getStats();
		}

		this.isIndexing = true;
		this.workspacePath = workspacePath;
		console.log(`[CodebaseIntelligence] 🚀 Starting full index of: ${workspacePath}`);

		try {
			// 0. تهيئة Neural (لو لم تبدأ بعد)
			await this.initNeural();

			// 1. مسح كل الملفات
			const files = await scanWorkspace(workspacePath);
			this.progress = { total: files.length, done: 0, percent: 0 };
			console.log(`[CodebaseIntelligence] 📂 Found ${files.length} indexable files`);

			if (onProgress) onProgress(this.progress);

			// 2. فهرسة كل ملف
			let totalChunks = 0;
			const newHashes = new Map();

			for (const file of files) {
				try {
					// التحقق من التغييرات
					const content = await fs.readFile(file.fullPath, 'utf8');
					const hash = fileHash(content);
					newHashes.set(file.path, hash);

					// لو الملف لم يتغير، تخطي
					if (this.store.fileHashes.get(file.path) === hash) {
						this.progress.done++;
						continue;
					}

					// حذف chunks القديمة وإضافة الجديدة
					this.store.removeFile(file.path);

					const result = await indexFile(file.fullPath, file.path);
					if (result && result.chunks.length > 0) {
						this.store.addChunks(result.chunks);
						totalChunks += result.chunks.length;
					}
				} catch (e) {
					// تجاهل الملفات غير القابلة للقراءة
				}

				this.progress.done++;
				this.progress.percent = Math.round((this.progress.done / this.progress.total) * 100);

				// تحديث UI كل 10 ملفات
				if (onProgress && this.progress.done % 10 === 0) {
					onProgress(this.progress);
				}
			}

			// 3. تحديث الهاشات
			this.store.fileHashes = newHashes;

			// 4. بناء المؤشرات (يشمل Neural embeddings)
			await this.store.buildIndex();

			// 5. حفظ الكاش
			await this.saveCache();

			this.lastFullIndex = new Date().toISOString();
			this.progress.percent = 100;
			if (onProgress) onProgress(this.progress);

			const stats = this.store.getStats();
			console.log(`[CodebaseIntelligence] ✅ Indexing complete! ${stats.totalChunks} chunks from ${stats.totalFiles} files [${stats.searchMode}]`);

			return stats;
		} finally {
			this.isIndexing = false;
		}
	}

	/**
	 * 📄 فهرسة ملف واحد (عند الحفظ)
	 */
	async indexSingleFile(filePath, workspacePath = null) {
		const wp = workspacePath || this.workspacePath;
		if (!wp) return;

		try {
			const relativePath = path.relative(wp, filePath).replace(/\\/g, '/');
			const content = await fs.readFile(filePath, 'utf8');
			const hash = fileHash(content);

			// لو لم يتغير
			if (this.store.fileHashes.get(relativePath) === hash) return;

			// إعادة فهرسة
			this.store.removeFile(relativePath);
			const result = await indexFile(filePath, relativePath);
			if (result && result.chunks.length > 0) {
				this.store.addChunks(result.chunks);
				this.store.fileHashes.set(relativePath, hash);

				// إعادة بناء المؤشرات (يشمل neural)
				await this.store.buildIndex();

				console.log(`[CodebaseIntelligence] 🔄 Re-indexed: ${relativePath} (${result.chunks.length} chunks)`);
			}

			// حفظ الكاش
			await this.saveCache();
		} catch (e) {
			console.warn(`[CodebaseIntelligence] ⚠️ Failed to re-index ${filePath}: ${e.message}`);
		}
	}

	/**
	 * 🔍 بحث في الكودبيس (الآن async لدعم Neural search)
	 * @param {string} query — سؤال أو وصف طبيعي
	 * @param {number} topK — عدد النتائج
	 * @returns {Array<{file, content, score, startLine, endLine}>}
	 */
	async search(query, topK = 8) {
		if (!this.store.getStats().isReady) {
			console.warn('[CodebaseIntelligence] ⚠️ Index not ready yet');
			return [];
		}

		const results = await this.store.search(query, topK);

		return results.map(r => ({
			file: r.metadata?.file || 'unknown',
			content: r.content,
			score: Math.round(r.score * 100) / 100,
			neuralScore: Math.round((r.neuralScore || 0) * 100) / 100,
			startLine: r.metadata?.startLine || 0,
			endLine: r.metadata?.endLine || 0,
			type: r.metadata?.type || 'code',
			name: r.metadata?.name || '',
			language: r.metadata?.language || 'text'
		}));
	}

	/**
	 * 🤖 تحويل نتائج البحث لسياق يُحقن في prompt الوكيل
	 */
	async searchForAgent(query, topK = 5) {
		const results = await this.search(query, topK);
		if (results.length === 0) return null;

		const mode = this.store.getStats().searchMode;
		let context = `\n\n🔍 ═══ نتائج البحث في الكودبيس (${results.length} matches) [${mode}] ═══\n`;

		for (const r of results) {
			const neuralTag = r.neuralScore > 0 ? ` neural:${r.neuralScore}` : '';
			const header = `--- 📄 ${r.file} [L${r.startLine}-L${r.endLine}] (${r.name || r.type}) — relevance: ${r.score}${neuralTag} ---`;
			// نحد المحتوى بـ 60 سطر لكل نتيجة
			const contentLines = r.content.split('\n');
			const truncated = contentLines.length > 60
				? contentLines.slice(0, 60).join('\n') + '\n... (truncated)'
				: r.content;
			context += `\n${header}\n${truncated}\n`;
		}

		context += `\n═══ نهاية نتائج البحث ═══\n`;
		return context;
	}

	/**
	 * 💾 حفظ الكاش في ملف JSON
	 */
	async saveCache() {
		try {
			const dir = path.dirname(this.indexCache);
			await fs.mkdir(dir, { recursive: true });
			const data = JSON.stringify(this.store.exportIndex(), null, 0);
			await fs.writeFile(this.indexCache, data, 'utf8');
			console.log(`[CodebaseIntelligence] 💾 Cache saved (${(Buffer.byteLength(data) / 1024).toFixed(1)}KB)`);
		} catch (e) {
			console.warn(`[CodebaseIntelligence] ⚠️ Failed to save cache: ${e.message}`);
		}
	}

	/**
	 * 📂 تحميل الكاش من ملف JSON
	 */
	async loadCache() {
		try {
			// تهيئة Neural أولاً
			await this.initNeural();

			const data = await fs.readFile(this.indexCache, 'utf8');
			const parsed = JSON.parse(data);
			if (this.store.importIndex(parsed)) {
				const stats = this.store.getStats();
				console.log(`[CodebaseIntelligence] 📂 Cache loaded: ${stats.totalChunks} chunks [${stats.searchMode}]`);

				// حساب Neural embeddings في الخلفية (لو متاح)
				if (this.store._neuralReady) {
					console.log('[CodebaseIntelligence] 🧬 Computing neural embeddings for cached chunks in background...');
					// Don't await — let it run in background
					this.store.buildIndex().then(() => {
						this.saveCache().catch(() => { });
						console.log('[CodebaseIntelligence] 🧬 Background neural embeddings complete!');
					}).catch(e => {
						console.warn(`[CodebaseIntelligence] ⚠️ Background neural failed: ${e.message}`);
					});
				}

				return true;
			}
		} catch (e) {
			// لا يوجد كاش — سيتم بناء واحد جديد
		}
		return false;
	}

	/**
	 * 📊 إحصائيات
	 */
	getStatus() {
		return {
			...this.store.getStats(),
			isIndexing: this.isIndexing,
			progress: this.progress,
			workspacePath: this.workspacePath,
			lastFullIndex: this.lastFullIndex
		};
	}
}

// Singleton instance
export const codebaseIntelligence = new CodebaseIntelligence();
export default codebaseIntelligence;
