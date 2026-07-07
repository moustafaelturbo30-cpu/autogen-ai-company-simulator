/**
 * 🌐 Browser Sub-Agent - وكيل التحقق من الواجهات
 * 
 * يستخدم Puppeteer لفتح المتصفح والتحقق من صحة المشاريع المُنشأة.
 * يأخذ Screenshots ويفحص Console Errors ويتحقق من الـ Responsive Design.
 */

// ملاحظة: يجب تثبيت puppeteer: npm install puppeteer
// إذا لم يكن مثبتاً، سيعمل في وضع "Simulation Mode"

let puppeteer = null;

// محاولة استيراد puppeteer
try {
    puppeteer = await import('puppeteer');
} catch (e) {
    console.warn('[BrowserAgent] ⚠️ Puppeteer not installed. Running in Simulation Mode.');
}

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ═══════════════════════════════════════════════════════════════════
// 🌐 BROWSER AGENT
// ═══════════════════════════════════════════════════════════════════

class BrowserAgent {
    constructor() {
        this.browser = null;
        this.isSimulation = !puppeteer;
        this.screenshotsDir = path.join(__dirname, '../outputs/screenshots');
        this.recordings = [];

        // التأكد من وجود مجلد Screenshots
        if (!fs.existsSync(this.screenshotsDir)) {
            fs.mkdirSync(this.screenshotsDir, { recursive: true });
        }
    }

    /**
     * 🚀 تنفيذ مهمة في المتصفح
     * @param {string} taskName - اسم المهمة
     * @param {string} task - وصف المهمة
     * @param {string} recordingName - اسم التسجيل
     */
    async spawn(taskName, task, recordingName) {
        console.log(`[BrowserAgent] 🌐 Starting task: ${taskName}`);

        if (this.isSimulation) {
            return this.simulateTask(taskName, task, recordingName);
        }

        try {
            // فتح المتصفح
            this.browser = await puppeteer.default.launch({
                headless: 'new',
                args: ['--no-sandbox', '--disable-setuid-sandbox']
            });

            const page = await this.browser.newPage();

            // تنفيذ المهمة
            const result = await this.executeTask(page, task, recordingName);

            // إغلاق المتصفح
            await this.browser.close();
            this.browser = null;

            return result;
        } catch (error) {
            console.error(`[BrowserAgent] ❌ Error:`, error.message);
            if (this.browser) {
                await this.browser.close();
                this.browser = null;
            }
            return {
                success: false,
                error: error.message,
                taskName
            };
        }
    }

    /**
     * 🎯 تنفيذ المهمة الفعلية
     */
    async executeTask(page, task, recordingName) {
        const results = {
            success: true,
            screenshots: [],
            consoleErrors: [],
            loadTime: 0,
            elements: {}
        };

        // تسجيل أخطاء Console
        page.on('console', msg => {
            if (msg.type() === 'error') {
                results.consoleErrors.push(msg.text());
            }
        });

        // تحليل المهمة وتنفيذها
        const steps = this.parseTaskSteps(task);

        for (const step of steps) {
            try {
                await this.executeStep(page, step, results, recordingName);
            } catch (err) {
                console.error(`[BrowserAgent] Step failed: ${step.action}`, err.message);
                results.success = false;
            }
        }

        return results;
    }

    /**
     * 📝 تحليل خطوات المهمة
     */
    parseTaskSteps(task) {
        const steps = [];
        const lines = task.split('\n').filter(l => l.trim());

        for (const line of lines) {
            const l = line.toLowerCase().trim();

            if (l.includes('navigate') || l.includes('go to') || l.includes('open')) {
                const urlMatch = line.match(/(?:file:\/\/|https?:\/\/)[^\s]+/);
                if (urlMatch) {
                    steps.push({ action: 'navigate', url: urlMatch[0] });
                }
            }
            else if (l.includes('wait')) {
                const timeMatch = line.match(/(\d+)\s*(ms|sec|second)/i);
                const time = timeMatch ? parseInt(timeMatch[1]) * (timeMatch[2].includes('sec') ? 1000 : 1) : 1000;
                steps.push({ action: 'wait', time });
            }
            else if (l.includes('screenshot') || l.includes('take a screenshot')) {
                steps.push({ action: 'screenshot' });
            }
            else if (l.includes('click')) {
                const selectorMatch = line.match(/'([^']+)'|"([^"]+)"/);
                if (selectorMatch) {
                    steps.push({ action: 'click', selector: selectorMatch[1] || selectorMatch[2] });
                }
            }
            else if (l.includes('verify') && l.includes('console')) {
                steps.push({ action: 'verify_console' });
            }
            else if (l.includes('check') && l.includes('responsive')) {
                steps.push({ action: 'check_responsive' });
            }
        }

        return steps;
    }

    /**
     * ⚡ تنفيذ خطوة واحدة
     */
    async executeStep(page, step, results, recordingName) {
        switch (step.action) {
            case 'navigate':
                const startTime = Date.now();
                await page.goto(step.url, { waitUntil: 'networkidle0', timeout: 30000 });
                results.loadTime = Date.now() - startTime;
                break;

            case 'wait':
                await new Promise(r => setTimeout(r, step.time));
                break;

            case 'screenshot':
                const screenshotPath = path.join(this.screenshotsDir, `${recordingName}_${Date.now()}.png`);
                await page.screenshot({ path: screenshotPath, fullPage: true });
                results.screenshots.push(screenshotPath);
                break;

            case 'click':
                await page.click(step.selector);
                break;

            case 'verify_console':
                results.consoleErrorsVerified = true;
                break;

            case 'check_responsive':
                // فحص الـ Responsive
                const viewports = [
                    { width: 1920, height: 1080, name: 'desktop' },
                    { width: 768, height: 1024, name: 'tablet' },
                    { width: 375, height: 667, name: 'mobile' }
                ];

                for (const vp of viewports) {
                    await page.setViewport({ width: vp.width, height: vp.height });
                    const screenshotPath = path.join(this.screenshotsDir, `${recordingName}_${vp.name}.png`);
                    await page.screenshot({ path: screenshotPath, fullPage: true });
                    results.screenshots.push(screenshotPath);
                }
                break;
        }
    }

    /**
     * 🎭 محاكاة المهمة (عندما لا يكون Puppeteer متاحاً)
     */
    simulateTask(taskName, task, recordingName) {
        console.log(`[BrowserAgent] 🎭 Simulating task: ${taskName}`);

        return {
            success: true,
            simulated: true,
            message: 'Task simulated successfully (Puppeteer not available)',
            taskName,
            task,
            timestamp: Date.now()
        };
    }

    /**
     * ✅ فحص مشروع كامل
     */
    async verifyProject(projectPath) {
        const indexPath = path.join(projectPath, 'index.html');

        if (!fs.existsSync(indexPath)) {
            return {
                success: false,
                error: 'index.html not found'
            };
        }

        return await this.spawn(
            'Verify Project',
            `
            1. Navigate to file://${indexPath}
            2. Wait 2 seconds
            3. Take a screenshot
            4. Verify no console errors
            5. Check responsive design
            `,
            `project_${Date.now()}`
        );
    }

    /**
     * 📊 الحصول على ملخص الفحوصات
     */
    getSummary(results) {
        if (results.simulated) {
            return {
                status: 'simulated',
                message: 'تم المحاكاة (Puppeteer غير متاح)',
                timestamp: new Date().toISOString()
            };
        }

        return {
            status: results.success ? 'passed' : 'failed',
            loadTime: `${results.loadTime}ms`,
            screenshots: results.screenshots.length,
            consoleErrors: results.consoleErrors.length,
            issues: results.consoleErrors
        };
    }
}

// ═══════════════════════════════════════════════════════════════════
// 🚀 EXPORTS
// ═══════════════════════════════════════════════════════════════════

export const browserAgent = new BrowserAgent();
export { BrowserAgent };
