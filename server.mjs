// Tiny local server. Only reachable from this computer.
import http from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { join, normalize, extname, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { api } from './server-api.mjs';
const root = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 5178);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.md': 'text/markdown; charset=utf-8' };
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/api/')) {
    let body = ''; req.on('data', (c) => { body += c; if (body.length > 64000) req.destroy(); });
    return req.on('end', () => api(url.pathname, url.searchParams, { method: req.method, body }).catch((e) => ({ status: 502, body: { error: String(e?.message || e) } }))
      .then(({ status, body }) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); }));
  }
  let p = decodeURIComponent(url.pathname).replace(/\/resolve\/main\//, '/');
  if (p === '/') p = '/index.html';
  const top = /^\/(models|personas)\//.exec(p)?.[1];        // two folders outside public/ are served too
  const base = top ? root : join(root, 'public');
  const file = normalize(join(base, p));
  const allowed = top ? join(root, top) : base;
  let st; try { st = statSync(file); } catch {}
  if (!file.startsWith(allowed + sep) || !st?.isFile()) { res.writeHead(404); return res.end('not found'); }
  const head = {
    'Content-Type': types[extname(file)] || 'application/octet-stream', 'Accept-Ranges': 'bytes',
    'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp',
    'Cache-Control': 'no-cache',
  };
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
  let start = 0, end = st.size - 1, code = 200;
  if (m) { start = +m[1]; if (m[2]) end = Math.min(end, +m[2]); code = 206; head['Content-Range'] = `bytes ${start}-${end}/${st.size}`; }
  head['Content-Length'] = end - start + 1;
  res.writeHead(code, head);
  if (req.method === 'HEAD' || st.size === 0) return res.end();
  createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res);
}).listen(PORT, '127.0.0.1', () => console.log(`Talking bot: http://localhost:${PORT}  (press Ctrl+C to stop)`));
