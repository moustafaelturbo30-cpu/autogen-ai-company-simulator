# QUANTUM IDE — Agent Operating Manual
<!-- Auto-loaded by smart-context-injector.js on every session -->
<!-- Keep this file under 400 lines. It is injected as high-priority context. -->

## Stack (Never assume — always refer here)
- **Frontend**: Vite + React + TypeScript — webview-ui in `extensions/quantum-ai-chat/webview-ui/`
- **Backend**: Node.js + Express — ESM only (`import`/`export`) — NO `require()`
- **CSS**: Vanilla CSS with CSS variables ONLY — no Tailwind, no Bootstrap, no inline styles
- **State**: React hooks (useState, useEffect, useContext, useReducer)
- **Build**: `npm run build` in `webview-ui/` after any frontend change

## Critical File Locations
```
server/
  core/
    native-tool-loop.js      ← ReAct loop for OpenAI-compatible models
    gemini-native-loop.js    ← ReAct loop for Gemini models
    llm.js                   ← Model communication layer
    context-compressor.js    ← Sliding window summarizer
    smart-context-injector.js ← PROJECT_MEMORY.md + QUANTUM.md loader
    session-checkpoint.js    ← Per-session state persistence
    agent-memory.js          ← Per-project long-term memory
  tools/
    index.js                 ← Tool registry (21 tools registered here)
    ToolManager.js           ← Tool execution harness
    implementations/         ← Individual tool implementations
  utils/
    agent-gates.js           ← verifyTaskCompletion, checkPlanAdherence, verifyStepOutput
  routes/
    stream.routes.js         ← SSE streaming endpoint + session persistence
    history.routes.js        ← Chat history API
  prompts/
    meta.prompts.js          ← Agent personality (genius, nour, sami)
    agent-core.js            ← AGENT_CORE_IDENTITY, CHAIN_OF_THOUGHT_SCAFFOLD
  data/
    sessions/                ← Per-session JSON files (<sid>.json)
    checkpoints/             ← Per-session checkpoint files
    agent-memories/          ← Per-project agent memories

extensions/quantum-ai-chat/
  webview-ui/src/
    components/chat/
      CommunicationHub.tsx   ← Main chat component (sendMessage, loadMessages)
      MessageItem.tsx        ← Message renderer (parses __ACTIVITY__: tags)
      AgentActivityCard.tsx  ← Tool call cards renderer
```

## Architecture Decisions (Do Not Change Without Discussion)
1. **Single agent "genius"** — no multi-agent system (was intentionally simplified)
2. **Native Function Calling only** — no XML, no `<tool_call>` tags, no legacy parsing
3. **ReAct loop** in `native-tool-loop.js` / `gemini-native-loop.js` — max 50 iterations, 8-min wall clock
4. **Session storage**: sharded in `server/data/sessions/<sid>.json` (NOT in chatHistory)
5. **Activity persistence**: `__ACTIVITY__:` JSON tags appended to assistant message content
6. **Tool count**: 21 tools registered — route by intent to reduce exposure per request
7. **Context window**: Sliding window of 10 recent messages, compresses older ones into summary

## Coding Standards
```
✅ Read before edit     → Always call read_file/view_file before any edit tool
✅ Verify after edit    → Run bash (npm run build, cat file) to confirm changes
✅ ESM imports          → import X from './X.js' (always include .js extension)
✅ Error recovery       → On failure: read error → fix → retry (max 2 attempts)
✅ Tool selection       → Use the most specific tool (edit vs write, grep vs search)

❌ Never use require()  → This is a pure ESM project
❌ Never write XML tags → <tool_call>, <cmd>, <file> are legacy — forbidden
❌ Never use placeholders → No // TODO, no ..., no fake implementations
❌ Never push to remote → No git push without explicit user request
❌ Never expose secrets → No API keys, no .env values in code or responses
```

## Tool Quick Reference
| Tool | When to use |
|---|---|
| `read_file` | Read file content before editing — ALWAYS do this first |
| `edit_file` (replace_file_content) | Small targeted changes (< 50% of file) |
| `write_to_file` | New files or full rewrites |
| `multi_edit` | Multiple non-adjacent edits in same file |
| `bash` | Run commands, tests, build, install dependencies |
| `grep_search` | Find text patterns in files |
| `list_dir` | Explore directory structure |
| `codebase_search` | Semantic search across the codebase |
| `find_by_name` | Find files by name pattern |
| `git` | Git operations only |
| `web_search` | External documentation or research |

## Common Operations

### After editing any frontend file:
```bash
cd extensions/quantum-ai-chat/webview-ui && npm run build
```

### After editing server files:
```bash
node --check server/routes/stream.routes.js  # syntax check
```

### Check if server is running:
```bash
ps aux | grep node | grep -v grep
```

## Known Gotchas
1. **`tool_name` vs `tool_calls`**: Tool names in conversation history live in `assistant.tool_calls[].function.name`, NOT in `tool.tool_name`
2. **Session ID format**: Frontend generates `local_${Date.now()}_${random}` — server reuses this exact ID
3. **CLAUDE.md vs QUANTUM.md**: This file (QUANTUM.md) replaces the older CLAUDE.md pattern
4. **Gemini vs OpenAI loop**: Gemini uses `gemini-native-loop.js`; all others use `native-tool-loop.js`
5. **Activity tags**: Tool call events are persisted as `__ACTIVITY__:{"type":"..."}` in message content
