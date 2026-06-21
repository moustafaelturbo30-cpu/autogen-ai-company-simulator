// server/core/ValidationPipeline.js
// ═══════════════════════════════════════════════════════════════════
// ✅ VALIDATION PIPELINE - خط أنابيب التحقق من الصحة
// ═══════════════════════════════════════════════════════════════════
// يتحقق من صحة الكود قبل الحفظ
// يمنع حفظ كود معطوب أو خطير
// ═══════════════════════════════════════════════════════════════════

import { parse as parseJS } from 'acorn';
import { parse as parseTS } from '@typescript-eslint/typescript-estree';

/**
 * Validation Result
 */
class ValidationResult {
    constructor(isValid = true, errors = [], warnings = []) {
        this.isValid = isValid;
        this.errors = errors;
        this.warnings = warnings;
        this.timestamp = Date.now();
    }

    addError(message, line = null, column = null) {
        this.errors.push({ message, line, column });
        this.isValid = false;
    }

    addWarning(message, line = null, column = null) {
        this.warnings.push({ message, line, column });
    }

    hasErrors() {
        return this.errors.length > 0;
    }

    hasWarnings() {
        return this.warnings.length > 0;
    }
}

/**
 * Validation Pipeline
 * Validates code before saving to prevent broken code
 */
export class ValidationPipeline {
    constructor() {
        this.validators = new Map();
        this._registerDefaultValidators();
    }

    /**
     * Validate file content
     * @param {string} filePath - Path to the file
     * @param {string} content - File content
     * @param {Object} options - Validation options
     * @returns {ValidationResult} Validation result
     */
    async validate(filePath, content, options = {}) {
        const {
            skipSyntax = false,
            skipSecurity = false,
            skipDependencies = false
        } = options;

        const result = new ValidationResult();

        // Get file extension
        const ext = this._getExtension(filePath);

        // 1. Syntax Validation
        if (!skipSyntax) {
            const syntaxResult = await this._validateSyntax(ext, content);
            if (!syntaxResult.isValid) {
                syntaxResult.errors.forEach(err => result.addError(err.message, err.line, err.column));
            }
            syntaxResult.warnings.forEach(warn => result.addWarning(warn.message, warn.line, warn.column));
        }

        // 2. Security Validation
        if (!skipSecurity) {
            const securityResult = await this._validateSecurity(content);
            securityResult.errors.forEach(err => result.addError(err.message, err.line));
            securityResult.warnings.forEach(warn => result.addWarning(warn.message, warn.line));
        }

        // 3. Dependency Validation (for JS/TS files)
        if (!skipDependencies && (ext === 'js' || ext === 'ts' || ext === 'jsx' || ext === 'tsx')) {
            const depResult = await this._validateDependencies(content);
            depResult.warnings.forEach(warn => result.addWarning(warn.message));
        }

        if (result.isValid) {
            console.log(`[Validation] ✅ ${filePath} passed validation`);
        } else {
            console.log(`[Validation] ❌ ${filePath} failed validation with ${result.errors.length} errors`);
        }

        return result;
    }

    /**
     * Register a custom validator
     * @param {string} name - Validator name
     * @param {Function} validatorFn - Validator function
     */
    registerValidator(name, validatorFn) {
        this.validators.set(name, validatorFn);
        console.log(`[Validation] Registered validator: ${name}`);
    }

    // ═══════════════════════════════════════════════════════════════
    // PRIVATE VALIDATION METHODS
    // ═══════════════════════════════════════════════════════════════

    /**
     * Validate syntax
     * @private
     */
    async _validateSyntax(ext, content) {
        const result = new ValidationResult();

        try {
            switch (ext) {
                case 'js':
                case 'jsx':
                case 'mjs':
                case 'cjs':
                    // Parse JavaScript
                    parseJS(content, {
                        ecmaVersion: 'latest',
                        sourceType: 'module',
                        locations: true
                    });
                    break;

                case 'ts':
                case 'tsx':
                    // Parse TypeScript
                    parseTS(content, {
                        jsx: ext === 'tsx',
                        loc: true
                    });
                    break;

                case 'json':
                    // Parse JSON
                    JSON.parse(content);
                    break;

                case 'html':
                case 'htm':
                    // Basic HTML validation
                    this._validateHTML(content, result);
                    break;

                case 'css':
                case 'scss':
                    // Basic CSS validation
                    this._validateCSS(content, result);
                    break;

                default:
                    // No syntax validation for other file types
                    break;
            }

        } catch (error) {
            result.addError(
                `Syntax error: ${error.message}`,
                error.loc?.line || error.lineNumber,
                error.loc?.column || error.column
            );
        }

        return result;
    }

    /**
     * Validate security
     * @private
     */
    async _validateSecurity(content) {
        const result = new ValidationResult();

        // Check for dangerous patterns
        const dangerousPatterns = [
            {
                pattern: /eval\s*\(/g,
                message: 'Dangerous: eval() detected',
                severity: 'error'
            },
            {
                pattern: /Function\s*\(/g,
                message: 'Dangerous: Function constructor detected',
                severity: 'warning'
            },
            {
                pattern: /innerHTML\s*=/g,
                message: 'Potential XSS: innerHTML assignment detected',
                severity: 'warning'
            },
            {
                pattern: /document\.write\s*\(/g,
                message: 'Dangerous: document.write() detected',
                severity: 'warning'
            },
            {
                pattern: /dangerouslySetInnerHTML/g,
                message: 'Potential XSS: dangerouslySetInnerHTML detected',
                severity: 'warning'
            },
            {
                pattern: /__proto__/g,
                message: 'Dangerous: __proto__ manipulation detected',
                severity: 'error'
            },
            {
                pattern: /process\.env\./g,
                message: 'Environment variable access detected',
                severity: 'warning'
            }
        ];

        const lines = content.split('\n');

        dangerousPatterns.forEach(({ pattern, message, severity }) => {
            let match;
            while ((match = pattern.exec(content)) !== null) {
                const lineNumber = content.substring(0, match.index).split('\n').length;

                if (severity === 'error') {
                    result.addError(message, lineNumber);
                } else {
                    result.addWarning(message, lineNumber);
                }
            }
        });

        return result;
    }

    /**
     * Validate dependencies
     * @private
     */
    async _validateDependencies(content) {
        const result = new ValidationResult();

        // Extract import/require statements
        const importRegex = /import\s+.*?\s+from\s+['"](.+?)['"]/g;
        const requireRegex = /require\s*\(\s*['"](.+?)['"]\s*\)/g;

        const imports = [];
        let match;

        while ((match = importRegex.exec(content)) !== null) {
            imports.push(match[1]);
        }

        while ((match = requireRegex.exec(content)) !== null) {
            imports.push(match[1]);
        }

        // Check for potentially missing dependencies
        imports.forEach(dep => {
            if (!dep.startsWith('.') && !dep.startsWith('/')) {
                // External package
                result.addWarning(`External dependency detected: ${dep}`);
            }
        });

        return result;
    }

    /**
     * Validate HTML
     * @private
     */
    _validateHTML(content, result) {
        // Basic HTML validation
        const openTags = [];
        const tagRegex = /<\/?([a-zA-Z][a-zA-Z0-9]*)[^>]*>/g;
        let match;

        const selfClosing = new Set(['img', 'br', 'hr', 'input', 'meta', 'link']);

        while ((match = tagRegex.exec(content)) !== null) {
            const fullTag = match[0];
            const tagName = match[1].toLowerCase();

            if (fullTag.startsWith('</')) {
                // Closing tag
                const lastOpen = openTags.pop();
                if (lastOpen !== tagName) {
                    result.addError(`Mismatched closing tag: expected </${lastOpen}>, found </${tagName}>`);
                }
            } else if (!fullTag.endsWith('/>') && !selfClosing.has(tagName)) {
                // Opening tag
                openTags.push(tagName);
            }
        }

        if (openTags.length > 0) {
            result.addError(`Unclosed tags: ${openTags.join(', ')}`);
        }
    }

    /**
     * Validate CSS
     * @private
     */
    _validateCSS(content, result) {
        // Basic CSS validation
        const braceCount = (content.match(/{/g) || []).length;
        const closeBraceCount = (content.match(/}/g) || []).length;

        if (braceCount !== closeBraceCount) {
            result.addError(`Mismatched braces: ${braceCount} opening, ${closeBraceCount} closing`);
        }
    }

    /**
     * Get file extension
     * @private
     */
    _getExtension(filePath) {
        const match = filePath.match(/\.([^.]+)$/);
        return match ? match[1].toLowerCase() : '';
    }

    /**
     * Register default validators
     * @private
     */
    _registerDefaultValidators() {
        // Default validators are built-in
        console.log('[Validation] Default validators registered');
    }
}

// Export singleton instance
export default new ValidationPipeline();
