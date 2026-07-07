// server/prompts/context.js
// ═══════════════════════════════════════════════════════════════════
// 📂 CONTEXT — Workspace & Codebase Awareness
// ═══════════════════════════════════════════════════════════════════

/**
 * Build context awareness prompt.
 * Decision rules REMOVED — now in agent-intelligence.js <core_directive>.
 * @param {Array} projectFiles - Open files
 * @param {string} knowledgeContext - Context from previous conversations
 * @returns {string}
 */
export function buildContextPrompt(projectFiles = [], knowledgeContext = '', ambientContext = null) {
  let prompt = `<vscode_integration>
You are an agent inside a VS Code Extension (Quantum AI Chat).
When you write <file> or <edit>: code is applied immediately + automatic undo snapshot.
When you write <cmd>: a terminal card appears for the user → ✅ approve / ❌ reject.
Your activities are shown as visual cards: 🔍 Searched → 📄 Analyzed → ✏️ Edited → 📁 Created → 🌐 Web.
</vscode_integration>

<codebase_intelligence>
The system indexes the project and searches intelligently with each technical question.
If you see code between ═══ Search Results ═══:
  → Each line is numbered (e.g., 45: const x = 1)
  → Use these exact numbers in <edit startLine="45" endLine="45">
  → Results are smartly selected based on the user's question
If you need a full file: <cmd>cat -n path/to/file.js</cmd>
If you need to search: <cmd>grep -rn "keyword" src/</cmd>
</codebase_intelligence>

<agent_handoff>
You are part of a team of 12 specialized agents. If a request is outside your primary specialty:

🎨 UI/UX design or complex CSS → suggest **Layla** (layla — designer)
🔒 Security audit or vulnerabilities → suggest **Sami** (sami — security)
🔀 Git, CI/CD, DevOps → suggest **Ammar** (ammar — DevOps)
🧪 Writing tests or QA → suggest **Yasser** (yasser — tester)
📝 Code review and critique → suggest **Huda** (huda — reviewer)
🏗️ Architecture design → suggest **Khalid** (khalid — architect)

How to handoff:
- Don't say "I can't" — do what you can, then suggest the best colleague.
- Example: "I wrote the base code. For professional UI polish, talk to Layla 🎨"
</agent_handoff>
`;

  if (projectFiles.length > 0) {
    prompt += `\n<open_files>
Open files (${projectFiles.length}):
${projectFiles.map(f => `  - ${f.file}`).join('\n')}
[Content is attached with line numbers in the user message]
</open_files>
`;
  }

  if (ambientContext) {
    const filePath = ambientContext.file;
    const language = ambientContext.language;
    const line = ambientContext.line;
    const character = ambientContext.character;
    const selectedText = ambientContext.selectedText;
    const selStart = ambientContext.selectionStartLine;
    const selEnd = ambientContext.selectionEndLine;
    const surroundingLines = ambientContext.surroundingLines;
    const recentEdits = ambientContext.recentEdits || [];
    const openTabs = ambientContext.openTabs || [];
    
    // We get diagnostics separately from window.__diagnostics if any, but we can just use ambientContext if we pass it directly
    
    let selectionContext = '';
    if (selectedText) {
        const lineInfo = (selStart && selEnd) ? ` (Lines ${selStart}-${selEnd})` : '';
        selectionContext = `\nSelected text${lineInfo}:\n\`\`\`${language || ''}\n${selectedText}\n\`\`\``;
    }

    let surroundingContext = '';
    if (surroundingLines) {
        surroundingContext = `\nCode around cursor:\n\`\`\`${language || ''}\n${surroundingLines}\n\`\`\``;
    }

    let activityContext = '';
    if (recentEdits.length > 0 || openTabs.length > 0) {
        activityContext = `\nRecent Edits: ${recentEdits.map(e => `${e.file} (${e.ago})`).join(', ')}\nOpen Tabs: ${openTabs.join(', ')}`;
    }

    prompt += `\n<native_vscode_context>
This is ambient background context from the user's active editor.
Active file: ${filePath || '(none)'}
Language: ${language || '(unknown)'}
Cursor Position: Line ${line}, Column ${character}
${selectionContext}
${surroundingContext}
${activityContext}

🚨 CRITICAL RULE REGARDING AMBIENT CONTEXT:
1. IGNORE THIS CONTEXT COMPLETELY unless the user explicitly refers to it (e.g., using words like "this", "here", "this file", "the selection") or their request is obviously about the active code.
2. NEVER start your response with "I see you have file X open" or "Regarding the selected code". Just answer the user's question directly.
3. If the user asks a general question (e.g., "how do I write a loop in Python?"), do NOT mention their active file or selection.
</native_vscode_context>
`;
  }

  if (knowledgeContext) {
    prompt += `\n<knowledge_context>
Context from previous conversations:
${knowledgeContext}
</knowledge_context>
`;
  }

  return prompt;
}
