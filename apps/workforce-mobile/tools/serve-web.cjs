/** Small local server for the web build of the phone app, for a look during development. It is not deployed. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..', 'web_dist');
const mime = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', ico: 'image/x-icon', svg: 'image/svg+xml', woff: 'font/woff', woff2: 'font/woff2', map: 'application/json', txt: 'text/plain' };
http.createServer((req, res) => {
  const p = decodeURIComponent((req.url || '/').split('?')[0]);
  let file = path.join(root, p === '/' ? 'index.html' : p.replace(/^\/+/, ''));
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(root, 'index.html');
  res.setHeader('Content-Type', mime[file.split('.').pop().toLowerCase()] || (p.endsWith('.js') ? 'text/javascript' : 'text/html'));
  fs.readFile(file, (e, d) => e ? (res.statusCode = 500, res.end()) : res.end(d));
}).listen(8100, () => console.log('static on 8100'));
