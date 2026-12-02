import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import generate from './api/generate.js';
import image from './api/image.js';

const root = path.resolve('dist');
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg' };
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/generate') return generate(req, res);
  if (url.pathname === '/api/image') return image(req, res);
  try {
    const file = path.resolve(root, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    if (!file.startsWith(root + path.sep)) throw new Error();
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' }); res.end(data);
  } catch { res.writeHead(404); res.end('Not found'); }
});
server.requestTimeout = 300000;
server.listen(Number(process.env.PORT || 3000), '127.0.0.1', () => console.log('商品场景工作室 http://localhost:' + (process.env.PORT || 3000)));
