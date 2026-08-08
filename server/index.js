const path = require('path');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { nanoid, customAlphabet } = require('nanoid');
const Room = require('./game/Room');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' } // tighten this to your real domain in production
});

app.use(express.static(path.join(__dirname, '..', 'public')));

const rooms = new Map(); // code -> Room
const roomCode = customAlphabet('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 6);

const QUICK_MATCH_CODE = 'QUICK-MATCH';

function getOrCreateQuickMatchRoom() {
  let room = [...rooms.values()].find(r => r.isQuickMatch && r.state === 'lobby' && r.playerCount < 30);
  if (!room) {
    const code = `QM-${roomCode()}`;
    room = new Room(code, io, true);
    rooms.set(code, room);
  }
  return room;
}

function createPrivateRoom() {
  const code = roomCode();
  const room = new Room(code, io, false);
  rooms.set(code, room);
  return room;
}

function cleanupEmptyRooms() {
  for (const [code, room] of rooms.entries()) {
    room.purgeStaleDisconnects();
    if (room.isEmpty()) {
      room.stopLoop();
      rooms.delete(code);
    }
  }
}
setInterval(cleanupEmptyRooms, 15000);

io.on('connection', (socket) => {
  let currentRoomCode = null;
  let currentSessionId = null;

  function joinRoomInternal(room, nickname, sessionId) {
    currentRoomCode = room.code;
    currentSessionId = sessionId;
    socket.join(room.code);
    const player = room.addPlayer(sessionId, socket.id, nickname);
    socket.emit('joined_room', {
      code: room.code,
      sessionId,
      you: player.publicState(),
      isQuickMatch: room.isQuickMatch
    });
    room.broadcastLobby();
    // if match already in progress, catch the reconnecting player up
    if (room.state === 'playing') {
      socket.emit('match_start', {
        endsAt: room.matchEndsAt,
        chests: room.chestSnapshot(),
        mapSize: 2400
      });
    }
    if (room.isQuickMatch) room.tryStartCountdown();
  }

  socket.on('quick_match', ({ nickname, sessionId }) => {
    const sid = sessionId || nanoid(12);
    // try to resume an existing session's room first
    let resumed = null;
    if (sessionId) {
      for (const room of rooms.values()) {
        if (room.players.has(sessionId)) { resumed = room; break; }
      }
    }
    const room = resumed || getOrCreateQuickMatchRoom();
    joinRoomInternal(room, nickname, sid);
  });

  socket.on('create_room', ({ nickname, sessionId }) => {
    const sid = sessionId || nanoid(12);
    const room = createPrivateRoom();
    joinRoomInternal(room, nickname, sid);
  });

  socket.on('join_room', ({ nickname, sessionId, code }) => {
    const sid = sessionId || nanoid(12);
    const normalized = String(code || '').trim().toUpperCase();
    const room = rooms.get(normalized);
    if (!room) {
      socket.emit('join_error', { message: 'This room is full or does not exist.' });
      return;
    }
    if (room.state !== 'lobby' && !room.players.has(sid)) {
      socket.emit('join_error', { message: 'Match already started.' });
      return;
    }
    if (room.playerCount >= 30 && !room.players.has(sid)) {
      socket.emit('join_error', { message: 'This room is full.' });
      return;
    }
    joinRoomInternal(room, nickname, sid);
  });

  socket.on('set_ready', ({ ready }) => {
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    const player = room.players.get(currentSessionId);
    if (!player) return;
    player.ready = !!ready;
    room.broadcastLobby();
    room.tryStartCountdown();
  });

  socket.on('host_start', () => {
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    room.forceStart(currentSessionId);
  });

  socket.on('leave_room', () => {
    const room = rooms.get(currentRoomCode);
    if (room) {
      room.removePlayerBySocket(socket.id);
      room.players.delete(currentSessionId);
      room.broadcastLobby();
    }
    socket.leave(currentRoomCode);
    currentRoomCode = null;
    currentSessionId = null;
  });

  socket.on('player_input', ({ dx, dy, sprinting }) => {
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    room.handleInput(currentSessionId, dx, dy, sprinting);
  });

  socket.on('open_chest', ({ chestId }) => {
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    room.handleOpenChest(currentSessionId, chestId);
  });

  socket.on('chat_message', ({ text }) => {
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    const player = room.players.get(currentSessionId);
    if (!player) return;
    const clean = String(text || '').slice(0, 120).trim();
    if (!clean) return;
    // extremely basic anti-spam: 1 message per 800ms per player
    const now = Date.now();
    if (player._lastChatAt && now - player._lastChatAt < 800) return;
    player._lastChatAt = now;
    io.to(room.code).emit('chat_message', { nickname: player.nickname, text: clean });
  });

  socket.on('disconnect', () => {
    const room = rooms.get(currentRoomCode);
    if (room) {
      room.removePlayerBySocket(socket.id);
      room.broadcastLobby();
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Loot Rush server listening on http://localhost:${PORT}`);
});
