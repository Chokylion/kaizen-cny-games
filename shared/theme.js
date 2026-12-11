// Shared look + draw loop for Firecracker Yield (Chinese New Year x wafer): the big screen during a round and the bot demo.
// The stage is 1920x1080: whole arena on the left (1400 px), live panel on the right (520 px): stats, leaderboard, event feed.
(function () {
  let W = 1920, H = 1080, AW = 1400;      // stage size; K.resize() changes it so the stage always fills the window
  const FONT = "'Mitr','Leelawadee UI','Segoe UI',sans-serif";
  const C = {
    red: '#C8102E', red2: '#E8283F', deep: '#4a0710', ink: '#16040a', lacquer: '#24070d',
    gold: '#F2B705', gold2: '#FFD86B', goldDim: '#a87c12', jade: '#21B07F', cream: '#FFF4D6',
  };
  const PLAYER_COLORS = ['#FFD23F', '#3DDC97', '#4CC9F0', '#FF8FAB', '#FFFFFF', '#FF9F1C',
    '#C3A6FF', '#A7F432', '#FF6B6B', '#5EF2E5', '#F7C59F', '#FFB4E0'];
  const NAMES = ('ต้น ปุ้ม แบงค์ เจ ฟ้า มิ้นท์ บอส กอล์ฟ ปอนด์ ฝน นัท เบียร์ ตาล โอ๊ต เมย์ แพร ปาล์ม ไอซ์ ' +
    'บีม ภูมิ เฟิร์น อาร์ม แนน ตูน กิ๊ฟ จูน ป๊อป เก่ง หนิง โบ๊ท ออม พลอย ต่าย บุ๋ม เอิร์ธ ไผ่ ฟลุ๊ค นุ่น ' +
    'กาย เติ้ล อั้ม เอ็ม โม่ง น้ำ แจ๊ค ปิง หมิว โจ้ ส้ม ติ๊ก กบ ปู แป้ง ดิว ฮง เล็ก จ๊ะ ชมพู่ ก้อง ซัน').split(' ');

  function rng(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  const params = new URLSearchParams(location.search);
  const K = {
    W, H, AW, FONT, C, PLAYER_COLORS, NAMES, params,
    rand: rng(+(params.get('seed') || 2027)),
    t: 0, feed: [], parts: [], pops: [],
  };
  K.r = (a, b) => a + (b - a) * K.rand();
  K.ri = (a, b) => Math.floor(K.r(a, b + 1));
  K.pick = arr => arr[Math.floor(K.rand() * arr.length)];
  K.clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  K.lerp = (a, b, t) => a + (b - a) * t;
  K.font = (size, w = 500) => `${w} ${size}px ${FONT}`;

  // ---------- spatial hash ----------
  K.Grid = function (cell) {
    const m = new Map();
    return {
      clear() { m.clear(); },
      add(x, y, o) {
        const k = ((x / cell) | 0) * 73856093 ^ ((y / cell) | 0) * 19349663;
        let b = m.get(k); if (!b) m.set(k, b = []); b.push(o);
      },
      near(x, y, fn) {
        const cx = (x / cell) | 0, cy = (y / cell) | 0;
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
          const b = m.get((cx + i) * 73856093 ^ (cy + j) * 19349663);
          if (b) for (const o of b) fn(o);
        }
      },
    };
  };

  // ---------- events / effects ----------
  K.log = (html, color = C.cream) => { K.feed.unshift({ parts: html, color, t: K.t }); if (K.feed.length > 40) K.feed.pop(); };
  K.burst = (x, y, color, n = 14, sp = 160, life = 0.8) => {
    for (let i = 0; i < n; i++) {
      const a = K.rand() * Math.PI * 2, s = sp * (0.3 + K.rand() * 0.9);
      K.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life, max: life, color, sz: 2 + K.rand() * 3 });
    }
  };
  // ?clean=1 : arena only, no text (for portfolio screenshots)
  K.clean = params.has('clean');
  K.pop = (x, y, text, color = C.gold2, size = 26) => K.clean || K.pops.push({ x, y, text, color, size, t: 0 });
  function stepFx(dt) {
    for (const p of K.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.94; p.vy *= 0.94; p.life -= dt; }
    K.parts = K.parts.filter(p => p.life > 0);
    for (const p of K.pops) p.t += dt;
    K.pops = K.pops.filter(p => p.t < 1.3);
  }
  K.drawFx = ctx => {
    for (const p of K.parts) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color; ctx.fillRect(p.x - p.sz / 2, p.y - p.sz / 2, p.sz, p.sz);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const p of K.pops) {
      const k = p.t / 1.3, s = p.t < 0.15 ? p.t / 0.15 : 1;
      ctx.globalAlpha = 1 - k * k;
      ctx.font = K.font(p.size * (0.6 + 0.4 * s), 700);
      ctx.lineWidth = 5; ctx.strokeStyle = C.ink; ctx.strokeText(p.text, p.x, p.y - k * 40);
      ctx.fillStyle = p.color; ctx.fillText(p.text, p.x, p.y - k * 40);
    }
    ctx.globalAlpha = 1;
  };

  // ---------- drawing helpers ----------
  K.rr = (ctx, x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };

  // Silicon wafer: die grid, flat, iridescent sheen.  o: {rot, tint, dies, glow, flat, rim}
  K.wafer = (ctx, x, y, r, o = {}) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(o.rot || 0);
    const fa = 0.32; // flat half-angle
    const shape = new Path2D();
    if (o.flat === false) shape.arc(0, 0, r, 0, Math.PI * 2);
    else { shape.arc(0, 0, r, Math.PI / 2 + fa, Math.PI / 2 - fa + Math.PI * 2); shape.closePath(); }
    if (o.glow) { ctx.shadowColor = o.glow; ctx.shadowBlur = o.glowBlur || 30; }
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.4, r * 0.1, 0, 0, r);
    g.addColorStop(0, o.light || '#8fa3c8'); g.addColorStop(0.55, o.base || '#3b4a72'); g.addColorStop(1, o.dark || '#161c33');
    ctx.fillStyle = g; ctx.fill(shape); ctx.shadowBlur = 0;
    ctx.save(); ctx.clip(shape);
    if (o.tint) { ctx.globalAlpha = o.tintA ?? 0.45; ctx.fillStyle = o.tint; ctx.fillRect(-r, -r, r * 2, r * 2); ctx.globalAlpha = 1; }
    if (r > 9) {
      const s = (r * 2) / (o.dies || Math.max(3, Math.round(r / 9)));
      ctx.strokeStyle = o.gridColor || 'rgba(255,240,200,0.22)'; ctx.lineWidth = Math.max(0.6, r / 60);
      ctx.beginPath();
      for (let v = -r + s; v < r; v += s) { ctx.moveTo(v, -r); ctx.lineTo(v, r); ctx.moveTo(-r, v); ctx.lineTo(r, v); }
      ctx.stroke();
    }
    const cg = ctx.createConicGradient(o.sheen || 0.6, 0, 0);
    cg.addColorStop(0, 'rgba(255,90,160,0.0)'); cg.addColorStop(0.15, 'rgba(255,120,200,0.28)');
    cg.addColorStop(0.3, 'rgba(90,230,255,0.22)'); cg.addColorStop(0.45, 'rgba(255,220,90,0.28)');
    cg.addColorStop(0.6, 'rgba(255,90,160,0.0)'); cg.addColorStop(1, 'rgba(255,90,160,0.0)');
    ctx.fillStyle = cg; ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.restore();
    ctx.lineWidth = o.rimW || Math.max(1.2, r / 30); ctx.strokeStyle = o.rim || C.gold2; ctx.stroke(shape);
    ctx.restore();
  };

  K.lantern = (ctx, x, y, s, t, phase = 0) => {
    const a = Math.sin(t * 1.4 + phase) * 0.08;
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.strokeStyle = C.goldDim; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -200); ctx.lineTo(0, 0); ctx.stroke();
    const glow = ctx.createRadialGradient(0, s * 0.9, 0, 0, s * 0.9, s * 2.2);
    glow.addColorStop(0, 'rgba(255,120,60,0.35)'); glow.addColorStop(1, 'rgba(255,80,40,0)');
    ctx.fillStyle = glow; ctx.fillRect(-s * 2.2, -s * 1.3, s * 4.4, s * 4.4);
    ctx.fillStyle = C.gold; ctx.fillRect(-s * 0.4, 0, s * 0.8, s * 0.22);
    const g = ctx.createRadialGradient(-s * 0.25, s * 0.7, s * 0.1, 0, s * 0.95, s);
    g.addColorStop(0, '#ff7b5c'); g.addColorStop(0.6, C.red); g.addColorStop(1, '#7a0716');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, s * 0.95, s, s * 0.75, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,200,80,0.55)'; ctx.lineWidth = 1.4;
    for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.ellipse(0, s * 0.95, Math.abs(i) * s * 0.33 + 0.1, s * 0.75, 0, 0, Math.PI * 2); ctx.stroke(); }
    ctx.fillStyle = C.gold; ctx.fillRect(-s * 0.4, s * 1.62, s * 0.8, s * 0.22);
    ctx.font = K.font(s * 0.7, 700); ctx.fillStyle = C.gold2; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('福', 0, s * 0.98);
    ctx.strokeStyle = C.gold; ctx.lineWidth = 1.5;
    for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.moveTo(i * 2.2, s * 1.84); ctx.lineTo(i * 2.6, s * 2.5); ctx.stroke(); }
    ctx.restore();
  };

  // auspicious cloud curl
  K.cloud = (ctx, x, y, s, color = C.gold, a = 0.35) => {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.globalAlpha = a; ctx.strokeStyle = color; ctx.lineWidth = 3 / s * 1.2;
    const curl = (cx, cy, r) => { ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI * 0.9, Math.PI * 2.6); ctx.arc(cx + r * 0.35, cy - r * 0.1, r * 0.45, Math.PI * 0.6, Math.PI * 2.1, true); ctx.stroke(); };
    curl(0, 0, 18); curl(34, -8, 24); curl(70, 2, 16);
    ctx.beginPath(); ctx.moveTo(-20, 16); ctx.quadraticCurveTo(40, 30, 92, 14); ctx.stroke();
    ctx.restore();
  };

  // prerendered background (lacquer red, fret pattern, vignette)
  let bgCache = null;
  function buildBg() {
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    const rg = g.createRadialGradient(AW / 2, H / 2, 100, AW / 2, H / 2, 1100);
    rg.addColorStop(0, '#8e0f1f'); rg.addColorStop(0.6, '#5a0814'); rg.addColorStop(1, '#22030a');
    g.fillStyle = rg; g.fillRect(0, 0, W, H);
    // 回 fret pattern
    g.strokeStyle = 'rgba(255,200,90,0.06)'; g.lineWidth = 2;
    const s = 54;
    for (let y = 0; y < H + s; y += s) for (let x = 0; x < AW + s; x += s) {
      g.beginPath(); g.rect(x + 6, y + 6, s - 12, s - 12); g.rect(x + 16, y + 16, s - 32, s - 32);
      g.moveTo(x + 6, y + s / 2); g.lineTo(x + 16, y + s / 2); g.stroke();
    }
    const vg = g.createRadialGradient(AW / 2, H / 2, 380, AW / 2, H / 2, 980);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(10,0,3,0.6)');
    g.fillStyle = vg; g.fillRect(0, 0, AW, H);
    K.cloud(g, 40, 1010, 1.6, C.gold, 0.25); K.cloud(g, 1180, 1040, 1.3, C.gold, 0.2); K.cloud(g, 1220, 90, 1.1, C.gold, 0.18);
    bgCache = c;
  }
  K.drawBg = (ctx, opts = {}) => {
    if (!bgCache) buildBg();
    ctx.drawImage(bgCache, 0, 0);
    if (opts.lanterns !== false) {
      K.lantern(ctx, 70, 40, 34, K.t, 0); K.lantern(ctx, 160, 10, 26, K.t, 1.3);
      K.lantern(ctx, AW - 70, 40, 34, K.t, 2.1); K.lantern(ctx, AW - 160, 10, 26, K.t, 0.7);
    }
  };

  // ---------- right panel (admin view) ----------
  function panel(ctx, g, info) {
    const x0 = AW, pw = W - AW;
    const pg = ctx.createLinearGradient(x0, 0, W, 0); pg.addColorStop(0, '#0d0307'); pg.addColorStop(1, '#1b070d');
    ctx.fillStyle = pg; ctx.fillRect(x0, 0, pw, H);
    ctx.fillStyle = C.gold; ctx.fillRect(x0, 0, 4, H);
    ctx.fillStyle = 'rgba(242,183,5,0.25)'; ctx.fillRect(x0 + 8, 0, 1.5, H);
    let y = 26;
    // admin pill
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    K.rr(ctx, x0 + 30, y, 196, 34, 17); ctx.fillStyle = '#3a0a12'; ctx.fill(); ctx.strokeStyle = '#ff4d5e'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = (Math.floor(K.t * 2) % 2) ? '#ff4d5e' : '#7a1a24';
    ctx.beginPath(); ctx.arc(x0 + 50, y + 17, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd0d4'; ctx.font = K.font(16, 600); ctx.fillText('ADMIN · LIVE VIEW', x0 + 64, y + 18);
    ctx.textAlign = 'right'; ctx.fillStyle = C.goldDim; ctx.font = K.font(15, 500);
    ctx.fillText('KAIZEN 2027 · 新春', W - 30, y + 18);
    y += 62;
    ctx.textAlign = 'left'; ctx.fillStyle = C.gold2; ctx.font = K.font(46, 700);
    ctx.shadowColor = 'rgba(255,180,0,0.5)'; ctx.shadowBlur = 18; ctx.fillText(info.title, x0 + 30, y + 22); ctx.shadowBlur = 0;
    y += 58; ctx.fillStyle = C.cream; ctx.font = K.font(20, 400); ctx.fillText(info.sub, x0 + 30, y);
    y += 40;
    // stat boxes
    const boxes = info.stats;
    const bw = (pw - 60 - (boxes.length - 1) * 12) / boxes.length;
    boxes.forEach((b, i) => {
      const bx = x0 + 30 + i * (bw + 12);
      K.rr(ctx, bx, y, bw, 84, 12); ctx.fillStyle = '#1f0810'; ctx.fill(); ctx.strokeStyle = 'rgba(255,214,130,0.45)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,230,190,0.7)'; ctx.font = K.font(15, 400); ctx.fillText(b.k, bx + bw / 2, y + 22);
      ctx.fillStyle = b.c || C.gold2; ctx.font = K.font(34, 700); ctx.fillText(b.v, bx + bw / 2, y + 56);
    });
    y += 100;
    // zone bar
    if (info.zone != null) {
      ctx.textAlign = 'left'; ctx.fillStyle = C.cream; ctx.font = K.font(16, 500); ctx.fillText(info.zoneLabel || 'สนามบีบแคบ', x0 + 30, y + 8);
      ctx.textAlign = 'right'; ctx.fillStyle = info.zone > 0.75 ? '#ff6b6b' : C.gold2; ctx.fillText(Math.round(info.zone * 100) + '%', W - 30, y + 8);
      K.rr(ctx, x0 + 30, y + 22, pw - 60, 12, 6); ctx.fillStyle = '#3a0b13'; ctx.fill();
      const zg = ctx.createLinearGradient(x0 + 30, 0, W - 30, 0); zg.addColorStop(0, C.gold); zg.addColorStop(1, '#ff4d5e');
      K.rr(ctx, x0 + 30, y + 22, (pw - 60) * info.zone, 12, 6); ctx.fillStyle = zg; ctx.fill();
      y += 54;
    }
    // leaderboard
    ctx.textAlign = 'left'; ctx.fillStyle = C.gold; ctx.font = K.font(19, 600); ctx.fillText(info.boardTitle || 'อันดับสด', x0 + 30, y + 8);
    ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,230,190,0.55)'; ctx.font = K.font(14, 400); ctx.fillText(info.boardUnit || '', W - 30, y + 8);
    y += 24;
    const rows = info.board.slice(0, info.boardRows || 8);
    rows.forEach((r, i) => {
      const ry = y + i * 36;
      if (i % 2 === 0) { ctx.fillStyle = 'rgba(255,255,255,0.035)'; ctx.fillRect(x0 + 24, ry, pw - 48, 34); }
      ctx.textAlign = 'center'; ctx.font = K.font(18, 700);
      ctx.fillStyle = i === 0 ? C.gold2 : i < 3 ? '#f0d8a8' : 'rgba(255,230,190,0.6)'; ctx.fillText(i + 1, x0 + 46, ry + 18);
      ctx.fillStyle = r.color; ctx.beginPath(); ctx.arc(x0 + 76, ry + 17, 8, 0, Math.PI * 2); ctx.fill();
      ctx.textAlign = 'left'; ctx.font = K.font(19, 500); ctx.fillStyle = r.dead ? 'rgba(255,230,190,0.35)' : C.cream;
      ctx.fillText(r.name + (r.tag ? '  ' : ''), x0 + 94, ry + 18);
      if (r.tag) { const tw = ctx.measureText(r.name + '  ').width; ctx.font = K.font(13, 500); ctx.fillStyle = r.tagC || C.goldDim; ctx.fillText(r.tag, x0 + 94 + tw, ry + 19); }
      ctx.textAlign = 'right'; ctx.font = K.font(19, 600); ctx.fillStyle = r.dead ? 'rgba(255,230,190,0.35)' : C.gold2; ctx.fillText(r.val, W - 34, ry + 18);
    });
    y += rows.length * 36 + 22;
    // feed
    ctx.textAlign = 'left'; ctx.fillStyle = C.gold; ctx.font = K.font(19, 600); ctx.fillText('ใครทำอะไร · เหตุการณ์สด', x0 + 30, y + 8);
    y += 26;
    const rowsLeft = Math.floor((H - y - 16) / 32);
    K.feed.slice(0, rowsLeft).forEach((f, i) => {
      const age = K.t - f.t, fy = y + i * 32;
      ctx.globalAlpha = Math.max(0.35, 1 - i * 0.09);
      if (age < 0.6) { ctx.fillStyle = `rgba(242,183,5,${0.25 * (1 - age / 0.6)})`; ctx.fillRect(x0 + 24, fy, pw - 48, 30); }
      ctx.fillStyle = 'rgba(255,230,190,0.45)'; ctx.font = K.font(13, 400); ctx.fillText(fmt(f.t), x0 + 30, fy + 15);
      let fx = x0 + 78;
      for (const p of f.parts) {
        const [txt, col, wgt] = typeof p === 'string' ? [p, C.cream, 400] : p;
        ctx.font = K.font(17, wgt || 600); ctx.fillStyle = col; ctx.fillText(txt, fx, fy + 15); fx += ctx.measureText(txt).width;
      }
      ctx.globalAlpha = 1;
    });
  }
  const fmt = s => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  K.fmt = fmt;

  // phone mock (controller), drawn inside arena corner
  K.phone = (ctx, x, y, w, h, draw) => {
    if (K.clean) return;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 30;
    K.rr(ctx, x, y, w, h, 28); ctx.fillStyle = '#0d0d10'; ctx.fill(); ctx.shadowBlur = 0;
    ctx.strokeStyle = '#555'; ctx.lineWidth = 2; ctx.stroke();
    K.rr(ctx, x + 8, y + 8, w - 16, h - 16, 22); ctx.save(); ctx.clip();
    ctx.translate(x + 8, y + 8);
    const iw = w - 16, ih = h - 16;
    const bg = ctx.createLinearGradient(0, 0, 0, ih); bg.addColorStop(0, '#5a0814'); bg.addColorStop(1, '#22030a');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, iw, ih);
    draw(ctx, iw, ih);
    ctx.restore();
    ctx.fillStyle = '#0d0d10'; K.rr(ctx, x + w / 2 - 30, y + 12, 60, 14, 7); ctx.fill();
    ctx.restore();
    ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,230,190,0.7)'; ctx.font = K.font(14, 500);
    ctx.fillText('มุมมองมือถือผู้เล่น', x + w / 2, y + h + 18);
  };

  // how-to ribbon at arena bottom
  K.howto = (ctx, text) => {
    if (K.clean) return;
    ctx.font = K.font(19, 500); const tw = ctx.measureText(text).width + 60;
    const x = AW / 2 - tw / 2 + 110, y = H - 54;
    K.rr(ctx, x, y, tw, 38, 19); ctx.fillStyle = 'rgba(22,4,10,0.82)'; ctx.fill();
    ctx.strokeStyle = 'rgba(242,183,5,0.6)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = C.cream; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, x + tw / 2, y + 20);
  };

  K.label = (ctx, x, y, text, color = C.cream, size = 13, w = 600) => {
    if (K.clean) return;
    ctx.font = K.font(size, w); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(16,2,6,0.85)'; ctx.strokeText(text, x, y);
    ctx.fillStyle = color; ctx.fillText(text, x, y);
  };

  // ---------- main loop ----------
  K.ox = 0; K.oy = 0;                     // where the 1400x1080 arena box sits inside the space left of the panel
  K.run = game => {
    const cv = document.createElement('canvas'); cv.id = 'stage'; let CW = K.clean ? AW : W; cv.width = CW; cv.height = H;
    document.body.appendChild(cv);
    const a = document.createElement('a'); a.id = 'back'; a.href = 'index.html'; a.textContent = '← หน้าแรก'; if (!K.clean) document.body.appendChild(a);
    const ctx = cv.getContext('2d');
    const fit = () => { const s = Math.min(innerWidth / CW, innerHeight / H); cv.style.width = CW * s + 'px'; cv.style.height = H * s + 'px'; };
    addEventListener('resize', fit); fit();
    // Give the stage another size (same height units): the arena stays 1400x1080 and is centred, the panel keeps its 520.
    K.resize = (w, h) => {
      W = Math.round(w); H = Math.round(h); AW = W - 520; K.W = W; K.H = H; K.AW = AW; K.ox = Math.round((AW - 1400) / 2); K.oy = Math.round((H - 1080) / 2);
      CW = K.clean ? AW : W; if (cv.width !== CW) cv.width = CW; if (cv.height !== H) cv.height = H; fit();
    };
    const reset = () => { K.t = 0; K.feed = []; K.parts = []; K.pops = []; game.init(); };
    const step = dt => { if (game.manual) { game.update(dt); stepFx(dt); return; } K.t += dt; game.update(dt); stepFx(dt); if (K.t > game.duration + 6) reset(); };
    const draw = () => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (game.bg) game.bg(ctx);                       // full-stage background, not moved
      ctx.save(); ctx.translate(K.ox, K.oy);
      game.draw(ctx);
      ctx.save(); ctx.beginPath(); ctx.rect(-K.ox, -K.oy, AW, H); ctx.clip(); K.drawFx(ctx); if (game.overlay) game.overlay(ctx); ctx.restore();
      ctx.restore();
      panel(ctx, game, game.info());
    };
    document.fonts.ready.then(() => {
      reset();
      const ff = +(params.get('t') || 0);
      for (let s = 0; s < ff * 30; s++) step(1 / 30);
      let last = performance.now(), acc = 0;
      const frame = now => {
        acc += Math.min(0.1, (now - last) / 1000); last = now;
        while (acc >= 1 / 60) { if (!params.has('pause')) step(1 / 60); acc -= 1 / 60; }
        draw(); requestAnimationFrame(frame);
      };
      draw(); window.__ready = true; requestAnimationFrame(frame);
    });
  };
  window.K = K;
})();
