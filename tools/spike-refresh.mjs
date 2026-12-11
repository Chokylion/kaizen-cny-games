// Does a fresh connection on the same instance outlive the old ones? (The lobby "swap to a new connection" trick depends on it.)
// Host + N peers connect; after SWAP seconds each opens a second connection on the same instance; we log when every socket dies.
//   BASE=wss://kaizen-cny-games.vercel.app node tools/spike-refresh.mjs
const BASE = process.env.BASE || 'ws://127.0.0.1:8787', N = +(process.env.N || 8), SWAP = +(process.env.SWAP || 150), TOTAL = +(process.env.TOTAL || 480);
const code = 'R' + Math.random().toString(36).slice(2, 5).toUpperCase().replace(/[^A-Z0-9]/g, 'Q').padEnd(3, 'X'), key = 'k' + Math.random().toString(36).slice(2);
const sleep = ms => new Promise(r => setTimeout(r, ms)), T0 = Date.now(), at = () => ((Date.now() - T0) / 1000).toFixed(1);
const log = [];
function sock(url, label) {
  return new Promise(res => {
    const w = new WebSocket(url), born = Date.now(); let hello = null, settled = false;
    w.onmessage = e => { if (typeof e.data === 'string' && e.data[0] === 'H' && !settled) { hello = JSON.parse(e.data.slice(1)); settled = true; res({ w, hello, born, label }); } w.got = (w.got || 0) + 1; };
    w.onclose = e => { log.push(`${at()}s  ${label} closed, lived ${((Date.now() - born) / 1000).toFixed(1)} s, code ${e.code}`); if (!settled) { settled = true; res({ w, hello: null, born, label }); } };
    w.onerror = () => { };
  });
}
const host = await sock(`${BASE}/api/room?room=${code}&role=host&key=${key}`, 'host#1');
const iid = host.hello.iid; console.log('room', code, 'instance', iid);
async function peerOn(label) { for (let i = 0; i < 40; i++) { const s = await sock(`${BASE}/api/room?room=${code}`, label); if (s.hello && s.hello.room) return s; await sleep(200); } return null; }
const peers = []; for (let i = 0; i < N; i++) peers.push(await peerOn(`peer${i}#1`));
console.log(at() + 's', 'peers joined:', peers.filter(Boolean).length);
const beat = setInterval(() => { for (const h of [host, host2].filter(Boolean)) if (h.w.readyState === 1) h.w.send(new Uint8Array(200)); }, 500);
let host2 = null; const peers2 = [];
await sleep(SWAP * 1000);
for (let i = 0; i < 40 && !host2; i++) { const s = await sock(`${BASE}/api/room?room=${code}&role=host&key=${key}`, 'host#2'); if (s.hello && s.hello.iid === iid) host2 = s; else { try { s.w.close(); } catch { } await sleep(250); } }
console.log(at() + 's', 'host second connection on same instance:', !!host2);
for (let i = 0; i < N; i++) peers2.push(await peerOn(`peer${i}#2`));
console.log(at() + 's', 'peer second connections:', peers2.filter(Boolean).length);
await sleep((TOTAL - SWAP) * 1000 - (Date.now() - T0 - SWAP * 1000));
clearInterval(beat);
console.log(log.join('\n'));
const alive = [host, host2, ...peers, ...peers2].filter(s => s && s.w.readyState === 1).map(s => s.label);
console.log(at() + 's still open:', alive.join(' ') || 'none');
for (const s of [host, host2, ...peers, ...peers2]) try { s && s.w.close(); } catch { }
setTimeout(() => process.exit(0), 400);
