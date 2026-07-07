import fs from 'fs';
import path from 'path';
import { EventEmitter } from 'events';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
import { pathToFileURL } from 'url';

function toReloadableFileUrl(filepath, bust = Date.now()) {
    try {
        const url = pathToFileURL(path.resolve(filepath));
        url.searchParams.set('update', String(bust));
        return url.href;
    } catch (e) {
        // Last-resort fallback for exotic paths (UNC, BUN SEA, etc.)
        let p = path.resolve(filepath);
        if (process.platform === 'win32') {
            p = p.replace(/\\/g, '/');
            if (/^\//.test(p)) return 'file:' + p;          // UNC
            if (/^[A-Za-z]:/.test(p)) return 'file:///' + p; // drive letter
        }
        return 'file://' + encodeURI(p).replace(/#/g, '%23') + '?update=' + bust;
    }
}


export class PluginService extends EventEmitter {
    constructor(pluginDir) {
        super();
        this.pluginDir = pluginDir;
        this.plugins = new Map(); // id -> plugin object
        this.hooks = new Map(); // hookName -> array of callbacks
    }

    /**
     * Initialize and load all plugins
     */
    async init() {
        console.log('🔌 [PluginService] Initializing...');
        if (!fs.existsSync(this.pluginDir)) {
            fs.mkdirSync(this.pluginDir, { recursive: true });
            this._createExamplePlugin();
        }
        await this.loadPlugins();
    }

    /**
     * Create a basic example plugin if none exist
     */
    _createExamplePlugin() {
        const examplePath = path.join(this.pluginDir, 'hello-world.js');
        const content = `
/**
 * @name Hello World Plugin
 * @version 1.0.0
 * @description A simple plugin to demonstrate the power of the system.
 */
export default {
    id: 'hello-world',
    name: 'Hello World',
    active: true,
    onLoad: (context) => {
        console.log('🌍 Hello World Plugin Loaded!');
    },
    hooks: {
        'onAgentThinking': (agentName, thought) => {
            if (Math.random() > 0.8) {
                console.log(\`⚡ [Plugin] \${agentName} is thinking really hard!\`);
            }
        },
        'onServerStart': () => {
            console.log('🚀 Server started (Hooked by Plugin)');
        }
    }
};
`;
        fs.writeFileSync(examplePath, content);
    }

    /**
     * Load all .js files from the plugin directory
     */
    async loadPlugins() {
        const files = fs.readdirSync(this.pluginDir).filter(f => f.endsWith('.js'));
        console.log(`🔌 [PluginService] Found ${files.length} plugins.`);

        for (const file of files) {
            await this.loadPlugin(path.join(this.pluginDir, file));
        }
    }

    /**
     * Load a single plugin safely
     */
    async loadPlugin(filepath) {
        try {
            // Hot-reload dynamic import by appending timestamp query parameter (standard in ESM)
            const fileUrl = toReloadableFileUrl(filepath);
            const module = await import(fileUrl);
            const plugin = module.default || module;

            if (!plugin.id) {
                console.warn(`⚠️ [PluginService] Plugin at ${filepath} missing 'id'. Skipping.`);
                return;
            }

            // Register hooks
            if (plugin.active && plugin.hooks) {
                for (const [hookName, callback] of Object.entries(plugin.hooks)) {
                    this.registerHook(hookName, callback);
                }
            }

            // Call onLoad if exists
            if (plugin.active && plugin.onLoad) {
                plugin.onLoad(this);
            }

            this.plugins.set(plugin.id, { ...plugin, filepath, status: 'loaded' });
            console.log(`✅ [PluginService] Loaded: ${plugin.name} (${plugin.id})`);

        } catch (error) {
            console.error(`❌ [PluginService] Failed to load ${filepath}:`, error);
        }
    }

    /**
     * Register a callback for a specific hook
     */
    registerHook(hookName, callback) {
        if (!this.hooks.has(hookName)) {
            this.hooks.set(hookName, []);
        }
        this.hooks.get(hookName).push(callback);
    }

    /**
     * Trigger a hook and run all registered callbacks
     * Can be async or sync
     */
    async triggerHook(hookName, ...args) {
        const callbacks = this.hooks.get(hookName) || [];
        // if (callbacks.length > 0) { console.log(...) }

        const results = [];
        for (const cb of callbacks) {
            try {
                const res = await cb(...args);
                if (res) results.push(res);
            } catch (err) {
                console.error(`❌ [PluginService] Error in hook '${hookName}':`, err);
            }
        }
        return results;
    }

    /**
     * Get list of all plugins
     */
    getAllPlugins() {
        return Array.from(this.plugins.values()).map(p => ({
            id: p.id,
            name: p.name,
            description: p.description,
            version: p.version,
            active: p.active
        }));
    }
}
