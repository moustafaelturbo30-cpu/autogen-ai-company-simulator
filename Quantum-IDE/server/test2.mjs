// Quick route registration test
const start = Date.now();
console.log(`[${Date.now()-start}ms] Starting...`);

process.on('uncaughtException', (e) => {
  console.error('UNCAUGHT:', e.message);
  console.error(e.stack);
});

process.on('unhandledRejection', (e) => {
  console.error('UNHANDLED REJECTION:', e.message);
});

// Stub the heavy modules to avoid side-effects
import('fs').then(fs => {
  console.log(`[${Date.now()-start}ms] fs loaded`);
  return import('./routes/history.routes.js');
}).then(m => {
  console.log(`[${Date.now()-start}ms] history.routes loaded, exports:`, Object.keys(m));
}).catch(e => {
  console.error('ERR:', e.message);
  console.error(e.stack);
});
