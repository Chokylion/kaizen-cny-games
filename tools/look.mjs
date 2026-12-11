// Quick look at a page: local server + headless Edge, wait, screenshot. For judging the visuals by eye.
//   node tools/look.mjs "yield-online.html?fresh=1&bots=28" 1920x1080 6 lobby      -> shots/_look_lobby.png
//   node tools/look.mjs index.html 390x900 2 landing-phone mobile
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import { start } from './dev-server.mjs';
const root = path.resolve(import.meta.dirname, '..');
const [page = 'index.html', size = '1920x1080', wait = '4', name = 'page', mobile = ''] = process.argv.slice(2);
const [w, h] = size.split('x').map(Number), sleep = ms => new Promise(r => setTimeout(r, ms));
const dev = await start(0);
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const port = 9300 + Math.floor(Math.random() * 600), prof = fs.mkdtempSync(path.join(os.tmpdir(), 'edgelook-'));
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, '--no-first-run', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
let ver; for (let i = 0; i < 60 && !ver; i++) { try { ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch { await sleep(200); } }
const ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const pend = new Map(), errs = [];
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); };
const send = (method, params = {}, sessionId) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' });
const { result: { sessionId: S } } = await send('Target.attachToTarget', { targetId, flatten: true });
await send('Runtime.enable', {}, S); await send('Page.enable', {}, S);
await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile: !!mobile }, S);
await send('Page.navigate', { url: dev.url + page }, S);
await sleep(+wait * 1000);
if (process.env.EVAL) await send('Runtime.evaluate', { expression: process.env.EVAL }, S), await sleep(+(process.env.WAIT2 || 1.2) * 1000);
const fpsR = await send('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: 'new Promise(r=>{let n=0,s=performance.now();const f=()=>{n++;if(performance.now()-s<1000)requestAnimationFrame(f);else r(n)};requestAnimationFrame(f)})' }, S);
const shot = await send('Page.captureScreenshot', { format: 'png' }, S);
const out = path.join(root, 'shots', `_look_${name}.png`); fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
console.log(out, '· frames in 1 s (no GPU here):', fpsR.result?.result?.value, errs.length ? '· ERRORS: ' + errs.join(' | ') : '· no errors');
ws.close(); edge.kill(); dev.close(); setTimeout(() => process.exit(0), 300);
