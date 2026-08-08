const Network = (() => {
  const socket = io({ transports: ['websocket', 'polling'] });
  const listeners = {};

  function on(event, cb) {
    if (!listeners[event]) listeners[event] = [];
    listeners[event].push(cb);
  }
  function emitLocal(event, data) {
    (listeners[event] || []).forEach(cb => cb(data));
  }

  // relay every relevant server event into our local bus
  [
    'joined_room', 'lobby_update', 'join_error', 'countdown_start',
    'match_start', 'world_update', 'chest_opened', 'event_start', 'event_end',
    'match_results', 'chat_message', 'connect', 'disconnect', 'connect_error'
  ].forEach(evt => {
    socket.on(evt, (data) => emitLocal(evt, data));
  });

  function getSessionId() {
    return localStorage.getItem('lootrush_session') || null;
  }
  function setSessionId(id) {
    localStorage.setItem('lootrush_session', id);
  }

  return {
    on,
    quickMatch(nickname) {
      socket.emit('quick_match', { nickname, sessionId: getSessionId() });
    },
    createRoom(nickname) {
      socket.emit('create_room', { nickname, sessionId: getSessionId() });
    },
    joinRoom(nickname, code) {
      socket.emit('join_room', { nickname, sessionId: getSessionId(), code });
    },
    setReady(ready) { socket.emit('set_ready', { ready }); },
    hostStart() { socket.emit('host_start'); },
    leaveRoom() { socket.emit('leave_room'); },
    sendInput(dx, dy, sprinting) { socket.emit('player_input', { dx, dy, sprinting }); },
    openChest(chestId) { socket.emit('open_chest', { chestId }); },
    sendChat(text) { socket.emit('chat_message', { text }); },
    storeSession(id) { setSessionId(id); },
    getSessionId,
    raw: socket
  };
})();
