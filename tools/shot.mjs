// Headless Edge screenshots over raw CDP (Node 24 built-in WebSocket; no puppeteer).
// usage: node tools/shot.mjs 1-wafer-dragon.html:0,30,140 2-wafer-eater.html:10 ...
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
const root = path.resolve(import.meta.dirname, '..');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const port = 9300 + Math.floor(Math.random() * 600), prof = fs.mkdtempSync(path.join(os.tmpdir(), 'edgeshot-'));
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`,
  '--window-size=1920,1080', '--hide-scrollbars', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ver; for (let i = 0; i < 50 && !ver; i++) { try { ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch { await sleep(200); } }
const ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const pend = new Map(), listeners = [];
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else listeners.forEach(f => f(m)); };
const send = (method, params = {}, sessionId) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
const report = [];
for (const arg of process.argv.slice(2)) {
  const [file, ts] = arg.split(':');
  for (const t of (ts || '0').split(',')) {
    const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' });
    const { result: { sessionId } } = await send('Target.attachToTarget', { targetId, flatten: true });
    const errs = [];
    const lis = m => { if (m.sessionId !== sessionId) return;
      if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errs.push(m.params.args.map(a => a.value ?? a.description).join(' ')); };
    listeners.push(lis);
    await send('Runtime.enable', {}, sessionId); await send('Page.enable', {}, sessionId);
    await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false }, sessionId);
    const url = 'file:///' + path.join(root, file).replace(/\\/g, '/') + `?t=${t}` + (process.env.PAUSE ? '&pause=1' : '');
    const t0 = Date.now();
    await send('Page.navigate', { url }, sessionId);
    for (let i = 0; i < 150; i++) { const r = await send('Runtime.evaluate', { expression: '!!window.__ready', returnByValue: true }, sessionId); if (r.result?.result?.value) break; await sleep(200); }
    const ffMs = Date.now() - t0;
    await sleep(900);
    const fpsR = await send('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression:
      'new Promise(r=>{let n=0,s=performance.now();const f=()=>{n++;if(performance.now()-s<1000)requestAnimationFrame(f);else r(n)};requestAnimationFrame(f)})' }, sessionId);
    const st = await send('Runtime.evaluate', { expression: 'window.__stat?window.__stat():""', returnByValue: true }, sessionId);
    const shot = await send('Page.captureScreenshot', { format: 'png' }, sessionId);
    const out = path.join(root, 'shots', `${file.replace('.html', '')}_t${t}.png`);
    fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
    report.push({ file, t: +t, png: path.relative(root, out).replace(/\\/g, '/'), errors: errs, loadMs: ffMs, fps: fpsR.result?.result?.value });
    console.log(file, 't=' + t, st.result?.result?.value, 'load', ffMs + 'ms', 'fps~' + fpsR.result?.result?.value, errs.length ? 'ERRORS: ' + errs.join(' | ') : 'ok');
    listeners.splice(listeners.indexOf(lis), 1);
    await send('Target.closeTarget', { targetId });
  }
}
const rp = path.join(root, 'shots', 'results.json');
const prev = fs.existsSync(rp) ? JSON.parse(fs.readFileSync(rp, 'utf8')) : [];
const merged = prev.filter(p => !report.some(r => r.file === p.file && r.t === p.t)).concat(report);
fs.writeFileSync(rp, JSON.stringify(merged, null, 1));
ws.close(); edge.kill();
setTimeout(() => process.exit(0), 300);
