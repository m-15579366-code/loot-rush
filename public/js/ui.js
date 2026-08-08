const UI = (() => {
  const RARITY_COLOR = {
    COMMON: '#b7b7b7', UNCOMMON: '#4caf50', RARE: '#3d8bff',
    EPIC: '#b24bff', LEGENDARY: '#ffb020', MYTHIC: '#ff3d6e'
  };

  function showScreen(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.getElementById(id).classList.add('active');
  }

  function renderLobby(data, myId) {
    document.getElementById('lobby-code').textContent = data.isQuickMatch ? 'QUICK' : data.code;
    document.getElementById('lobby-count').textContent = `${data.players.length}/30`;
    const list = document.getElementById('lobby-players');
    list.innerHTML = '';
    data.players.forEach(p => {
      const row = document.createElement('div');
      row.className = 'lobby-player';
      row.innerHTML = `
        <div class="avatar">${(p.nickname || '?').slice(0, 2).toUpperCase()}</div>
        <div class="name">${p.isHost ? '<span class="host-tag">HOST</span>' : ''}${escapeHtml(p.nickname)}${!p.connected ? ' (reconnecting…)' : ''}</div>
        <div class="ready-tag ${p.ready ? 'yes' : 'no'}">${p.ready ? 'READY' : 'NOT READY'}</div>
      `;
      list.appendChild(row);
    });

    const hostBtn = document.getElementById('btn-host-start');
    const amIHost = data.players.some(p => p.isHost && p.id === myId);
    hostBtn.classList.toggle('hidden', !amIHost);
  }

  function escapeHtml(str) {
    const d = document.createElement('div');
    d.textContent = str || '';
    return d.innerHTML;
  }

  function showCountdown(seconds) {
    const el = document.getElementById('countdown-banner');
    el.classList.remove('hidden');
    el.textContent = seconds > 0 ? `Starting in ${seconds}...` : 'GO!';
  }
  function hideCountdown() {
    document.getElementById('countdown-banner').classList.add('hidden');
  }

  function updateTimer(msLeft) {
    const total = Math.max(0, Math.ceil(msLeft / 1000));
    const m = String(Math.floor(total / 60)).padStart(2, '0');
    const s = String(total % 60).padStart(2, '0');
    document.getElementById('hud-timer').textContent = `${m}:${s}`;
  }

  function updatePlayerCount(n) {
    document.getElementById('hud-players').textContent = `${n} alive`;
  }

  function updateScore(score, coins) {
    document.getElementById('hud-score').textContent = score;
    document.getElementById('hud-coins').textContent = coins;
  }

  function updateLeaderboard(rows) {
    const el = document.getElementById('mini-leaderboard');
    el.innerHTML = '<div class="lb-title">TOP PLAYERS</div>' +
      rows.map(r => `<div class="lb-row"><span class="n">${escapeHtml(r.nickname)}</span><span class="s">${r.score}</span></div>`).join('');
  }

  function showEventBanner(label) {
    const el = document.getElementById('event-banner');
    const toast = document.createElement('div');
    toast.className = 'event-toast';
    toast.textContent = label;
    el.appendChild(toast);
    setTimeout(() => toast.remove(), 4500);
  }

  function showInteractPrompt(show) {
    document.getElementById('interact-prompt').classList.toggle('hidden', !show);
  }

  function spawnLootPopup(text, color, screenX, screenY) {
    const layer = document.getElementById('loot-popup-layer');
    const el = document.createElement('div');
    el.className = 'loot-popup';
    el.style.left = screenX + 'px';
    el.style.top = screenY + 'px';
    el.style.color = color;
    el.textContent = text;
    layer.appendChild(el);
    setTimeout(() => el.remove(), 1200);
  }

  function renderResults(ranked) {
    const podium = document.getElementById('podium');
    podium.innerHTML = '';
    const order = [ranked[1], ranked[0], ranked[2]].filter(Boolean);
    const classes = ['silver', 'gold', 'bronze'];
    order.forEach((p, i) => {
      if (!p) return;
      const slot = document.createElement('div');
      slot.className = `podium-slot ${classes[i]}`;
      slot.innerHTML = `<div>#${p.rank}</div><div>${escapeHtml(p.nickname)}</div><div>${p.score}</div>`;
      podium.appendChild(slot);
    });

    const list = document.getElementById('results-list');
    list.innerHTML = ranked.map(p => `
      <div class="result-row">
        <span>#${p.rank} ${escapeHtml(p.nickname)}</span>
        <span>${p.score} pts · ${p.itemsFound} items · +${p.coins} coins</span>
      </div>
    `).join('');
  }

  return {
    showScreen, renderLobby, showCountdown, hideCountdown,
    updateTimer, updatePlayerCount, updateScore, updateLeaderboard,
    showEventBanner, showInteractPrompt, spawnLootPopup, renderResults,
    RARITY_COLOR
  };
})();
