// Tiny room transport for the big-screen host and the phone controllers.
// Default: PeerJS (free public signalling server) -> direct WebRTC data channels, host = the big-screen tab.
// ?net=bc : BroadcastChannel, same browser only (for testing with no internet).
// TURN fallback: /api/turn hands out short-lived Cloudflare TURN credentials, so phones that cannot reach the
// laptop directly (corporate Wi-Fi, 4G carrier NAT) relay over port 443. ?relay=1 forces TURN (for testing).
(function () {
  const q = new URLSearchParams(location.search);
  const MODE = q.get('net') === 'bc' ? 'bc' : 'peer';
  const PREFIX = 'kz27-yield-';
  const STUN = [{ urls: 'stun:stun.cloudflare.com:3478' }, { urls: 'stun:stun.l.google.com:19302' }];
  const ICE = { iceServers: STUN.slice() };
  if (q.get('relay') === '1') ICE.iceTransportPolicy = 'relay';
  let turn = 'off';
  const here = document.currentScript && document.currentScript.src;
  const iceReady = MODE !== 'peer' || !here || !/^https?:/.test(here) ? Promise.resolve() : (async () => {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), 5000);
    try {
      const r = await fetch(new URL('../api/turn', here), { signal: ac.signal, cache: 'no-store' }), j = await r.json();
      const list = (j.iceServers || []).filter(x => x && x.urls);
      if (list.length) { ICE.iceServers = list.concat(STUN); turn = 'on'; } else turn = j.note || 'off';
    } catch (e) { turn = 'unreachable'; } finally { clearTimeout(t); }
  })();
  const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const newCode = () => Array.from({ length: 4 }, () => ALPHA[Math.floor(Math.random() * ALPHA.length)]).join('');

  // ---------- host ----------
  function host(code, h) {
    const api = { code, status: 'connecting', send() {}, sendAll() {}, count: 0 };
    if (MODE === 'bc') {
      const ch = new BroadcastChannel(PREFIX + code), seen = new Set();
      api.status = 'ready'; setTimeout(() => h.onReady && h.onReady(code), 0);
      ch.onmessage = e => {
        const m = e.data; if (!m || m.to) return;
        if (m.bye) { if (seen.delete(m.from)) { api.count = seen.size; h.onLeave(m.from); } return; }
        if (!seen.has(m.from)) { seen.add(m.from); api.count = seen.size; }
        h.onMsg(m.from, m.d);
      };
      api.send = (cid, d) => ch.postMessage({ to: cid, d });
      return api;
    }
    const conns = new Map();
    let peer, tries = 0;
    const start = () => {
      peer = new Peer(PREFIX + code, { config: ICE, debug: 0 });
      peer.on('open', () => { api.status = 'ready'; tries = 0; h.onReady && h.onReady(code); });
      peer.on('error', err => {
        if (err.type === 'unavailable-id') {
          // an old tab (or a just-reloaded one) still holds this code: wait, then give up and take a new code
          peer.destroy(); tries++;
          if (tries > 3) { code = newCode(); api.code = code; tries = 0; }
          setTimeout(start, 2500);
        } else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(err.type)) {
          api.status = 'offline'; const me = peer; setTimeout(() => { if (me === peer && !me.destroyed && me.disconnected) try { me.reconnect(); } catch (e) { } else if (me.destroyed) start(); }, 2000);
        }
        h.onError && h.onError(err.type);
      });
      peer.on('disconnected', () => { api.status = 'offline'; const me = peer; setTimeout(() => { if (me === peer && !me.destroyed && me.disconnected) try { me.reconnect(); } catch (e) { } }, 1500); });
      peer.on('connection', conn => {
        conn.on('open', () => { conns.set(conn.peer, conn); api.count = conns.size; });
        conn.on('data', d => h.onMsg(conn.peer, d));
        const gone = () => { if (conns.get(conn.peer) === conn) { conns.delete(conn.peer); api.count = conns.size; h.onLeave(conn.peer); } };
        conn.on('close', gone); conn.on('error', gone);
      });
    };
    iceReady.then(start);
    api.send = (cid, d) => { const c = conns.get(cid); if (c && c.open) try { c.send(d); } catch (e) { } };
    return api;
  }

  // ---------- phone ----------
  function join(code, h) {
    const api = { open: false, send() {} };
    if (MODE === 'bc') {
      const ch = new BroadcastChannel(PREFIX + code), me = 'bc-' + Math.random().toString(36).slice(2, 9);
      ch.onmessage = e => { const m = e.data; if (m && m.to === me) h.onMsg(m.d); };
      api.send = d => ch.postMessage({ from: me, d });
      addEventListener('pagehide', () => ch.postMessage({ from: me, bye: 1 }));
      setTimeout(() => { api.open = true; h.onOpen(); }, 50);
      return api;
    }
    let peer, conn, timer;
    const connect = () => {
      clearTimeout(timer);
      if (!peer || peer.destroyed) {
        peer = new Peer({ config: ICE, debug: 0 });
        peer.on('open', dial);
        peer.on('error', err => { h.onStatus && h.onStatus(err.type); if (err.type === 'peer-unavailable') retry(2500); else if (!api.open) retry(3000); });
        peer.on('disconnected', () => { const me = peer; setTimeout(() => { if (me === peer && !me.destroyed && me.disconnected) try { me.reconnect(); } catch (e) { } }, 1500); });
      } else if (peer.open) dial();
    };
    const dial = () => {
      if (conn) try { conn.close(); } catch (e) { }
      conn = peer.connect(PREFIX + code, { serialization: 'json', reliable: true });
      const t0 = setTimeout(() => { if (!api.open) { h.onStatus && h.onStatus('timeout'); retry(500); } }, 15000);
      conn.on('open', () => { clearTimeout(t0); api.open = true; h.onOpen(); route(conn); });
      conn.on('data', d => h.onMsg(d));
      conn.on('close', () => { if (api.open) { api.open = false; h.onClose && h.onClose(); } retry(1500); });
    };
    // which path did ICE pick? 'direct' (host/srflx) or 'relay' (TURN)
    const route = async c => {
      try {
        const st = await c.peerConnection.getStats(); let pair = null;
        st.forEach(x => { if (x.type === 'transport' && x.selectedCandidatePairId) pair = st.get(x.selectedCandidatePairId); });
        if (!pair) st.forEach(x => { if (x.type === 'candidate-pair' && x.nominated && x.state === 'succeeded') pair = x; });
        const lc = pair && st.get(pair.localCandidateId); api.via = lc ? (lc.candidateType === 'relay' ? 'relay' : 'direct') : '?';
      } catch (e) { api.via = '?'; }
      h.onRoute && h.onRoute(api.via);
    };
    const retry = ms => { clearTimeout(timer); timer = setTimeout(connect, ms); };
    iceReady.then(connect);
    api.send = d => { if (conn && conn.open) try { conn.send(d); } catch (e) { } };
    return api;
  }

  window.Net = { host, join, newCode, MODE, turn: () => turn, ready: iceReady };
})();
