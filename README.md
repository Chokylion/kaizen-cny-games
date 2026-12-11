# Firecracker Yield 🧨

A big-screen territory game for a Kaizen kick-off event of 60+ people, themed **Chinese New Year × silicon wafer**.
Everyone plays from their own phone: scan a QR code, type a name and department, play. No app, no login, free to host.

**▶ [Open the lobby (big screen)](https://kaizen-cny-games.vercel.app/yield-online.html)** · **[Start page](https://kaizen-cny-games.vercel.app)** · phones join by scanning the QR on that screen

<p align="center">
  <img src="shots/online_host_lobby.png" width="49%" alt="Big screen lobby: QR code, room code, and every player as a glass bubble with name, department and team colour"/>
  <img src="shots/online_host_spawn.png" width="49%" alt="Round start: every player gets a small patch of team colour at a random place on the wafer"/>
</p>
<p align="center">
  <img src="shots/online_phone_join.png" width="16%" alt="Phone: name, department, room code"/>
  <img src="shots/online_phone_lobby.png" width="16%" alt="Phone lobby: your team, a mini view of the room, drag to walk"/>
  <img src="shots/online_phone_play.png" width="16%" alt="Phone in a round: the map around you, a small map of the whole wafer, drag to steer"/>
  <img src="shots/online_admin.png" width="24%" alt="Admin page: start, end, shuffle teams, bots, player list"/>
</p>

## The game

A paper.io-style territory game for four teams. Leave your team's colour, draw a loop and come back home: every die inside the loop becomes your team's. Cross an enemy's trail and you cut them off. The wafer edge slowly disappears ("edge exclusion"). The team score is its **% yield** of the wafer that is left.

**How an event runs**

1. Open `yield-online.html` on the laptop that drives the projector. It shows the **lobby**: a QR code, the room code, and everyone who has joined.
2. People scan the QR, type a **name and department**, and appear in the lobby as a glass bubble in their team's colour. They can walk their bubble around from the phone. Teams are random, split evenly into 4.
3. Press **Space** (or START on the admin page). Every player starts on their own small patch of team colour at a **random place** on the wafer.
4. After the round, the results show on the big screen and on every phone. Press Space to go back to the lobby; nobody has to scan again.

**Names and seats**

- A name can be used once per room. If someone else is online with that name, you are asked to change it.
- The phone remembers you (storage and a cookie), so a refresh, a closed tab or a re-scan puts you straight back in your seat.
- If the phone forgot you, type the same name and department again and you get your old seat back, with your team and score.

**Admin page** (`yield-admin.html`, press **A** on the big screen for its QR code and PIN): start, end the round, back to lobby, shuffle teams, add or remove bots, round length, lock the room, move a player to another team, remove a player.

Big-screen keys: `Space` start / back to lobby · `R` shuffle teams · `B` +4 bots · `X` remove bots · `E` end the round · `A` admin QR · `F` full screen.

## How it works

- The big-screen tab **is the game**. It runs the round 60 times a second (on a worker timer, so it keeps going if the tab is not in front) and draws it.
- Phones and the big screen talk through one small **WebSocket relay** (`api/room.js`, a Vercel Function; logic in `lib/room-core.js`). It is ordinary `wss` on port 443, so it works on company Wi-Fi and on 4G. The relay keeps no game state.
- The big screen sends **one compact binary frame to everybody** 10 times a second: all player positions plus only the map cells that changed, and the whole map every 2 seconds (`shared/proto.js`). Frames are about 1 KB, so 100 phones cost the big screen about 10 KB/s each way.
- Each phone keeps the whole 80×80 map, draws the part around you at full frame rate, moves other players smoothly between frames, and predicts your own turning immediately, so steering does not wait for the network.
- Two facts about the hosting shape the networking (`shared/net.js`), both measured on the live site:
  - A new connection can land on **any server instance**. So the big screen keeps probing and holds one connection on every instance it reaches, and a phone that lands where the big screen is not yet present simply connects again.
  - Every connection is **cut about 5 minutes after it opens**. So both sides swap to a fresh connection while waiting in the lobby (new one first, old one closed after), and the big screen renews its own before each round. A round of up to 3 minutes never runs into the cut.
- A phone that drops mid-round is steered by a bot until it is back, usually a second or two.

## Run it

```sh
npm install
npm run dev          # http://127.0.0.1:8787/yield-online.html  (static files + the same relay)
```

Tests use headless Edge driven over raw CDP (Node 22+, no puppeteer). Each one runs against a local server by default, or the live site with `BASE=`:

```sh
node tools/online-test.mjs      # big screen + 6 phones + admin page: 29 checks, screenshots
node tools/loadtest.mjs         # big screen + 100 fake phones: join time, frames per second, bytes
node tools/soak-test.mjs        # 6+ minutes in the lobby (past the 5-minute cut), then a full round
node tools/report-online.mjs    # builds report-online.html from the results
BASE=https://kaizen-cny-games.vercel.app/ node tools/online-test.mjs
```

Deploy: `vercel deploy --prod`. `vercel.json` puts the relay in Singapore (`sin1`).

`4-firecracker-yield.html` is a stand-alone demo of the same game with 60 bots and no network (add `?clean=1` for the arena only).

## Limits

- Tested with real pages in a browser (6 phones) and with 100 simulated phones against the live site. It has not been tried with 60 real phones in one room yet.
- When 100 phones connect in the same second, the host starts more server instances and the slowest phone took about 15 seconds to get in. People arriving over 20 seconds got in within a second or so.
- The big-screen tab has to stay open: it is the game. If it is refreshed, the room code and the players come back by themselves.
- Do not deploy during an event: new connections go to the new version while the old ones stay on the old one.
- The relay runs on Vercel's free plan: connections are cut every 5 minutes (handled as described above) and the plan has monthly usage limits.

Third-party code and fonts: see [THIRD_PARTY.md](THIRD_PARTY.md).
