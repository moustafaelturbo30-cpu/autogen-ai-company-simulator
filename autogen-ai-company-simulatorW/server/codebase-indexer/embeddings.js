// codebase-indexer/embeddings.js
// ═══════════════════════════════════════════════════════════════════
// 🧠 Embeddings Generator — Phase A Upgrade
// Hybrid Search: Neural Embeddings + TF-IDF + BM25
// Neural: @xenova/transformers (all-MiniLM-L6-v2, 100% local)
// ═══════════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════════
// 🔤 Tokenizer — تحويل النص لكلمات مفتاحية
// ═══════════════════════════════════════════════════════════════════

const STOP_WORDS = new Set([
	'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
	'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'shall',
	'should', 'may', 'might', 'must', 'can', 'could', 'to', 'of', 'in',
	'for', 'on', 'with', 'at', 'by', 'from', 'as', 'into', 'through',
	'during', 'before', 'after', 'above', 'below', 'this', 'that', 'these',
	'those', 'it', 'its', 'and', 'but', 'or', 'nor', 'not', 'so', 'if',
	'then', 'than', 'too', 'very', 'just', 'about', 'up', 'out', 'all',
	'each', 'every', 'both', 'few', 'more', 'most', 'other', 'some', 'such',
	'no', 'only', 'own', 'same', 'here', 'there', 'when', 'where', 'how',
	'what', 'which', 'who', 'whom', 'why',
	// كلمات برمجية شائعة جداً (noise)
	'const', 'let', 'var', 'return', 'function', 'new', 'true', 'false', 'null',
	'undefined', 'import', 'export', 'default', 'from', 'require', 'module',
	'class', 'extends', 'constructor', 'this', 'super', 'static', 'async', 'await',
	'try', 'catch', 'throw', 'finally', 'if', 'else', 'switch', 'case', 'break',
	'continue', 'for', 'while', 'do', 'void', 'typeof', 'instanceof'
]);

/**
 * تحويل نص/كود إلى tokens مفيدة
 */
export function tokenize(text) {
	if (!text) return [];

	// 1. تحويل camelCase/PascalCase إلى كلمات منفصلة
	let expanded = text.replace(/([a-z])([A-Z])/g, '$1 $2');
	// snake_case → كلمات
	expanded = expanded.replace(/_/g, ' ');
	// kebab-case → كلمات
	expanded = expanded.replace(/-/g, ' ');

	// 2. إزالة رموز خاصة وترك الكلمات والأرقام
	expanded = expanded.replace(/[^a-zA-Z0-9\u0600-\u06FF\s]/g, ' ');

	// 3. تقسيم لكلمات
	const words = expanded.toLowerCase().split(/\s+/).filter(w => w.length > 1);

	// 4. إزالة الكلمات الشائعة (stop words)
	return words.filter(w => !STOP_WORDS.has(w) && w.length > 1);
}

// ═══════════════════════════════════════════════════════════════════
// 🧬 Neural Embedding Engine (NEW — Phase A)
// Uses @xenova/transformers for local semantic embeddings
// Model: all-MiniLM-L6-v2 (22MB, 384-dim vectors, ~50ms/embed)
// ═══════════════════════════════════════════════════════════════════

export class NeuralEmbeddingEngine {
	constructor() {
		this.embedder = null;
		this.isReady = false;
		this.isLoading = false;
		this._initPromise = null;
		this._cache = new Map(); // text → vector (LRU-like cache)
		this._cacheMaxSize = 5000;
	}

	/**
	 * 🚀 تحميل النموذج (مرة واحدة — يُخزن محلياً بعد أول تحميل)
	 */
	async initialize() {
		if (this.isReady) return true;
		if (this._initPromise) return this._initPromise;

		this._initPromise = (async () => {
			if (this.isReady) return true;
			this.isLoading = true;
			try {
				// Dynamic import to avoid blocking if package not installed
				const { pipeline } = await import('@xenova/transformers');
				console.log('[NeuralEngine] 🧬 Loading embedding model (first time downloads ~22MB)...');
				this.embedder = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', {
					// Use quantized model for faster inference
					quantized: true
				});
				this.isReady = true;
				this.isLoading = false;
				console.log('[NeuralEngine] ✅ Model loaded! Neural search is active.');
				return true;
			} catch (e) {
				this.isLoading = false;
				console.warn(`[NeuralEngine] ⚠️ Failed to load model: ${e.message}`);
				console.warn('[NeuralEngine] 💡 Install with: npm install @xenova/transformers');
				console.warn('[NeuralEngine] Falling back to TF-IDF + BM25 only.');
				return false;
			}
		})();

		return this._initPromise;
	}

	/**
	 * 🔢 تحويل نص إلى vector رقمي (384 dimensions)
	 */
	async embed(text) {
		if (!this.isReady || !this.embedder) return null;

		// Check cache first
		const cacheKey = text.substring(0, 500); // limit cache key size
		if (this._cache.has(cacheKey)) {
			return this._cache.get(cacheKey);
		}

		try {
			const output = await this.embedder(text, {
				pooling: 'mean',
				normalize: true
			});
			const vector = Array.from(output.data);

			// Store in cache
			if (this._cache.size >= this._cacheMaxSize) {
				// Remove oldest entry (simple LRU)
				const firstKey = this._cache.keys().next().value;
				this._cache.delete(firstKey);
			}
			this._cache.set(cacheKey, vector);

			return vector;
		} catch (e) {
			console.warn(`[NeuralEngine] ⚠️ Embed failed: ${e.message}`);
			return null;
		}
	}

	/**
	 * 📦 Batch embed — فهرسة مجموعة نصوص دفعة واحدة (أسرع)
	 */
	async embedBatch(texts, batchSize = 32) {
		if (!this.isReady) return texts.map(() => null);

		const results = [];
		for (let i = 0; i < texts.length; i += batchSize) {
			const batch = texts.slice(i, i + batchSize);
			const embeddings = await Promise.all(
				batch.map(text => this.embed(text))
			);
			results.push(...embeddings);
		}
		return results;
	}

	/**
	 * 📐 Cosine Similarity بين vectorين
	 */
	cosineSimilarity(vecA, vecB) {
		if (!vecA || !vecB || vecA.length !== vecB.length) return 0;

		let dot = 0, normA = 0, normB = 0;
		for (let i = 0; i < vecA.length; i++) {
			dot += vecA[i] * vecB[i];
			normA += vecA[i] * vecA[i];
			normB += vecB[i] * vecB[i];
		}
		const magnitude = Math.sqrt(normA) * Math.sqrt(normB);
		return magnitude === 0 ? 0 : dot / magnitude;
	}

	/**
	 * 🔍 بحث neural في مجموعة documents
	 */
	async searchNeural(query, documents, topK = 10) {
		const queryVec = await this.embed(query);
		if (!queryVec) return [];

		const scored = [];
		for (const doc of documents) {
			if (!doc.neuralVector) continue;
			const score = this.cosineSimilarity(queryVec, doc.neuralVector);
			if (score > 0.15) { // minimum threshold
				scored.push({ id: doc.id, score, metadata: doc.metadata });
			}
		}

		scored.sort((a, b) => b.score - a.score);
		return scored.slice(0, topK);
	}

	/**
	 * 📊 إحصائيات
	 */
	getStatus() {
		return {
			isReady: this.isReady,
			isLoading: this.isLoading,
			cacheSize: this._cache.size,
			model: 'all-MiniLM-L6-v2',
			dimensions: 384
		};
	}
}

// ═══════════════════════════════════════════════════════════════════
// 📊 TF-IDF Vector Engine
// ═══════════════════════════════════════════════════════════════════

export class TFIDFEngine {
	constructor() {
		// document frequency: كم document تحتوي كل كلمة
		this.df = new Map();
		// عدد الـ documents الكلي
		this.docCount = 0;
		// الـ vocabulary (كل الكلمات)
		this.vocabulary = new Set();
		// مؤشر مبني = true
		this.built = false;
	}

	/**
	 * بناء الـ IDF من مجموعة documents
	 * @param {Array<{id: string, tokens: string[]}>} documents
	 */
	build(documents) {
		this.df.clear();
		this.vocabulary.clear();
		this.docCount = documents.length;

		for (const doc of documents) {
			const uniqueTokens = new Set(doc.tokens);
			for (const token of uniqueTokens) {
				this.df.set(token, (this.df.get(token) || 0) + 1);
				this.vocabulary.add(token);
			}
		}

		this.built = true;
		console.log(`[TF-IDF] ✅ Built index: ${this.vocabulary.size} unique terms, ${this.docCount} documents`);
	}

	/**
	 * حساب TF-IDF vector لـ document
	 */
	vectorize(tokens) {
		const tf = new Map();
		for (const token of tokens) {
			tf.set(token, (tf.get(token) || 0) + 1);
		}

		// Normalize TF
		const maxTF = Math.max(...tf.values(), 1);

		const vector = {};
		for (const [token, count] of tf) {
			const normalizedTF = count / maxTF;
			const docFreq = this.df.get(token) || 0;
			const idf = docFreq > 0 ? Math.log((this.docCount + 1) / (docFreq + 1)) + 1 : 0;
			const tfidf = normalizedTF * idf;
			if (tfidf > 0) {
				vector[token] = tfidf;
			}
		}

		return vector;
	}

	/**
	 * حساب التشابه بين vector ين (Cosine Similarity)
	 */
	similarity(vecA, vecB) {
		let dotProduct = 0;
		let magA = 0;
		let magB = 0;

		// Dot product (فقط الكلمات المشتركة)
		for (const key in vecA) {
			magA += vecA[key] * vecA[key];
			if (key in vecB) {
				dotProduct += vecA[key] * vecB[key];
			}
		}

		for (const key in vecB) {
			magB += vecB[key] * vecB[key];
		}

		magA = Math.sqrt(magA);
		magB = Math.sqrt(magB);

		if (magA === 0 || magB === 0) return 0;
		return dotProduct / (magA * magB);
	}
}

// ═══════════════════════════════════════════════════════════════════
// 🔍 BM25 Search Engine (أدق من TF-IDF للبحث)
// ═══════════════════════════════════════════════════════════════════

export class BM25Engine {
	constructor(k1 = 1.5, b = 0.75) {
		this.k1 = k1;
		this.b = b;
		this.documents = [];
		this.avgDocLength = 0;
		this.df = new Map();
		this.docCount = 0;
		this.built = false;
	}

	/**
	 * بناء المؤشر
	 */
	build(documents) {
		this.documents = documents;
		this.docCount = documents.length;
		this.df.clear();

		let totalLength = 0;
		for (const doc of documents) {
			totalLength += doc.tokens.length;
			const uniqueTokens = new Set(doc.tokens);
			for (const token of uniqueTokens) {
				this.df.set(token, (this.df.get(token) || 0) + 1);
			}
		}

		this.avgDocLength = totalLength / (this.docCount || 1);
		this.built = true;
	}

	/**
	 * بحث BM25
	 * @returns {Array<{id: string, score: number, metadata: Object}>}
	 */
	search(queryTokens, topK = 10) {
		const scores = [];

		for (const doc of this.documents) {
			let score = 0;
			const docLength = doc.tokens.length;
			const tf = new Map();

			for (const token of doc.tokens) {
				tf.set(token, (tf.get(token) || 0) + 1);
			}

			for (const queryToken of queryTokens) {
				const termFreq = tf.get(queryToken) || 0;
				if (termFreq === 0) continue;

				const docFreq = this.df.get(queryToken) || 0;
				const idf = Math.log((this.docCount - docFreq + 0.5) / (docFreq + 0.5) + 1);

				const numerator = termFreq * (this.k1 + 1);
				const denominator = termFreq + this.k1 * (1 - this.b + this.b * (docLength / this.avgDocLength));

				score += idf * (numerator / denominator);
			}

			if (score > 0) {
				scores.push({ id: doc.id, score, metadata: doc.metadata });
			}
		}

		// ترتيب تنازلي حسب النتيجة
		scores.sort((a, b) => b.score - a.score);
		return scores.slice(0, topK);
	}
}

// ═══════════════════════════════════════════════════════════════════
// 🏪 Vector Store — تخزين واسترجاع (Upgraded: 3-Layer Hybrid Search)
// ═══════════════════════════════════════════════════════════════════

export class VectorStore {
	constructor() {
		this.tfidf = new TFIDFEngine();
		this.bm25 = new BM25Engine();
		this.neural = new NeuralEmbeddingEngine();
		this.documents = []; // {id, tokens, content, metadata, vector, neuralVector}
		this.fileHashes = new Map(); // file → hash (للتحقق من التغييرات)
		this.stats = { totalChunks: 0, totalFiles: 0, lastIndexed: null };
		this._neuralReady = false;
	}

	/**
	 * 🧬 تهيئة محرك Neural (يُستدعى مرة واحدة عند البدء)
	 */
	async initNeural() {
		const ok = await this.neural.initialize();
		this._neuralReady = ok;
		return ok;
	}

	/**
	 * إضافة chunks للمخزن
	 */
	addChunks(chunks) {
		for (const chunk of chunks) {
			const tokens = tokenize(chunk.content);
			if (tokens.length < 3) continue; // تجاهل chunks فارغة تقريباً

			this.documents.push({
				id: chunk.id,
				tokens,
				content: chunk.content,
				metadata: chunk.metadata,
				neuralVector: null // يُحسب لاحقاً في buildIndex
			});
		}
	}

	/**
	 * بناء المؤشرات بعد إضافة كل الـ chunks (يشمل Neural embeddings)
	 */
	async buildIndex() {
		if (this.documents.length === 0) {
			console.warn('[VectorStore] ⚠️ No documents to index');
			return;
		}

		// 1. بناء TF-IDF + BM25 (سريع — synchronous)
		this.tfidf.build(this.documents);
		this.bm25.build(this.documents);

		// حساب TF-IDF vectors
		for (const doc of this.documents) {
			doc.vector = this.tfidf.vectorize(doc.tokens);
		}

		// 2. بناء Neural embeddings (async — في الخلفية)
		if (this._neuralReady) {
			console.log(`[VectorStore] 🧬 Computing neural embeddings for ${this.documents.length} chunks...`);
			const startTime = Date.now();
			let computed = 0;

			// Batch processing for neural embeddings
			const BATCH_SIZE = 16;
			for (let i = 0; i < this.documents.length; i += BATCH_SIZE) {
				const batch = this.documents.slice(i, i + BATCH_SIZE);
				const embedPromises = batch.map(async (doc) => {
					// Skip if already has a neural vector
					if (doc.neuralVector) return;
					// Use first 512 chars of content for embedding (model limit)
					const text = doc.content.substring(0, 512);
					doc.neuralVector = await this.neural.embed(text);
				});
				await Promise.all(embedPromises);
				computed += batch.length;

				// Progress log every 100 chunks
				if (computed % 100 === 0) {
					console.log(`[VectorStore] 🧬 Neural: ${computed}/${this.documents.length} embeddings computed...`);
				}

				// Yield to event loop to keep server responsive to HTTP requests
				await new Promise(resolve => setTimeout(resolve, 5));
			}

			const duration = ((Date.now() - startTime) / 1000).toFixed(1);
			const withVectors = this.documents.filter(d => d.neuralVector).length;
			console.log(`[VectorStore] ✅ Neural embeddings done: ${withVectors}/${this.documents.length} in ${duration}s`);
		}

		this.stats.totalChunks = this.documents.length;
		this.stats.lastIndexed = new Date().toISOString();

		const mode = this._neuralReady ? 'Neural + TF-IDF + BM25 (3-Layer Hybrid)' : 'TF-IDF + BM25 (Classic)';
		console.log(`[VectorStore] ✅ Index built: ${this.documents.length} chunks [${mode}]`);
	}

	/**
	 * 🔍 بحث هجين 3 طبقات: Neural(60%) + BM25(30%) + TF-IDF(10%)
	 * يسقط تلقائياً إلى 2 طبقات لو Neural غير متاح
	 */
	async search(query, topK = 10) {
		if (this.documents.length === 0) return [];

		const queryTokens = tokenize(query);
		if (queryTokens.length === 0 && !this._neuralReady) return [];

		const scoreMap = new Map();

		// Weights depend on whether Neural is available
		const NEURAL_WEIGHT = this._neuralReady ? 0.60 : 0;
		const BM25_WEIGHT = this._neuralReady ? 0.30 : 0.60;
		const TFIDF_WEIGHT = this._neuralReady ? 0.10 : 0.40;

		// ═══ Layer 1: Neural Semantic Search (60%) ═══
		if (this._neuralReady) {
			const neuralResults = await this.neural.searchNeural(query, this.documents, topK * 3);
			for (const r of neuralResults) {
				scoreMap.set(r.id, {
					...r,
					neuralScore: r.score,
					bm25Score: 0,
					cosineScore: 0,
					hybridScore: r.score * NEURAL_WEIGHT
				});
			}
		}

		// ═══ Layer 2: BM25 Keyword Search (30%) ═══
		if (queryTokens.length > 0) {
			const bm25Results = this.bm25.search(queryTokens, topK * 2);
			// Normalize BM25 scores to 0-1 range
			const maxBM25 = bm25Results[0]?.score || 1;
			for (const r of bm25Results) {
				const normalizedScore = r.score / maxBM25;
				if (scoreMap.has(r.id)) {
					const existing = scoreMap.get(r.id);
					existing.bm25Score = normalizedScore;
					existing.hybridScore += normalizedScore * BM25_WEIGHT;
				} else {
					scoreMap.set(r.id, {
						...r,
						neuralScore: 0,
						bm25Score: normalizedScore,
						cosineScore: 0,
						hybridScore: normalizedScore * BM25_WEIGHT
					});
				}
			}
		}

		// ═══ Layer 3: TF-IDF Cosine Similarity (10%) ═══
		if (queryTokens.length > 0) {
			const queryVector = this.tfidf.vectorize(queryTokens);
			const cosineResults = this.documents
				.map(doc => ({
					id: doc.id,
					score: this.tfidf.similarity(queryVector, doc.vector || {}),
					metadata: doc.metadata
				}))
				.filter(r => r.score > 0)
				.sort((a, b) => b.score - a.score)
				.slice(0, topK * 2);

			for (const r of cosineResults) {
				if (scoreMap.has(r.id)) {
					const existing = scoreMap.get(r.id);
					existing.cosineScore = r.score;
					existing.hybridScore += r.score * TFIDF_WEIGHT;
				} else {
					scoreMap.set(r.id, {
						...r,
						neuralScore: 0,
						bm25Score: 0,
						cosineScore: r.score,
						hybridScore: r.score * TFIDF_WEIGHT
					});
				}
			}
		}

		// ═══ Final Ranking ═══
		const results = [...scoreMap.values()]
			.sort((a, b) => b.hybridScore - a.hybridScore)
			.slice(0, topK);

		// إرجاع مع المحتوى
		return results.map(r => {
			const doc = this.documents.find(d => d.id === r.id);
			return {
				id: r.id,
				score: r.hybridScore,
				neuralScore: r.neuralScore || 0,
				bm25Score: r.bm25Score || 0,
				content: doc?.content || '',
				metadata: r.metadata
			};
		});
	}

	/**
	 * إزالة chunks لملف معين (لإعادة الفهرسة)
	 */
	removeFile(filePath) {
		this.documents = this.documents.filter(d => d.metadata?.file !== filePath);
	}

	/**
	 * حالة المخزن
	 */
	getStats() {
		const neuralStatus = this.neural.getStatus();
		const withNeuralVectors = this.documents.filter(d => d.neuralVector).length;
		return {
			...this.stats,
			totalFiles: this.fileHashes.size,
			totalChunks: this.documents.length,
			isReady: this.bm25.built,
			searchMode: this._neuralReady ? '3-Layer Hybrid (Neural+BM25+TF-IDF)' : '2-Layer Classic (BM25+TF-IDF)',
			neural: {
				...neuralStatus,
				indexedChunks: withNeuralVectors
			}
		};
	}

	/**
	 * تصدير/استيراد للحفظ (بدون neural vectors — يُعاد حسابها)
	 */
	exportIndex() {
		return {
			documents: this.documents.map(d => ({
				id: d.id,
				content: d.content,
				metadata: d.metadata,
				tokens: d.tokens,
				neuralVector: d.neuralVector
			})),
			fileHashes: Object.fromEntries(this.fileHashes),
			stats: this.stats
		};
	}

	importIndex(data) {
		if (!data?.documents) return false;
		this.documents = data.documents.map(d => ({ ...d, neuralVector: d.neuralVector || null }));
		this.fileHashes = new Map(Object.entries(data.fileHashes || {}));
		this.stats = data.stats || {};
		// Note: buildIndex is now async but we call sync parts here
		// Neural vectors will be computed when buildIndex is called
		this.tfidf.build(this.documents);
		this.bm25.build(this.documents);
		for (const doc of this.documents) {
			doc.vector = this.tfidf.vectorize(doc.tokens);
		}
		return true;
	}
}

export default { tokenize, NeuralEmbeddingEngine, TFIDFEngine, BM25Engine, VectorStore };
