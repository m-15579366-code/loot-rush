(() => {
  let myId = null;
  let currentNickname = '';

  const TIPS = [
    'Rare chests are usually found in dangerous areas.',
    'Sprint drains no stamina but makes you easier to spot.',
    'Golden Chest Events spawn extra loot across the map — move fast!',
    'The mini-map hides unopened chests until you get close.',
    'Two players can never open the same chest at the same time.'
  ];
  document.getElementById('loading-tip').textContent = TIPS[Math.floor(Math.random() * TIPS.length)];

  // fake asset "loading" bar then go to menu (real assets are just canvas/CSS here)
  let progress = 0;
  const fill = document.getElementById('loading-fill');
  const loadTimer = setInterval(() => {
    progress += 10 + Math.random() * 20;
    fill.style.width = Math.min(100, progress) + '%';
    if (progress >= 100) {
      clearInterval(loadTimer);
      setTimeout(() => UI.showScreen('screen-menu'), 300);
    }
  }, 150);

  Network.on('connect', () => {
    document.getElementById('conn-status').textContent = 'Connected to server';
  });
  Network.on('disconnect', () => {
    document.getElementById('conn-status').textContent = 'Disconnected — reconnecting...';
  });
  Network.on('connect_error', () => {
    document.getElementById('conn-status').textContent = 'Cannot reach server. Check your connection.';
  });

  function getNickname() {
    const val = document.getElementById('nickname-input').value.trim();
    return val || `Player${Math.floor(Math.random() * 9000 + 1000)}`;
  }

  document.getElementById('btn-quick-match').addEventListener('click', () => {
    currentNickname = getNickname();
    Network.quickMatch(currentNickname);
  });
  document.getElementById('btn-create-room').addEventListener('click', () => {
    currentNickname = getNickname();
    Network.createRoom(currentNickname);
  });
  document.getElementById('btn-join-room').addEventListener('click', () => {
    currentNickname = getNickname();
    const code = document.getElementById('join-code-input').value.trim();
    if (!code) {
      document.getElementById('menu-error').textContent = 'Enter a room code first.';
      return;
    }
    Network.joinRoom(currentNickname, code);
  });

  Network.on('join_error', (data) => {
    document.getElementById('menu-error').textContent = data.message;
  });

  Network.on('joined_room', (data) => {
    document.getElementById('menu-error').textContent = '';
    Network.storeSession(data.sessionId);
    myId = data.you.id;
    Game.setMyId(myId);
    UI.showScreen('screen-lobby');
  });

  Network.on('lobby_update', (data) => {
    if (!document.getElementById('screen-lobby').classList.contains('active') &&
        !document.getElementById('screen-results').classList.contains('active')) {
      // still show lobby list if we're mid-transition
    }
    UI.renderLobby(data, myId);
    if (data.state === 'lobby') {
      UI.hideCountdown();
      if (document.getElementById('screen-game').classList.contains('active') ||
          document.getElementById('screen-results').classList.contains('active')) {
        UI.showScreen('screen-lobby');
        Game.reset();
      }
    }
  });

  document.getElementById('btn-ready').addEventListener('click', (e) => {
    const btn = e.currentTarget;
    const isReady = btn.dataset.ready === '1';
    btn.dataset.ready = isReady ? '0' : '1';
    btn.textContent = isReady ? 'READY' : 'CANCEL READY';
    Network.setReady(!isReady);
  });
  document.getElementById('btn-host-start').addEventListener('click', () => {
    Network.hostStart();
  });
  document.getElementById('btn-leave-room').addEventListener('click', () => {
    Network.leaveRoom();
    Game.reset();
    UI.showScreen('screen-menu');
  });

  let countdownInterval = null;
  Network.on('countdown_start', (data) => {
    if (countdownInterval) clearInterval(countdownInterval);
    countdownInterval = setInterval(() => {
      const left = Math.ceil((data.endsAt - Date.now()) / 1000);
      UI.showCountdown(Math.max(0, left));
      if (left <= 0) clearInterval(countdownInterval);
    }, 200);
  });

  Network.on('match_start', (data) => {
    UI.hideCountdown();
    UI.showScreen('screen-game');
    Game.reset();
    Game.setMyId(myId);
    Game.init(myId, data.chests);
  });

  Network.on('world_update', (data) => {
    Game.updateWorld(data.players);
    UI.updateTimer(data.timeLeftMs);
    UI.updatePlayerCount(data.players.length);
    UI.updateLeaderboard(data.leaderboard);
  });

  Network.on('chest_opened', (data) => {
    Game.onChestOpened(data.chestId);
    const pos = Game.myScreenPos();
    UI.spawnLootPopup(`+${data.loot.value} ${data.loot.rarity}`, data.loot.color, pos.x, pos.y - 30);
  });

  Network.on('event_start', (data) => {
    UI.showEventBanner(data.label);
    if (data.chests) Game.addChests(data.chests);
  });

  Network.on('match_results', (data) => {
    Game.stopInputLoop();
    UI.renderResults(data.ranked);
    UI.showScreen('screen-results');
  });

  document.getElementById('btn-back-lobby').addEventListener('click', () => {
    UI.showScreen('screen-lobby');
  });

  // reset ready button label whenever we land back in lobby state
  Network.on('lobby_update', (data) => {
    if (data.state === 'lobby') {
      const btn = document.getElementById('btn-ready');
      btn.dataset.ready = '0';
      btn.textContent = 'READY';
    }
  });
})();
