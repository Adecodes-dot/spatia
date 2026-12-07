// Local dev server: static files + /api/product. Run: node server.mjs [port]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { productResponse } from './api/product.js';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.argv[2]) || 5174;
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
};

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/product') {
    const { status, json } = await productResponse(url.searchParams.get('url'));
    res.writeHead(status, { 'content-type': types['.json'] });
    return res.end(JSON.stringify(json));
  }
  try {
    const rel = normalize(decodeURIComponent(url.pathname)).replace(/^[/\\]+/, '') || 'index.html';
    const full = join(root, rel);
    if (!full.startsWith(root) || rel.split(sep).some((part) => part.startsWith('.'))) throw new Error('outside root');
    const body = await readFile(full);
    res.writeHead(200, { 'content-type': types[extname(full).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('404 Not Found');
  }
}).listen(port, '127.0.0.1', () => console.log(`Spatia on http://localhost:${port}/`));
