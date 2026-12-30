import { randomBytes } from 'node:crypto';
import {
  MIN_PLAYERS,
  MAX_PLAYERS,
  TRUMP_SUIT,
  dealCards,
  getLegalCards,
  validateCardPlay,
  validateBid,
  determineTrickWinner,
  calculateRoundScore,
  checkGameEnd,
  nextSeatIndex,
} from './gameEngine.js';
import { chooseBotBid, chooseBotCard } from './botAI.js';

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const BOT_NAMES = [
  'Arjun (Bot)',
  'Maya (Bot)',
  'Kabir (Bot)',
  'Diya (Bot)',
  'Rohan (Bot)',
  'Tara (Bot)',
];

const DEFAULT_SETTINGS = Object.freeze({
  mode: 'maxRounds', // 'maxRounds' | 'targetScore'
  maxRounds: 5,
  targetScore: 100,
});

const TRICK_PAUSE_MS = 1450;
const BOT_THINK_MS = 680;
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

function sanitizeSettings(input, current = DEFAULT_SETTINGS) {
  const mode =
    input?.mode === 'targetScore'
      ? 'targetScore'
      : input?.mode === 'maxRounds'
        ? 'maxRounds'
        : current.mode;

  let maxRounds = Number(input?.maxRounds ?? current.maxRounds);
  if (!Number.isFinite(maxRounds)) maxRounds = current.maxRounds;
  maxRounds = Math.max(1, Math.min(20, Math.round(maxRounds)));

  let targetScore = Number(input?.targetScore ?? current.targetScore);
  if (!Number.isFinite(targetScore)) targetScore = current.targetScore;
  targetScore = Math.max(20, Math.min(1000, Math.round(targetScore / 10) * 10));

  return { mode, maxRounds, targetScore };
}

export class RoomManager {
  constructor(io) {
    this.io = io;
    this.rooms = new Map();
    this.socketToSession = new Map(); // socket.id -> { roomCode, playerId }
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
    if (room.trickTimer) {
      clearTimeout(room.trickTimer);
      room.trickTimer = null;
    }
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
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

  createRoom(socket, playerName, settingsInput) {
    this.leaveCurrentSocketBinding(socket.id);

    const code = generateRoomCode(this.rooms);
    const player = {
      id: generateId(),
      sessionToken: generateToken(),
      socketId: socket.id,
      name: sanitizeName(playerName),
      isBot: false,
      connected: true,
      hand: [],
      bid: null,
      tricksWon: 0,
      roundScore: 0,
      totalScore: 0,
    };

    const room = {
      code,
      hostId: player.id,
      phase: 'lobby', // 'lobby' | 'bidding' | 'playing' | 'roundEnded' | 'gameEnded'
      settings: sanitizeSettings(settingsInput, DEFAULT_SETTINGS),
      players: [player],
      dealerIndex: 0,
      roundNumber: 0,
      handSize: 0,
      removedCardIds: [],
      currentTurnIndex: 0,
      trickNumber: 0,
      currentTrick: [], // [{ playerId, seatIndex, playerName, card }]
      trickLocked: false,
      lastTrick: null,
      roundHistory: [],
      lastRoundSummary: null,
      gameResult: null,
      trickTimer: null,
      botTimer: null,
      cleanupTimer: null,
    };

    this.rooms.set(code, room);
    socket.join(code);
    this.socketToSession.set(socket.id, { roomCode: code, playerId: player.id });

    this.broadcastRoomState(room);
    return {
      roomCode: code,
      playerId: player.id,
      sessionToken: player.sessionToken,
    };
  }

  joinRoom(socket, roomCode, playerName, sessionToken = null) {
    const room = this.getRoom(roomCode);
    if (!room) {
      throw new Error(`Room "${String(roomCode || '').toUpperCase()}" not found.`);
    }

    // Attempt reconnection if sessionToken matches an existing player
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

    if (room.players.length >= MAX_PLAYERS) {
      throw new Error(`Room is full (maximum ${MAX_PLAYERS} players).`);
    }

    this.leaveCurrentSocketBinding(socket.id);

    const player = {
      id: generateId(),
      sessionToken: generateToken(),
      socketId: socket.id,
      name: sanitizeName(playerName),
      isBot: false,
      connected: true,
      hand: [],
      bid: null,
      tricksWon: 0,
      roundScore: 0,
      totalScore: 0,
    };

    room.players.push(player);
    socket.join(room.code);
    this.socketToSession.set(socket.id, { roomCode: room.code, playerId: player.id });
    this.scheduleCleanupIfEmpty(room);

    this.broadcastRoomState(room);
    return {
      roomCode: room.code,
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
      if (room.phase === 'roundEnded' && room.lastRoundSummary) {
        socket.emit('roundEnded', room.lastRoundSummary);
      }
      if (room.phase === 'gameEnded' && room.gameResult) {
        socket.emit('gameEnded', room.gameResult);
      }
    }

    return {
      roomCode: room.code,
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

    // During an active game, mark player disconnected so they can rejoin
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

    if (room.hostId !== player.id) {
      throw new Error('Only the room host can add bots.');
    }
    if (room.phase !== 'lobby') {
      throw new Error('Bots can only be added in the lobby.');
    }
    if (room.players.length >= MAX_PLAYERS) {
      throw new Error(`Room is full (maximum ${MAX_PLAYERS} players).`);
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
      hand: [],
      bid: null,
      tricksWon: 0,
      roundScore: 0,
      totalScore: 0,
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

    if (room.hostId !== player.id) {
      throw new Error('Only the room host can change room settings.');
    }
    if (room.phase !== 'lobby') {
      throw new Error('Settings cannot be changed after the game starts.');
    }

    room.settings = sanitizeSettings(settingsInput, room.settings);
    this.broadcastRoomState(room);
  }

  startGame(socket) {
    const session = this.getSessionBySocket(socket.id);
    if (!session) throw new Error('You are not in a room.');
    const { room, player } = session;

    if (room.hostId !== player.id) {
      throw new Error('Only the room host can start the game.');
    }
    if (room.phase !== 'lobby' && room.phase !== 'gameEnded') {
      throw new Error('Game is already in progress.');
    }
    if (room.players.length < MIN_PLAYERS) {
      throw new Error(`At least ${MIN_PLAYERS} players are required to start.`);
    }

    this.clearTimers(room);
    room.roundNumber = 0;
    room.dealerIndex = Math.floor(Math.random() * room.players.length);
    room.roundHistory = [];
    room.lastRoundSummary = null;
    room.gameResult = null;

    for (const p of room.players) {
      p.totalScore = 0;
      p.roundScore = 0;
      p.tricksWon = 0;
      p.bid = null;
      p.hand = [];
    }

    this.startNewRound(room);
  }

  playAgain(socket) {
    const session = this.getSessionBySocket(socket.id);
    if (!session) throw new Error('You are not in a room.');
    const { room, player } = session;

    if (room.hostId !== player.id) {
      throw new Error('Only the room host can start a new game.');
    }
    if (room.phase !== 'gameEnded') {
      throw new Error('The current game has not ended yet.');
    }

    this.clearTimers(room);
    room.roundNumber = 0;
    room.dealerIndex = nextSeatIndex(room.dealerIndex, room.players.length);
    room.roundHistory = [];
    room.lastRoundSummary = null;
    room.gameResult = null;

    for (const p of room.players) {
      p.totalScore = 0;
      p.roundScore = 0;
      p.tricksWon = 0;
      p.bid = null;
      p.hand = [];
    }

    this.startNewRound(room);
  }

  startNewRound(room) {
    this.clearTimers(room);

    room.roundNumber += 1;
    // First round keeps random dealer; subsequent rounds rotate dealer clockwise
    if (room.roundNumber > 1) {
      room.dealerIndex = nextSeatIndex(room.dealerIndex, room.players.length);
    }

    const { hands, removedCardIds, handSize } = dealCards(room.players.length);
    room.handSize = handSize;
    room.removedCardIds = removedCardIds;
    room.trickNumber = 1;
    room.currentTrick = [];
    room.trickLocked = false;
    room.lastTrick = null;
    room.lastRoundSummary = null;

    room.players.forEach((p, idx) => {
      p.hand = hands[idx];
      p.bid = null;
      p.tricksWon = 0;
      p.roundScore = 0;
    });

    // Bidding and leading start from the player after the dealer
    room.currentTurnIndex = nextSeatIndex(room.dealerIndex, room.players.length);
    room.phase = 'bidding';

    this.broadcastRoomState(room);
    this.broadcastGameState(room);
    this.maybeScheduleBotAction(room);
  }

  placeBid(socket, rawBid) {
    const session = this.getSessionBySocket(socket.id);
    if (!session) throw new Error('You are not in a room.');
    const { room, player } = session;
    this.applyBid(room, player.id, Number(rawBid));
  }

  applyBid(room, playerId, bidValue) {
    if (room.phase !== 'bidding') {
      throw new Error('It is not the bidding phase.');
    }

    const activePlayer = room.players[room.currentTurnIndex];
    if (!activePlayer || activePlayer.id !== playerId) {
      throw new Error('It is not your turn to bid.');
    }

    const check = validateBid(bidValue, room.handSize);
    if (!check.valid) {
      throw new Error(check.reason);
    }

    activePlayer.bid = check.bid;

    const allBid = room.players.every((p) => p.bid !== null);
    if (allBid) {
      room.phase = 'playing';
      room.currentTurnIndex = nextSeatIndex(room.dealerIndex, room.players.length);
      room.trickNumber = 1;
      room.currentTrick = [];
      room.trickLocked = false;
    } else {
      room.currentTurnIndex = nextSeatIndex(room.currentTurnIndex, room.players.length);
    }

    this.broadcastGameState(room);
    this.maybeScheduleBotAction(room);
  }

  playCard(socket, cardId) {
    const session = this.getSessionBySocket(socket.id);
    if (!session) throw new Error('You are not in a room.');
    const { room, player } = session;
    this.applyCardPlay(room, player.id, cardId);
  }

  applyCardPlay(room, playerId, cardId) {
    if (room.phase !== 'playing' || room.trickLocked) {
      throw new Error('Cannot play a card right now.');
    }

    const seatIndex = room.currentTurnIndex;
    const activePlayer = room.players[seatIndex];
    if (!activePlayer || activePlayer.id !== playerId) {
      throw new Error('It is not your turn.');
    }

    const validation = validateCardPlay(activePlayer.hand, cardId, room.currentTrick);
    if (!validation.valid) {
      throw new Error(validation.reason);
    }

    // Remove card strictly server-side
    activePlayer.hand = activePlayer.hand.filter((c) => c.id !== cardId);
    room.currentTrick.push({
      playerId: activePlayer.id,
      playerName: activePlayer.name,
      seatIndex,
      card: validation.card,
    });

    // If trick is still in progress, advance turn clockwise
    if (room.currentTrick.length < room.players.length) {
      room.currentTurnIndex = nextSeatIndex(room.currentTurnIndex, room.players.length);
      this.broadcastGameState(room);
      this.maybeScheduleBotAction(room);
      return;
    }

    // Trick complete: lock table, determine winner, notify clients, pause briefly
    room.trickLocked = true;
    const winnerEntry = determineTrickWinner(room.currentTrick);
    const winnerPlayer = room.players[winnerEntry.seatIndex];
    winnerPlayer.tricksWon += 1;

    const trickSummary = {
      trickNumber: room.trickNumber,
      ledSuit: room.currentTrick[0].card.suit,
      plays: room.currentTrick.map((play) => ({ ...play })),
      winnerId: winnerPlayer.id,
      winnerName: winnerPlayer.name,
      winnerSeatIndex: winnerEntry.seatIndex,
      winningCard: winnerEntry.card,
      tricksWon: winnerPlayer.tricksWon,
    };

    room.lastTrick = trickSummary;
    this.broadcastGameState(room);
    this.io.to(room.code).emit('trickResolved', trickSummary);

    room.trickTimer = setTimeout(() => {
      room.trickTimer = null;
      this.finishTrickPause(room, winnerEntry.seatIndex);
    }, TRICK_PAUSE_MS);
  }

  finishTrickPause(room, winnerSeatIndex) {
    if (room.phase !== 'playing') return;

    const cardsRemaining = room.players.some((p) => p.hand.length > 0);
    if (cardsRemaining) {
      room.currentTrick = [];
      room.trickLocked = false;
      room.trickNumber += 1;
      room.currentTurnIndex = winnerSeatIndex;
      this.broadcastGameState(room);
      this.maybeScheduleBotAction(room);
      return;
    }

    // End of round: score all players
    room.currentTrick = [];
    room.trickLocked = false;

    const breakdown = room.players.map((p) => {
      const roundScore = calculateRoundScore(p.bid, p.tricksWon);
      p.roundScore = roundScore;
      p.totalScore += roundScore;
      return {
        playerId: p.id,
        name: p.name,
        isBot: p.isBot,
        bid: p.bid,
        tricksWon: p.tricksWon,
        roundScore,
        totalScore: p.totalScore,
        status:
          p.tricksWon === p.bid
            ? 'exact'
            : p.tricksWon > p.bid
              ? 'over'
              : 'failed',
      };
    });

    const roundSummary = {
      roundNumber: room.roundNumber,
      settings: { ...room.settings },
      breakdown,
    };

    room.roundHistory.push(roundSummary);
    room.lastRoundSummary = roundSummary;

    const endCheck = checkGameEnd(room.players, room.roundNumber, room.settings);

    if (endCheck.ended) {
      room.phase = 'gameEnded';
      const standings = [...room.players]
        .sort((a, b) => b.totalScore - a.totalScore)
        .map((p, idx) => ({
          rank: idx + 1,
          playerId: p.id,
          name: p.name,
          isBot: p.isBot,
          totalScore: p.totalScore,
          lastRoundScore: p.roundScore,
          bid: p.bid,
          tricksWon: p.tricksWon,
        }));

      room.gameResult = {
        roundNumber: room.roundNumber,
        reason: endCheck.reason,
        winners: endCheck.winners,
        highestScore: endCheck.highestScore,
        standings,
        lastRound: roundSummary,
        roundHistory: room.roundHistory,
      };

      this.broadcastRoomState(room);
      this.broadcastGameState(room);
      this.io.to(room.code).emit('roundEnded', roundSummary);
      this.io.to(room.code).emit('gameEnded', room.gameResult);
      return;
    }

    room.phase = 'roundEnded';
    this.broadcastRoomState(room);
    this.broadcastGameState(room);
    this.io.to(room.code).emit('roundEnded', roundSummary);
  }

  nextRound(socket) {
    const session = this.getSessionBySocket(socket.id);
    if (!session) throw new Error('You are not in a room.');
    const { room, player } = session;

    if (room.phase !== 'roundEnded') {
      throw new Error('The round has not ended yet.');
    }

    // Allow host (or any connected human if host is disconnected) to advance
    const hostConnected = room.players.some(
      (p) => p.id === room.hostId && !p.isBot && p.connected,
    );
    if (hostConnected && room.hostId !== player.id) {
      throw new Error('Only the room host can start the next round.');
    }

    this.startNewRound(room);
  }

  maybeScheduleBotAction(room) {
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
    if (room.phase !== 'bidding' && room.phase !== 'playing') return;
    if (room.trickLocked) return;

    const activePlayer = room.players[room.currentTurnIndex];
    if (!activePlayer || !activePlayer.isBot) return;

    const expectedPhase = room.phase;
    const expectedTurn = room.currentTurnIndex;
    const expectedRound = room.roundNumber;

    room.botTimer = setTimeout(() => {
      room.botTimer = null;
      if (
        room.phase !== expectedPhase ||
        room.currentTurnIndex !== expectedTurn ||
        room.roundNumber !== expectedRound ||
        room.trickLocked
      ) {
        return;
      }

      if (room.phase === 'bidding') {
        const bid = chooseBotBid(activePlayer.hand, room.handSize);
        this.applyBid(room, activePlayer.id, bid);
      } else if (room.phase === 'playing') {
        const needMore = activePlayer.tricksWon < (activePlayer.bid ?? 1);
        const card = chooseBotCard(activePlayer.hand, room.currentTrick, needMore);
        this.applyCardPlay(room, activePlayer.id, card.id);
      }
    }, BOT_THINK_MS);
  }

  serializeRoomState(room) {
    return {
      roomCode: room.code,
      hostId: room.hostId,
      phase: room.phase,
      settings: { ...room.settings },
      minPlayers: MIN_PLAYERS,
      maxPlayers: MAX_PLAYERS,
      roundNumber: room.roundNumber,
      players: room.players.map((p, idx) => ({
        id: p.id,
        name: p.name,
        isBot: p.isBot,
        connected: p.connected,
        seatIndex: idx,
        totalScore: p.totalScore,
      })),
    };
  }

  /**
   * Build a personalized game state for ONE specific player.
   * Crucially: opponents' hands are NEVER included — only `cardCount`.
   */
  serializeGameStateForPlayer(room, viewer) {
    const viewerSeat = room.players.findIndex((p) => p.id === viewer.id);
    const currentWinner =
      room.currentTrick.length > 0 ? determineTrickWinner(room.currentTrick) : null;
    const isViewerTurn =
      (room.phase === 'bidding' || room.phase === 'playing') &&
      !room.trickLocked &&
      room.currentTurnIndex === viewerSeat;

    const legalCardIds =
      room.phase === 'playing' && isViewerTurn
        ? getLegalCards(viewer.hand, room.currentTrick).map((c) => c.id)
        : [];

    return {
      roomCode: room.code,
      hostId: room.hostId,
      phase: room.phase,
      settings: { ...room.settings },
      trumpSuit: TRUMP_SUIT,
      roundNumber: room.roundNumber,
      handSize: room.handSize,
      removedCardIds: [...room.removedCardIds],
      dealerIndex: room.dealerIndex,
      currentTurnIndex: room.currentTurnIndex,
      currentTurnPlayerId: room.players[room.currentTurnIndex]?.id ?? null,
      trickNumber: room.trickNumber,
      trickLocked: room.trickLocked,
      ledSuit: room.currentTrick[0]?.card.suit ?? null,
      winningCardId: currentWinner?.card.id ?? null,
      winningPlayerId: currentWinner?.playerId ?? null,
      currentTrick: room.currentTrick.map((play) => ({
        playerId: play.playerId,
        playerName: play.playerName,
        seatIndex: play.seatIndex,
        card: { ...play.card },
      })),
      lastTrick: room.lastTrick,
      roundHistory: room.roundHistory,
      lastRoundSummary: room.lastRoundSummary,
      gameResult: room.gameResult,
      me: {
        id: viewer.id,
        name: viewer.name,
        seatIndex: viewerSeat,
        hand: viewer.hand.map((c) => ({ ...c })),
        legalCardIds,
        isMyTurn: isViewerTurn,
      },
      players: room.players.map((p, idx) => ({
        id: p.id,
        name: p.name,
        isBot: p.isBot,
        connected: p.connected,
        seatIndex: idx,
        cardCount: p.hand.length, // Never leak opponent cards
        bid: p.bid,
        tricksWon: p.tricksWon,
        roundScore: p.roundScore,
        totalScore: p.totalScore,
        isDealer: idx === room.dealerIndex,
        isTurn:
          (room.phase === 'bidding' || room.phase === 'playing') &&
          !room.trickLocked &&
          idx === room.currentTurnIndex,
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
    sock.emit('gameState', this.serializeGameStateForPlayer(room, player));
  }

  broadcastGameState(room) {
    for (const player of room.players) {
      this.emitGameStateToPlayer(room, player);
    }
  }
}
