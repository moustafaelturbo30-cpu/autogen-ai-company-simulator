const fs = require('fs');
const histPath = '/home/moustafa/autogen-ai-company-simulator-main/autogen-ai-company-simulatorW/chat_history.json';

if (!fs.existsSync(histPath)) {
    console.log('chat_history.json not found, nothing to fix.');
    process.exit(0);
}

const data = JSON.parse(fs.readFileSync(histPath, 'utf-8'));
let totalFixed = 0;

for (const sid in (data.sessions || {})) {
    const msgs = data.sessions[sid].messages;
    if (!msgs || msgs.length === 0) continue;
    const seen = new Set();
    const deduped = msgs.filter(m => {
        const key = m.role + '::' + String(m.content || '').slice(0, 150);
        if (seen.has(key)) { totalFixed++; return false; }
        seen.add(key);
        return true;
    });
    data.sessions[sid].messages = deduped;
}

fs.writeFileSync(histPath, JSON.stringify(data, null, 2));
console.log('Done! Removed ' + totalFixed + ' duplicate messages from chat_history.json');
