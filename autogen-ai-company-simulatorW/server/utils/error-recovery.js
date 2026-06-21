// server/utils/error-recovery.js
// ____________________________________________________________________________
// [ERROR RECOVERY] DIAGNOSE + CIRCUIT BREAKER + RECOVERY SUGGESTIONS
// ____________________________________________________________________________

import { log } from './logging.js';

const ERROR_PATTERNS = [
    {
        id: 'RATE_LIMIT_DAILY',
        match: (e) => /free-models-per-day|quota exceeded.*day|DAILY/i.test(String((e && e.message) || '')),
        diagnosis: 'تجاوز الحد اليومي للنموذج المجاني (free-models-per-day).',
        fix: () => 'انتظر حتى منتصف الليل UTC لتحديث الـ quota، أو فعّل API key بمدفوع، أو قلل عدد الطلبات.',
        recoverable: true,
        cooldownMs: 60 * 60_000,
    },
    {
        id: 'RATE_LIMIT_MINUTE',
        match: (e) => /rate.?limit|429|too many requests/i.test(String((e && e.message) || '')),
        diagnosis: 'تجاوز حد المعدل اللحظي (rate limit per minute).',
        fix: () => 'انتظر 60 ثانية ثم حاول مرة أخرى. الـ circuit breaker هيمنع التكرار.',
        recoverable: true,
        cooldownMs: 60_000,
    },
    {
        id: 'NETWORK_OFFLINE',
        match: (e) => /ENOTFOUND|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|fetch failed|network/i.test(String((e && e.message) || e || '')),
        diagnosis: 'مشكلة في الشبكة أو الـ DNS.',
        fix: (e) => 'تأكد من اتصالك بالإنترنت. لو المشكلة مستمرة، جرّب: ' + ((e && e.code) ? '[' + e.code + ']' : 'غير الـ DNS إلى 8.8.8.8'),
        recoverable: true,
        cooldownMs: 30_000,
    },
    {
        id: 'MODULE_NOT_FOUND',
        match: (e) => /MODULE_NOT_FOUND|Cannot find module/i.test(String((e && e.message) || '')),
        diagnosis: 'مكتبة Node.js مش مثبتة.',
        fix: (e) => {
            const m = String((e && e.message) || '').match(/Cannot find module ['"]([^'"]+)['"]/);
            return m ? 'شغّل: `npm install ' + m[1] + '`' : 'شغّل: `npm install` لتثبيت كل الـ dependencies.';
        },
        recoverable: true,
        cooldownMs: 0,
    },
    {
        id: 'ENOENT',
        match: (e) => /ENOENT|no such file or directory/i.test(String((e && e.message) || '')),
        diagnosis: 'مسار ملف أو مجلد غير موجود.',
        fix: (e) => {
            const m = String((e && e.message) || '').match(/['"]([^'"]+)['"]/);
            return m ? 'تأكد من وجود المسار: `' + m[1] + '`\nجرّب: `ls ' + m[1].split('/').slice(0, -1).join('/') + '`` للتحقق.' : 'تأكد من المسار الصحيح للملف أو المجلد.';
        },
        recoverable: true,
        cooldownMs: 0,
    },
    {
        id: 'EADDRINUSE',
        match: (e) => /EADDRINUSE|address already in use/i.test(String((e && e.message) || '')),
        diagnosis: 'البورت مشغول بعملية تانية.',
        fix: (e) => {
            const m = String((e && e.message) || '').match(/:(\d+)/);
            const port = m ? m[1] : '?';
            return 'البورت `' + port + '` مشغول. لإيقاف العملية: `lsof -ti:' + port + ' | xargs kill -9`';
        },
        recoverable: true,
        cooldownMs: 5_000,
    },
    {
        id: 'PERMISSION_DENIED',
        match: (e) => /EACCES|permission denied/i.test(String((e && e.message) || '')),
        diagnosis: 'الصلاحيات ممنوعة (permission denied).',
        fix: () => 'غيّر صلاحيات الملف: `chmod +x <file>` أو شغّل بصلاحيات المستخدم الصح.',
        recoverable: false,
        cooldownMs: 0,
    },
    {
        id: 'TIMEOUT',
        match: (e) => /timeout|timed out|ETIMEDOUT|AbortError/i.test(String((e && e.message) || (e && e.name) || '')),
        diagnosis: 'العملية أخذت وقت أطول من اللازم.',
        fix: () => 'زِد الـ timeout أو قسّم المهمة لأجزاء أصغر.',
        recoverable: true,
        cooldownMs: 10_000,
    },
    {
        id: 'QUOTA_EXHAUSTED',
        match: (e) => /quota|exhausted|insufficient.?credits|out of credits/i.test(String((e && e.message) || '')),
        diagnosis: 'كل الـ API keys وصلت الحد.',
        fix: () => 'أضف API key جديدة أو اشحن الرصيد.',
        recoverable: false,
        cooldownMs: 60 * 60_000,
    },
    {
        id: 'MALFORMED_FUNCTION_CALL',
        match: (e) => /MALFORMED_FUNCTION_CALL|malformed.function/i.test(String((e && e.message) || '')),
        diagnosis: 'النموذج رجّع tool call بصيغة غلط.',
        fix: () => 'سنحاول مرة واحدة بصياغة أبسط. لو استمرت المشكلة، قلل عدد الأدوات المتاحة للنموذج.',
        recoverable: true,
        cooldownMs: 0,
    },
];

export function diagnoseError(err) {
    for (const pat of ERROR_PATTERNS) {
        try {
            if (pat.match(err)) {
                return {
                    id: pat.id,
                    diagnosis: pat.diagnosis,
                    fix: typeof pat.fix === 'function' ? pat.fix(err) : pat.fix,
                    recoverable: pat.recoverable,
                    cooldownMs: pat.cooldownMs,
                };
            }
        } catch (_e) { /* pattern threw — skip */ }
    }
    return null;
}

export function buildRecoveryMessage(err, opts) {
    opts = opts || {};
    const d = diagnoseError(err);
    if (!d) {
        const msg = String((err && err.message) || err || 'خطأ غير معروف');
        return '❌ **خطأ:** `' + msg.slice(0, 300) + '`\n\n' +
               'مش قادر أحدد السبب تلقائيًا. لو مستمر، ابعث stack trace.';
    }
    const icon = d.recoverable ? '⚠️' : '🛑';
    let out = icon + ' **' + d.diagnosis + '**\n';
    if (d.fix) out += '\n💡 **الحل المقترح:**\n' + d.fix + '\n';
    if (d.cooldownMs > 0) out += '\n⏱️ Cooldown: ' + Math.round(d.cooldownMs / 1000) + 's قبل إعادة المحاولة.\n';
    if (opts.includeStack && err && err.stack) {
        out += '\n<details><summary>Stack trace</summary>\n\n```\n' + String(err.stack).slice(0, 800) + '\n```\n</details>';
    }
    return out;
}

const CB_THRESHOLD = 3;
const CB_RESET_MS = 60_000;

class CircuitBreaker {
    constructor() {
        this._circuits = new Map();
    }
    _get(name) {
        if (!this._circuits.has(name)) {
            this._circuits.set(name, { failures: 0, openedAt: null, state: 'closed' });
        }
        return this._circuits.get(name);
    }
    isOpen(name) {
        const c = this._get(name);
        if (c.state === 'open') {
            if (Date.now() - c.openedAt > CB_RESET_MS) {
                c.state = 'half-open';
                log('[ErrorRecovery] CB half-open: ' + name);
                return false;
            }
            return true;
        }
        return false;
    }
    recordSuccess(name) {
        const c = this._get(name);
        c.failures = 0;
        c.state = 'closed';
        c.openedAt = null;
    }
    recordFailure(name) {
        const c = this._get(name);
        c.failures += 1;
        if (c.failures >= CB_THRESHOLD) {
            c.state = 'open';
            c.openedAt = Date.now();
            log('[ErrorRecovery] CB OPEN: ' + name + ' (' + c.failures + ' failures)');
        }
    }
    reset(name) {
        if (name) this._circuits.delete(name);
        else this._circuits.clear();
    }
    getStats() {
        const stats = {};
        for (const [k, v] of this._circuits) stats[k] = Object.assign({}, v);
        return stats;
    }
}

export const circuitBreaker = new CircuitBreaker();

export async function withCircuitBreaker(name, fn) {
    if (circuitBreaker.isOpen(name)) {
        const err = new Error('Circuit breaker open for: ' + name);
        err.code = 'CIRCUIT_OPEN';
        err.retryable = true;
        throw err;
    }
    try {
        const out = await fn();
        circuitBreaker.recordSuccess(name);
        return out;
    } catch (err) {
        circuitBreaker.recordFailure(name);
        throw err;
    }
}

// === NEW: Transient Error Classification ===
const RETRIABLE_ERRORS = [
  'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EADDRINUSE',
  'rate_limit', '429', '503', '500', 'socket hang up', 'fetch failed'
];

export function isRetriableError(error) {
  const errStr = String(error?.message || error?.code || error || '').toLowerCase();
  return RETRIABLE_ERRORS.some(e => errStr.includes(e));
}

// === NEW: Exponential Backoff Retry ===
export async function retryWithBackoff(fn, maxRetries = 4, baseDelay = 1000) {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      if (attempt === maxRetries || !isRetriableError(error)) {
        throw error;
      }
      const delay = baseDelay * Math.pow(2, attempt) + Math.random() * 500;
      console.warn(`[ErrorRecovery] Transient error: ${error.message || error}. Retrying in ${Math.round(delay)}ms (attempt ${attempt + 1}/${maxRetries})...`);
      await new Promise(r => setTimeout(r, delay));
    }
  }
}

export { CircuitBreaker, ERROR_PATTERNS };

export default {
    diagnoseError,
    buildRecoveryMessage,
    circuitBreaker,
    withCircuitBreaker,
    CircuitBreaker,
    ERROR_PATTERNS,
    isRetriableError,
    retryWithBackoff
};
