import { randomBytes } from 'node:crypto';
import { DEFAULT_GAME_ID, getGameHandler } from './games/registry.js';

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const BOT_NAMES = [
  'Arjun (Bot)',
  'Maya (Bot)',
  'Kabir (Bot)',
  'Diya (Bot)',
  'Rohan (Bot)',
  'Tara (Bot)',
];

const CLEANUP_EMPTY_ROOM_MS = 5 * 60 * 1000;

function generateRoomCode(existingRooms) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    let code = '';
    for (let i = 0; i < 5; i += 1) {
      code += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)];
    }
    if (!existingRooms.has(code)) return code;
  }
  return randomBytes(3).toString('hex').toUpperCase();
}

function generateId() {
  return randomBytes(8).toString('hex');
}

function generateToken() {
  return randomBytes(16).toString('hex');
}

function sanitizeName(raw) {
  const cleaned = String(raw || '').trim().replace(/\s+/g, ' ').slice(0, 20);
  return cleaned || 'Player';
}

export class RoomManager {
  constructor(io) {
    this.io = io;
    this.rooms = new Map();
    this.socketToSession = new Map(); // socket.id -> { roomCode, playerId }
    this.ctx = {
      io,
      broadcastRoomState: (room) => this.broadcastRoomState(room),
      broadcastGameState: (room) => this.broadcastGameState(room),
      emitGameStateToPlayer: (room, player) => this.emitGameStateToPlayer(room, player),
    };
  }

  getHandlerForRoom(room) {
    return getGameHandler(room.gameId);
  }

  getRoom(code) {
    if (!code) return null;
    return this.rooms.get(String(code).trim().toUpperCase()) || null;
  }

  getSessionBySocket(socketId) {
    const info = this.socketToSession.get(socketId);
    if (!info) return null;
    const room = this.rooms.get(info.roomCode);
    if (!room) {
      this.socketToSession.delete(socketId);
      return null;
    }
    const player = room.players.find((p) => p.id === info.playerId);
    if (!player) {
      this.socketToSession.delete(socketId);
      return null;
    }
    return { room, player };
  }

  clearTimers(room) {
    const handler = this.getHandlerForRoom(room);
    if (handler?.clearTimers) {
      handler.clearTimers(room);
    }
    if (room.cleanupTimer) {
      clearTimeout(room.cleanupTimer);
      room.cleanupTimer = null;
    }
  }

  scheduleCleanupIfEmpty(room) {
    const hasConnectedHuman = room.players.some((p) => !p.isBot && p.connected);
    if (hasConnectedHuman) {
      if (room.cleanupTimer) {
        clearTimeout(room.cleanupTimer);
        room.cleanupTimer = null;
      }
      return;
    }
    if (room.cleanupTimer) return;
    room.cleanupTimer = setTimeout(() => {
      const stillEmpty = !room.players.some((p) => !p.isBot && p.connected);
      if (stillEmpty) {
        this.clearTimers(room);
        this.rooms.delete(room.code);
      }
    }, CLEANUP_EMPTY_ROOM_MS);
  }

  createRoom(socket, playerName, settingsInput, gameId = DEFAULT_GAME_ID) {
    const handler = getGameHandler(gameId);
    if (!handler) {
      throw new Error(`Unknown game "${gameId}".`);
    }

    this.leaveCurrentSocketBinding(socket.id);

    const code = generateRoomCode(this.rooms);
    const player = {
      id: generateId(),
      sessionToken: generateToken(),
      socketId: socket.id,
      name: sanitizeName(playerName),
      isBot: false,
      connected: true,
      ...handler.initPlayerState(),
    };

    const room = {
      code,
      gameId: handler.meta.id,
      hostId: player.id,
      phase: 'lobby',
      settings: handler.sanitizeSettings(settingsInput, handler.defaultSettings),
      players: [player],
      cleanupTimer: null,
      ...handler.initRoomState(),
    };

    this.rooms.set(code, room);
    socket.join(code);
    this.socketToSession.set(socket.id, { roomCode: code, playerId: player.id });

    this.broadcastRoomState(room);
    return {
      roomCode: code,
      gameId: room.gameId,
      playerId: player.id,
      sessionToken: player.sessionToken,
    };
  }

  joinRoom(socket, roomCode, playerName, sessionToken = null) {
    const room = this.getRoom(roomCode);
    if (!room) {
      throw new Error(`Room "${String(roomCode || '').toUpperCase()}" not found.`);
    }

    const handler = this.getHandlerForRoom(room);

    if (sessionToken) {
      const existing = room.players.find(
        (p) => !p.isBot && p.sessionToken === sessionToken,
      );
      if (existing) {
        return this.reattachPlayer(socket, room, existing);
      }
    }

    if (room.phase !== 'lobby') {
      throw new Error('This game has already started. Use your original tab to reconnect.');
    }

    if (room.players.length >= handler.meta.maxPlayers) {
      throw new Error(`Room is full (maximum ${handler.meta.maxPlayers} players).`);
    }

    this.leaveCurrentSocketBinding(socket.id);

    const player = {
      id: generateId(),
      sessionToken: generateToken(),
      socketId: socket.id,
      name: sanitizeName(playerName),
      isBot: false,
      connected: true,
      ...handler.initPlayerState(),
    };

    room.players.push(player);
    socket.join(room.code);
    this.socketToSession.set(socket.id, { roomCode: room.code, playerId: player.id });
    this.scheduleCleanupIfEmpty(room);

    this.broadcastRoomState(room);
    return {
      roomCode: room.code,
      gameId: room.gameId,
      playerId: player.id,
      sessionToken: player.sessionToken,
    };
  }

  reconnectSession(socket, roomCode, sessionToken) {
    const room = this.getRoom(roomCode);
    if (!room) {
      throw new Error('Session expired: room no longer exists.');
    }
    const existing = room.players.find(
      (p) => !p.isBot && p.sessionToken === sessionToken,
    );
    if (!existing) {
      throw new Error('Session expired: player no longer in room.');
    }
    return this.reattachPlayer(socket, room, existing);
  }

  reattachPlayer(socket, room, player) {
    const handler = this.getHandlerForRoom(room);
    this.leaveCurrentSocketBinding(socket.id);

    if (player.socketId && player.socketId !== socket.id) {
      this.socketToSession.delete(player.socketId);
    }

    player.socketId = socket.id;
    player.connected = true;
    socket.join(room.code);
    this.socketToSession.set(socket.id, { roomCode: room.code, playerId: player.id });
    this.scheduleCleanupIfEmpty(room);

    this.broadcastRoomState(room);
    if (room.phase !== 'lobby') {
      this.emitGameStateToPlayer(room, player);
      this.broadcastGameState(room);
      handler?.handleReconnect?.(socket, room, player);
    }

    return {
      roomCode: room.code,
      gameId: room.gameId,
      playerId: player.id,
      sessionToken: player.sessionToken,
      reconnected: true,
    };
  }

  leaveCurrentSocketBinding(socketId) {
    const existing = this.socketToSession.get(socketId);
    if (!existing) return;
    const room = this.rooms.get(existing.roomCode);
    if (room) {
      const player = room.players.find((p) => p.id === existing.playerId);
      if (player && player.socketId === socketId) {
        player.connected = false;
        player.socketId = null;
        this.scheduleCleanupIfEmpty(room);
      }
    }
    this.socketToSession.delete(socketId);
  }

  handleDisconnect(socketId) {
    const session = this.getSessionBySocket(socketId);
    if (!session) return;
    const { room, player } = session;

    this.socketToSession.delete(socketId);
    player.connected = false;
    player.socketId = null;

    this.broadcastRoomState(room);
    if (room.phase !== 'lobby') {
      this.broadcastGameState(room);
    }
    this.scheduleCleanupIfEmpty(room);
  }

  leaveRoom(socket) {
    const session = this.getSessionBySocket(socket.id);
    if (!session) return;
    const { room, player } = session;

    socket.leave(room.code);
    this.socketToSession.delete(socket.id);

    if (room.phase === 'lobby') {
      room.players = room.players.filter((p) => p.id !== player.id);
      if (room.hostId === player.id) {
        const nextHost = room.players.find((p) => !p.isBot) || room.players[0];
        room.hostId = nextHost ? nextHost.id : null;
      }
      if (!room.players.some((p) => !p.isBot)) {
        this.clearTimers(room);
        this.rooms.delete(room.code);
        return;
      }
      this.broadcastRoomState(room);
      return;
    }

    player.connected = false;
    player.socketId = null;
    if (room.hostId === player.id) {
      const nextConnectedHost = room.players.find((p) => !p.isBot && p.connected);
      if (nextConnectedHost) room.hostId = nextConnectedHost.id;
    }
    this.broadcastRoomState(room);
    this.broadcastGameState(room);
    this.scheduleCleanupIfEmpty(room);
  }

  addBot(socket) {
    const session = this.getSessionBySocket(socket.id);
    if (!session) throw new Error('You are not in a room.');
    const { room, player } = session;
    const handler = this.getHandlerForRoom(room);

    if (room.hostId !== player.id) {
      throw new Error('Only the room host can add bots.');
    }
    if (room.phase !== 'lobby') {
      throw new Error('Bots can only be added in the lobby.');
    }
    if (room.players.length >= handler.meta.maxPlayers) {
      throw new Error(`Room is full (maximum ${handler.meta.maxPlayers} players).`);
    }

    const usedNames = new Set(room.players.map((p) => p.name));
    const availableName =
      BOT_NAMES.find((name) => !usedNames.has(name)) ||
      `Bot ${room.players.filter((p) => p.isBot).length + 1}`;

    room.players.push({
      id: `bot-${generateId()}`,
      sessionToken: null,
      socketId: null,
      name: availableName,
      isBot: true,
      connected: true,
      ...handler.initPlayerState(),
    });

    this.broadcastRoomState(room);
  }

  removeBot(socket, botId) {
    const session = this.getSessionBySocket(socket.id);
    if (!session) throw new Error('You are not in a room.');
    const { room, player } = session;

    if (room.hostId !== player.id) {
      throw new Error('Only the room host can remove bots.');
    }
    if (room.phase !== 'lobby') {
      throw new Error('Bots can only be removed in the lobby.');
    }

    room.players = room.players.filter((p) => !(p.id === botId && p.isBot));
    this.broadcastRoomState(room);
  }

  updateSettings(socket, settingsInput) {
    const session = this.getSessionBySocket(socket.id);
    if (!session) throw new Error('You are not in a room.');
    const { room, player } = session;
    const handler = this.getHandlerForRoom(room);

    if (room.hostId !== player.id) {
      throw new Error('Only the room host can change room settings.');
    }
    if (room.phase !== 'lobby') {
      throw new Error('Settings cannot be changed after the game starts.');
    }

    room.settings = handler.sanitizeSettings(settingsInput, room.settings);
    this.broadcastRoomState(room);
  }

  startGame(socket) {
    const session = this.getSessionBySocket(socket.id);
    if (!session) throw new Error('You are not in a room.');
    const { room, player } = session;
    const handler = this.getHandlerForRoom(room);

    if (room.hostId !== player.id) {
      throw new Error('Only the room host can start the game.');
    }
    if (room.phase !== 'lobby' && room.phase !== 'gameEnded') {
      throw new Error('Game is already in progress.');
    }
    if (room.players.length < handler.meta.minPlayers) {
      throw new Error(`At least ${handler.meta.minPlayers} players are required to start.`);
    }
    if (room.players.length > handler.meta.maxPlayers) {
      throw new Error(`This game supports at most ${handler.meta.maxPlayers} players.`);
    }

    handler.startGame(room, this.ctx);
  }

  playAgain(socket) {
    const session = this.getSessionBySocket(socket.id);
    if (!session) throw new Error('You are not in a room.');
    const { room, player } = session;
    const handler = this.getHandlerForRoom(room);

    if (room.hostId !== player.id) {
      throw new Error('Only the room host can start a new game.');
    }
    if (room.phase !== 'gameEnded') {
      throw new Error('The current game has not ended yet.');
    }

    handler.playAgain(room, this.ctx);
  }

  gameAction(socket, action, payload) {
    const session = this.getSessionBySocket(socket.id);
    if (!session) throw new Error('You are not in a room.');
    const { room, player } = session;
    const handler = this.getHandlerForRoom(room);

    return handler.handleAction(room, player, action, payload, this.ctx);
  }

  serializeRoomState(room) {
    const handler = this.getHandlerForRoom(room);
    return {
      roomCode: room.code,
      gameId: room.gameId,
      gameMeta: { ...handler.meta },
      hostId: room.hostId,
      phase: room.phase,
      settings: { ...room.settings },
      minPlayers: handler.meta.minPlayers,
      maxPlayers: handler.meta.maxPlayers,
      roundNumber: room.roundNumber || 0,
      players: room.players.map((p, idx) => ({
        id: p.id,
        name: p.name,
        isBot: p.isBot,
        connected: p.connected,
        seatIndex: idx,
        totalScore: p.totalScore ?? 0,
      })),
    };
  }

  broadcastRoomState(room) {
    this.io.to(room.code).emit('roomState', this.serializeRoomState(room));
  }

  emitGameStateToPlayer(room, player) {
    if (!player.socketId || player.isBot) return;
    const sock = this.io.sockets.sockets.get(player.socketId);
    if (!sock) return;
    const handler = this.getHandlerForRoom(room);
    sock.emit('gameState', handler.serializeGameState(room, player));
  }

  broadcastGameState(room) {
    for (const player of room.players) {
      this.emitGameStateToPlayer(room, player);
    }
  }
}
