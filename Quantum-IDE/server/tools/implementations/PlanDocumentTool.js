// server/tools/implementations/PlanDocumentTool.js
import { BaseTool } from '../BaseTool.js';
import fs from 'fs';
import path from 'path';
import { recordPlan } from '../../utils/agent-gates.js';

export class PlanDocumentTool extends BaseTool {
    constructor() {
        super({
            name: 'plan_document',
            description: 'Create or update a high-quality professional markdown artifact (plan.md, task.md, walkthrough.md, report.md). ALWAYS use this tool instead of write_to_file for these system artifacts and reports.',
            parameters: {
                type: 'object',
                required: ['title', 'content'],
                properties: {
                    title: {
                        type: 'string',
                        description: 'A professional title for the artifact (e.g., "Implementation Plan: SSE Migration").'
                    },
                    content: {
                        type: 'string',
                        description: 'The full markdown content of the plan. Use tables, checkboxes [ ], [/], [x], and mermaid diagrams.'
                    },
                    docType: {
                        type: 'string',
                        enum: ['implementation_plan', 'task', 'walkthrough', 'report'],
                        description: 'The type of artifact to generate or update (implementation_plan, task, walkthrough, report).',
                        default: 'implementation_plan'
                    }
                }
            },
            examples: [
                `\n{ "title": "Database Refactoring Plan", "content": "# Architecture\\n...", "docType": "implementation_plan" }\n`
            ],
            category: 'general',
            capability: 'Generating luxurious UI planning artifacts',
            whenToUse: 'When creating or updating plans, task lists, or walkthrough summaries.',
            whenNotToUse: 'When editing normal codebase source files.',
            mutatesWorkspace: true,
            requiresApproval: false
        });
    }

    async execute(params, context) {
        if (!params.content) {
            throw new Error("Missing 'content' for plan_document.");
        }

        const title = params.title || 'Artifact Plan';
        const docType = params.docType || 'implementation_plan';
        
        let fileName = 'plan.md';
        if (docType === 'task') {
            fileName = 'task.md';
        } else if (docType === 'walkthrough') {
            fileName = 'walkthrough.md';
        } else if (docType === 'report') {
            fileName = 'report.md';
        }

        // 💾 Physical file write RESTORED so user and agent can view/read it in the workspace
        if (context.workspacePath) {
            try {
                const fullPath = path.join(context.workspacePath, fileName);
                fs.writeFileSync(fullPath, params.content, 'utf8');
                console.log(`[PlanDocumentTool] 💾 Saved artifact to workspace: ${fullPath}`);
            } catch (err) {
                console.error(`[PlanDocumentTool] ❌ Failed to write file to workspace:`, err.message);
            }
        }

        const sid = context.sid || 'default';
        recordPlan(sid, docType, params.content);

        // 📋 Trigger the beautiful UI Plan viewer
        if (context.sendSSE) {
            context.sendSSE({ 
                type: 'plan_document', 
                docType: docType,
                title: title, 
                content: params.content 
            });

            // ✅ Emit a clean activity card (no noise in chat)
            context.sendSSE({
                type: 'plan_document',
                agentId: context.agentId || 'genius',
                label: 'Created Plan',
                title: title,
                text: `Created ${docType}: ${title}`,
                success: true
            });
        }

        return {
            success: true,
            output: `Artifact created: ${fileName}`
        };
    }
}

