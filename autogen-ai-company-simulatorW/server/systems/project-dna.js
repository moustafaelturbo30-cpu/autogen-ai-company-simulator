// systems/project-dna.js
// ═══════════════════════════════════════════════════════════════════
// 🧬 PROJECT DNA - انسخ من server.js سطر 2218 → 2768
// ═══════════════════════════════════════════════════════════════════

import crypto from 'crypto';
import fs from 'fs-extra';
import path from 'path';

// ⬇️⬇️⬇️ الصق الكود هنا (من سطر 2218 إلى 2768) ⬇️⬇️⬇️

class ProjectDNA {
  static async generate(projectPath) {
    const dna = {
      id: crypto.randomBytes(16).toString('hex'),
      timestamp: Date.now(),
      structure: {},
      technologies: new Set(),
      patterns: new Set(),
      antiPatterns: new Set(),     // ✨ جديد: الأنماط السيئة
      dependencies: [],
      genetics: {                  // ✨ جديد: الجينات
        dominant: [],              // الجينات السائدة
        recessive: [],             // الجينات المتنحية
        mutations: []              // الطفرات
      },
      metrics: {
        totalFiles: 0,
        totalLines: 0,
        totalSize: 0,
        complexity: 0,
        quality: 0,
        entropy: 0,               // ✨ جديد: مقياس العشوائية
        cohesion: 0,              // ✨ جديد: التماسك
        coupling: 0,              // ✨ جديد: الترابط
        maintainability: 0        // ✨ جديد: قابلية الصيانة
      },
      security: {
        vulnerabilities: [],
        score: 100,
        recommendations: []        // ✨ جديد: توصيات أمنية
      },
      performance: {
        estimatedLoadTime: 0,
        optimization: [],
        bottlenecks: []           // ✨ جديد: نقاط الاختناق
      },
      evolution: {                // ✨ جديد كلياً: التطور
        generation: 1,
        ancestors: [],
        descendants: [],
        fitness: 0,
        survivalChance: 0
      },
      soul: {                     // ✨ جديد: روح المشروع
        personality: '',          // شخصية المشروع
        mood: '',                 // مزاج المشروع
        energy: 100,              // طاقة المشروع
        karma: 0                  // كارما المشروع
      }
    };

    if (!fs.existsSync(projectPath)) return dna;

    const files = this.listFilesRecursive(projectPath);
    dna.metrics.totalFiles = files.length;

    // تحليل عميق لكل ملف
    for (const file of files) {
      try {
        const fullPath = path.join(projectPath, file);
        const content = fs.readFileSync(fullPath, 'utf8');
        const stats = fs.statSync(fullPath);
        const lines = content.split('\n').length;
        const analysis = await this.deepAnalyze(content, file);

        dna.metrics.totalLines += lines;
        dna.metrics.totalSize += stats.size;

        // إضافة التقنيات المكتشفة
        analysis.technologies.forEach(tech => dna.technologies.add(tech));
        analysis.patterns.forEach(pattern => dna.patterns.add(pattern));
        analysis.antiPatterns.forEach(ap => dna.antiPatterns.add(ap));

        // الجينات (الميزات المهمة)
        if (analysis.isDominant) {
          dna.genetics.dominant.push({
            gene: analysis.dominantGene,
            strength: analysis.geneStrength
          });
        }

        // حساب الـ entropy (العشوائية)
        dna.metrics.entropy += this.calculateEntropy(content);

        // تحليل الأمان
        const securityIssues = this.scanSecurity(content, file);
        dna.security.vulnerabilities.push(...securityIssues);
        dna.security.score -= securityIssues.length * 5;

        // تحليل الأداء
        const perfIssues = this.analyzePerformance(content, file);
        dna.performance.bottlenecks.push(...perfIssues);

        dna.structure[file] = {
          lines,
          size: stats.size,
          hash: crypto.createHash('sha256').update(content).digest('hex'),
          type: path.extname(file),
          lastModified: stats.mtime.getTime(),
          complexity: analysis.complexity,
          quality: analysis.quality,
          purpose: analysis.purpose,    // ✨ الغرض من الملف
          importance: analysis.importance // ✨ أهمية الملف
        };
      } catch (e) {
        console.error(`[DNA] خطأ في تحليل ${file}:`, e.message);
      }
    }

    // تحويل Sets إلى Arrays
    dna.technologies = Array.from(dna.technologies);
    dna.patterns = Array.from(dna.patterns);
    dna.antiPatterns = Array.from(dna.antiPatterns);

    // حسابات متقدمة
    dna.metrics.complexity = this.calculateComplexity(dna);
    dna.metrics.quality = this.calculateQuality(dna);
    dna.metrics.cohesion = this.calculateCohesion(dna);
    dna.metrics.coupling = this.calculateCoupling(dna);
    dna.metrics.maintainability = this.calculateMaintainability(dna);

    // حساب fitness للتطور
    dna.evolution.fitness = this.calculateFitness(dna);
    dna.evolution.survivalChance = Math.min(dna.evolution.fitness / 100, 1);

    // تحديد شخصية المشروع
    dna.soul = this.determineSoul(dna);

    // توليد توصيات
    dna.security.recommendations = this.generateSecurityRecommendations(dna);
    dna.performance.optimization = this.generateOptimizations(dna);

    return dna;
  }

  static listFilesRecursive(dir, maxDepth = 10) {
    const results = [];

    function walk(currentPath, depth = 0) {
      if (depth > maxDepth) return;

      const files = fs.readdirSync(currentPath);
      for (const file of files) {
        if (file.startsWith('.') || file === 'node_modules') continue;

        const fullPath = path.join(currentPath, file);
        const stat = fs.statSync(fullPath);

        if (stat.isDirectory()) {
          walk(fullPath, depth + 1);
        } else if (stat.size < 5 * 1024 * 1024) { // أقل من 5MB
          const relativePath = path.relative(dir, fullPath);
          results.push(relativePath.replace(/\\/g, '/'));
        }
      }
    }

    walk(dir);
    return results;
  }

  static async deepAnalyze(content, filename) {
    const analysis = {
      technologies: [],
      patterns: [],
      antiPatterns: [],
      complexity: 0,
      quality: 0,
      purpose: '',
      importance: 0,
      isDominant: false,
      dominantGene: '',
      geneStrength: 0
    };

    // كشف التقنيات بعمق
    const techPatterns = {
      'React': /import\s+.*from\s+['"]react['"]/,
      'Vue': /createApp|Vue\.component/,
      'Angular': /@Component|@NgModule/,
      'Express': /express\(\)|app\.(get|post|put|delete)/,
      'TypeScript': /interface\s+\w+|type\s+\w+\s*=/,
      'GraphQL': /gql`|graphql\(/,
      'Redux': /createStore|combineReducers/,
      'TailwindCSS': /tailwind|tw-/,
      'MongoDB': /mongoose\.model|MongoClient/,
      'PostgreSQL': /pg\.Client|sequelize/,
      'Docker': /FROM\s+\w+|EXPOSE\s+\d+/,
      'Kubernetes': /apiVersion:|kind:\s*Deployment/
    };

    Object.entries(techPatterns).forEach(([tech, pattern]) => {
      if (pattern.test(content)) {
        analysis.technologies.push(tech);
      }
    });

    // كشف الأنماط البرمجية
    if (/class\s+\w+\s+extends/.test(content)) analysis.patterns.push('OOP-Inheritance');
    if (/async\s+function|async\s+\(/.test(content)) analysis.patterns.push('Async-Await');
    if (/Observable|Subject|BehaviorSubject/.test(content)) analysis.patterns.push('Reactive-Programming');
    if (/factory\s*\(|Factory\s+class/.test(content)) analysis.patterns.push('Factory-Pattern');
    if (/singleton|Singleton/.test(content)) analysis.patterns.push('Singleton-Pattern');

    // كشف الأنماط السيئة
    if (/eval\(/.test(content)) analysis.antiPatterns.push('eval-usage');
    if (/document\.write/.test(content)) analysis.antiPatterns.push('document-write');
    if (/var\s+/.test(content) && !/const|let/.test(content)) analysis.antiPatterns.push('only-var');
    if (/callback.*callback.*callback/i.test(content)) analysis.antiPatterns.push('callback-hell');
    if (/catch\s*\(\s*\)\s*{[\s\n]*}/.test(content)) analysis.antiPatterns.push('empty-catch');

    // حساب التعقيد
    const cyclomaticComplexity = (content.match(/if\s*\(|for\s*\(|while\s*\(|switch\s*\(/g) || []).length;
    const nestingDepth = this.calculateNestingDepth(content);
    analysis.complexity = cyclomaticComplexity * 2 + nestingDepth;

    // حساب الجودة
    const hasComments = /\/\/|\/\*|\*\//.test(content);
    const hasErrorHandling = /try\s*{|catch\s*\(/i.test(content);
    const hasTests = /test\(|describe\(|it\(/i.test(content);
    analysis.quality = (hasComments ? 30 : 0) + (hasErrorHandling ? 35 : 0) + (hasTests ? 35 : 0);

    // تحديد الغرض
    if (/test|spec/i.test(filename)) analysis.purpose = 'testing';
    else if (/component|Component/.test(filename)) analysis.purpose = 'component';
    else if (/service|Service/.test(filename)) analysis.purpose = 'service';
    else if (/util|helper/i.test(filename)) analysis.purpose = 'utility';
    else if (/config/i.test(filename)) analysis.purpose = 'configuration';
    else analysis.purpose = 'general';

    // حساب الأهمية
    if (filename === 'index.html' || filename === 'main.js' || filename === 'app.js') {
      analysis.importance = 10;
      analysis.isDominant = true;
      analysis.dominantGene = 'entry-point';
      analysis.geneStrength = 100;
    } else if (analysis.purpose === 'service' || analysis.purpose === 'component') {
      analysis.importance = 7;
    } else {
      analysis.importance = 5;
    }

    return analysis;
  }

  static calculateNestingDepth(content) {
    let maxDepth = 0;
    let currentDepth = 0;

    for (const char of content) {
      if (char === '{' || char === '[' || char === '(') {
        currentDepth++;
        maxDepth = Math.max(maxDepth, currentDepth);
      } else if (char === '}' || char === ']' || char === ')') {
        currentDepth = Math.max(0, currentDepth - 1);
      }
    }

    return maxDepth;
  }

  static calculateEntropy(content) {
    // حساب العشوائية في الكود
    const frequencies = {};
    for (const char of content) {
      frequencies[char] = (frequencies[char] || 0) + 1;
    }

    let entropy = 0;
    const total = content.length;

    Object.values(frequencies).forEach(freq => {
      const p = freq / total;
      entropy -= p * Math.log2(p);
    });

    return entropy;
  }

  static scanSecurity(content, filename) {
    const issues = [];

    const vulnerabilities = [
      { pattern: /eval\(/g, issue: 'eval-usage', severity: 'critical' },
      { pattern: /innerHTML\s*=/g, issue: 'innerHTML-usage', severity: 'high' },
      { pattern: /document\.write/g, issue: 'document-write', severity: 'medium' },
      { pattern: /password\s*=\s*['"][^'"]+['"]/g, issue: 'hardcoded-password', severity: 'critical' },
      { pattern: /api[_-]?key\s*=\s*['"][^'"]+['"]/gi, issue: 'exposed-api-key', severity: 'critical' },
      { pattern: /\$\{.*\}/g, issue: 'template-injection-risk', severity: 'medium' },
      { pattern: /exec\(|spawn\(/g, issue: 'command-injection-risk', severity: 'high' }
    ];

    vulnerabilities.forEach(vuln => {
      if (vuln.pattern.test(content)) {
        issues.push({
          file: filename,
          issue: vuln.issue,
          severity: vuln.severity
        });
      }
    });

    return issues;
  }

  static analyzePerformance(content, filename) {
    const issues = [];

    // كشف مشاكل الأداء
    if (/for.*for.*for/i.test(content)) {
      issues.push({ file: filename, issue: 'triple-nested-loop', impact: 'high' });
    }

    if (/setTimeout.*setTimeout/i.test(content)) {
      issues.push({ file: filename, issue: 'nested-timeouts', impact: 'medium' });
    }

    if (/querySelector.*forEach/i.test(content)) {
      issues.push({ file: filename, issue: 'dom-in-loop', impact: 'high' });
    }

    return issues;
  }

  static calculateComplexity(dna) {
    const fileComplexity = dna.metrics.totalFiles / 10;
    const lineComplexity = dna.metrics.totalLines / 1000;
    const techComplexity = dna.technologies.length * 0.5;
    const antiPatternPenalty = dna.antiPatterns.length * 2;

    return Math.min(10, fileComplexity + lineComplexity + techComplexity + antiPatternPenalty);
  }

  static calculateQuality(dna) {
    let score = 100;

    // خصومات
    score -= dna.security.vulnerabilities.length * 5;
    score -= dna.antiPatterns.length * 3;
    score -= dna.performance.bottlenecks.length * 2;

    // مكافآت
    if (dna.patterns.includes('Async-Await')) score += 5;
    if (dna.patterns.includes('OOP-Inheritance')) score += 3;
    if (dna.technologies.includes('TypeScript')) score += 10;

    return Math.max(0, Math.min(100, score));
  }

  static calculateCohesion(dna) {
    // قياس مدى ترابط الملفات
    const purposeGroups = {};
    Object.values(dna.structure).forEach(file => {
      const purpose = file.purpose || 'general';
      purposeGroups[purpose] = (purposeGroups[purpose] || 0) + 1;
    });

    const maxGroup = Math.max(...Object.values(purposeGroups));
    return (maxGroup / dna.metrics.totalFiles) * 100;
  }

  static calculateCoupling(dna) {
    // قياس مدى اعتماد الملفات على بعضها
    const importCount = Object.values(dna.structure)
      .reduce((sum, file) => sum + (file.complexity || 0), 0);

    return Math.min(100, (importCount / dna.metrics.totalFiles) * 10);
  }

  static calculateMaintainability(dna) {
    const qualityFactor = dna.metrics.quality * 0.4;
    const cohesionFactor = dna.metrics.cohesion * 0.3;
    const couplingPenalty = (100 - dna.metrics.coupling) * 0.3;

    return qualityFactor + cohesionFactor + couplingPenalty;
  }

  static calculateFitness(dna) {
    // حساب قوة البقاء للمشروع
    const quality = dna.metrics.quality * 0.3;
    const security = dna.security.score * 0.3;
    const maintainability = dna.metrics.maintainability * 0.2;
    const performance = (100 - dna.performance.bottlenecks.length * 10) * 0.2;

    return Math.max(0, Math.min(100, quality + security + maintainability + performance));
  }

  static determineSoul(dna) {
    const soul = {
      personality: '',
      mood: '',
      energy: 100,
      karma: 0
    };

    // تحديد الشخصية
    if (dna.metrics.quality > 80 && dna.metrics.complexity < 5) {
      soul.personality = 'perfectionist';
      soul.mood = 'confident';
    } else if (dna.technologies.length > 7) {
      soul.personality = 'adventurous';
      soul.mood = 'excited';
    } else if (dna.antiPatterns.length > 3) {
      soul.personality = 'rebellious';
      soul.mood = 'chaotic';
    } else {
      soul.personality = 'balanced';
      soul.mood = 'calm';
    }

    // حساب الطاقة
    soul.energy = dna.evolution.fitness;

    // حساب الكارما
    soul.karma = dna.metrics.quality - (dna.antiPatterns.length * 10);

    return soul;
  }

  static generateSecurityRecommendations(dna) {
    const recommendations = [];

    if (dna.security.vulnerabilities.some(v => v.issue === 'eval-usage')) {
      recommendations.push('🔴 استبدل eval() بـ Function() أو JSON.parse()');
    }

    if (dna.security.vulnerabilities.some(v => v.issue === 'hardcoded-password')) {
      recommendations.push('🔴 استخدم متغيرات البيئة للمعلومات الحساسة');
    }

    if (dna.security.score < 70) {
      recommendations.push('⚠️ أضف input validation و sanitization');
    }

    return recommendations;
  }

  static generateOptimizations(dna) {
    const optimizations = [];

    if (dna.performance.bottlenecks.some(b => b.issue === 'triple-nested-loop')) {
      optimizations.push('♻️ حسّن الحلقات المتداخلة باستخدام Map أو Set');
    }

    if (dna.metrics.entropy > 7) {
      optimizations.push('📦 قلل التعقيد بتقسيم الكود إلى دوال صغيرة');
    }

    if (dna.metrics.totalSize > 1024 * 1024) {
      optimizations.push('🗜️ استخدم code splitting و lazy loading');
    }

    return optimizations;
  }

  // مقارنة DNA بين مشروعين
  static async compare(dna1, dna2) {
    const comparison = {
      similarity: 0,
      differences: {
        added: [],
        removed: [],
        modified: [],
        improved: [],
        degraded: []
      },
      evolution: {
        fitnessChange: 0,
        qualityChange: 0,
        complexityChange: 0
      },
      recommendations: []
    };

    // حساب التشابه
    const techSimilarity = this.calculateSetSimilarity(
      new Set(dna1.technologies),
      new Set(dna2.technologies)
    );

    const patternSimilarity = this.calculateSetSimilarity(
      new Set(dna1.patterns),
      new Set(dna2.patterns)
    );

    comparison.similarity = (techSimilarity + patternSimilarity) / 2;

    // حساب التطور
    comparison.evolution.fitnessChange = dna2.evolution.fitness - dna1.evolution.fitness;
    comparison.evolution.qualityChange = dna2.metrics.quality - dna1.metrics.quality;
    comparison.evolution.complexityChange = dna2.metrics.complexity - dna1.metrics.complexity;

    // التوصيات
    if (comparison.evolution.qualityChange < 0) {
      comparison.recommendations.push('⚠️ الجودة انخفضت، راجع التغييرات الأخيرة');
    }

    if (comparison.evolution.complexityChange > 2) {
      comparison.recommendations.push('⚠️ التعقيد زاد بشكل كبير، فكر في التبسيط');
    }

    return comparison;
  }

  static calculateSetSimilarity(set1, set2) {
    const intersection = new Set([...set1].filter(x => set2.has(x)));
    const union = new Set([...set1, ...set2]);
    return union.size === 0 ? 0 : intersection.size / union.size;
  }

  // دمج DNA من مشروعين (للتزاوج الجيني)
  static crossover(dna1, dna2) {
    const offspring = {
      ...dna1,
      id: crypto.randomBytes(16).toString('hex'),
      timestamp: Date.now(),
      genetics: {
        dominant: [],
        recessive: [],
        mutations: []
      },
      evolution: {
        generation: Math.max(dna1.evolution.generation, dna2.evolution.generation) + 1,
        ancestors: [dna1.id, dna2.id],
        descendants: [],
        fitness: 0,
        survivalChance: 0
      }
    };

    // وراثة الجينات السائدة
    const allGenes = [...dna1.genetics.dominant, ...dna2.genetics.dominant];
    offspring.genetics.dominant = allGenes
      .sort((a, b) => b.strength - a.strength)
      .slice(0, 5);

    // احتمال حدوث طفرة
    if (Math.random() < 0.1) {
      offspring.genetics.mutations.push({
        type: 'spontaneous',
        effect: 'unknown',
        timestamp: Date.now()
      });
    }

    // حساب fitness الجديد
    offspring.evolution.fitness = (dna1.evolution.fitness + dna2.evolution.fitness) / 2 * 1.1;

    return offspring;
  }
}


// ⬆️⬆️⬆️ نهاية الكود المنسوخ ⬆️⬆️⬆️

export { ProjectDNA };
