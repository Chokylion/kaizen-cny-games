// GET /api/turn -> { iceServers: [...] } with short-lived Cloudflare TURN credentials.
// The long-term key stays on the server: set TURN_KEY_ID and TURN_KEY_API_TOKEN in the Vercel project
// (Settings -> Environment Variables). Without them it returns { iceServers: [] } and the game falls back to STUN only.
let cache = null; // { at, body }

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');
  const id = process.env.TURN_KEY_ID, token = process.env.TURN_KEY_API_TOKEN;
  if (!id || !token) return res.status(200).end(JSON.stringify({ iceServers: [], note: 'TURN not configured' }));
  // reuse one credential set for 1 hour (it lives 6 hours), so a room of 60 phones costs one API call
  if (cache && Date.now() - cache.at < 3600e3) return res.status(200).end(cache.body);
  try {
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(id)}/credentials/generate-ice-servers`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: 21600 }),
    });
    if (!r.ok) return res.status(200).end(JSON.stringify({ iceServers: [], note: 'TURN error ' + r.status }));
    const j = await r.json();
    const list = Array.isArray(j.iceServers) ? j.iceServers : j.iceServers ? [j.iceServers] : [];
    const body = JSON.stringify({ iceServers: list });
    cache = { at: Date.now(), body };
    res.status(200).end(body);
  } catch (e) {
    res.status(200).end(JSON.stringify({ iceServers: [], note: 'TURN fetch failed' }));
  }
};
