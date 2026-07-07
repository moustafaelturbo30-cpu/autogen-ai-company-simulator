// Test if utils/logging.js loads fine
const start = Date.now();
console.log(`[${Date.now()-start}ms] Starting...`);

process.on('uncaughtException', (e) => {
  console.error('UNCAUGHT:', e.message);
  console.error(e.stack);
});

import('./utils/logging.js').then(m => {
  console.log(`[${Date.now()-start}ms] logging.js loaded, exports:`, Object.keys(m));
}).catch(e => {
  console.error('ERR logging:', e.message);
  console.error(e.stack);
});
