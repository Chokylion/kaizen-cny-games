// Where do LATE connections land? Host connects first (instance A, plus KEEP peers to keep it busy); then every STEP seconds
// we open PROBES short-lived connections and print which instance each one reached.  A = the host's instance.
//   BASE=wss://kaizen-cny-games.vercel.app node tools/spike-late.mjs
const BASE = process.env.BASE || 'ws://127.0.0.1:8787', STEP = +(process.env.STEP || 20), TOTAL = +(process.env.TOTAL || 280), PROBES = +(process.env.PROBES || 10), KEEP = +(process.env.KEEP || 5);
const code = 'L' + Math.random().toString(36).slice(2, 5).toUpperCase().replace(/[^A-Z0-9]/g, 'Q').padEnd(3, 'X'), key = 'k' + Math.random().toString(36).slice(2);
const sleep = ms => new Promise(r => setTimeout(r, ms)), T0 = Date.now(), at = () => Math.round((Date.now() - T0) / 1000) + 's';
const hello = (url, keep) => new Promise(res => {
  const w = new WebSocket(url); let done = false;
  w.onmessage = e => { if (!done && typeof e.data === 'string' && e.data[0] === 'H') { done = true; const h = JSON.parse(e.data.slice(1)); if (!keep) try { w.close(); } catch { } res({ h, w }); } };
  w.onclose = () => { if (!done) { done = true; res({ h: null, w }); } }; w.onerror = () => { };
  setTimeout(() => { if (!done) { done = true; try { w.close(); } catch { } res({ h: null, w }); } }, 6000);
});
const names = new Map(); const nm = iid => { if (!iid) return '?'; if (!names.has(iid)) names.set(iid, String.fromCharCode(65 + names.size)); return names.get(iid); };
const host = await hello(`${BASE}/api/room?room=${code}&role=host&key=${key}`, true);
nm(host.h.iid); console.log('room', code, 'host instance A =', host.h.iid);
host.w.onclose = () => console.log(at(), 'HOST CLOSED');
const beat = setInterval(() => { if (host.w.readyState === 1) host.w.send(new Uint8Array(300)); }, 100);
let kept = 0; for (let i = 0; i < 60 && kept < KEEP; i++) { const p = await hello(`${BASE}/api/room?room=${code}`, true); if (p.h && p.h.room) kept++; else try { p.w.close(); } catch { } }
console.log(at(), 'kept peers on A:', kept);
for (let t = STEP; t <= TOTAL; t += STEP) {
  await sleep(Math.max(0, T0 + t * 1000 - Date.now()));
  const seq = []; for (let i = 0; i < PROBES; i++) { const p = await hello(`${BASE}/api/room?room=${code}`, false); seq.push(nm(p.h && p.h.iid) + (p.h && p.h.room ? '' : '·')); await sleep(120); }
  console.log(at().padStart(5), seq.join(' '), '  (letter = instance, · = no room there)');
}
clearInterval(beat); try { host.w.close(); } catch { }
console.log('instances seen:', [...names].map(([i, n]) => n + '=' + i).join(' '));
setTimeout(() => process.exit(0), 300);
