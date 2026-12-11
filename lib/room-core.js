// Room relay: the big-screen tab (host) runs the game; this only passes messages between it and the phones.
// It keeps no game state, so losing an instance costs nothing: everyone reconnects and the host re-sends.
//
//   host  -> relay : binary frame            = broadcast to every peer in the room
//                    "*text"                 = broadcast text
//                    "@n|text"               = text to peer n only
//                    "!n"                    = remove peer n
//                    "^"                     = this connection now receives the peers' messages (used when swapping)
//   peer  -> relay : short text              = forwarded to the host as "n|text"
//   relay -> host  : "H{json}" hello, "+n" peer joined, "-n" peer left, "n|text" peer message
//   relay -> peer  : "H{json}" hello, "h1"/"h0" host arrived / left, then whatever the host sends
//
// One instance = one copy of this module, and a new connection can land on any instance. The big screen therefore keeps
// one connection on every instance it can reach; a peer that lands where the big screen is not yet present is told
// "no room here" (close 4404) and simply connects again.
import { randomBytes } from 'node:crypto';

export function createRooms(opts = {}) {
  const IID = randomBytes(3).toString('hex');
  const BOOT = Date.now();
  const MAX_PEERS = opts.maxPeers || 400;
  const rooms = new Map(); // code -> { key, hosts:Set, primary, peers:Map<n,ws>, nextN, hostSeen }
  const stat = { conns: 0, live: 0, in: 0, out: 0, dropped: 0 };

  const send = (ws, data, binary = false) => {
    if (ws.readyState !== 1) return;
    // a phone on a bad network: skip frames instead of queueing megabytes (it resyncs on the next keyframe)
    if (ws.bufferedAmount > 512 * 1024) { stat.dropped++; return; }
    ws.send(data, { binary }); stat.out++;
  };

  function onConnection(ws, req) {
    let q;
    try { q = new URL(req.url, 'http://x').searchParams; } catch { ws.close(4400, 'bad url'); return; }
    const code = String(q.get('room') || '').toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(code)) { ws.close(4400, 'bad room'); return; }
    stat.conns++; stat.live++;
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('error', () => { });
    ws.on('close', () => { stat.live--; });
    if (q.get('role') === 'host') hostConn(ws, code, String(q.get('key') || '').slice(0, 64));
    else peerConn(ws, code);
  }

  function hostConn(ws, code, key) {
    const now = Date.now();
    let room = rooms.get(code);
    if (room && room.key !== key) {
      // somebody else's room: refuse while it is alive, take it over once it has been dead for 30 s
      if (room.hosts.size > 0 || now - room.hostSeen < 30000) { ws.send('E{"e":"room-in-use"}'); ws.close(4409, 'room in use'); return; }
      for (const p of room.peers.values()) p.close(4404, 'room replaced');
      room = null;
    }
    if (!room) { room = { key, hosts: new Set(), primary: null, peers: new Map(), nextN: 1, hostSeen: now }; rooms.set(code, room); }
    const had = room.hosts.size > 0;                 // a second connection from the same big screen (it is swapping to a fresh one)
    room.hosts.add(ws); if (!room.primary) room.primary = ws; room.hostSeen = now;   // a later connection takes over only when it says so ("^")
    ws.send('H' + JSON.stringify({ iid: IID, role: 'host', peers: [...room.peers.keys()] }));
    if (!had) for (const p of room.peers.values()) send(p, 'h1');
    ws.on('message', (data, isBinary) => {
      stat.in++; room.hostSeen = Date.now();
      if (isBinary) { for (const p of room.peers.values()) send(p, data, true); return; }
      const s = data.toString(), c = s[0];
      if (c === '*') { const m = s.slice(1); for (const p of room.peers.values()) send(p, m); }
      else if (c === '@') { const i = s.indexOf('|'), p = room.peers.get(+s.slice(1, i)); if (p) send(p, s.slice(i + 1)); }
      else if (c === '!') { const p = room.peers.get(+s.slice(1)); if (p) p.close(4403, 'removed'); }
      else if (c === '^') room.primary = ws;                        // phone messages now come to this connection
      else if (c === '?') ws.send('S' + JSON.stringify(info(room)));
    });
    ws.on('close', () => {
      room.hosts.delete(ws); room.hostSeen = Date.now();
      if (room.primary === ws) {
        room.primary = [...room.hosts].pop() || null;
        if (!room.primary) for (const p of room.peers.values()) send(p, 'h0');
      }
      // nobody left (for example a connection that only probed this instance): forget the room straight away
      if (!room.hosts.size && !room.peers.size && rooms.get(code) === room) rooms.delete(code);
    });
  }

  function peerConn(ws, code) {
    const room = rooms.get(code);
    if (!room) { ws.send('H' + JSON.stringify({ iid: IID, room: false })); ws.close(4404, 'no room here'); return; }
    if (room.peers.size >= MAX_PEERS) { ws.close(4429, 'room full'); return; }
    const n = room.nextN++;
    room.peers.set(n, ws);
    ws.send('H' + JSON.stringify({ iid: IID, room: true, n, host: !!room.primary }));
    if (room.primary) send(room.primary, '+' + n);
    let budget = 40, last = Date.now();
    ws.on('message', (data, isBinary) => {
      stat.in++;
      if (isBinary || data.length > 400) return;
      const now = Date.now(); budget = Math.min(40, budget + (now - last) * 0.03); last = now; // 30 messages a second
      if (budget < 1) return; budget--;
      if (room.primary) send(room.primary, n + '|' + data.toString());
    });
    ws.on('close', () => {
      if (room.peers.get(n) === ws) { room.peers.delete(n); if (room.primary) send(room.primary, '-' + n); }
    });
  }

  const info = room => ({ iid: IID, up: Math.round((Date.now() - BOOT) / 1000), rooms: rooms.size, peers: room ? room.peers.size : undefined, ...stat });

  // liveness + housekeeping
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms) {
      for (const ws of [...room.hosts, ...room.peers.values()]) {
        if (!ws.isAlive) { ws.terminate(); continue; }
        ws.isAlive = false; try { ws.ping(); } catch { }
      }
      if (!room.hosts.size && !room.peers.size && now - room.hostSeen > 120000) rooms.delete(code);
    }
  }, 20000);
  if (timer.unref) timer.unref();

  return { onConnection, info: () => info(null), iid: IID };
}
