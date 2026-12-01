// Mortgage CRM: a tiny static server with no dependencies, for Railway.
// Serves the CRM at BASE_PATH (default /mortgage-crm/) and also at /, so it works
// both on its own Railway domain and behind another app that forwards /mortgage-crm/*.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const BASE = '/' + String(process.env.BASE_PATH ?? 'mortgage-crm').replace(/^\/+|\/+$/g, '');
const ROOT = __dirname;

const TYPES = { '.html': 'text/html; charset=utf-8', '.pdf': 'application/pdf',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.md': 'text/plain; charset=utf-8' };

// Only these files are ever served: the page and the sample statements.
const FILES = new Map([['/', 'index.html'], ['/index.html', 'index.html']]);
const sampleDir = path.join(ROOT, 'sample-statements');
if (fs.existsSync(sampleDir)) {
  for (const f of fs.readdirSync(sampleDir)) {
    if (/^[\w.-]+\.(pdf|xlsx|md)$/.test(f)) FILES.set('/sample-statements/' + f, path.join('sample-statements', f));
  }
}

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    "connect-src 'self' https://script.google.com https://script.googleusercontent.com",
    "worker-src 'self' blob:",
    "frame-ancestors 'self'",
    "base-uri 'self'",
    "form-action 'self'"
  ].join('; ')
};

function send(res, status, body, type, extra) {
  res.writeHead(status, { 'Content-Type': type || 'text/plain; charset=utf-8', ...SECURITY_HEADERS, ...(extra || {}) });
  res.end(body);
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed', null, { Allow: 'GET, HEAD' });
  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch { return send(res, 400, 'Bad request'); }
  let p;
  try { p = decodeURIComponent(url.pathname); } catch { return send(res, 400, 'Bad request'); }

  if (p === '/healthz' || p === BASE + '/healthz') return send(res, 200, 'ok');
  // /mortgage-crm -> /mortgage-crm/ so the page always has a trailing slash
  if (BASE !== '/' && p === BASE) return send(res, 301, '', null, { Location: BASE + '/' + url.search });
  if (BASE !== '/' && p.startsWith(BASE + '/')) p = p.slice(BASE.length);

  const file = FILES.get(p);
  if (!file) return send(res, 404, 'Not found');
  fs.readFile(path.join(ROOT, file), (err, data) => {
    if (err) return send(res, 500, 'Could not read file');
    const ext = path.extname(file);
    const cache = ext === '.html' ? 'no-cache' : 'public, max-age=86400';
    if (req.method === 'HEAD') return send(res, 200, '', TYPES[ext], { 'Cache-Control': cache, 'Content-Length': data.length });
    send(res, 200, data, TYPES[ext] || 'application/octet-stream', { 'Cache-Control': cache });
  });
});

server.listen(PORT, () => console.log(`Mortgage CRM on port ${PORT}, served at / and ${BASE}/`));
