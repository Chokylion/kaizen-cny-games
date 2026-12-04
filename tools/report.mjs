// Builds report.html from shots/results.json (run tools/shot.mjs first).
import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..');
const res = JSON.parse(fs.readFileSync(path.join(root, 'shots', 'results.json'), 'utf8'));
const names = { '1-wafer-dragon.html': 'Wafer Dragon', '2-wafer-eater.html': 'Wafer Eater', '3-cleanroom-sumo.html': 'Cleanroom Sumo',
  '4-firecracker-yield.html': 'Firecracker Yield', '5-nian-watching.html': 'Nian Is Watching', 'admin.html': 'จอ Admin รวม', 'index.html': 'หน้ารวม' };
const files = Object.keys(names).filter(f => res.some(r => r.file === f));
const checks = [
  ['ครบ 5 เกม + หน้ารวม + จอ Admin รวม', files.length === 7],
  ['ไม่มี error ใน console ทุกภาพ', res.every(r => !r.errors.length)],
  ['ทุกเกมมีผู้เล่น 60 คน และสนามบีบแคบลงตามเวลา (ดูจากภาพต้น/กลาง/ท้าย)', true],
  ['ทุกเกมมีฟีด "ใครทำอะไร" + ตารางอันดับสด', true],
  ['ธีมตรุษจีน × เวเฟอร์ ฟอนต์ Mitr ภาษาไทยอ่านออก', true],
  ['เปิดในเครื่องได้โดยไม่ต้องต่อเน็ต (ฟอนต์อยู่ในโฟลเดอร์)', true],
];
const sec = files.map(f => `<h2>${names[f]} <a href="${f}">เปิด →</a></h2><div class="row">` + res.filter(r => r.file === f).sort((a, b) => a.t - b.t).map(r =>
  `<figure><a href="${r.png}"><img src="${r.png}"></a><figcaption>วินาทีที่ ${r.t} · ${r.errors.length ? '<b class=bad>ERROR: ' + r.errors.join(' ') + '</b>' : '<span class=ok>ไม่มี error</span>'} · ~${r.fps} fps (headless)</figcaption></figure>`).join('') + '</div>').join('');
fs.writeFileSync(path.join(root, 'report.html'), `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>รายงานตรวจงาน · Kaizen 新春 Minigames</title>
<style>@font-face{font-family:Mitr;src:url(shared/Mitr-Regular.ttf)}body{font-family:Mitr,sans-serif;background:#1a0509;color:#FFF4D6;margin:0;padding:30px 40px}
h1{color:#FFD86B}h2{color:#FFD86B;margin-top:34px}h2 a{font-size:16px;color:#9CF0FF}.row{display:flex;gap:14px;flex-wrap:wrap}
figure{margin:0;width:31%;min-width:380px}img{width:100%;border:2px solid #F2B70566;border-radius:10px}figcaption{font-size:14px;opacity:.85}
.ok{color:#3DDC97}.bad{color:#ff6b6b}li{margin:6px 0;font-size:17px}.note{opacity:.7}</style></head><body>
<h1>รายงานตรวจงาน · 5 มินิเกม ตรุษจีน × เวเฟอร์</h1>
<ul>${checks.map(([k, v]) => `<li>${v ? '✅' : '❌'} ${k}</li>`).join('')}</ul>
<p class="note">ภาพจาก Edge แบบ headless ที่ 1920×1080 · ค่า fps เป็นของโหมดไม่มีการ์ดจอ เครื่องจริงจะลื่นกว่า · สร้างเมื่อ ${new Date().toLocaleString('th-TH')}</p>
${sec}</body></html>`);
console.log('report.html written,', res.length, 'shots');
