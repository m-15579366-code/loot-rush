# LOOT RUSH — Multiplayer Browser Loot Game

Real-time multiplayer loot-collection game. **Genuine client-server multiplayer** using
Node.js + Socket.io — not bots, not fake simulation. Two different browsers/devices
connecting to the same running server will see each other move, open chests, and
compete for score in real time.

This has been **smoke-tested**: two independent socket connections joining the same
room, syncing lobby state, starting a match together, and observing each other's
live movement through the authoritative server.

---

## 1. What's included (working now)

- Real-time multiplayer via Socket.io (WebSocket), authoritative server
- Main menu → Quick Match / Create Room / Join Room (room codes)
- Lobby with player list, ready status, host indicator, countdown
- Server-authoritative player movement (desktop WASD+Shift+E, mobile joystick)
- Procedurally placed chests per match (5 rarity-linked chest tiers)
- Server-side loot rolls (rarity → value), server-validated chest opening
  (proximity check + can't double-open the same chest)
- Live score, mini leaderboard, timer, mini-map
- Random in-match events (Double Loot, Golden Chest Rain, Speed Boost) broadcast to all players
- Match end → server computes final ranking → results screen with podium
- Disconnect/reconnect (30s grace period, session persisted in `localStorage`)
- Basic anti-cheat: server clamps movement speed and owns all scoring; client never
  reports its own score
- Basic chat with simple rate-limit anti-spam
- Responsive UI (desktop + mobile touch controls)

## 2. What's simplified or not yet built

Being upfront so you're not surprised:

- **No persistent database yet.** Player progress (XP, coins, inventory, cosmetics)
  lives only in server memory for the current match/session — it resets on server
  restart. Section 31 in your spec (accounts, statistics, achievements) needs a real
  DB (Postgres/Mongo) wired into the server; I can add this next.
- **No shop, equipment/inventory persistence, quests, or achievements yet** — the
  scoring/loot/rarity engine they'd sit on top of is built and working, but the
  economy layer itself isn't implemented.
- **No boss events yet** — regular random events (double loot, golden rain, speed
  boost) are implemented; the boss fight/health-bar/coop system is not.
- **Map is a grid/canvas world with chests, not hand-authored biome art** (forest/
  desert/ruins/village art assets). Adding real tile art or a sprite-based renderer
  is a follow-up.
- **Audio/particle polish** (chest sounds, music, victory fireworks) not yet added.
- Uses in-memory rooms — fine for hundreds of concurrent players on one server
  process; horizontal scaling across multiple server instances would need a
  Socket.io Redis adapter (mentioned below).

None of this is fake — the multiplayer core is real and solid. These are the next
layers to build on top of it.

---

## 3. Run it locally (2 minutes)

Requirements: [Node.js](https://nodejs.org) 18+ installed.

```bash
cd loot-rush
npm install
npm start
```

You'll see:
```
Loot Rush server listening on http://localhost:3000
```

Open **http://localhost:3000** in your browser. To test real multiplayer on your
own machine, open a **second browser window/tab** (or a different browser, or your
phone on the same Wi-Fi using `http://<your-computer's-LAN-IP>:3000`) — pick
"Quick Match" on both, and you'll see both players in the same lobby and match.

To find your LAN IP: on Mac/Linux run `ipconfig getifaddr en0` or `hostname -I`; on
Windows run `ipconfig` and look for IPv4 Address.

## 4. Deploy so friends can join from anywhere

Since this needs a long-lived server process (not just static hosting), use a
platform that runs Node.js continuously. Free/cheap options that work well with
Socket.io:

**Render.com** (simplest):
1. Push this folder to a GitHub repo.
2. On Render: New → Web Service → connect the repo.
3. Build command: `npm install`. Start command: `npm start`.
4. Deploy. Render gives you a public URL like `https://loot-rush.onrender.com` —
   share that with friends.

**Railway.app** / **Fly.io** work the same way (connect repo, it detects Node.js,
runs `npm start`).

Important for production:
- In `server/index.js`, change `cors: { origin: '*' }` to your actual deployed
  domain once you have it, to prevent other sites from connecting to your server.
- If you outgrow a single server instance (100s+ concurrent players), add the
  [`@socket.io/redis-adapter`](https://socket.io/docs/v4/redis-adapter/) so
  multiple server instances can share room state.

## 5. Project structure

```
loot-rush/
  server/
    index.js          # Express + Socket.io wiring, room manager, socket event handlers
    game/
      Room.js          # room/lobby/match state machine, chest generation, events, results
      Player.js        # authoritative per-player movement + anti-cheat clamping
      LootTable.js      # rarity odds, values, chest-tier tables (server-only, never sent raw to client)
  public/
    index.html         # all screens: loading, menu, lobby, game, results
    style.css
    js/
      network.js       # socket.io client wrapper / event bus
      ui.js             # DOM rendering for HUD, lobby, results
      game.js            # canvas rendering, camera, input (keyboard + mobile joystick), minimap
      main.js            # wires network events to UI/game screens
  package.json
```

## 6. Next steps I can build for you

Tell me which to prioritize and I'll build it into this same codebase:
1. Real database (Postgres via Prisma, or MongoDB) for persistent accounts/XP/inventory
2. Shop + cosmetics + equipment system
3. Daily quests + achievements
4. Boss events with health bars and co-op rewards
5. Sound effects + music + more visual polish (particles, chest glow animation, victory fireworks)
6. Better map art (biome zones, props, secret areas) instead of the grid canvas
