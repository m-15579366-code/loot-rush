const { nanoid } = require('nanoid');
const Player = require('./Player');
const { CHEST_TYPES, rollLoot } = require('./LootTable');

const MATCH_DURATION_MS = 5 * 60 * 1000; // 5 minutes
const COUNTDOWN_MS = 5000;
const MIN_PLAYERS_TO_FORCE_START = 2; // quick match will auto-start once this many are ready, or host starts manually
const RECONNECT_GRACE_MS = 30000;
const CHEST_COUNT = 60;
const MAP_SIZE = 2400;

const CHEST_TYPE_WEIGHTS = [
  ['wooden', 45], ['silver', 30], ['golden', 15], ['epic', 8], ['mythic', 2]
];

function pickChestType() {
  const total = CHEST_TYPE_WEIGHTS.reduce((a, [, w]) => a + w, 0);
  let roll = Math.random() * total;
  for (const [type, w] of CHEST_TYPE_WEIGHTS) {
    if (roll < w) return type;
    roll -= w;
  }
  return 'wooden';
}

const EVENT_TYPES = [
  { key: 'double_loot', label: '💰 DOUBLE LOOT EVENT!', durationMs: 20000, valueMultiplier: 2 },
  { key: 'golden_rain', label: '✨ GOLDEN CHEST EVENT!', durationMs: 20000, valueMultiplier: 1, spawnGolden: true },
  { key: 'speed_boost', label: '⚡ SPEED BOOST EVENT!', durationMs: 15000, valueMultiplier: 1 }
];

class Room {
  constructor(code, io, isQuickMatch = false) {
    this.code = code;
    this.io = io;
    this.isQuickMatch = isQuickMatch;
    this.players = new Map();       // sessionId -> Player
    this.chests = new Map();        // chestId -> chest data
    this.state = 'lobby';           // lobby | countdown | playing | results
    this.matchEndsAt = null;
    this.countdownEndsAt = null;
    this.activeEvent = null;
    this.eventEndsAt = null;
    this.valueMultiplier = 1;
    this.loopHandle = null;
    this.lastTick = Date.now();
    this.createdAt = Date.now();
  }

  get playerCount() {
    return [...this.players.values()].filter(p => p.connected).length;
  }

  isEmpty() {
    return this.players.size === 0;
  }

  addPlayer(sessionId, socketId, nickname) {
    let player = this.players.get(sessionId);
    if (player) {
      // reconnect
      player.id = socketId;
      player.connected = true;
      player.disconnectedAt = null;
      return player;
    }
    const isHost = this.players.size === 0;
    player = new Player(socketId, sessionId, nickname, isHost);
    this.players.set(sessionId, player);
    return player;
  }

  removePlayerBySocket(socketId) {
    for (const player of this.players.values()) {
      if (player.id === socketId) {
        player.connected = false;
        player.disconnectedAt = Date.now();
        return player;
      }
    }
    return null;
  }

  purgeStaleDisconnects() {
    const now = Date.now();
    for (const [sid, player] of this.players.entries()) {
      if (!player.connected && player.disconnectedAt && now - player.disconnectedAt > RECONNECT_GRACE_MS) {
        const wasHost = player.isHost;
        this.players.delete(sid);
        if (wasHost) this.reassignHost();
      }
    }
  }

  reassignHost() {
    const next = [...this.players.values()].find(p => p.connected);
    if (next) next.isHost = true;
  }

  generateChests() {
    this.chests.clear();
    for (let i = 0; i < CHEST_COUNT; i++) {
      const id = nanoid(8);
      const type = pickChestType();
      this.chests.set(id, {
        id,
        type,
        x: 80 + Math.random() * (MAP_SIZE - 160),
        y: 80 + Math.random() * (MAP_SIZE - 160),
        opened: false,
        openingBy: null
      });
    }
  }

  spawnExtraChests(type, count) {
    for (let i = 0; i < count; i++) {
      const id = nanoid(8);
      this.chests.set(id, {
        id,
        type,
        x: 80 + Math.random() * (MAP_SIZE - 160),
        y: 80 + Math.random() * (MAP_SIZE - 160),
        opened: false,
        openingBy: null
      });
    }
  }

  chestSnapshot() {
    return [...this.chests.values()].map(c => ({
      id: c.id, type: c.type, x: Math.round(c.x), y: Math.round(c.y), opened: c.opened
    }));
  }

  lobbySnapshot() {
    return {
      code: this.code,
      state: this.state,
      players: [...this.players.values()].map(p => p.publicState()),
      isQuickMatch: this.isQuickMatch
    };
  }

  broadcastLobby() {
    this.io.to(this.code).emit('lobby_update', this.lobbySnapshot());
  }

  allReady() {
    const connected = [...this.players.values()].filter(p => p.connected);
    return connected.length >= MIN_PLAYERS_TO_FORCE_START && connected.every(p => p.ready || p.isHost === false ? p.ready : p.ready);
  }

  tryStartCountdown() {
    if (this.state !== 'lobby') return;
    const connected = [...this.players.values()].filter(p => p.connected);
    if (connected.length < MIN_PLAYERS_TO_FORCE_START) return;
    if (!connected.every(p => p.ready)) return;
    this.state = 'countdown';
    this.countdownEndsAt = Date.now() + COUNTDOWN_MS;
    this.io.to(this.code).emit('countdown_start', { endsAt: this.countdownEndsAt });
    this.broadcastLobby();
    this.startLoop();
  }

  forceStart(hostSessionId) {
    const host = this.players.get(hostSessionId);
    if (!host || !host.isHost) return false;
    if (this.state !== 'lobby') return false;
    if (this.playerCount < 1) return false;
    this.state = 'countdown';
    this.countdownEndsAt = Date.now() + COUNTDOWN_MS;
    this.io.to(this.code).emit('countdown_start', { endsAt: this.countdownEndsAt });
    this.broadcastLobby();
    this.startLoop();
    return true;
  }

  beginMatch() {
    this.state = 'playing';
    this.generateChests();
    this.matchEndsAt = Date.now() + MATCH_DURATION_MS;
    for (const p of this.players.values()) {
      p.score = 0;
      p.itemsFound = [];
    }
    this.io.to(this.code).emit('match_start', {
      endsAt: this.matchEndsAt,
      chests: this.chestSnapshot(),
      mapSize: MAP_SIZE
    });
    this.scheduleNextEvent();
  }

  scheduleNextEvent() {
    const delay = 25000 + Math.random() * 30000;
    this.eventTimeout = setTimeout(() => {
      if (this.state !== 'playing') return;
      this.triggerRandomEvent();
      this.scheduleNextEvent();
    }, delay);
  }

  triggerRandomEvent() {
    const evt = EVENT_TYPES[Math.floor(Math.random() * EVENT_TYPES.length)];
    this.activeEvent = evt.key;
    this.valueMultiplier = evt.valueMultiplier;
    this.eventEndsAt = Date.now() + evt.durationMs;
    if (evt.spawnGolden) this.spawnExtraChests('golden', 6);
    this.io.to(this.code).emit('event_start', {
      key: evt.key, label: evt.label, endsAt: this.eventEndsAt,
      chests: evt.spawnGolden ? this.chestSnapshot() : undefined
    });
    setTimeout(() => {
      if (this.activeEvent === evt.key) {
        this.activeEvent = null;
        this.valueMultiplier = 1;
        this.io.to(this.code).emit('event_end', { key: evt.key });
      }
    }, evt.durationMs);
  }

  handleInput(sessionId, dx, dy, sprinting) {
    const player = this.players.get(sessionId);
    if (!player || !player.connected || this.state !== 'playing') return;
    const now = Date.now();
    const dt = (now - (player._lastInputTs || now)) / 1000;
    player._lastInputTs = now;
    player.applyInput(dx, dy, sprinting, dt || 0.05);
  }

  handleOpenChest(sessionId, chestId) {
    const player = this.players.get(sessionId);
    if (!player || !player.connected || this.state !== 'playing') return null;
    const chest = this.chests.get(chestId);
    if (!chest || chest.opened || chest.openingBy) return null;

    const dist = Math.hypot(player.x - chest.x, player.y - chest.y);
    if (dist > 90) return null; // server-side proximity check, ignore distant client claims

    chest.openingBy = sessionId;
    chest.opened = true;

    const loot = rollLoot(chest.type, this.valueMultiplier);
    player.score += loot.value;
    player.coins += Math.round(loot.value * 0.4);
    player.itemsFound.push(loot);

    const payload = {
      chestId,
      openedBy: player.nickname,
      loot,
      newScore: player.score
    };
    this.io.to(this.code).emit('chest_opened', payload);
    return payload;
  }

  tick() {
    const now = Date.now();
    this.lastTick = now;

    if (this.state === 'countdown' && now >= this.countdownEndsAt) {
      this.beginMatch();
    }

    if (this.state === 'playing') {
      // broadcast world state at loop cadence
      this.io.to(this.code).emit('world_update', {
        players: [...this.players.values()].filter(p => p.connected).map(p => p.publicState()),
        timeLeftMs: Math.max(0, this.matchEndsAt - now),
        leaderboard: this.miniLeaderboard()
      });
      if (now >= this.matchEndsAt) {
        this.endMatch();
      }
    }

    this.purgeStaleDisconnects();
  }

  miniLeaderboard() {
    return [...this.players.values()]
      .filter(p => p.connected)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map(p => ({ nickname: p.nickname, score: p.score }));
  }

  endMatch() {
    this.state = 'results';
    clearTimeout(this.eventTimeout);
    const ranked = [...this.players.values()]
      .sort((a, b) => b.score - a.score)
      .map((p, i) => ({
        rank: i + 1,
        nickname: p.nickname,
        score: p.score,
        coins: p.coins,
        bestItem: p.itemsFound.sort((a, b) => b.value - a.value)[0] || null,
        itemsFound: p.itemsFound.length
      }));
    this.io.to(this.code).emit('match_results', { ranked });

    for (const p of this.players.values()) {
      p.ready = false;
    }
    setTimeout(() => {
      if (this.state === 'results') {
        this.state = 'lobby';
        this.broadcastLobby();
      }
    }, 8000);
  }

  startLoop() {
    if (this.loopHandle) return;
    this.loopHandle = setInterval(() => this.tick(), 100); // 10Hz authoritative broadcast
  }

  stopLoop() {
    if (this.loopHandle) {
      clearInterval(this.loopHandle);
      this.loopHandle = null;
    }
    clearTimeout(this.eventTimeout);
  }
}

module.exports = Room;
module.exports.MATCH_DURATION_MS = MATCH_DURATION_MS;
