// Builds report-online.html from the test results in shots/ (online.json, load.json, soak.json).
//   node tools/online-test.mjs && node tools/loadtest.mjs && node tools/soak-test.mjs && node tools/report-online.mjs
import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..');
const read = f => { try { return JSON.parse(fs.readFileSync(path.join(root, 'shots', f), 'utf8')); } catch { return null; } };
const on = read('online.json'), load = read('load.json'), burst = read('load-burst.json'), soak = read('soak.json');
const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const when = d => d ? new Date(d).toLocaleString('th-TH') : '-';
const list = cs => `<ul>${cs.map(c => `<li>${c.pass ? '✅' : '❌'} ${esc(c.name)}${c.info ? `<small>${esc(c.info)}</small>` : ''}</li>`).join('')}</ul>`;
const loadRows = (l, title) => !l ? '' : `<h3>${title} · ${esc(l.base)} · ${when(l.when)}</h3><table>
<tr><td>เข้าห้องได้</td><td><b>${l.joined} / ${l.n}</b> เครื่อง ใน ${l.joinS} วิ (กลาง ${l.joinMedianMs} ms · ช้าสุด ${l.joinSlowestMs} ms)</td></tr>
<tr><td>เซิร์ฟเวอร์ที่ Vercel เปิดให้</td><td>${l.instances} ตัว · จอใหญ่ต่อครบทุกตัว</td></tr>
<tr><td>ทีม (สุ่มหาร 4)</td><td>${l.teams.join(' / ')} · ชื่อซ้ำ ${l.dupNames}</td></tr>
<tr><td>ใน Lobby</td><td>ได้ข้อมูล ${l.lobby.fps} ครั้ง/วิ ต่อเครื่อง · เฉลี่ยทุก ${l.lobby.gapAvg} ms · 99% ไม่เกิน ${l.lobby.gapP99} ms · ${l.lobby.kbps} KB/วิ ต่อเครื่อง</td></tr>
<tr><td>ระหว่างเล่น</td><td>ได้ข้อมูล <b>${l.play.fps} ครั้ง/วิ</b> ต่อเครื่อง (ช้าสุด ${l.play.fpsMin}) · เฉลี่ยทุก ${l.play.gapAvg} ms · 99% ไม่เกิน ${l.play.gapP99} ms · นานสุด ${l.play.gapMax} ms (ตัวทดสอบเองสะดุด ${l.play.testerStallMs} ms) · ${l.play.kbps} KB/วิ ต่อเครื่อง</td></tr>
<tr><td>จอใหญ่เดินเกม</td><td>${l.play.hostHz} ครั้ง/วิ (เป้า 60)</td></tr>
<tr><td>มือถือที่ยึดพื้นที่ได้</td><td>${l.capturing} เครื่อง · การเชื่อมต่อหลุด ${l.drops} ครั้ง · error บนจอใหญ่ ${l.hostErrors.length}</td></tr></table>`;
const html = `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>รายงานตรวจงาน · Firecracker Yield Online</title>
<style>@font-face{font-family:Mitr;src:url(shared/Mitr-Regular.ttf)}@font-face{font-family:Mitr;src:url(shared/Mitr-SemiBold.ttf);font-weight:600}
body{font-family:Mitr,sans-serif;background:#1a0509;color:#FFF4D6;margin:0;padding:28px 40px 60px;line-height:1.5}
h1{color:#FFD86B;margin:0 0 4px}h2{color:#FFD86B;margin:34px 0 8px;border-bottom:1px solid #F2B70544;padding-bottom:6px}h3{color:#ffe9cf;margin:18px 0 6px;font-size:17px}
ul{padding-left:4px;list-style:none;margin:6px 0}li{margin:5px 0;font-size:16px}li small{display:block;opacity:.6;font-size:13px;margin-left:26px}
table{border-collapse:collapse;font-size:15px}td{padding:5px 14px 5px 0;vertical-align:top;border-bottom:1px solid #ffffff14}td:first-child{opacity:.7;white-space:nowrap}
.row{display:flex;gap:14px;flex-wrap:wrap;align-items:flex-start}figure{margin:0}figure.w{width:46%;min-width:420px}figure.p{width:17%;min-width:170px}
img{width:100%;border:2px solid #F2B70566;border-radius:10px;display:block}figcaption{font-size:14px;opacity:.85;margin-top:4px}
.sum{font-size:20px;margin:8px 0 0}.sum b{color:#3DDC97}a{color:#9CF0FF}.note{opacity:.7;font-size:14px}</style></head><body>
<h1>รายงานตรวจงาน · Firecracker Yield (เกมยึดพื้นที่) ออนไลน์</h1>
<p class="note">เล่นจริง: <a href="https://kaizen-cny-games.vercel.app/yield-online.html">kaizen-cny-games.vercel.app/yield-online.html</a> (จอใหญ่) · มือถือสแกน QR บนจอ · Admin: กด A บนจอใหญ่</p>
${on ? `<h2>1 · ทดสอบทั้งระบบ (จอใหญ่ + มือถือ 6 เครื่อง + หน้า Admin)</h2>
<p class="sum">ผ่าน <b>${on.checks.filter(c => c.pass).length} / ${on.checks.length}</b> ข้อ · ${on.live ? 'บนเว็บจริง ' : 'ในเครื่อง '}${esc(on.base)} · ${when(on.when)}</p>${list(on.checks)}
<h2>ภาพหน้าจอ</h2><div class="row">${on.shots.map(([cap, f]) => `<figure class="${/phone/.test(f) ? 'p' : 'w'}"><a href="${f}"><img src="${f}"></a><figcaption>${esc(cap)}</figcaption></figure>`).join('')}</div>` : ''}
${load || burst ? `<h2>2 · ทดสอบโหลด: มือถือจำลอง 100 เครื่อง</h2>${loadRows(load, 'ทยอยเข้าใน 20 วินาที')}${loadRows(burst, burst ? `เข้าเกือบพร้อมกัน (ภายใน ${burst.ramp} วินาที)` : '')}
<p class="note">มือถือจำลอง = โปรแกรมที่พูดภาษาเดียวกับหน้ามือถือ (เข้าห้อง ส่งทิศทาง รับข้อมูล) ต่อเข้าเว็บจริงจากเครื่องเดียว · จอใหญ่เป็นหน้าเว็บจริงใน Edge</p>` : ''}
${soak ? `<h2>3 · เปิดห้องค้างเกิน 5 นาที แล้วเล่นต่อ</h2><p class="note">Vercel ตัดทุกการเชื่อมต่อที่อายุราว 5 นาที (วัดได้ 308 วิ) · ทดสอบบน ${esc(soak.base)} รอ ${soak.wait} วิ แล้วเล่น ${soak.round} วิ · ${when(soak.when)}</p>
<p class="sum">ผ่าน <b>${soak.checks.filter(c => c.pass).length} / ${soak.checks.length}</b> ข้อ</p>${list(soak.checks)}` : ''}
<h2>สิ่งที่ยังไม่ได้พิสูจน์</h2><ul>
<li>⚠ ยังไม่ได้ลองกับมือถือจริง 60 เครื่องบน Wi-Fi/4G ของงานจริง (ทดสอบด้วยหน้าเว็บจำลองมือถือและมือถือจำลองจากเครื่องเดียว)</li>
<li>⚠ ค่า fps ของมือถือในเครื่องทดสอบต่ำกว่าของจริง เพราะเครื่องทดสอบไม่มีการ์ดจอและเปิดหลายหน้าพร้อมกัน</li>
<li>⚠ ห้ามอัปเดตเว็บ (deploy) ระหว่างงาน: คนที่ต่อใหม่จะไปเวอร์ชันใหม่ คนเดิมค้างเวอร์ชันเก่า</li></ul>
</body></html>`;
fs.writeFileSync(path.join(root, 'report-online.html'), html);
console.log('report-online.html written');
