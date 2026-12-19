// Keep the browser's score helper in the main script even when Vercel
// bundles the same module into the serverless function.
const fs = require('node:fs');
fs.cpSync('frontend', 'dist', { recursive: true });
const read = file => fs.readFileSync('frontend/' + file, 'utf8');
fs.writeFileSync('dist/script.js', read('ranked-stats.js') + '\n' + read('script.js'));
fs.writeFileSync('dist/index.html', read('index.html').replace('<script src="ranked-stats.js"></script>', ''));
