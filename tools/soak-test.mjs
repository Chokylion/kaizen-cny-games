// Soak test: the platform cuts every connection about 5 minutes after it opens. Leave a room open in the lobby for longer
// than that with real pages (big screen + 3 phones), then play a full round, and check nobody ever lost the room.
//   BASE=https://kaizen-cny-games.vercel.app node tools/soak-test.mjs        (about 8 minutes)
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
const root = path.resolve(import.meta.dirname, '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let BASE = process.env.BASE, dev = null;
if (!BASE) { dev = await (await import('./dev-server.mjs')).start(0); BASE = dev.url; }
if (!BASE.endsWith('/')) BASE += '/';
const WAIT = +(process.env.WAIT || 380), ROUND = +(process.env.ROUND || 60);
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const port = 9300 + Math.floor(Math.random() * 600), prof = fs.mkdtempSync(path.join(os.tmpdir(), 'edgesoak-'));
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, '--no-first-run', '--mute-audio',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', 'about:blank'], { stdio: 'ignore' });
let ver; for (let i = 0; i < 60 && !ver; i++) { try { ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch { await sleep(200); } }
const ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const pend = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
const send = (method, params = {}, sessionId) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
async function open(url, w, h, mobile) {
  const { result: { browserContextId } } = await send('Target.createBrowserContext', { disposeOnDetach: true });
  const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank', browserContextId, newWindow: true });
  const { result: { sessionId } } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Runtime.enable', {}, sessionId); await send('Page.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile }, sessionId);
  await send('Page.navigate', { url }, sessionId);
  return sessionId;
}
const ev = async (s, expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true }, s)).result?.result?.value;
const until = async (s, expr, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await ev(s, expr)) return true; } catch { } await sleep(300); } return false; };
const checks = [], ok = (name, pass, info = '') => { checks.push({ name, pass: !!pass, info: String(info) }); console.log(pass ? 'PASS' : 'FAIL', name, info ? '· ' + info : ''); };

const host = await open(`${BASE}yield-online.html?fresh=1&dur=${ROUND}&bots=8`, 1280, 720, false);
await until(host, "window.__stat && __stat().includes('net=ready')", 40000);
const code = await ev(host, "__stat().split('room=')[1].split(' ')[0]");
const phones = []; for (let i = 0; i < 3; i++) phones.push(await open(`${BASE}play.html?r=${code}&auto=1&name=S${i + 1}&dept=IE`, 390, 760, true));
ok('3 เครื่องเข้าห้อง', await until(host, "__stat().includes('online=3')", 30000), await ev(host, '__stat()'));
for (const p of phones) await ev(p, '__gap()');
console.log(`waiting ${WAIT} s in the lobby (connections are cut at about 308 s)…`);
const t0 = Date.now(); let minOnline = 3; const gapLobby = [0, 0, 0];
// this script's own stalls (a busy test machine) would look like network gaps: watch its event loop too
let stall = 0, beat = Date.now(); setInterval(() => { const n = Date.now(); stall = Math.max(stall, n - beat - 50); beat = n; }, 50);
while (Date.now() - t0 < WAIT * 1000) {
  await sleep(5000);
  const on = +(await ev(host, "+__stat().split('online=')[1].split(' ')[0]")); minOnline = Math.min(minOnline, on);
  for (let i = 0; i < 3; i++) { const g = await ev(phones[i], '__gap()'); gapLobby[i] = Math.max(gapLobby[i], g); if (g > 800) console.log(`  gap ${g} ms on phone${i} at ${Math.round((Date.now() - t0) / 1000)} s · tester stall ${stall} ms ·`, JSON.stringify(await ev(phones[i], '__link()')), await ev(host, '__stat()')); }
  stall = 0;
  if (Math.round((Date.now() - t0) / 1000) % 60 < 5) console.log(' ', Math.round((Date.now() - t0) / 1000) + 's', await ev(host, '__stat()'), '| phone0', JSON.stringify(await ev(phones[0], '__link()')));
}
const links = []; for (const p of phones) links.push(await ev(p, '__link()'));
const gaps = gapLobby;
const hs = await ev(host, '__stat()');
ok(`อยู่ใน Lobby ${WAIT} วิ (เกินเวลาที่ระบบตัดการเชื่อมต่อ) ทุกเครื่องยังอยู่ครบตลอด`, minOnline === 3, 'ออนไลน์ต่ำสุด ' + minOnline + '/3');
ok('มือถือสลับการเชื่อมต่อใหม่เองก่อนโดนตัด (ไม่มีหลุด)', links.every(l => l && l.swaps >= 2 && l.drops === 0), links.map(l => `สลับ ${l.swaps} หลุด ${l.drops} อายุ ${l.age}วิ`).join(' · '));
ok('จอใหญ่สลับการเชื่อมต่อใหม่เอง (ไม่มีหลุด)', /swaps=([2-9]|\d\d)/.test(hs) && hs.includes('drops=0'), hs);
ok('ระหว่างรอ ข้อมูลไม่ขาดช่วงนานเกิน 1.5 วิ', Math.max(...gaps) < 1500, 'ช่วงขาดนานสุดของแต่ละเครื่อง ' + gaps.join(', ') + ' ms');
await ev(host, "__act('start')");
ok('เริ่มรอบหลังรอนาน', await until(host, "__stat().startsWith('play')", 20000), await ev(host, '__stat()'));
for (const p of phones) await ev(p, '__gap()');
let k = 0; const gapPlay = [0, 0, 0]; stall = 0;
while (!(await ev(host, "__stat().startsWith('end')")) && k++ < ROUND + 30) {
  for (let i = 0; i < 3; i++) { await ev(phones[i], `__steer(${(k * 0.35 + i * 2).toFixed(2)})`); const g = await ev(phones[i], '__gap()'); gapPlay[i] = Math.max(gapPlay[i], g); if (g > 800) console.log(`  gap ${g} ms on phone${i} in play second ${k} · tester stall ${stall} ms ·`, JSON.stringify(await ev(phones[i], '__link()')), await ev(host, '__stat()')); }
  stall = 0; await sleep(1000);
}
const links2 = []; for (const p of phones) links2.push(await ev(p, '__link()'));
const gaps2 = gapPlay;
ok(`เล่นจบรอบ ${ROUND} วิ โดยไม่มีเครื่องไหนหลุดกลางรอบ`, (await ev(host, '__stat()')).startsWith('end') && links2.every((l, i) => l.drops === links[i].drops), links2.map(l => `หลุด ${l.drops} อายุ ${l.age}วิ`).join(' · '));
ok('ระหว่างเล่น ข้อมูลไม่ขาดช่วงนานเกิน 1 วิ', Math.max(...gaps2) < 1000, 'ช่วงขาดนานสุด ' + gaps2.join(', ') + ' ms');
fs.writeFileSync(path.join(root, 'shots', 'soak.json'), JSON.stringify({ base: BASE, wait: WAIT, round: ROUND, checks, when: new Date().toISOString() }, null, 1));
console.log(checks.filter(c => c.pass).length + '/' + checks.length, 'passed');
ws.close(); edge.kill(); dev && dev.close();
setTimeout(() => process.exit(0), 400);
