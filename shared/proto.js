// Shared by the big screen, the phones and the admin page: constants + the compact state frames.
// The big screen sends ONE frame to everybody (not one per phone); each phone keeps the whole map and draws its own view.
(function () {
  const GN = 80, CELLS = GN * GN;
  const TEAMS = [
    { name: 'ทีมมังกร', en: 'DRAGON', zh: '龙', color: '#FF4D5E', rgb: [255, 77, 94] },
    { name: 'ทีมทอง', en: 'GOLD', zh: '金', color: '#F7C431', rgb: [247, 196, 49] },
    { name: 'ทีมหยก', en: 'JADE', zh: '玉', color: '#25D199', rgb: [37, 209, 153] },
    { name: 'ทีมคราม', en: 'INDIGO', zh: '蓝', color: '#55A8FF', rgb: [85, 168, 255] },
  ];
  const DEPTS = ['TSDA', 'TPE', 'Operation', 'PCB', 'QA', 'IE', 'GR', 'PLANNING', 'SUPPLY CHAIN', 'PMO', 'CSR', 'SHIPPING', 'GTC',
    'ACCOUNT', 'PROCUREMENT', 'FINANCE', 'SEC', 'EHS', 'FAC', 'IT', 'FA LAB', 'Rel Lab', 'FRITZ', 'Secretary', 'HR', 'อื่นๆ'];
  const AVATARS = ['🏮', '🧨', '🧧', '🍊', '🐉', '🦁', '🥟', '🎋', '🥮', '🍡', '🐲', '🎆'];
  const PH = { lobby: 0, count: 1, play: 2, end: 3 }, PHN = ['lobby', 'count', 'play', 'end'];
  const SPEED = 6.5, TURN = 7.5;            // cells per second, radians per second (the phone predicts with the same numbers)
  // names are compared without case, extra spaces or look-alike width forms
  const norm = s => String(s || '').normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
  const clean = (s, n) => String(s || '').normalize('NFKC').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
  const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

  // ------------------------------------------------------------------ frames
  // header  u8 kind (1 = changes only, 2 = whole map)  u8 phase  u16 seq  u16 time (1/10 s)  u16 zone radius (cells*256)  u8 players
  // player  u8 id  u16 x  u16 y  u8 angle  u8 flags          (play: cells*256 · lobby: 0..65535 across the field)
  // own     kind 2: u16 runs, (u8 value, u8 length)…  covering all cells      kind 1: u16 runs, (u16 start, u8 length, u8 value)…
  // trail   u16 n, (u16 cell, u8 owner id + 1, 0 = cleared)…                 kind 2 lists every trail cell
  // values on the wire: own 0 = off the wafer, 1 = empty, 2..5 = team 1..4
  function Encoder() {
    const sOwn = new Uint8Array(CELLS), sTrail = new Uint8Array(CELLS);
    let seq = 0, buf = new Uint8Array(40000), dv = new DataView(buf.buffer);
    // st: { phase, time, zone, players:[{id,x,y,a,f}], own:Int8Array(-1..4)|null, trail:Int16Array|null }
    return function encode(st, full) {
      let o = 0;
      const need = 16 + st.players.length * 7 + (st.own ? CELLS * 5 : 0);
      if (need > buf.length) { buf = new Uint8Array(need + 1000); dv = new DataView(buf.buffer); }
      buf[o++] = full ? 2 : 1; buf[o++] = st.phase;
      seq = (seq + 1) & 65535; dv.setUint16(o, seq, true); o += 2;
      dv.setUint16(o, Math.max(0, Math.min(65535, Math.round(st.time * 10))), true); o += 2;
      dv.setUint16(o, Math.max(0, Math.min(65535, Math.round(st.zone * 256))), true); o += 2;
      buf[o++] = st.players.length;
      for (const p of st.players) {
        buf[o++] = p.id; dv.setUint16(o, Math.max(0, Math.min(65535, Math.round(p.x))), true); o += 2; dv.setUint16(o, Math.max(0, Math.min(65535, Math.round(p.y))), true); o += 2;
        buf[o++] = Math.round(((p.a % 6.2831853 + 6.2831853) % 6.2831853) * 40.5845) & 255; buf[o++] = p.f;
      }
      const own = st.own, trail = st.trail;
      if (!own) { dv.setUint16(o, 0, true); o += 2; dv.setUint16(o, 0, true); o += 2; return buf.slice(0, o); }
      const cnt = o; o += 2; let runs = 0;
      if (full) {
        for (let i = 0; i < CELLS;) { const v = own[i] + 1; let j = i + 1; while (j < CELLS && j - i < 255 && own[j] + 1 === v) j++; buf[o++] = v; buf[o++] = j - i; runs++; for (let k = i; k < j; k++) sOwn[k] = v; i = j; }
      } else {
        for (let i = 0; i < CELLS;) {
          const v = own[i] + 1; if (v === sOwn[i]) { i++; continue; }
          let j = i + 1; while (j < CELLS && j - i < 255 && own[j] + 1 === v && sOwn[j] !== v) j++;
          dv.setUint16(o, i, true); o += 2; buf[o++] = j - i; buf[o++] = v; runs++; for (let k = i; k < j; k++) sOwn[k] = v; i = j;
        }
      }
      dv.setUint16(cnt, runs, true);
      const tc = o; o += 2; let n = 0;
      for (let i = 0; i < CELLS; i++) {
        const v = trail[i] & 255;
        if (full ? v !== 0 : v !== sTrail[i]) { dv.setUint16(o, i, true); o += 2; buf[o++] = v; n++; }
        sTrail[i] = v;
      }
      dv.setUint16(tc, n, true);
      return buf.slice(0, o);
    };
  }

  // world: { own:Uint8Array, trail:Uint8Array, players:Map, synced, seq, phase, time, zone, mapV }
  function newWorld() { return { own: new Uint8Array(CELLS), trail: new Uint8Array(CELLS), players: new Map(), synced: false, seq: -1, phase: 0, time: 0, zone: 0, mapV: 0, frames: 0 }; }
  function decode(ab, w, now) {
    const b = new Uint8Array(ab), dv = new DataView(ab); let o = 0;
    const kind = b[o++]; const phase = b[o++]; const seq = dv.getUint16(o, true); o += 2;
    w.time = dv.getUint16(o, true) / 10; o += 2; w.zone = dv.getUint16(o, true) / 256; o += 2;
    const n = b[o++], seen = new Set();
    if (phase !== w.phase) { w.players.clear(); w.phase = phase; }           // coordinates mean something else in another phase
    for (let i = 0; i < n; i++) {
      const id = b[o++], x = dv.getUint16(o, true), y = dv.getUint16(o + 2, true); o += 4; const a = b[o++] / 40.5845, f = b[o++];
      let p = w.players.get(id);
      if (!p) { p = { id, x, y, a, f, px: x, py: y, pa: a, t: now, pt: now - 100 }; w.players.set(id, p); }
      else { p.px = p.x; p.py = p.y; p.pa = p.a; p.pt = p.t; p.x = x; p.y = y; p.a = a; p.f = f; p.t = now; }
      seen.add(id);
    }
    if (w.players.size > n) for (const id of [...w.players.keys()]) if (!seen.has(id)) w.players.delete(id);
    const gap = kind === 1 && seq !== ((w.seq + 1) & 65535);
    w.seq = seq; w.frames++;
    if (kind === 2) w.synced = true; else if (gap) w.synced = false;         // missed something: wait for the next whole map
    const runs = dv.getUint16(o, true); o += 2;
    if (kind === 2) {
      let c = 0; for (let r = 0; r < runs; r++) { const v = b[o++], len = b[o++]; w.own.fill(v, c, c + len); c += len; }
      w.trail.fill(0);
    } else if (w.synced) { for (let r = 0; r < runs; r++) { const s = dv.getUint16(o, true), len = b[o + 2], v = b[o + 3]; o += 4; w.own.fill(v, s, s + len); } }
    else o += runs * 4;
    const tn = dv.getUint16(o, true); o += 2;
    if (kind === 2 || w.synced) for (let i = 0; i < tn; i++) { w.trail[dv.getUint16(o, true)] = b[o + 2]; o += 3; }
    if ((runs || tn || kind === 2) && w.synced) w.mapV++;
    return kind;
  }

  window.P = { GN, CELLS, TEAMS, DEPTS, AVATARS, PH, PHN, SPEED, TURN, norm, clean, hash, Encoder, newWorld, decode };
})();
