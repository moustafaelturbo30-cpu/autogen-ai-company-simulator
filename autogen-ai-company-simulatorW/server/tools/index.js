// server/tools/index.js
// ═══════════════════════════════════════════════════════════════════
// 🏭 TOOL REGISTRY — Auto-registers all available tools
// Add new tools here and they'll be available to all agents instantly
// ═══════════════════════════════════════════════════════════════════

import { toolManager } from './ToolManager.js';

// ═══ 💻 Terminal Tools ═══
import { TerminalTool } from './implementations/TerminalTool.js';
import { CommandStatusTool } from './implementations/CommandStatusTool.js';
import { SendCommandInputTool } from './implementations/SendCommandInputTool.js';

// ═══ ✏️ Editor Tools ═══
import { WriteFileTool } from './implementations/WriteFileTool.js';
import { EditFileTool } from './implementations/EditFileTool.js';
import { MultiEditTool } from './implementations/MultiEditTool.js';
import { DeleteFileTool } from './implementations/DeleteFileTool.js';
import { RenameMoveTool } from './implementations/RenameMoveTool.js';
import { CopyFileTool } from './implementations/CopyFileTool.js';

// ═══ 🔍 Search & Read Tools ═══
import { ReadFileTool } from './implementations/ReadFileTool.js';
import { ListDirTool } from './implementations/ListDirTool.js';
import { CodebaseSearchTool } from './implementations/CodebaseSearchTool.js';
import { GrepSearchTool } from './implementations/GrepSearchTool.js';
import { FindByNameTool } from './implementations/FindByNameTool.js';
import { ViewFileOutlineTool } from './implementations/ViewFileOutlineTool.js';
import { PlanDocumentTool } from './implementations/PlanDocumentTool.js';
import { FileDiffTool } from './implementations/FileDiffTool.js';

// ═══ 🌐 Web & Browser Tools ═══
import { WebSearchTool } from './implementations/WebSearchTool.js';
import { BrowserTool } from './implementations/BrowserTool.js';
import { ReadUrlTool } from './implementations/ReadUrlTool.js';

// ═══ 🔗 Git Tools ═══
import { GitTool } from './implementations/GitTool.js';

// ═══════════════════════════════════════════════════════════════════
// 🔧 AUTO-REGISTER ALL TOOLS (16 total)
// ═══════════════════════════════════════════════════════════════════

// Terminal (3)
toolManager.registerTool(new TerminalTool());
toolManager.registerTool(new CommandStatusTool());
toolManager.registerTool(new SendCommandInputTool());

// Editor (6)
toolManager.registerTool(new WriteFileTool());
toolManager.registerTool(new EditFileTool());
toolManager.registerTool(new MultiEditTool());
toolManager.registerTool(new DeleteFileTool());
toolManager.registerTool(new RenameMoveTool());
toolManager.registerTool(new CopyFileTool());

// Search & Read (8)
toolManager.registerTool(new ReadFileTool());
toolManager.registerTool(new ListDirTool());
toolManager.registerTool(new CodebaseSearchTool());
toolManager.registerTool(new GrepSearchTool());
toolManager.registerTool(new FindByNameTool());
toolManager.registerTool(new ViewFileOutlineTool());
toolManager.registerTool(new PlanDocumentTool());
toolManager.registerTool(new FileDiffTool());

// ═══ 🌐 Web & Browser Tools ═══
toolManager.registerTool(new WebSearchTool());
toolManager.registerTool(new BrowserTool());
toolManager.registerTool(new ReadUrlTool());

// Git (1)
toolManager.registerTool(new GitTool());

console.log(`[ToolManager] 🎯 ${toolManager.count} tools registered: ${toolManager.getToolNames().join(', ')}`);

// ═══════════════════════════════════════════════════════════════════
// 📤 EXPORT
// ═══════════════════════════════════════════════════════════════════

export { toolManager };

