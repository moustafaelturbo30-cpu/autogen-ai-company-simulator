// core/smart-cache.js
// ═══════════════════════════════════════════════════════════════════
// ⚡ Phase E1: Smart Caching Layer
// LRU response cache + speculative embedding pre-computation
// ═══════════════════════════════════════════════════════════════════

class LRUCache {
	constructor(maxSize = 100) {
		this._max = maxSize;
		this._cache = new Map();
	}

	get(key) {
		if (!this._cache.has(key)) { return undefined; }
		const value = this._cache.get(key);
		// Move to end (most recently used)
		this._cache.delete(key);
		this._cache.set(key, value);
		return value;
	}

	set(key, value) {
		if (this._cache.has(key)) {
			this._cache.delete(key);
		} else if (this._cache.size >= this._max) {
			// Delete oldest (first entry)
			const oldestKey = this._cache.keys().next().value;
			this._cache.delete(oldestKey);
		}
		this._cache.set(key, value);
	}

	has(key) { return this._cache.has(key); }
	get size() { return this._cache.size; }
	clear() { this._cache.clear(); }

	entries() { return this._cache.entries(); }
}

/**
 * SmartCache — Response cache + speculative embedding warm-up
 */
class SmartCache {
	constructor() {
		this.responseCache = new LRUCache(100);
		this.embeddingCache = new LRUCache(500);
		this._hitCount = 0;
		this._missCount = 0;
	}

	/**
	 * 🔍 Check cache for a similar Query
	 * Uses exact match + simple normalization
	 */
	getCachedResponse(query, agentKey = 'default') {
		const key = this._normalizeKey(query, agentKey);
		const cached = this.responseCache.get(key);
		if (cached) {
			this._hitCount++;
			cached.accessCount = (cached.accessCount || 0) + 1;
			cached.lastAccess = Date.now();
			console.log(`[SmartCache] ✅ HIT: "${query.substring(0, 40)}..." (agent: ${agentKey})`);
			return cached.response;
		}
		this._missCount++;
		return null;
	}

	/**
	 * 💾 Cache a response
	 */
	cacheResponse(query, agentKey, response, ttl = 300000) { // 5 min default TTL
		const key = this._normalizeKey(query, agentKey);
		this.responseCache.set(key, {
			response,
			query,
			agentKey,
			timestamp: Date.now(),
			ttl,
			accessCount: 0
		});
	}

	/**
	 * 🧠 Cache embedding vector
	 */
	cacheEmbedding(text, vector) {
		const key = text.substring(0, 200).toLowerCase().trim();
		this.embeddingCache.set(key, { vector, timestamp: Date.now() });
	}

	/**
	 * 🔍 Get cached embedding
	 */
	getCachedEmbedding(text) {
		const key = text.substring(0, 200).toLowerCase().trim();
		const cached = this.embeddingCache.get(key);
		return cached ? cached.vector : null;
	}

	/**
	 * 🔥 Speculative warm-up: pre-compute embeddings for current file context
	 */
	async warmUp(currentFile, contextChunks = []) {
		// This would pre-compute embeddings for context around cursor
		// For now, just cache the chunks we already have
		for (const chunk of contextChunks) {
			if (chunk.content && !this.getCachedEmbedding(chunk.content)) {
				// Mark for background embedding
				this.cacheEmbedding(chunk.content, null); // placeholder
			}
		}
	}

	/**
	 * 🗑️ Clean expired entries
	 */
	cleanup() {
		const now = Date.now();
		let cleaned = 0;
		for (const [key, value] of this.responseCache.entries()) {
			if (value.ttl && (now - value.timestamp) > value.ttl) {
				this.responseCache._cache.delete(key);
				cleaned++;
			}
		}
		if (cleaned > 0) {
			console.log(`[SmartCache] 🗑️ Cleaned ${cleaned} expired entries`);
		}
	}

	/**
	 * 🔑 Normalize cache key
	 */
	_normalizeKey(query, agentKey) {
		// Simple normalization: lowercase, trim, collapse whitespace
		const normalized = query.toLowerCase().trim().replace(/\s+/g, ' ');
		return `${agentKey}::${normalized}`;
	}

	/**
	 * 📊 Cache stats
	 */
	getStats() {
		const total = this._hitCount + this._missCount;
		return {
			responseSize: this.responseCache.size,
			embeddingSize: this.embeddingCache.size,
			hits: this._hitCount,
			misses: this._missCount,
			hitRate: total > 0 ? (this._hitCount / total * 100).toFixed(1) + '%' : '0%'
		};
	}
}

// Singleton
export const smartCache = new SmartCache();

// Auto-cleanup every 5 minutes
setInterval(() => smartCache.cleanup(), 300000);

export default smartCache;
