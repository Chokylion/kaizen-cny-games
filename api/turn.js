// GET /api/turn -> { iceServers: [...] } so phones that cannot reach the laptop directly can relay through TURN.
// Set ONE of these in the Vercel project (Settings -> Environment Variables), then redeploy:
//   A) Metered / Open Relay (free 20 GB a month, no card):  METERED_DOMAIN = yourapp.metered.live   METERED_API_KEY = ...
//   B) any TURN with a fixed login (e.g. ExpressTURN):        TURN_URLS = turn:host:3478,turns:host:443   TURN_USER = ...   TURN_PASS = ...
//   C) Cloudflare TURN (paid):                                TURN_KEY_ID = ...   TURN_KEY_API_TOKEN = ...
// With none set it returns { iceServers: [] } and the game uses STUN only (direct connections).
let cache = null; // { at, body } -- reuse credentials for 30 min so a room of 60 phones costs one API call

const send = (res, obj) => { res.setHeader('Cache-Control', 'no-store'); res.setHeader('Content-Type', 'application/json'); res.status(200).end(typeof obj === 'string' ? obj : JSON.stringify(obj)); };

module.exports = async (req, res) => {
  const E = process.env;
  if (E.TURN_URLS && E.TURN_USER && E.TURN_PASS) {
    return send(res, { iceServers: [{ urls: E.TURN_URLS.split(',').map(s => s.trim()).filter(Boolean), username: E.TURN_USER, credential: E.TURN_PASS }], via: 'static' });
  }
  if (cache && Date.now() - cache.at < 30 * 60e3) return send(res, cache.body);
  try {
    let list = null, via = '';
    if (E.METERED_DOMAIN && E.METERED_API_KEY) {
      const host = E.METERED_DOMAIN.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
      const r = await fetch(`https://${host}/api/v1/turn/credentials?apiKey=${encodeURIComponent(E.METERED_API_KEY)}`);
      if (!r.ok) return send(res, { iceServers: [], note: 'Metered error ' + r.status });
      const j = await r.json(); list = Array.isArray(j) ? j : j.iceServers || []; via = 'metered';
    } else if (E.TURN_KEY_ID && E.TURN_KEY_API_TOKEN) {
      const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(E.TURN_KEY_ID)}/credentials/generate-ice-servers`, {
        method: 'POST', headers: { Authorization: `Bearer ${E.TURN_KEY_API_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: 21600 }),
      });
      if (!r.ok) return send(res, { iceServers: [], note: 'Cloudflare error ' + r.status });
      const j = await r.json(); list = Array.isArray(j.iceServers) ? j.iceServers : j.iceServers ? [j.iceServers] : []; via = 'cloudflare';
    } else return send(res, { iceServers: [], note: 'TURN not configured' });
    const body = JSON.stringify({ iceServers: list.filter(x => x && x.urls), via });
    cache = { at: Date.now(), body };
    send(res, body);
  } catch (e) {
    send(res, { iceServers: [], note: 'TURN fetch failed' });
  }
};
