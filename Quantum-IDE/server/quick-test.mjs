// Quick module load test
const start = Date.now();
console.log('Loading module...');
import('./routes/history.routes.js')
  .then(m => {
    console.log(`OK after ${Date.now()-start}ms. Exports:`, Object.keys(m));
    process.exit(0);
  })
  .catch(e => {
    console.error(`FAIL after ${Date.now()-start}ms:`, e.message);
    console.error(e.stack);
    process.exit(1);
  });
