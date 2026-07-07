import express from 'express';
import { log } from '../utils/logging.js';

export function setupComposerRoutes(app, { chatWithModel, codebaseIntelligence, fs, path }) {
    const router = express.Router();

    /**
     * POST /api/composer/execute
     * Applies a multi-file modification using LLM instructions.
     */
    router.post('/execute', async (req, res) => {
        try {
            const { instruction, workspacePath, targetFiles } = req.body;
            log.info(`[Composer] Received edit instruction: "${instruction}" for ${targetFiles?.length || 'all'} files.`);

            if (!workspacePath) {
                return res.status(400).json({ error: 'workspacePath is required for Composer.' });
            }

            // 1. Gather context of the target files or use Codebase indexing to find them
            let filesContext = [];
            let filesToEdit = targetFiles || [];

            if (filesToEdit.length === 0) {
                // Determine which files to edit if none provided
                log.info(`[Composer] No target files explicitly specified. LLM will determine targets or ask for clarification.`);
                // This would normally use codebase indexing to find relevant files, 
                // but since it's a minimal implementation, we'll try to get the summary of the codebase.
                if (codebaseIntelligence) {
                   const index = codebaseIntelligence.getIndexSummary();
                   filesContext.push({ name: 'codebase_summary', content: JSON.stringify(index, null, 2) });
                }
            } else {
                for (let file of filesToEdit) {
                    try {
                        const fullPath = path.isAbsolute(file) ? file : path.join(workspacePath, file);
                        if (fs.existsSync(fullPath)) {
                            const content = fs.readFileSync(fullPath, 'utf8');
                            filesContext.push({ name: file, content });
                        }
                    } catch (e) {
                        log.warn(`[Composer] Failed to read file ${file}:`, e.message);
                    }
                }
            }

            // 2. Build the LLM prompt asking for specific file replacements
            let contextStr = filesContext.map(f => `--- FILE: ${f.name} ---\n${f.content}\n--- END ${f.name} ---`).join('\n\n');
            const systemPrompt = `You are a Senior Engineering Architect Agent.
The user wants to make a change across multiple files.
INSTRUCTION: ${instruction}

YOUR TASK:
Output the required edits to fulfill the user's instruction.
Return YOUR ENTIRE RESPONSE exactly as a JSON array of objects representing the files to be modified.
Do NOT wrap your response in markdown \`\`\`json block. Just pure JSON. 
If no files need editing, return an empty array [].

Format:
[
  {
    "path": "relative/path/to/file1.js",
    "content": "// full new file content here"
  }
]
`;

            const userMessage = `Here is the context of the files:\n${contextStr}\n\nPlease provide the JSON array of edits.`;

            // 3. Let's call the LLM
            log.info(`[Composer] Triggering LLM...`);
            let llmRawResponse = await chatWithModel(
                [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: userMessage }
                ],
                'genius' // Genius is the Lead Developer
            );

            // Clean LLM response to parse JSON
            let cleanResponse = llmRawResponse.trim();
            if (cleanResponse.startsWith('\`\`\`json')) {
                cleanResponse = cleanResponse.replace(/^\`\`\`json/m, '');
                cleanResponse = cleanResponse.replace(/\`\`\`$/m, '');
            } else if (cleanResponse.startsWith('\`\`\`')) {
                cleanResponse = cleanResponse.replace(/^\`\`\`[\w]*/m, '');
                cleanResponse = cleanResponse.replace(/\`\`\`$/m, '');
            }

            cleanResponse = cleanResponse.trim();

            let changes = [];
            try {
                 changes = JSON.parse(cleanResponse);
            } catch (jsonErr) {
                 log.error(`[Composer] Failed to parse JSON from LLM:`, cleanResponse.substring(0, 500));
                 return res.status(500).json({ error: 'Failed to parse LLM edit response.', raw: cleanResponse });
            }

            // Return the changes directly to the extension which will trigger diff-decorator!
            res.json({ success: true, changes });

        } catch (err) {
            log.error(`[Composer] Error during execution:`, err);
            res.status(500).json({ error: err.message });
        }
    });

    // Mount the router under /api/composer
    app.use('/api/composer', router);
}
