// Relay check with plain Node sockets (no browser): 1 host + N peers in one room.
// Measures: how many instances the sockets land on, broadcast delivery (rate, worst gap), round-trip time,
// and (HOLD=330) when the platform cuts a connection.
//   node tools/spike.mjs                       -> local dev server (ws://127.0.0.1:8787)
//   BASE=wss://kaizen-cny-games.vercel.app N=100 node tools/spike.mjs
const BASE = process.env.BASE || 'ws://127.0.0.1:8787', N = +(process.env.N || 60), SECS = +(process.env.SECS || 20), HZ = +(process.env.HZ || 12), SIZE = +(process.env.SIZE || 900), HOLD = +(process.env.HOLD || 0);
const code = 'S' + Math.random().toString(36).slice(2, 5).toUpperCase().padEnd(3, 'X').replace(/[^A-Z0-9]/g, 'Q');
const key = 'spike-' + Math.random().toString(36).slice(2);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const open = url => new Promise((res, rej) => { const w = new WebSocket(url); w.binaryType = 'arraybuffer'; const t0 = Date.now(); w.onopen = () => { w.openMs = Date.now() - t0; res(w); }; w.onerror = e => rej(new Error('connect failed ' + (e.message || ''))); });

const host = await open(`${BASE}/api/room?room=${code}&role=host&key=${key}`);
let hostIid = null; const hostT0 = Date.now(); let joined = 0;
host.onmessage = e => {
  if (typeof e.data !== 'string') return;
  if (e.data[0] === 'H') hostIid = JSON.parse(e.data.slice(1)).iid;
  else if (e.data[0] === '+') joined++;
  else { const i = e.data.indexOf('|'); if (i > 0 && e.data[i + 1] === 'p') host.send('@' + e.data.slice(0, i) + '|{"p":' + e.data.slice(i + 2) + '}'); } // echo pings
};
host.onclose = e => console.log(`HOST CLOSED after ${((Date.now() - hostT0) / 1000).toFixed(1)} s, code ${e.code} ${e.reason}`);
await sleep(500);
console.log('room', code, 'host instance', hostIid, 'host connect', host.openMs + 'ms');

const peers = [], iids = {}, tries = [];
async function peer(i) {
  for (let attempt = 1; attempt <= 12; attempt++) {
    let w; try { w = await open(`${BASE}/api/room?room=${code}`); } catch (e) { await sleep(300); continue; }
    const hello = await new Promise(r => { w.onmessage = e => { if (typeof e.data === 'string' && e.data[0] === 'H') r(JSON.parse(e.data.slice(1))); }; w.onclose = () => r(null); setTimeout(() => r(null), 5000); });
    if (hello) iids[hello.iid] = (iids[hello.iid] || 0) + 1;
    if (hello && hello.room) { tries[i] = attempt; const p = { w, frames: 0, bytes: 0, last: 0, gap: 0, rtts: [], t0: Date.now(), closed: null }; peers[i] = p;
      w.onmessage = e => {
        if (typeof e.data === 'string') { if (e.data[0] === '{') { const m = JSON.parse(e.data); if (m.p) p.rtts.push(Date.now() - m.p); } return; }
        const now = Date.now(); if (p.last) p.gap = Math.max(p.gap, now - p.last); p.last = now; p.frames++; p.bytes += e.data.byteLength;
      };
      w.onclose = e => { p.closed = { after: (Date.now() - p.t0) / 1000, code: e.code }; };
      return; }
    try { w.close(); } catch { }
    await sleep(150 + Math.random() * 300);
  }
  tries[i] = -1;
}
const tJoin = Date.now();
await Promise.all(Array.from({ length: N }, (_, i) => sleep(i * 15).then(() => peer(i))));
const ok = peers.filter(Boolean);
console.log(`peers in room: ${ok.length}/${N} in ${((Date.now() - tJoin) / 1000).toFixed(1)} s · host saw +${joined} · instances seen:`, iids, '· needed retries:', tries.filter(t => t > 1).length, '· failed:', tries.filter(t => t === -1).length);

// broadcast like the game: HZ frames a second, SIZE bytes each; every peer also sends 4 small inputs a second + a ping each second
const buf = new Uint8Array(SIZE); let sent = 0;
const tick = setInterval(() => { buf[0] = sent & 255; host.send(buf); sent++; }, 1000 / HZ);
const inputs = setInterval(() => { for (const p of ok) if (p.w.readyState === 1) p.w.send('i' + ((Math.random() * 256) | 0)); }, 250);
const pings = setInterval(() => { for (const p of ok) if (p.w.readyState === 1) p.w.send('p' + Date.now()); }, 1000);
await sleep(SECS * 1000);
clearInterval(tick); clearInterval(inputs); clearInterval(pings); await sleep(600);
const fr = ok.map(p => p.frames), gaps = ok.map(p => p.gap), rt = ok.flatMap(p => p.rtts).sort((a, b) => a - b);
const pct = (a, q) => a.length ? a[Math.min(a.length - 1, Math.floor(a.length * q))] : -1;
console.log(`broadcast: sent ${sent} frames (${HZ}/s × ${SIZE} B) · received per peer min ${Math.min(...fr)} / max ${Math.max(...fr)} · worst gap ${Math.max(...gaps)} ms (median peer ${pct([...gaps].sort((a, b) => a - b), 0.5)} ms)`);
console.log(`round trip phone→host→phone: median ${pct(rt, 0.5)} ms · p95 ${pct(rt, 0.95)} ms · max ${rt[rt.length - 1]} ms (${rt.length} samples)`);
try { const info = await (await fetch(BASE.replace(/^ws/, 'http') + '/api/room')).json(); console.log('relay status:', JSON.stringify(info)); } catch (e) { console.log('status fetch failed', e.message); }

if (HOLD) {
  console.log(`holding ${HOLD} s to see when connections are cut (host keeps sending 2 frames/s)…`);
  const slow = setInterval(() => { if (host.readyState === 1) host.send(buf); }, 500);
  await sleep(HOLD * 1000); clearInterval(slow);
  const cl = ok.filter(p => p.closed).map(p => p.closed);
  console.log(`peers cut: ${cl.length}/${ok.length}`, cl.length ? `first after ${Math.min(...cl.map(c => c.after)).toFixed(1)} s, last after ${Math.max(...cl.map(c => c.after)).toFixed(1)} s, codes ${[...new Set(cl.map(c => c.code))]}` : '');
}
for (const p of ok) try { p.w.close(); } catch { }
try { host.close(); } catch { }
setTimeout(() => process.exit(0), 500);
