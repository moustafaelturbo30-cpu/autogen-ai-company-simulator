const fs = require('fs');
const file = '/home/user/vscode/autogen-ai-company-simulatorW/extensions/quantum-ai-chat/webview-ui/src/components/chat/CommunicationHub.tsx';
let code = fs.readFileSync(file, 'utf8');

code = code.replace('{isThinking && thinkingAgentName && (', '{false && isThinking && thinkingAgentName && (');
code = code.replace('{isThinking && thinkingAgentName && (', '{false && isThinking && thinkingAgentName && (');
code = code.replace('{isLastAssistant && !isBuildMode && activeAgents.size > 0 && (() => {', '{false && isLastAssistant && !isBuildMode && activeAgents.size > 0 && (() => {');
code = code.replace('{!isBuildMode && activeAgents.size > 0 && (() => {', '{false && !isBuildMode && activeAgents.size > 0 && (() => {');
code = code.replace('{pendingFiles.length > 0 && (', '{false && pendingFiles.length > 0 && (');
code = code.replace("pendingFiles.filter(f => f.status === 'pending').length > 0 && (", "false && pendingFiles.filter(f => f.status === 'pending').length > 0 && (");

fs.writeFileSync(file, code);
console.log('UI disabled successfully!');
