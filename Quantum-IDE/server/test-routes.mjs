// Test loading history.routes.js
const path = await import('path');
const fs = await import('fs');
const fse = await import('fs-extra');

try {
  const m = await import('./routes/history.routes.js');
  console.log('OK module exports:', Object.keys(m));

  const fakeApp = {
    _routes: [],
    get: (p, h) => { fakeApp._routes.push({ method: 'GET', path: p }); },
    post: (p, h) => { fakeApp._routes.push({ method: 'POST', path: p }); },
    put: (p, h) => { fakeApp._routes.push({ method: 'PUT', path: p }); },
    delete: (p, h) => { fakeApp._routes.push({ method: 'DELETE', path: p }); }
  };
  const deps = {
    loadDB: () => ({ sessions: {} }),
    saveDB: () => {},
    chatHistory: { getSessions: () => [], getSession: () => null, getMessages: () => [] },
    memories: new Map(),
    path: path,
    fs: fs,
    fse: fse,
    outputsRoot: '/tmp'
  };
  m.setupHistoryRoutes(fakeApp, deps);
  console.log('Routes registered:');
  fakeApp._routes.forEach(r => console.log(`  ${r.method.padEnd(6)} ${r.path}`));
  console.log(`\nTotal: ${fakeApp._routes.length} routes`);
} catch (e) {
  console.error('ERR:', e.message);
  console.error(e.stack);
  process.exit(1);
}
