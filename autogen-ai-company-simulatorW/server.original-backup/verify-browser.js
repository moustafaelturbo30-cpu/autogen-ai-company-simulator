// server/verify-browser.js
import { BrowserAgent } from './browser-agent/browser-agent.js';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '..', '.env') });

async function run() {
	const agent = new BrowserAgent('genius');
	console.log('🚀 Starting BrowserAgent Verification Task...');
	
	const task = 'Search for "Playwright testing library" and click on the first link in search results';
	const url = 'https://www.google.com';
	
	try {
		const report = await agent.executeTask(task, url, (step) => {
			console.log(`\n--- Step ${step.step} ---`);
			console.log(`Action:`, JSON.stringify(step.action));
			console.log(`Has Screenshot:`, step.hasScreenshot || !!step.screenshot);
			if (step.screenshot) {
				console.log(`Screenshot base64 snippet: ${step.screenshot.substring(0, 80)}...`);
			}
		});
		
		console.log('\n📊 Final Report:');
		console.log(`Success:`, report.success);
		console.log(`Steps Count:`, report.stepsCount);
		console.log(`Summary:`, report.summary);
	} catch (err) {
		console.error('❌ Task execution failed:', err);
	}
	process.exit(0);
}

run();
