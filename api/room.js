// wss://<site>/api/room?room=ABCD&role=host&key=...   (big screen)
// wss://<site>/api/room?room=ABCD                       (phones, admin page)
// A plain GET returns a small status JSON. The relay logic is in lib/room-core.js.
import http from 'node:http';
import { WebSocketServer } from 'ws';
import { createRooms } from '../lib/room-core.js';

const rooms = createRooms();
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify({ ok: true, region: process.env.VERCEL_REGION || 'local', ...rooms.info() }));
});
const wss = new WebSocketServer({ server, perMessageDeflate: false, maxPayload: 256 * 1024 });
wss.on('connection', rooms.onConnection);

export default server;
