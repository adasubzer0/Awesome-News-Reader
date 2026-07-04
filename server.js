import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import storiesHandler from './api/stories.js';
import metaHandler from './api/meta.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, 'public');
const port = Number(process.env.PORT) || 5170;

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

function serveStatic(req, res) {
  const requested = new URL(req.url, 'http://localhost').pathname;
  const relative = requested === '/' ? 'index.html' : requested.slice(1);
  const file = path.join(publicDir, path.normalize(relative));
  if (!file.startsWith(publicDir) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.statusCode = 404;
    res.end('Not found');
    return;
  }
  res.setHeader('content-type', contentTypes[path.extname(file).toLowerCase()] || 'application/octet-stream');
  fs.createReadStream(file).pipe(res);
}

http.createServer(async (req, res) => {
  try {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    if (pathname === '/api/stories') return await storiesHandler(req, res);
    if (pathname === '/api/meta') return metaHandler(req, res);
    serveStatic(req, res);
  } catch (error) {
    res.statusCode = 500;
    res.end(JSON.stringify({ ok: false, error: error.message }));
  }
}).listen(port, () => {
  console.log(`Awesome News Reader listening on http://localhost:${port}`);
});
