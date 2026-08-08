const MAX_SPEED = 220; // px/sec, base
const SPRINT_MULT = 1.6;

class Player {
  constructor(id, sessionId, nickname, isHost) {
    this.id = id;                 // current socket id (changes on reconnect)
    this.sessionId = sessionId;   // stable id across reconnects
    this.nickname = nickname || 'Adventurer';
    this.isHost = !!isHost;
    this.ready = false;
    this.x = 1000 + Math.random() * 200 - 100;
    this.y = 1000 + Math.random() * 200 - 100;
    this.facing = 0;
    this.sprinting = false;
    this.score = 0;
    this.coins = 0;
    this.itemsFound = [];
    this.connected = true;
    this.disconnectedAt = null;
    this.lastInputAt = Date.now();
  }

  // Server-authoritative movement integration with basic anti-cheat clamping.
  applyInput(dx, dy, sprinting, dtSeconds) {
    const now = Date.now();
    // clamp dt to avoid huge jumps if client stalls / floods
    const dt = Math.max(0, Math.min(dtSeconds, 0.25));
    this.lastInputAt = now;

    let mx = Number(dx) || 0;
    let my = Number(dy) || 0;
    const mag = Math.hypot(mx, my);
    if (mag > 1) { mx /= mag; my /= mag; } // normalize so diagonal isn't faster

    this.sprinting = !!sprinting;
    const speed = MAX_SPEED * (this.sprinting ? SPRINT_MULT : 1);

    const nextX = this.x + mx * speed * dt;
    const nextY = this.y + my * speed * dt;

    // world bounds (map is 2400x2400)
    this.x = Math.max(40, Math.min(2360, nextX));
    this.y = Math.max(40, Math.min(2360, nextY));

    if (mag > 0.01) this.facing = Math.atan2(my, mx);
  }

  publicState() {
    return {
      id: this.id,
      nickname: this.nickname,
      x: Math.round(this.x),
      y: Math.round(this.y),
      facing: Math.round(this.facing * 100) / 100,
      sprinting: this.sprinting,
      score: this.score,
      isHost: this.isHost,
      ready: this.ready,
      connected: this.connected
    };
  }
}

module.exports = Player;
module.exports.MAX_SPEED = MAX_SPEED;
