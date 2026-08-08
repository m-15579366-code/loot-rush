const Game = (() => {
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const minimapCanvas = document.getElementById('minimap-canvas');
  const mctx = minimapCanvas.getContext('2d');

  const MAP_SIZE = 2400;
  let myId = null;
  let players = new Map(); // id -> {x,y,targetX,targetY,nickname,score,...}
  let chests = new Map();  // id -> {id,type,x,y,opened}
  let camera = { x: 1200, y: 1200 };
  let nearestChest = null;

  const RARITY_BY_CHEST = {
    wooden: '#b7855c', silver: '#c8cdd6', golden: '#ffd45e', epic: '#b24bff', mythic: '#ff3d6e'
  };

  const keys = {};
  let joystickVec = { x: 0, y: 0 };
  let sprintHeld = false;

  function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    minimapCanvas.width = 140;
    minimapCanvas.height = 140;
  }
  window.addEventListener('resize', resize);
  resize();

  window.addEventListener('keydown', (e) => {
    keys[e.key.toLowerCase()] = true;
    if (e.key === 'Shift') sprintHeld = true;
    if (e.key.toLowerCase() === 'e') tryInteract();
  });
  window.addEventListener('keyup', (e) => {
    keys[e.key.toLowerCase()] = false;
    if (e.key === 'Shift') sprintHeld = false;
  });

  function setupJoystick() {
    const zone = document.getElementById('joystick-zone');
    const stick = document.getElementById('joystick-stick');
    let dragging = false;
    let originX = 0, originY = 0;

    function start(x, y) {
      dragging = true;
      const rect = zone.getBoundingClientRect();
      originX = rect.left + rect.width / 2;
      originY = rect.top + rect.height / 2;
    }
    function move(x, y) {
      if (!dragging) return;
      let dx = x - originX, dy = y - originY;
      const max = 40;
      const dist = Math.hypot(dx, dy);
      if (dist > max) { dx = (dx / dist) * max; dy = (dy / dist) * max; }
      stick.style.transform = `translate(${dx}px, ${dy}px)`;
      joystickVec = { x: dx / max, y: dy / max };
    }
    function end() {
      dragging = false;
      stick.style.transform = 'translate(0,0)';
      joystickVec = { x: 0, y: 0 };
    }

    zone.addEventListener('touchstart', (e) => { start(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
    zone.addEventListener('touchmove', (e) => { move(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
    zone.addEventListener('touchend', end);

    document.getElementById('btn-mobile-interact').addEventListener('touchstart', (e) => { e.preventDefault(); tryInteract(); });
    const sprintBtn = document.getElementById('btn-mobile-sprint');
    sprintBtn.addEventListener('touchstart', () => { sprintHeld = true; });
    sprintBtn.addEventListener('touchend', () => { sprintHeld = false; });
  }

  function tryInteract() {
    if (nearestChest) Network.openChest(nearestChest.id);
  }

  function keyboardVector() {
    let x = 0, y = 0;
    if (keys['w'] || keys['arrowup']) y -= 1;
    if (keys['s'] || keys['arrowdown']) y += 1;
    if (keys['a'] || keys['arrowleft']) x -= 1;
    if (keys['d'] || keys['arrowright']) x += 1;
    return { x, y };
  }

  let inputLoopHandle = null;
  function startInputLoop() {
    inputLoopHandle = setInterval(() => {
      const kb = keyboardVector();
      const jx = kb.x !== 0 || kb.y !== 0 ? kb.x : joystickVec.x;
      const jy = kb.x !== 0 || kb.y !== 0 ? kb.y : joystickVec.y;
      if (jx !== 0 || jy !== 0 || sprintHeld) {
        Network.sendInput(jx, jy, sprintHeld);
      }
    }, 50); // 20Hz input send
  }
  function stopInputLoop() {
    clearInterval(inputLoopHandle);
  }

  function init(mySocketId, chestList) {
    myId = mySocketId;
    chests.clear();
    (chestList || []).forEach(c => chests.set(c.id, c));
    setupJoystick();
    startInputLoop();
    requestAnimationFrame(loop);
  }

  function setMyId(id) { myId = id; }

  function updateWorld(serverPlayers) {
    const seen = new Set();
    serverPlayers.forEach(p => {
      seen.add(p.id);
      const existing = players.get(p.id);
      if (existing) {
        existing.targetX = p.x;
        existing.targetY = p.y;
        existing.nickname = p.nickname;
        existing.score = p.score;
        existing.sprinting = p.sprinting;
        existing.facing = p.facing;
      } else {
        players.set(p.id, {
          x: p.x, y: p.y, targetX: p.x, targetY: p.y,
          nickname: p.nickname, score: p.score, facing: p.facing, sprinting: p.sprinting
        });
      }
    });
    for (const id of [...players.keys()]) {
      if (!seen.has(id)) players.delete(id);
    }
    const me = players.get(myId);
    if (me) UI.updateScore(me.score, 0);
  }

  function onChestOpened(chestId) {
    const c = chests.get(chestId);
    if (c) c.opened = true;
  }

  function addChests(list) {
    list.forEach(c => chests.set(c.id, c));
  }

  function findNearestChest() {
    const me = players.get(myId);
    if (!me) return null;
    let best = null, bestDist = 90;
    for (const c of chests.values()) {
      if (c.opened) continue;
      const d = Math.hypot(c.x - me.x, c.y - me.y);
      if (d < bestDist) { bestDist = d; best = c; }
    }
    return best;
  }

  function worldToScreen(x, y) {
    return {
      x: canvas.width / 2 + (x - camera.x),
      y: canvas.height / 2 + (y - camera.y)
    };
  }

  function drawBackground() {
    ctx.fillStyle = '#1a1533';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // simple parallax grid for a sense of a big world
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 1;
    const gridSize = 80;
    const offsetX = -(camera.x % gridSize);
    const offsetY = -(camera.y % gridSize);
    for (let x = offsetX; x < canvas.width; x += gridSize) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke();
    }
    for (let y = offsetY; y < canvas.height; y += gridSize) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke();
    }
  }

  function drawChest(c) {
    const pos = worldToScreen(c.x, c.y);
    if (pos.x < -60 || pos.x > canvas.width + 60 || pos.y < -60 || pos.y > canvas.height + 60) return;
    const color = RARITY_BY_CHEST[c.type] || '#b7855c';
    if (!c.opened) {
      ctx.save();
      ctx.shadowColor = color;
      ctx.shadowBlur = 18;
      ctx.fillStyle = color;
      ctx.fillRect(pos.x - 14, pos.y - 10, 28, 20);
      ctx.fillStyle = 'rgba(0,0,0,.25)';
      ctx.fillRect(pos.x - 14, pos.y - 10, 28, 6);
      ctx.restore();
    } else {
      ctx.fillStyle = 'rgba(255,255,255,.08)';
      ctx.fillRect(pos.x - 14, pos.y - 6, 28, 12);
    }
  }

  function drawPlayer(p, isMe) {
    const pos = worldToScreen(p.x, p.y);
    ctx.save();
    ctx.fillStyle = isMe ? '#ffb020' : '#3d8bff';
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 14, 0, Math.PI * 2);
    ctx.fill();
    if (p.sprinting) {
      ctx.strokeStyle = 'rgba(255,255,255,.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 20, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#fff';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(p.nickname || '', pos.x, pos.y - 22);
    ctx.restore();
  }

  function drawMinimap() {
    mctx.clearRect(0, 0, 140, 140);
    mctx.fillStyle = 'rgba(0,0,0,.2)';
    mctx.fillRect(0, 0, 140, 140);
    const scale = 140 / MAP_SIZE;
    chests.forEach(c => {
      if (c.opened) return;
      mctx.fillStyle = RARITY_BY_CHEST[c.type] || '#b7855c';
      mctx.fillRect(c.x * scale - 1, c.y * scale - 1, 3, 3);
    });
    const me = players.get(myId);
    if (me) {
      mctx.fillStyle = '#ffb020';
      mctx.beginPath();
      mctx.arc(me.x * scale, me.y * scale, 3, 0, Math.PI * 2);
      mctx.fill();
    }
  }

  function loop() {
    const me = players.get(myId);
    if (me) {
      // client-side interpolation toward last known server position for smoothness
      me.x += (me.targetX - me.x) * 0.35;
      me.y += (me.targetY - me.y) * 0.35;
      camera.x += (me.x - camera.x) * 0.15;
      camera.y += (me.y - camera.y) * 0.15;
    }
    for (const [id, p] of players) {
      if (id === myId) continue;
      p.x += (p.targetX - p.x) * 0.25;
      p.y += (p.targetY - p.y) * 0.25;
    }

    drawBackground();
    chests.forEach(drawChest);
    for (const [id, p] of players) drawPlayer(p, id === myId);
    drawMinimap();

    nearestChest = findNearestChest();
    UI.showInteractPrompt(!!nearestChest);

    requestAnimationFrame(loop);
  }

  function screenPosForWorld(x, y) {
    return worldToScreen(x, y);
  }

  function myScreenPos() {
    const me = players.get(myId);
    if (!me) return { x: canvas.width / 2, y: canvas.height / 2 };
    return worldToScreen(me.x, me.y);
  }

  function reset() {
    players.clear();
    chests.clear();
    stopInputLoop();
  }

  return {
    init, setMyId, updateWorld, onChestOpened, addChests,
    screenPosForWorld, myScreenPos, reset, startInputLoop, stopInputLoop
  };
})();
