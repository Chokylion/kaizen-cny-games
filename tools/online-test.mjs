// End-to-end test of the ONLINE territory game: 1 big-screen host + N phones in headless Edge.
// NET=peer (default, real PeerJS/WebRTC over the internet) or NET=bc (same-browser BroadcastChannel).
// BASE=https://xxx.vercel.app/ tests the deployed site instead of a local server.
// usage: node tools/online-test.mjs   -> shots/online_*.png + shots/online.json
import { spawn } from 'node:child_process';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
const root = path.resolve(import.meta.dirname, '..');
const NET = process.env.NET || 'peer', PHONES = +(process.env.PHONES || 4), PLAY_S = +(process.env.PLAY || 30);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let BASE = process.env.BASE, server;
if (!BASE) {
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.ttf': 'font/ttf', '.png': 'image/png' };
  server = http.createServer((req, res) => {
    const f = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html');
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  BASE = `http://127.0.0.1:${server.address().port}/`;
}
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const port = 9300 + Math.floor(Math.random() * 600), prof = fs.mkdtempSync(path.join(os.tmpdir(), 'edgeonline-'));
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, '--no-first-run',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', 'about:blank'], { stdio: 'ignore' });
let ver; for (let i = 0; i < 50 && !ver; i++) { try { ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch { await sleep(200); } }
const ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const pend = new Map(), errs = {};
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
  const k = m.sessionId; if (!k) return;
  if (m.method === 'Runtime.exceptionThrown') (errs[k] ||= []).push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') (errs[k] ||= []).push(m.params.args.map(a => a.value ?? a.description).join(' '));
};
const send = (method, params = {}, sessionId) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
async function open(url, w, h, mobile) {
  const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank', newWindow: true });
  const { result: { sessionId } } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Runtime.enable', {}, sessionId); await send('Page.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile }, sessionId);
  if (mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true }, sessionId);
  await send('Page.navigate', { url }, sessionId);
  return sessionId;
}
const ev = async (s, expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true }, s)).result?.result?.value;
const shot = async (s, name) => { const r = await send('Page.captureScreenshot', { format: 'png' }, s); fs.writeFileSync(path.join(root, 'shots', name), Buffer.from(r.result.data, 'base64')); return 'shots/' + name; };
const until = async (s, expr, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(s, expr)) return true; await sleep(300); } return false; };

const checks = [], shots = [], ok = (name, pass, info = '') => { checks.push({ name, pass: !!pass, info }); console.log(pass ? 'PASS' : 'FAIL', name, info); };
const q = (NET === 'bc' ? '&net=bc' : '') + (process.env.RELAY ? '&relay=1' : '');   // RELAY=1 forces every phone through TURN
const host = await open(`${BASE}yield-online.html?bots=12&dur=${PLAY_S + 60}${q}`, 1920, 1080, false);
ok('จอใหญ่เปิดห้องได้ (ต่อ server ฟรีของ PeerJS สำเร็จ)', await until(host, "window.__stat && __stat().includes('net=ready')", 60000), await ev(host, '__stat()'));
const code = await ev(host, "__stat().match(/room=(\\w+)/)[1]");
await sleep(600); shots.push(['จอใหญ่ · ห้องรอ มี QR + รหัสห้อง', await shot(host, 'online_host_lobby.png')]);

const names = ['ต้น', 'มายด์', 'บอส', 'ฝน', 'กอล์ฟ', 'แพร', 'เจ', 'นิว'];
const phones = [];
for (let i = 0; i < PHONES; i++) phones.push(await open(`${BASE}play.html?r=${code}&auto=1&name=${encodeURIComponent(names[i])}${q}`, 390, 844, true));
const joinedAll = await until(host, `__stat().includes('humans=${PHONES}')`, 40000);
ok(`มือถือ ${PHONES} เครื่องเข้าห้องได้`, joinedAll, await ev(host, '__stat()'));
ok('มือถือเห็นหน้า "เข้าห้องแล้ว" พร้อมสีทีม', await until(phones[0], "__stat().startsWith('s-lobby')", 10000), await ev(phones[0], '__stat()'));
const teams = []; for (const p of phones) teams.push(await ev(p, "+(__stat().match(/team=(\\d)/)||[0,-1])[1]"));
const counts = await ev(host, "JSON.stringify([0,1,2,3].map(k=>pl.filter(p=>!p.left&&p.team===k).length))");
ok('สุ่มทีมหาร 4 เท่าๆ กัน (คนจริง + บอท)', (() => { const c = JSON.parse(counts); return Math.max(...c) - Math.min(...c) <= 1; })(), `ทีมของมือถือ=${teams.join(',')} · จำนวนต่อทีม=${counts}`);
shots.push(['มือถือ · ห้องรอ', await shot(phones[0], 'online_phone_lobby.png')]);
await ev(host, "__act('shuffle')"); await sleep(800);
const counts2 = await ev(host, "JSON.stringify([0,1,2,3].map(k=>pl.filter(p=>!p.left&&p.team===k).length))");
ok('ปุ่มสุ่มทีมใหม่ยังหาร 4 เท่าๆ กัน', (() => { const c = JSON.parse(counts2); return Math.max(...c) - Math.min(...c) <= 1; })(), counts2);

await ev(host, "__act('start')");
ok('กดเริ่ม → มือถือเปลี่ยนเป็นจอเล่น', await until(phones[0], "__stat().startsWith('game')", 8000), await ev(phones[0], '__stat()'));
// steer: every phone draws loops (a slowly turning angle), different radius per phone
const t0 = Date.now(); let mid = false;
while (Date.now() - t0 < PLAY_S * 1000) {
  const s = (Date.now() - t0) / 1000;
  for (let i = 0; i < phones.length; i++) await ev(phones[i], `__steer(${(s * (0.9 + i * 0.25) + i * 1.7).toFixed(3)})`);
  if (!mid && s > PLAY_S * 0.6 && !(await ev(phones[0], "st && st.dead > 0"))) { mid = true; shots.push(['จอใหญ่ · กำลังเล่น (ชื่อคนจริงตัวใหญ่)', await shot(host, 'online_host_play.png')]); shots.push(['มือถือ · แผนที่รอบตัว + จอยลาก', await shot(phones[0], 'online_phone_play.png')]); }
  await sleep(150);
}
const vias = []; for (const p of phones) vias.push(await ev(p, "window.__via ? __via() : '-'"));
if (NET !== 'bc') ok(process.env.RELAY ? 'ทุกเครื่องต่อผ่าน TURN relay ได้ (บังคับ relay)' : 'ทางที่มือถือต่อ (direct / relay)', process.env.RELAY ? vias.every(v => v === 'relay') : vias.every(v => v !== '-'), vias.join(',') + ' · turn=' + await ev(host, 'Net.turn()'));
const rates = []; for (const p of phones) rates.push(await ev(p, "window.__net ? __net() : '-'"));
const avgs = rates.map(r => parseInt(r)).filter(n => n > 0);
ok('มือถือได้ข้อมูลจากจอใหญ่ถี่พอ (เฉลี่ย ≤ 150 ms ต่อครั้ง)', avgs.length === phones.length && Math.max(...avgs) <= 150, rates.join(' · '));
const caps =await ev(host, "JSON.stringify(pl.filter(p=>!p.bot).map(p=>[p.name,p.caps,p.cuts,p.team]))");
ok('คนจริงบังคับแล้วยึดพื้นที่ได้จริง (caps > 0)', JSON.parse(caps).some(r => r[1] > 0), caps);
await sleep(400); const pc = +(await ev(phones[0], '__stat()')).match(/caps=([0-9]+)/)[1], hc = JSON.parse(await ev(host, "JSON.stringify(pl.find(p=>p.name==='ต้น').caps)"));
ok('ตัวเลขบนมือถือตรงกับจอใหญ่', Math.abs(pc - hc) <= 20, 'มือถือ ' + pc + ' / จอใหญ่ ' + hc);
// reconnect: reload one phone, it must come back as the same player (same team, caps kept)
const before = JSON.parse(caps).find(r => r[0] === names[1]); const t1 = Date.now();
await send('Page.reload', {}, phones[1]);
const tReload = ((Date.now() - t1) / 1000).toFixed(1);
const back = await until(phones[1], "window.__stat && __stat().startsWith('game')", 30000);
console.log('  reload call took', tReload, 's · phone:', await ev(phones[1], "(window.__stat?__stat():'-')+' | '+document.getElementById('jmsg')?.textContent+' | '+document.getElementById('net')?.textContent"));
const after = JSON.parse(await ev(host, "JSON.stringify(pl.filter(p=>!p.bot).map(p=>[p.name,p.caps,p.cuts,p.team]))"));
ok('มือถือรีเฟรช/หลุด → ต่อกลับเป็นคนเดิม ไม่ซ้ำ', back && after.length === PHONES && after.some(r => r[0] === before[0] && r[3] === before[3]), "ต่อกลับใน " + ((Date.now() - t1) / 1000).toFixed(1) + " วิ · back=" + back + " · " + JSON.stringify(after));
await ev(host, "__act('stop')");
ok('จบรอบ → มือถือขึ้นสรุปผล', await until(phones[0], "__stat().startsWith('s-end')", 8000), await ev(phones[0], '__stat()'));
await sleep(1200);
shots.push(['จอใหญ่ · จบรอบ', await shot(host, 'online_host_end.png')]); shots.push(['มือถือ · สรุปผล', await shot(phones[0], 'online_phone_end.png')]);
await ev(host, "__act('lobby')");
ok('กลับห้องรอ → มือถือกลับหน้ารอ ไม่ต้องสแกนใหม่', await until(phones[0], "__stat().startsWith('s-lobby')", 8000));
const allErr = Object.values(errs).flat().filter(e => !/favicon/.test(e));
ok('ไม่มี error ใน console (จอใหญ่ + มือถือ)', !allErr.length, allErr.slice(0, 5).join(' | '));
fs.writeFileSync(path.join(root, 'shots', 'online.json'), JSON.stringify({ base: BASE, net: NET, phones: PHONES, checks, shots, when: new Date().toISOString() }, null, 1));
console.log(checks.filter(c => c.pass).length + '/' + checks.length, 'passed');
ws.close(); edge.kill(); server && server.close();
setTimeout(() => process.exit(0), 300);
