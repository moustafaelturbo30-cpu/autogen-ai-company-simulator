import fs from 'fs';
import path from 'path';

console.log("=== DIAGNOSING AGENT REPETITIVE RESPONSE BUG ===");

// We will read server/systems/multi-agent-orchestrator.js and check how the loops work.
const orchestratorPath = 'server/systems/multi-agent-orchestrator.js';
if (fs.existsSync(orchestratorPath)) {
    const content = fs.readFileSync(orchestratorPath, 'utf8');
    const lines = content.split('\n');
    
    console.log("File read successfully, size:", content.length, "bytes.");
    
    // Look for review loops, round structures, retry logic, or promptReview.
    console.log("\nSearching for review loops or promptReview...");
    lines.forEach((line, index) => {
        if (line.includes('promptReview') || line.includes('reviewFixLoop') || line.includes('promptApproval')) {
            console.log(`L${index + 1}: ${line.trim()}`);
        }
    });

    // Let's print the structure around reviewFixLoop (L1112)
    console.log("\nReviewing lines around reviewFixLoop (L1100 to L1150):");
    for (let i = 1100; i < 1150; i++) {
        if (lines[i]) console.log(`${i+1}: ${lines[i]}`);
    }
} else {
    console.log("orchestratorPath not found at", orchestratorPath);
}