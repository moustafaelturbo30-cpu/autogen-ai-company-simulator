// server/systems/quality.system.js
// ═══════════════════════════════════════════════════════════════════
// 👁️ QUALITY SYSTEM (نظام الجودة)
// ═══════════════════════════════════════════════════════════════════

import { log } from "../utils/logging.js";
import { ULTIMATE_CONFIG } from "../config/ultimate.config.js";

// ╔═══════════════════════════════════════════════════════════════════╗
// ║  📋 تعليمات النسخ:                                                ║
// ║  من server.js انسخ الكلاسات التالية:                              ║
// ║                                                                   ║
// ║  1️⃣ QualityAnalyzerUltimate: سطر 7326 → 7820                      ║
// ║     أول سطر: class QualityAnalyzerUltimate {                      ║
// ║     آخر سطر: }                                                    ║
// ║                                                                   ║
// ║  2️⃣ CodeSymphony: سطر 7825 → 8096                                 ║
// ║     أول سطر: class CodeSymphony {                                 ║
// ║     آخر سطر: }                                                    ║
// ╚═══════════════════════════════════════════════════════════════════╝

// ⬇️⬇️⬇️ الصق هنا ⬇️⬇️⬇️
class QualityAnalyzerUltimate {
  constructor() {
    this.qualityThreshold = ULTIMATE_CONFIG.qualityThreshold; // 90%
    this.metrics = {
      structure: { weight: 0.20, max: 20 },
      htmlQuality: { weight: 0.15, max: 15 },
      cssQuality: { weight: 0.15, max: 15 },
      jsQuality: { weight: 0.20, max: 20 },
      bestPractices: { weight: 0.15, max: 15 },
      security: { weight: 0.10, max: 10 },
      performance: { weight: 0.05, max: 5 }
    };
  }

  async analyze(result) {
    if (!result?.files) return { score: 0, breakdown: {}, issues: [] };

    const analysis = {
      score: 0,
      breakdown: {},
      issues: [],
      suggestions: [],
      excellence: [],
      timestamp: Date.now()
    };

    const files = result.files || [];
    const html = files.find(f => f.file?.endsWith('.html'))?.content || '';
    const css = files.find(f => f.file?.endsWith('.css'))?.content || '';
    const js = files.find(f => f.file?.endsWith('.js'))?.content || '';

    // تحليل البنية
    analysis.breakdown.structure = this.analyzeStructure(files);

    // تحليل HTML
    analysis.breakdown.htmlQuality = this.analyzeHTML(html);

    // تحليل CSS
    analysis.breakdown.cssQuality = this.analyzeCSS(css);

    // تحليل JavaScript
    analysis.breakdown.jsQuality = this.analyzeJavaScript(js);

    // أفضل الممارسات
    analysis.breakdown.bestPractices = this.analyzeBestPractices(html, css, js);

    // الأمان
    analysis.breakdown.security = this.analyzeSecurity(html, css, js);

    // الأداء
    analysis.breakdown.performance = this.analyzePerformance(html, css, js);

    // حساب النقاط الإجمالية
    analysis.score = Object.values(analysis.breakdown).reduce((sum, val) => sum + val, 0);

    // استخراج المشاكل
    analysis.issues = this.findIssues(result, analysis.breakdown);

    // استخراج التميز
    analysis.excellence = this.findExcellence(result, analysis.breakdown);

    // توليد الاقتراحات
    analysis.suggestions = this.generateSuggestions(analysis);

    return analysis;
  }

  analyzeStructure(files) {
    let score = 0;
    const max = this.metrics.structure.max;

    // وجود الملفات الأساسية
    const hasHTML = files.some(f => f.file?.endsWith('.html'));
    const hasCSS = files.some(f => f.file?.endsWith('.css'));
    const hasJS = files.some(f => f.file?.endsWith('.js'));

    if (hasHTML) score += 7;
    if (hasCSS) score += 7;
    if (hasJS) score += 6;

    return Math.min(score, max);
  }

  analyzeHTML(html) {
    let score = 0;
    const max = this.metrics.htmlQuality.max;

    if (!html) return 0;

    // DOCTYPE
    if (/<!DOCTYPE html>/i.test(html)) score += 2;

    // Language attribute
    if (/<html[^>]*\slang=/i.test(html)) score += 1;

    // Meta tags
    if (/<meta[^>]*charset/i.test(html)) score += 1;
    if (/<meta[^>]*viewport/i.test(html)) score += 2;
    if (/<meta[^>]*description/i.test(html)) score += 1;

    // Title
    if (/<title>(?!\s*<\/title>).+<\/title>/i.test(html)) score += 1;

    // Semantic HTML
    const semanticTags = ['header', 'nav', 'main', 'article', 'section', 'aside', 'footer'];
    const usedSemanticTags = semanticTags.filter(tag =>
      new RegExp(`<${tag}[\\s>]`, 'i').test(html)
    );
    score += Math.min(usedSemanticTags.length, 4);

    // Accessibility
    if (/aria-/i.test(html)) score += 1;
    if (/alt\s*=/i.test(html)) score += 1;
    if (/role\s*=/i.test(html)) score += 1;

    return Math.min(score, max);
  }

  analyzeCSS(css) {
    let score = 0;
    const max = this.metrics.cssQuality.max;

    if (!css) return 0;

    // Modern layout
    if (/display:\s*(grid|flex)/i.test(css)) score += 3;

    // Responsive design
    if (/@media/i.test(css)) score += 3;

    // Animations/Transitions
    if (/(animation|transition|transform):/i.test(css)) score += 2;

    // CSS Variables
    if (/var\(--/i.test(css)) score += 2;
    if (/:root\s*{/i.test(css)) score += 1;

    // Box-sizing
    if (/box-sizing:\s*border-box/i.test(css)) score += 1;

    // Modern units
    if (/(rem|em|vh|vw|ch|fr)/i.test(css)) score += 1;

    // Pseudo-classes
    if (/:hover|:focus|:active|:nth-child/i.test(css)) score += 1;

    // Organization (comments)
    if (/\/\*[\s\S]*?\*\//i.test(css)) score += 1;

    return Math.min(score, max);
  }

  analyzeJavaScript(js) {
    let score = 0;
    const max = this.metrics.jsQuality.max;

    if (!js) return 0;

    // Modern syntax
    if (/(const|let)\s+/i.test(js)) score += 3;
    if (/=>/i.test(js)) score += 2;
    if (/class\s+\w+/i.test(js)) score += 2;

    // Async/Await
    if (/(async\s+function|async\s*\(|await\s+)/i.test(js)) score += 3;

    // Error handling
    if (/(try\s*{[\s\S]*catch|\.catch\()/i.test(js)) score += 3;

    // Comments/Documentation
    if (/(\/\/|\/\*[\s\S]*\*\/)/i.test(js)) score += 2;

    // Event listeners (not inline)
    if (/addEventListener/i.test(js)) score += 2;

    // Modular code (functions)
    const functionCount = (js.match(/function\s+\w+|const\s+\w+\s*=\s*\(/g) || []).length;
    score += Math.min(functionCount, 3);

    return Math.min(score, max);
  }

  analyzeBestPractices(html, css, js) {
    let score = 0;
    const max = this.metrics.bestPractices.max;

    // Separation of concerns
    if (html && css && js) {
      if (!/style\s*=/i.test(html)) score += 3; // No inline styles
      if (!/onclick\s*=/i.test(html)) score += 3; // No inline JS
    }

    // Clean code
    if (js) {
      if (!/var\s+/i.test(js) || /(const|let)\s+/.test(js)) score += 2; // No var or mixed with const/let
      if (!/(TODO|FIXME|HACK)/i.test(js)) score += 1; // No TODOs
    }

    // Accessibility
    if (html) {
      if (/<button|<a\s+href/i.test(html)) score += 2; // Proper interactive elements
      if (/aria-label|aria-describedby/i.test(html)) score += 2;
    }

    // Performance
    if (html && /<script[^>]*defer|<script[^>]*async/i.test(html)) score += 2;

    return Math.min(score, max);
  }

  analyzeSecurity(html, css, js) {
    let score = this.metrics.security.max;

    // Penalties for security issues
    if (js && /eval\(/i.test(js)) score -= 5;
    if (html && /innerHTML\s*=/i.test(html)) score -= 3;
    if (js && /document\.write/i.test(js)) score -= 2;

    // Bonus for good practices
    if (js && /textContent\s*=/i.test(js)) score += 1;
    if (html && /<meta[^>]*content-security-policy/i.test(html)) score += 2;

    return Math.max(0, score);
  }

  analyzePerformance(html, css, js) {
    let score = this.metrics.performance.max;

    // Penalties for performance issues
    if (js && /for.*for.*for/i.test(js)) score -= 2; // Triple nested loops
    if (css && css.length > 10000) score -= 1; // Large CSS

    // Bonus for optimizations
    if (html && /<link[^>]*preload/i.test(html)) score += 1;
    if (js && /(debounce|throttle|requestAnimationFrame)/i.test(js)) score += 2;

    return Math.max(0, score);
  }

  findIssues(result, breakdown) {
    const issues = [];

    if (!result?.files) {
      issues.push({ severity: 'critical', message: '❌ لا توجد ملفات' });
      return issues;
    }

    const files = result.files || [];
    const html = files.find(f => f.file?.endsWith('.html'))?.content || '';
    const css = files.find(f => f.file?.endsWith('.css'))?.content || '';
    const js = files.find(f => f.file?.endsWith('.js'))?.content || '';

    // Structure issues
    if (breakdown.structure < 15) {
      if (!html) issues.push({ severity: 'critical', message: '❌ ملف HTML مفقود' });
      if (!css) issues.push({ severity: 'high', message: '⚠️ ملف CSS مفقود' });
      if (!js) issues.push({ severity: 'medium', message: '⚠️ ملف JavaScript مفقود' });
    }

    // HTML issues
    if (html) {
      if (!/<meta[^>]*viewport/i.test(html)) {
        issues.push({ severity: 'high', message: '⚠️ viewport meta tag مفقود' });
      }
      if (!/<title>/i.test(html)) {
        issues.push({ severity: 'medium', message: '⚠️ title tag مفقود' });
      }
      if (!/aria-|alt\s*=/i.test(html)) {
        issues.push({ severity: 'medium', message: '💡 accessibility يحتاج تحسين' });
      }
    }

    // CSS issues
    if (css) {
      if (!/@media/i.test(css)) {
        issues.push({ severity: 'high', message: '⚠️ media queries مفقودة (responsive)' });
      }
      if (!/animation|transition/i.test(css)) {
        issues.push({ severity: 'low', message: '💡 يمكن إضافة animations للتفاعلية' });
      }
    }

    // JS issues
    if (js) {
      if (!/try\s*{|catch/i.test(js)) {
        issues.push({ severity: 'high', message: '⚠️ error handling مفقود' });
      }
      if (/eval\(/i.test(js)) {
        issues.push({ severity: 'critical', message: '🔴 استخدام eval() خطر أمنياً' });
      }
      if (!/\/\/|\/\*/i.test(js)) {
        issues.push({ severity: 'low', message: '💡 يُنصح بإضافة تعليقات' });
      }
    }

    return issues;
  }

  findExcellence(result, breakdown) {
    const excellence = [];

    if (breakdown.structure >= 18) {
      excellence.push('✨ بنية ملفات ممتازة');
    }

    if (breakdown.htmlQuality >= 12) {
      excellence.push('🏆 HTML5 semantic متقن');
    }

    if (breakdown.cssQuality >= 12) {
      excellence.push('🎨 CSS3 modern و responsive');
    }

    if (breakdown.jsQuality >= 16) {
      excellence.push('⚡ JavaScript ES6+ احترافي');
    }

    if (breakdown.security >= 9) {
      excellence.push('🛡️ أمان قوي');
    }

    return excellence;
  }

  generateSuggestions(analysis) {
    const suggestions = [];

    if (analysis.score < 50) {
      suggestions.push('🔴 مطلوب: مراجعة شاملة لكل الملفات');
    } else if (analysis.score < 70) {
      suggestions.push('⚠️ جيد لكن يحتاج تحسينات');
    } else if (analysis.score < 90) {
      suggestions.push('✅ ممتاز، بعض التحسينات الصغيرة ستجعله مثالياً');
    } else {
      suggestions.push('🏆 كود بجودة عالمية!');
    }

    // اقتراحات محددة
    if (analysis.breakdown.cssQuality < 10) {
      suggestions.push('📱 أضف media queries لدعم الأجهزة المختلفة');
    }

    if (analysis.breakdown.jsQuality < 15) {
      suggestions.push('🛡️ أضف try/catch للحماية من الأخطاء');
    }

    if (analysis.breakdown.performance < 4) {
      suggestions.push('⚡ حسّن الأداء بـ lazy loading و code splitting');
    }

    return suggestions;
  }

  // تقييم شامل مع تفاصيل
  async deepAnalysis(result) {
    const basicAnalysis = await this.analyze(result);

    const deepAnalysis = {
      ...basicAnalysis,
      grading: this.gradeProject(basicAnalysis.score),
      complexity: this.assessComplexity(result),
      maintainability: this.assessMaintainability(result),
      scalability: this.assessScalability(result),
      readability: this.assessReadability(result),
      certification: this.getCertification(basicAnalysis.score)
    };

    return deepAnalysis;
  }

  gradeProject(score) {
    if (score >= 95) return { grade: 'A+', description: 'خارق', emoji: '🌟' };
    if (score >= 90) return { grade: 'A', description: 'ممتاز', emoji: '🏆' };
    if (score >= 85) return { grade: 'A-', description: 'ممتاز-', emoji: '✨' };
    if (score >= 80) return { grade: 'B+', description: 'جيد جداً', emoji: '🎯' };
    if (score >= 75) return { grade: 'B', description: 'جيد', emoji: '👍' };
    if (score >= 70) return { grade: 'B-', description: 'جيد-', emoji: '👌' };
    if (score >= 65) return { grade: 'C+', description: 'مقبول+', emoji: '🆗' };
    if (score >= 60) return { grade: 'C', description: 'مقبول', emoji: '📝' };
    if (score >= 50) return { grade: 'D', description: 'ضعيف', emoji: '⚠️' };
    return { grade: 'F', description: 'راسب', emoji: '❌' };
  }

  assessComplexity(result) {
    const files = result?.files || [];
    const totalLines = files.reduce((sum, f) => {
      return sum + (f.content?.split('\n').length || 0);
    }, 0);

    if (totalLines < 100) return 'بسيط جداً';
    if (totalLines < 300) return 'بسيط';
    if (totalLines < 600) return 'متوسط';
    if (totalLines < 1000) return 'معقد';
    return 'معقد جداً';
  }

  assessMaintainability(result) {
    const files = result?.files || [];
    const js = files.find(f => f.file?.endsWith('.js'))?.content || '';

    let score = 100;

    // عدم وجود تعليقات
    if (js && !/(\/\/|\/\*)/i.test(js)) score -= 20;

    // استخدام var بدلاً من const/let
    if (js && /var\s+/i.test(js) && !/(const|let)\s+/.test(js)) score -= 15;

    // دوال طويلة جداً
    const functions = js.match(/function[^{]*{[^}]*}/g) || [];
    const longFunctions = functions.filter(f => f.split('\n').length > 50);
    score -= longFunctions.length * 10;

    if (score >= 80) return 'سهل الصيانة';
    if (score >= 60) return 'متوسط الصيانة';
    if (score >= 40) return 'صعب الصيانة';
    return 'صعب جداً';
  }

  assessScalability(result) {
    const files = result?.files || [];

    // وجود بنية معمارية
    const hasModules = files.length > 5;
    const hasSeparation = files.some(f => f.file?.includes('component')) ||
      files.some(f => f.file?.includes('service'));

    if (hasModules && hasSeparation) return 'قابل للتوسع بسهولة';
    if (hasModules || hasSeparation) return 'قابل للتوسع بشروط';
    return 'صعب التوسع';
  }

  assessReadability(result) {
    const files = result?.files || [];
    const allContent = files.map(f => f.content || '').join('\n');

    let score = 100;

    // أسماء متغيرات غير واضحة
    if (/\b(a|b|c|x|y|z|tmp|temp)\b/i.test(allContent)) score -= 15;

    // عدم وجود مسافات
    if (!/\n\s+/i.test(allContent)) score -= 20;

    // سطور طويلة جداً
    const longLines = allContent.split('\n').filter(line => line.length > 120);
    score -= Math.min(longLines.length * 2, 30);

    if (score >= 80) return 'واضح جداً';
    if (score >= 60) return 'واضح';
    if (score >= 40) return 'متوسط الوضوح';
    return 'صعب القراءة';
  }

  getCertification(score) {
    if (score >= 95) {
      return {
        level: 'Diamond',
        badge: '💎',
        description: 'كود على مستوى عالمي',
        perks: ['نشر مباشر للإنتاج', 'معفى من المراجعة']
      };
    }
    if (score >= 90) {
      return {
        level: 'Gold',
        badge: '🥇',
        description: 'كود احترافي ممتاز',
        perks: ['مراجعة خفيفة فقط']
      };
    }
    if (score >= 80) {
      return {
        level: 'Silver',
        badge: '🥈',
        description: 'كود جيد جداً',
        perks: ['مراجعة عادية']
      };
    }
    if (score >= 70) {
      return {
        level: 'Bronze',
        badge: '🥉',
        description: 'كود مقبول',
        perks: ['مراجعة دقيقة مطلوبة']
      };
    }
    return {
      level: 'None',
      badge: '📋',
      description: 'يحتاج تحسينات كبيرة',
      perks: ['إعادة كتابة موصى بها']
    };
  }
}

class CodeSymphony {
  constructor() {
    this.scales = {
      complexity: [0, 2, 4, 5, 7, 9, 11], // Major scale
      harmony: ['C', 'E', 'G', 'B'], // Chord notes
      rhythm: [1, 0.5, 0.25, 0.125] // Note durations
    };
  }

  // تحويل الكود إلى موسيقى
  async codeToMusic(projectPath) {
    const symphony = {
      title: path.basename(projectPath),
      composer: 'AutoGen AI',
      timestamp: Date.now(),
      movements: [],
      tempo: 120,
      key: 'C',
      mood: '',
      harmony: [],
      melody: [],
      visualization: ''
    };

    const files = this.getProjectFiles(projectPath);

    // كل ملف = حركة موسيقية (movement)
    for (const file of files.slice(0, 5)) { // أول 5 ملفات
      const content = fs.readFileSync(file, 'utf8');
      const movement = this.fileToMovement(content, path.basename(file));
      symphony.movements.push(movement);
    }

    // تحديد المزاج العام
    symphony.mood = this.determineMood(files);

    // توليد التصور البصري
    symphony.visualization = this.generateVisualization(symphony);

    return symphony;
  }

  fileToMovement(content, filename) {
    const movement = {
      name: filename,
      tempo: this.calculateTempo(content),
      notes: [],
      rhythm: [],
      dynamics: []
    };

    // تحليل الإيقاع من بنية الكود
    const lines = content.split('\n');

    lines.forEach((line, index) => {
      if (index % 5 === 0) { // كل 5 أسطر = نوتة
        const complexity = this.calculateLineComplexity(line);
        const note = this.complexityToNote(complexity);
        const duration = this.lineToDuration(line);

        movement.notes.push(note);
        movement.rhythm.push(duration);
        movement.dynamics.push(this.lineToDynamics(line));
      }
    });

    return movement;
  }

  calculateTempo(content) {
    // سرعة الإيقاع بناءً على كثافة الكود
    const density = content.length / content.split('\n').length;

    if (density < 30) return 60; // Largo (بطيء)
    if (density < 50) return 90; // Andante (معتدل)
    if (density < 70) return 120; // Allegro (سريع)
    return 150; // Presto (سريع جداً)
  }

  calculateLineComplexity(line) {
    let complexity = 0;

    // زيادة التعقيد حسب العناصر
    if (/if|for|while|switch/.test(line)) complexity += 3;
    if (/function|class|=>/.test(line)) complexity += 2;
    if (/\{|\}|\(|\)/.test(line)) complexity += 1;

    return Math.min(complexity, 12);
  }

  complexityToNote(complexity) {
    // تحويل التعقيد إلى نوتة موسيقية
    const scale = this.scales.complexity;
    const index = Math.min(complexity, scale.length - 1);
    const octave = Math.floor(complexity / 7) + 3;

    return {
      pitch: scale[index],
      octave,
      name: this.pitchToName(scale[index], octave)
    };
  }

  pitchToName(pitch, octave) {
    const names = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
    return `${names[pitch % 7]}${octave}`;
  }

  lineToDuration(line) {
    const length = line.trim().length;

    if (length < 20) return 0.25; // Sixteenth note
    if (length < 40) return 0.5;  // Eighth note
    if (length < 80) return 1;    // Quarter note
    return 2;                      // Half note
  }

  lineToDynamics(line) {
    // شدة الصوت بناءً على أهمية السطر
    if (/export|import|class|function/.test(line)) return 'ff'; // Fortissimo (عالي جداً)
    if (/if|for|while/.test(line)) return 'f'; // Forte (عالي)
    if (/const|let|var/.test(line)) return 'mf'; // Mezzo-forte (متوسط-عالي)
    if (/\/\/|\/\*/.test(line)) return 'p'; // Piano (منخفض)
    return 'mp'; // Mezzo-piano (متوسط-منخفض)
  }

  determineMood(files) {
    const allContent = files.map(f => {
      try {
        return fs.readFileSync(f, 'utf8');
      } catch {
        return '';
      }
    }).join('\n');

    // تحليل المزاج من الكود
    const errors = (allContent.match(/error|fail|bug|fix/gi) || []).length;
    const success = (allContent.match(/success|complete|done|ready/gi) || []).length;
    const modern = (allContent.match(/async|await|const|let|=>/gi) || []).length;

    if (errors > success * 2) return 'Melancholic'; // حزين
    if (success > errors * 2) return 'Triumphant'; // منتصر
    if (modern > 20) return 'Energetic'; // نشيط
    return 'Calm'; // هادئ
  }

  generateVisualization(symphony) {
    // توليد تمثيل نصي للسيمفونية
    let viz = `
╔═══════════════════════════════════════════╗
║  🎼 ${symphony.title.padEnd(38)} ║
╠═══════════════════════════════════════════╣
║  Mood: ${symphony.mood.padEnd(33)} ║
║  Tempo: ${String(symphony.tempo).padEnd(32)} ║
║  Movements: ${String(symphony.movements.length).padEnd(28)} ║
╚═══════════════════════════════════════════╝

`;

    symphony.movements.forEach((movement, index) => {
      viz += `\nMovement ${index + 1}: ${movement.name}\n`;
      viz += `Tempo: ${movement.tempo} | Notes: ${movement.notes.length}\n`;
      viz += this.visualizeNotes(movement.notes.slice(0, 20));
      viz += '\n';
    });

    return viz;
  }

  visualizeNotes(notes) {
    // تمثيل بصري للنوتات
    const lines = ['', '', '', '', ''];

    notes.forEach(note => {
      const position = note.pitch % 5;
      lines[4 - position] += '●';

      for (let i = 0; i < 5; i++) {
        if (i !== 4 - position) {
          lines[i] += '─';
        }
      }
    });

    return lines.join('\n');
  }

  getProjectFiles(projectPath) {
    const files = [];

    function walk(dir) {
      const entries = fs.readdirSync(dir);

      for (const entry of entries) {
        if (entry.startsWith('.') || entry === 'node_modules') continue;

        const fullPath = path.join(dir, entry);
        const stats = fs.statSync(fullPath);

        if (stats.isDirectory()) {
          walk(fullPath);
        } else if (stats.isFile() && /\.(js|ts|jsx|tsx|html|css)$/.test(entry)) {
          files.push(fullPath);
        }
      }
    }

    try {
      walk(projectPath);
    } catch { }

    return files;
  }

  // تحليل الانسجام (Harmony)
  analyzeHarmony(code) {
    const harmony = {
      consonance: 0, // الانسجام
      dissonance: 0, // التنافر
      balance: 0
    };

    // الأنماط المتناغمة
    const consonant = [
      /const\s+\w+\s*=/g,
      /function\s+\w+/g,
      /class\s+\w+/g,
      /=>/g
    ];

    // الأنماط المتنافرة
    const dissonant = [
      /var\s+/g,
      /eval\(/g,
      /with\s*\(/g,
      /\/\/\s*TODO/g
    ];

    consonant.forEach(pattern => {
      harmony.consonance += (code.match(pattern) || []).length;
    });

    dissonant.forEach(pattern => {
      harmony.dissonance += (code.match(pattern) || []).length;
    });

    harmony.balance = harmony.consonance / (harmony.consonance + harmony.dissonance + 1);

    return harmony;
  }

  // تقييم الإيقاع (Rhythm)
  analyzeRhythm(code) {
    const lines = code.split('\n');
    const rhythm = {
      regularity: 0,
      variation: 0,
      flow: 0
    };

    // قياس انتظام الأسطر
    const lineLengths = lines.map(l => l.trim().length).filter(l => l > 0);
    const avgLength = lineLengths.reduce((a, b) => a + b, 0) / lineLengths.length;
    const variance = lineLengths.reduce((sum, len) => sum + Math.pow(len - avgLength, 2), 0) / lineLengths.length;

    rhythm.regularity = Math.max(0, 100 - variance / 10);
    rhythm.variation = Math.min(100, variance / 5);
    rhythm.flow = (rhythm.regularity + rhythm.variation) / 2;

    return rhythm;
  }
}

// ⬆️⬆️⬆️ نهاية اللصق ⬆️⬆️⬆️

export { QualityAnalyzerUltimate, CodeSymphony };
