# Kaizen CNY Party Games 🧨

Big-screen party games for a Kaizen kick-off event of about 60 people, themed **Chinese New Year × silicon wafer**.
Everyone plays from their own phone: scan a QR code, type a nickname, play. No app, no login, free to host.

**▶ [Play online: Firecracker Yield](https://kaizen-cny-games.vercel.app/yield-online.html)** (open it on the laptop that drives the projector) · **[All 5 demos](https://kaizen-cny-games.vercel.app)** · **[Admin view of all arenas](https://kaizen-cny-games.vercel.app/admin.html)**

<p align="center">
  <img src="shots/online_host_lobby.png" width="49%" alt="Big screen lobby: QR code, room code, and the four random teams"/>
  <img src="shots/online_host_play.png" width="49%" alt="Big screen during a round: four teams painting territory on a wafer, live leaderboard and event feed"/>
</p>
<p align="center">
  <img src="shots/online_phone_lobby.png" width="19%" alt="Phone: you are in team Dragon"/>
  <img src="shots/online_phone_play.png" width="19%" alt="Phone: map around you, drag to steer"/>
  <img src="shots/online_phone_end.png" width="19%" alt="Phone: round result per team"/>
</p>

## Firecracker Yield (playable online)

A paper.io-style territory game for four teams. Leave your team's colour, draw a loop and come back home: every die inside the loop becomes yours. If you cross an enemy's trail, you cut them off. The wafer edge slowly disappears ("edge exclusion"). The team score is its **% yield** of the wafer that is left.

How it works:
- The big-screen browser tab **is the game server**. It runs the game and draws it, with an admin panel showing the leaderboard and who did what.
- Phones connect straight to it over **WebRTC**. The free [PeerJS](https://peerjs.com) cloud server is only used to find each other, so there is no backend, database or account.
- Players are put into **random teams, split evenly into 4**. The host can reshuffle with one key.
- A phone that drops or refreshes comes back as the same player, with the same team and the same score.
- Each phone gets a run-length-encoded map of the area around the player 5 times a second, and sends back only a steering angle.
- Host keys: `Space` starts the round, `R` reshuffles teams, `B` adds 4 bots (so you can test alone), `F` goes full screen.

## The five game ideas

| # | Game | Style | Status |
|---|------|-------|--------|
| 1 | Wafer Dragon | slither, cut each other off | bot demo |
| 2 | Wafer Eater | agar.io, eat the 7 wastes (muda) | bot demo |
| 3 | Cleanroom Sumo | push others off the raised floor as tiles drop | bot demo |
| 4 | Firecracker Yield | paper.io, 4 teams, score = % yield | **playable online** |
| 5 | Nian Is Watching | red light / green light down the fab line, ANDON | bot demo |

Every game has an admin view: the whole arena on the left, and time, players left, the leaderboard and a live "who did what" feed on the right. `admin.html` shows all five arenas at once.

## Run it

These are plain static files: HTML and Canvas 2D, with no build step and no dependencies to install. The font is bundled, so the demos also open offline.

```sh
npx serve .          # or any static server; open /yield-online.html
```

Tests use headless Edge driven over raw CDP (Node 24, no puppeteer):

```sh
node tools/online-test.mjs                          # 1 host + 4 phones, real PeerJS/WebRTC
NET=bc node tools/online-test.mjs                   # same browser only, no internet needed
BASE=https://kaizen-cny-games.vercel.app/ PHONES=8 node tools/online-test.mjs   # test the live site
node tools/shot.mjs 1-wafer-dragon.html:0,60,140    # screenshots of the demos
```

## Limits

- Only Firecracker Yield is playable online. The other four are animated demos played by bots.
- It has been tested with simulated phones in a browser (up to 8 plus bots), not yet with 60 real phones.
- WebRTC needs Wi-Fi that allows peer-to-peer traffic. Some corporate networks block it, so try 2 or 3 phones at the venue first.
- The big-screen tab has to stay open and in front, because it is the server.

Third-party code and fonts: see [THIRD_PARTY.md](THIRD_PARTY.md).
