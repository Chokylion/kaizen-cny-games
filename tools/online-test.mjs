// End-to-end test of the online game in headless Edge: 1 big screen + 6 phones (each in its own browser profile,
// like 6 real phones) + the admin page. Local by default (its own server); BASE=https://… tests the live site.
//   node tools/online-test.mjs      -> shots/online_*.png, shots/online.json, report-online.html
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
const root = path.resolve(import.meta.dirname, '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let BASE = process.env.BASE, dev = null;
if (!BASE) { dev = await (await import('./dev-server.mjs')).start(0); BASE = dev.url; }
if (!BASE.endsWith('/')) BASE += '/';
const PLAY_S = +(process.env.PLAY || 18);
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const port = 9300 + Math.floor(Math.random() * 600), prof = fs.mkdtempSync(path.join(os.tmpdir(), 'edgeonline-'));
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, '--no-first-run', '--mute-audio',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', 'about:blank'], { stdio: 'ignore' });
let ver; for (let i = 0; i < 60 && !ver; i++) { try { ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch { await sleep(200); } }
const ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const pend = new Map(), errs = {}, label = {}, targets = {};
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
  const k = m.sessionId; if (!k) return;
  if (m.method === 'Runtime.exceptionThrown') (errs[k] ||= []).push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') (errs[k] ||= []).push(m.params.args.map(a => a.value ?? a.description).join(' '));
};
const send = (method, params = {}, sessionId) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
async function open(url, w, h, mobile, name, dpr) {
  const { result: { browserContextId } } = await send('Target.createBrowserContext', { disposeOnDetach: true });
  const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank', browserContextId, newWindow: true });
  const { result: { sessionId } } = await send('Target.attachToTarget', { targetId, flatten: true });
  label[sessionId] = name;
  await send('Runtime.enable', {}, sessionId); await send('Page.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr || (mobile ? 2 : 1), mobile }, sessionId);
  targets[sessionId] = targetId;
  if (mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true }, sessionId);
  await send('Page.navigate', { url }, sessionId);
  return sessionId;
}
const ev = async (s, expr) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, s); return r.result?.result?.value; };
const shot = async (s, name) => { const r = await send('Page.captureScreenshot', { format: 'png' }, s); fs.writeFileSync(path.join(root, 'shots', name), Buffer.from(r.result.data, 'base64')); return 'shots/' + name; };
const until = async (s, expr, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await ev(s, expr)) return true; } catch { } await sleep(250); } return false; };
const checks = [], shots = [];
const ok = (name, pass, info = '') => { checks.push({ name, pass: !!pass, info: String(info) }); console.log(pass ? 'PASS' : 'FAIL', name, info ? '· ' + info : ''); };
const pic = async (s, file, cap) => shots.push([cap, await shot(s, file)]);
const STAT = "(window.__stat ? __stat() : '')";
const fill = (name, dept) => `document.getElementById('name').value=${JSON.stringify(name)};document.getElementById('dept').value=${JSON.stringify(dept)};document.getElementById('go').click()`;

// ---------------------------------------------------------------- big screen
const host = await open(`${BASE}yield-online.html?fresh=1&dur=${PLAY_S + 40}`, 1920, 1080, false, 'host');
ok('จอใหญ่เปิดห้องได้ผ่านเซิร์ฟเวอร์ห้อง (WebSocket)', await until(host, `${STAT}.includes('net=ready')`, 30000), await ev(host, STAT));
const code = await ev(host, "__stat().match(/room=(\\w+)/)[1]"), pin = await ev(host, '__pin()');
ok('หน้า Lobby ขึ้น QR + รหัสห้อง', await ev(host, "!document.getElementById('lobby').classList.contains('off') && document.getElementById('lbCode').textContent.length===4"), 'ห้อง ' + code);

// ---------------------------------------------------------------- phones join with name + department
const people = [['ต้น', 'IE'], ['มายด์', 'QA'], ['บอส', 'PCB'], ['ฝน', 'IT'], ['กอล์ฟ', 'HR'], ['แพร', 'TPE']];
const phones = [];
for (let i = 0; i < people.length; i++) phones.push(await open(`${BASE}play.html?r=${code}`, 390, 844, true, 'phone' + i, i === 0 ? 2 : 1));   // this machine is short on memory: only the phone we photograph is high-density
for (const p of phones) await until(p, "!!window.__stat && !!document.getElementById('go')", 15000);
await sleep(400);
await pic(phones[0], 'online_phone_join.png', 'มือถือ · ฟอร์มชื่อ + แผนก');
await ev(phones[0], "document.getElementById('go').click()");
ok('ไม่ใส่ชื่อ/แผนก เข้าไม่ได้', (await ev(phones[0], "document.getElementById('jmsg').textContent")).includes('ชื่อ'), await ev(phones[0], "document.getElementById('jmsg').textContent"));
for (let i = 0; i < 5; i++) await ev(phones[i], fill(...people[i]));
ok('มือถือ 5 เครื่องเข้าห้องด้วยชื่อ + แผนก', await until(host, `${STAT}.includes('online=5')`, 30000), await ev(host, STAT));
// duplicate name while its owner is online
await ev(phones[5], fill('ต้น', 'TPE'));
ok('ชื่อซ้ำกับคนที่ออนไลน์อยู่ → เข้าไม่ได้', await until(phones[5], "document.getElementById('jmsg').textContent.includes('มีคนใช้')", 10000), await ev(phones[5], "document.getElementById('jmsg').textContent"));
ok('…และไม่มีผู้เล่นซ้ำบนจอใหญ่', (await ev(host, STAT)).includes('humans=5'));
await ev(phones[5], fill(...people[5]));
ok('เปลี่ยนชื่อแล้วเข้าได้ (6 คน)', await until(host, `${STAT}.includes('online=6')`, 15000), await ev(host, STAT));
const ids0 = JSON.parse(await ev(host, 'JSON.stringify(__pl().map(p=>[p.name,p.id,p.team]))'));

// refresh: comes straight back, no retyping
await send('Page.reload', {}, phones[1]);
const back1 = await until(phones[1], `${STAT}.startsWith('s-lobby')`, 15000); await sleep(600);
const ids1 = JSON.parse(await ev(host, 'JSON.stringify(__pl().map(p=>[p.name,p.id,p.team]))'));
ok('รีเฟรชมือถือ → กลับเข้าห้องเอง ไม่ต้องพิมพ์ใหม่ เป็นคนเดิม', back1 && ids1.length === 6 && JSON.stringify(ids1.find(r => r[0] === 'มายด์')) === JSON.stringify(ids0.find(r => r[0] === 'มายด์')), JSON.stringify(ids1.find(r => r[0] === 'มายด์')));
// lost cookie/storage: type the same name + department again -> same seat
await ev(phones[2], "localStorage.clear();document.cookie='kz27me=;max-age=0;path=/';location.reload()");
const form2 = await until(phones[2], `${STAT}.startsWith('s-join') && !!document.getElementById('go')`, 10000);
await until(host, `${STAT}.includes('online=5')`, 8000);
await ev(phones[2], fill('บอส', 'PCB'));
const back2 = await until(phones[2], `${STAT}.startsWith('s-lobby')`, 15000); await sleep(600);
const ids2 = JSON.parse(await ev(host, 'JSON.stringify(__pl().map(p=>[p.name,p.id,p.team]))'));
ok('ข้อมูลในเครื่องหาย → พิมพ์ชื่อ+แผนกเดิม ได้ตัวเดิมคืน ไม่ซ้ำ', form2 && back2 && ids2.length === 6 && JSON.stringify(ids2.find(r => r[0] === 'บอส')) === JSON.stringify(ids0.find(r => r[0] === 'บอส')), `ฟอร์มขึ้น=${form2} · ${JSON.stringify(ids2.find(r => r[0] === 'บอส'))}`);

// lobby: walk your bubble from the phone
const lx0 = await ev(host, "__pl().find(p=>p.name==='ต้น').lx");
await ev(phones[0], "__steer(0)"); await sleep(1500); await ev(phones[0], '__stop()');
const lx1 = await ev(host, "__pl().find(p=>p.name==='ต้น').lx");
ok('ลากนิ้วบนมือถือ → ตัวเองเดินบนจอ Lobby', Math.abs(lx1 - lx0) > 60 || lx1 > 1300, `x ${lx0} → ${lx1}`);
ok('มือถือเห็นคนอื่นใน Lobby (ได้ข้อมูลสด)', +(await ev(phones[0], "+__stat().match(/frames=(\\d+)/)[1]")) > 20, await ev(phones[0], STAT));

// ---------------------------------------------------------------- admin page
const badAdmin = await open(`${BASE}yield-admin.html?r=${code}&k=000000`, 900, 1100, false, 'admin-bad');
ok('หน้า Admin: PIN ผิดเข้าไม่ได้', await until(badAdmin, "document.getElementById('lmsg').textContent.includes('PIN ไม่ถูก')", 12000), await ev(badAdmin, "document.getElementById('lmsg').textContent"));
await send('Target.closeTarget', { targetId: targets[badAdmin] });
const admin = await open(`${BASE}yield-admin.html?r=${code}&k=${pin}`, 900, 1300, false, 'admin');
ok('หน้า Admin: PIN ถูกเข้าได้ เห็นรายชื่อผู้เล่น', await until(admin, "__stat().includes('authed=true') && __stat().includes('players=6')", 15000), await ev(admin, '__stat()'));
await ev(admin, "__cmd('bots',{n:16})");
ok('Admin เติมบอท 16 ตัว (รวม 22)', await until(host, `${STAT}.includes('all=22')`, 8000), await ev(host, STAT));
const tc = JSON.parse(await ev(host, 'JSON.stringify([0,1,2,3].map(k=>__pl().filter(p=>p.team===k).length))'));
ok('สุ่มทีมหาร 4 เท่าๆ กัน', Math.max(...tc) - Math.min(...tc) <= 1, tc.join(' / '));
await ev(admin, "__cmd('shuffle')"); await sleep(900);
const tc2 = JSON.parse(await ev(host, 'JSON.stringify([0,1,2,3].map(k=>__pl().filter(p=>p.team===k).length))'));
ok('Admin กดสุ่มทีมใหม่ ยังเท่ากัน', Math.max(...tc2) - Math.min(...tc2) <= 1, tc2.join(' / '));
for (let i = 0; i < 4; i++) await ev(phones[i], `__steer(${i * 1.6})`);
await sleep(1600);
await pic(host, 'online_host_lobby.png', 'จอใหญ่ · Lobby (QR + ทุกคนในห้อง ชื่อ/แผนก/สีทีม)');
await pic(phones[0], 'online_phone_lobby.png', 'มือถือ · Lobby (ลากนิ้วเดินในห้อง)');
await pic(admin, 'online_admin.png', 'หน้า Admin');
for (let i = 0; i < 4; i++) await ev(phones[i], '__stop()');

// ---------------------------------------------------------------- match
await ev(admin, "__cmd('start')");
ok('Admin กด START → นับถอยหลัง มือถือเข้าจอเกม', await until(phones[0], `${STAT}.startsWith('game')`, 12000) && await until(host, `${STAT}.startsWith('count') || ${STAT}.startsWith('play')`, 5000), await ev(phones[0], STAT));
await sleep(700);
const sp = JSON.parse(await ev(host, 'JSON.stringify(__pl().map(p=>[p.team,p.x,p.y]))'));
let minSame = 1e9, spread = [0, 0, 0, 0];
for (let a = 0; a < sp.length; a++) for (let b = a + 1; b < sp.length; b++) if (sp[a][0] === sp[b][0]) { const d = Math.hypot(sp[a][1] - sp[b][1], sp[a][2] - sp[b][2]); minSame = Math.min(minSame, d); spread[sp[a][0]] = Math.max(spread[sp[a][0]], d); }
ok('จุดเกิดสุ่มรายคน: เพื่อนร่วมทีมไม่เกิดที่เดียวกัน กระจายทั่ว wafer', minSame > 30 && Math.min(...spread) > 250, `เพื่อนร่วมทีมใกล้สุด ${Math.round(minSame)} px · ทีมหนึ่งกระจายกว้างอย่างน้อย ${Math.round(Math.min(...spread))} px (wafer กว้าง 940 px)`);
await pic(host, 'online_host_spawn.png', 'จอใหญ่ · นับถอยหลัง เห็นจุดเกิดสุ่มของทุกคน');
await until(host, `${STAT}.startsWith('play')`, 8000);
const t0 = Date.now(); let mid = false;
while (Date.now() - t0 < PLAY_S * 1000) {
  const s = (Date.now() - t0) / 1000;
  for (let i = 0; i < phones.length; i++) await ev(phones[i], `__steer(${(s * (0.9 + i * 0.22) + i * 1.7).toFixed(3)})`);
  if (!mid && s > PLAY_S * 0.45 && (await ev(phones[0], "document.getElementById('over').style.display!=='flex' && __stat().includes('sync=true')"))) { mid = true; await pic(phones[0], 'online_phone_play.png', 'มือถือ · แผนที่รอบตัว + แผนที่เล็กมุมขวา'); await pic(host, 'online_host_play.png', 'จอใหญ่ · กำลังเล่น'); }
  await sleep(140);
}
const rates = []; for (const p of phones) rates.push(await ev(p, '__net()'));
const avgs = rates.map(r => parseInt(r));
ok('มือถือได้ข้อมูลจากจอใหญ่ 10 ครั้ง/วินาที (เฉลี่ย ≤ 130 ms)', avgs.every(n => n > 0 && n <= 130), rates.join(' · '));
const fpsL = []; for (const p of phones) fpsL.push(+(await ev(p, "+__stat().match(/fps=(\\d+)/)[1]")));
const drawL = []; for (const p of phones) drawL.push(+(await ev(p, "+__stat().match(/draw=([0-9.]+)/)[1]")));
ok('มือถือวาดภาพเองทุกเฟรม ไม่รอข้อมูล (งานวาดต่อเฟรม ≤ 6 ms)', Math.max(...drawL) <= 6 && Math.min(...fpsL) >= 12, 'ใช้ ' + drawL.join(', ') + ' ms ต่อเฟรม · fps ในเครื่องทดสอบ ' + fpsL.join(', ') + ' (ไม่มีการ์ดจอ เปิด 8 หน้าพร้อมกัน)');
ok('มือถือได้แผนที่ครบ (sync)', (await Promise.all(phones.map(p => ev(p, STAT)))).every(s => s.includes('sync=true')));
const caps = JSON.parse(await ev(host, "JSON.stringify(__pl().filter(p=>!p.bot).map(p=>[p.name,p.caps,p.cuts]))"));
ok('คนจริงบังคับแล้วยึดพื้นที่ได้', caps.filter(r => r[1] > 0).length >= 3, JSON.stringify(caps));
await sleep(1300);
const pc = +(await ev(phones[0], "+__stat().match(/caps=(\\d+)/)[1]")), hc = await ev(host, "__pl().find(p=>p.name==='ต้น').caps");
ok('คะแนนบนมือถือตรงกับจอใหญ่', Math.abs(pc - hc) <= 25, `มือถือ ${pc} / จอใหญ่ ${hc}`);
ok('จอใหญ่เดินเกม 60 ครั้ง/วินาที', +(await ev(host, "+__stat().match(/hz=(\\d+)/)[1]")) >= 55, await ev(host, STAT));
// a phone drops in the middle of the round and comes back as the same player
const tR = Date.now(); await send('Page.reload', {}, phones[3]);
await sleep(300);
const back3 = await until(phones[3], `document.readyState==='complete' && ${STAT}.startsWith('game') && ${STAT}.includes('sync=true') && +__stat().match(/frames=([0-9]+)/)[1] > 5`, 30000);
ok('มือถือหลุด/รีเฟรชกลางเกม → กลับมาเป็นคนเดิมเอง', back3 && (await ev(host, STAT)).includes('humans=6'), `กลับมาใน ${((Date.now() - tR) / 1000).toFixed(1)} วิ`);
await ev(admin, "__cmd('stop')");
ok('Admin จบรอบ → มือถือขึ้นสรุปผล', await until(phones[0], `${STAT}.startsWith('s-end')`, 10000), await ev(phones[0], STAT));
await sleep(1600);
await pic(host, 'online_host_end.png', 'จอใหญ่ · ผลจบรอบ'); await pic(phones[0], 'online_phone_end.png', 'มือถือ · สรุปผล');
await ev(admin, "__cmd('lobby')");
ok('กลับ Lobby → ทุกเครื่องกลับหน้ารอ ไม่ต้องสแกนใหม่', await until(phones[0], `${STAT}.startsWith('s-lobby')`, 10000) && await until(host, `${STAT}.startsWith('lobby')`, 5000));

// ---------------------------------------------------------------- projector refresh keeps the room
await send('Page.navigate', { url: `${BASE}yield-online.html?dur=${PLAY_S + 40}` }, host);
const again = await until(host, `${STAT}.includes('net=ready') && ${STAT}.includes('online=6')`, 30000);
ok('รีเฟรชจอใหญ่ → รหัสห้องเดิม ทุกคนกลับเข้าเอง', again && (await ev(host, STAT)).includes('room=' + code), await ev(host, STAT));

const allErr = Object.entries(errs).flatMap(([k, v]) => v.map(e => label[k] + ': ' + e)).filter(e => !/favicon/.test(e));
ok('ไม่มี error ใน console (จอใหญ่ + มือถือ + admin)', !allErr.length, allErr.slice(0, 4).join(' | '));
const out = { base: BASE, live: !dev, checks, shots, when: new Date().toISOString() };
fs.writeFileSync(path.join(root, 'shots', 'online.json'), JSON.stringify(out, null, 1));
console.log(checks.filter(c => c.pass).length + '/' + checks.length, 'passed');
ws.close(); edge.kill(); dev && dev.close();
setTimeout(() => process.exit(0), 400);
