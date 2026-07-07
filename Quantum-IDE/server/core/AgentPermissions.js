// server/core/AgentPermissions.js
// ═══════════════════════════════════════════════════════════════════
// 🔐 AGENT PERMISSIONS - نظام صلاحيات الوكلاء (RBAC)
// ═══════════════════════════════════════════════════════════════════
// يحدد صلاحيات كل وكيل (قراءة/كتابة/حذف)
// يمنع الوكلاء من تعديل ملفات خارج نطاق تخصصهم
// ═══════════════════════════════════════════════════════════════════

import { minimatch } from 'minimatch';

/**
 * Agent Role Definitions
 * Each agent has specific file patterns they can access
 */
const AGENT_ROLES = {
    // Frontend Architect
    zainab: {
        name: 'Zainab - Frontend Architect',
        allow: [
            '*.html',
            '*.htm',
            '*.tsx',
            '*.jsx',
            'components/**/*',
            'pages/**/*',
            'views/**/*',
            'public/**/*'
        ],
        deny: [
            'server/**/*',
            'api/**/*',
            '*.config.js',
            'package.json'
        ],
        permissions: {
            read: true,
            write: true,
            delete: false
        }
    },

    // UI/UX Designer
    layla: {
        name: 'Layla - UI/UX Designer',
        allow: [
            '*.css',
            '*.scss',
            '*.sass',
            '*.less',
            'styles/**/*',
            'assets/**/*',
            'themes/**/*',
            '*.svg',
            '*.png',
            '*.jpg'
        ],
        deny: [
            '*.js',
            '*.ts',
            '*.jsx',
            '*.tsx',
            'server/**/*'
        ],
        permissions: {
            read: true,
            write: true,
            delete: false
        }
    },

    // Backend Engineer
    omar: {
        name: 'Omar - Backend Engineer',
        allow: [
            'server/**/*',
            'api/**/*',
            '*.js',
            '*.mjs',
            '*.cjs',
            'routes/**/*',
            'controllers/**/*',
            'models/**/*',
            'middleware/**/*',
            'database/**/*'
        ],
        deny: [
            '*.tsx',
            '*.jsx',
            'components/**/*',
            '*.css',
            '*.scss'
        ],
        permissions: {
            read: true,
            write: true,
            delete: true
        }
    },

    // Core Logic & Algorithms
    genius: {
        name: 'Genius - Core Logic',
        allow: [
            '*.js',
            '*.ts',
            'core/**/*',
            'utils/**/*',
            'lib/**/*',
            'algorithms/**/*',
            'helpers/**/*'
        ],
        deny: [
            '*.css',
            '*.html',
            'package.json'
        ],
        permissions: {
            read: true,
            write: true,
            delete: false
        }
    },

    // QA & Testing
    yasser: {
        name: 'Yasser - QA & Testing',
        allow: [
            'tests/**/*',
            'test/**/*',
            '__tests__/**/*',
            '*.test.js',
            '*.test.ts',
            '*.spec.js',
            '*.spec.ts',
            'cypress/**/*',
            'e2e/**/*'
        ],
        deny: [
            'server/**/*',
            'api/**/*',
            'components/**/*'
        ],
        permissions: {
            read: true,
            write: true,
            delete: false
        }
    },

    // Quality Assurance
    huda: {
        name: 'Huda - Quality Assurance',
        allow: [
            '**/*' // Can read everything for QA
        ],
        deny: [],
        permissions: {
            read: true,
            write: false, // QA doesn't write, only reviews
            delete: false
        }
    },

    // Visual Polish
    sami: {
        name: 'Sami - Visual Polish',
        allow: [
            '*.css',
            '*.scss',
            'styles/**/*',
            'assets/**/*',
            '*.svg',
            '*.png',
            '*.jpg',
            'animations/**/*'
        ],
        deny: [
            '*.js',
            '*.ts',
            'server/**/*'
        ],
        permissions: {
            read: true,
            write: true,
            delete: false
        }
    },

    // System Integrator
    ammar: {
        name: 'Ammar - System Integrator',
        allow: [
            '**/*' // Full access for integration
        ],
        deny: [],
        permissions: {
            read: true,
            write: true,
            delete: true
        }
    },

    // Project Manager
    ahmed: {
        name: 'Ahmed - Project Manager',
        allow: [
            '**/*' // Can read everything for planning
        ],
        deny: [],
        permissions: {
            read: true,
            write: false, // Planning only, no code changes
            delete: false
        }
    },

    // Security Expert
    tariq: {
        name: 'Tariq - Security Expert',
        allow: [
            'server/**/*',
            'api/**/*',
            'middleware/**/*',
            'auth/**/*',
            'security/**/*',
            '.env*',
            'config/**/*'
        ],
        deny: [
            'components/**/*',
            '*.css'
        ],
        permissions: {
            read: true,
            write: true,
            delete: false
        }
    },

    // Database Specialist
    rania: {
        name: 'Rania - Database Specialist',
        allow: [
            'database/**/*',
            'models/**/*',
            'schemas/**/*',
            'migrations/**/*',
            '*.sql',
            'prisma/**/*',
            'sequelize/**/*'
        ],
        deny: [
            'components/**/*',
            '*.css',
            '*.html'
        ],
        permissions: {
            read: true,
            write: true,
            delete: false
        }
    },

    // AI/ML Specialist
    cogito: {
        name: 'Cogito - AI/ML Specialist',
        allow: [
            'ai/**/*',
            'ml/**/*',
            'models/**/*',
            '*.py',
            '*.ipynb',
            'data/**/*',
            'training/**/*'
        ],
        deny: [
            '*.css',
            '*.html'
        ],
        permissions: {
            read: true,
            write: true,
            delete: false
        }
    },

    // System/Admin (for internal operations)
    system: {
        name: 'System',
        allow: ['**/*'],
        deny: [],
        permissions: {
            read: true,
            write: true,
            delete: true
        }
    }
};

/**
 * Agent Access Control
 * Manages permissions for all agents
 */
export class AgentAccessControl {
    constructor() {
        this.roles = AGENT_ROLES;
    }

    /**
     * Check if agent can read a file
     * @param {string} agentId - ID of the agent
     * @param {string} filePath - Path to the file
     * @returns {boolean} True if allowed
     */
    canRead(agentId, filePath) {
        const role = this.roles[agentId];
        if (!role) {
            console.warn(`[AgentPermissions] ⚠️ Unknown agent: ${agentId}`);
            return false;
        }

        if (!role.permissions.read) {
            return false;
        }

        return this._matchesPatterns(filePath, role.allow, role.deny);
    }

    /**
     * Check if agent can write to a file
     * @param {string} agentId - ID of the agent
     * @param {string} filePath - Path to the file
     * @returns {boolean} True if allowed
     */
    canWrite(agentId, filePath) {
        const role = this.roles[agentId];
        if (!role) {
            return false;
        }

        if (!role.permissions.write) {
            return false;
        }

        return this._matchesPatterns(filePath, role.allow, role.deny);
    }

    /**
     * Check if agent can delete a file
     * @param {string} agentId - ID of the agent
     * @param {string} filePath - Path to the file
     * @returns {boolean} True if allowed
     */
    canDelete(agentId, filePath) {
        const role = this.roles[agentId];
        if (!role) {
            return false;
        }

        if (!role.permissions.delete) {
            return false;
        }

        return this._matchesPatterns(filePath, role.allow, role.deny);
    }

    /**
     * Get agent role information
     * @param {string} agentId - ID of the agent
     * @returns {Object|null} Role information
     */
    getRole(agentId) {
        return this.roles[agentId] || null;
    }

    /**
     * Get all accessible files for an agent
     * @param {string} agentId - ID of the agent
     * @param {Array<string>} allFiles - List of all file paths
     * @returns {Array<string>} Accessible file paths
     */
    getAccessibleFiles(agentId, allFiles) {
        return allFiles.filter(filePath => this.canRead(agentId, filePath));
    }

    /**
     * Validate agent action
     * @param {string} agentId - ID of the agent
     * @param {string} action - Action type (read/write/delete)
     * @param {string} filePath - Path to the file
     * @throws {Error} If action is not allowed
     */
    validateAction(agentId, action, filePath) {
        const role = this.roles[agentId];
        if (!role) {
            throw new Error(`Unknown agent: ${agentId}`);
        }

        let allowed = false;

        switch (action) {
            case 'read':
                allowed = this.canRead(agentId, filePath);
                break;
            case 'write':
                allowed = this.canWrite(agentId, filePath);
                break;
            case 'delete':
                allowed = this.canDelete(agentId, filePath);
                break;
            default:
                throw new Error(`Invalid action: ${action}`);
        }

        if (!allowed) {
            throw new Error(
                `Permission denied: ${role.name} cannot ${action} ${filePath}`
            );
        }

        console.log(`[AgentPermissions] ✅ ${agentId} can ${action} ${filePath}`);
    }

    /**
     * Get permission summary for an agent
     * @param {string} agentId - ID of the agent
     * @returns {Object} Permission summary
     */
    getPermissionSummary(agentId) {
        const role = this.roles[agentId];
        if (!role) {
            return null;
        }

        return {
            agentId,
            name: role.name,
            permissions: role.permissions,
            allowPatterns: role.allow,
            denyPatterns: role.deny
        };
    }

    // ═══════════════════════════════════════════════════════════════
    // PRIVATE HELPER METHODS
    // ═══════════════════════════════════════════════════════════════

    /**
     * Check if file path matches allow/deny patterns
     * @private
     */
    _matchesPatterns(filePath, allowPatterns, denyPatterns) {
        // Normalize path
        filePath = filePath.replace(/\\/g, '/');
        if (filePath.startsWith('/')) {
            filePath = filePath.substring(1);
        }

        // Check deny patterns first (deny takes precedence)
        for (const pattern of denyPatterns) {
            if (minimatch(filePath, pattern, { matchBase: true })) {
                return false;
            }
        }

        // Check allow patterns
        for (const pattern of allowPatterns) {
            if (minimatch(filePath, pattern, { matchBase: true })) {
                return true;
            }
        }

        return false;
    }
}

// Export singleton instance
export default new AgentAccessControl();
