// Local copy of the live site: static files + the same room relay the Vercel function runs.
//   node tools/dev-server.mjs            -> http://127.0.0.1:8787/yield-online.html
// Other scripts import start() to get a server on a free port.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import { WebSocketServer } from 'ws';
import { createRooms } from '../lib/room-core.js';

const root = path.resolve(import.meta.dirname, '..');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.ttf': 'font/ttf', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json' };

export function start(port = 0, hostName = '127.0.0.1') {
  const rooms = createRooms();
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/api/room') { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); return res.end(JSON.stringify({ ok: true, region: 'local', ...rooms.info() })); }
    const f = path.join(root, p.replace(/^\/+/, '') || 'index.html');
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(f).pipe(res);
  });
  const wss = new WebSocketServer({ server, path: '/api/room', perMessageDeflate: false, maxPayload: 256 * 1024 });
  wss.on('connection', rooms.onConnection);
  return new Promise(r => server.listen(port, hostName, () => r({ server, port: server.address().port, url: `http://${hostName}:${server.address().port}/`, close: () => { for (const c of wss.clients) c.terminate(); server.close(); } })));
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const s = await start(+(process.env.PORT || 8787), process.env.HOST || '127.0.0.1');
  console.log('dev server', s.url + 'yield-online.html');
}
