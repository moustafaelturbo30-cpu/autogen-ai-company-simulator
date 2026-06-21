
import fetch from 'node-fetch';

class GitHubService {
    constructor() {
        this.baseUrl = 'https://api.github.com';
        this.token = null; // Will be set per session or globally
    }

    setToken(token) {
        this.token = token;
    }

    async _request(endpoint, options = {}) {
        if (!this.token) {
            throw new Error('Access Token required');
        }

        const url = `${this.baseUrl}${endpoint}`;
        const headers = {
            'Authorization': `Bearer ${this.token}`,
            'Accept': 'application/vnd.github.v3+json',
            'Content-Type': 'application/json',
            ...options.headers
        };

        const response = await fetch(url, { ...options, headers });

        if (!response.ok) {
            const error = await response.json().catch(() => ({ message: response.statusText }));
            throw new Error(error.message || `GitHub API Error: ${response.status}`);
        }

        return response.json();
    }

    /**
     * Verify the token and get user info
     */
    async checkConnection(token) {
        this.setToken(token);
        return this._request('/user');
    }

    /**
     * Get list of repositories for the authenticated user
     */
    async getUserRepos() {
        return this._request('/user/repos?sort=updated&per_page=100');
    }

    /**
     * Get contents of a specific path in a repo
     */
    async getRepoContents(owner, repo, path = '') {
        return this._request(`/repos/${owner}/${repo}/contents/${path}`);
    }

    /**
     * Simple commit & push via API (Note: This is limited/complex with raw API, 
     * usually better via git CLI, but API works for single files)
     * For MVP we might stick to reading or simple updates.
     */
}

export const githubService = new GitHubService();
