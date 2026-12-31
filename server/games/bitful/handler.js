import {
  MIN_PLAYERS,
  MAX_PLAYERS,
  dealBitfulCards,
  createEmptyLayout,
  getLegalCards,
  validateCardPlay,
  applyCardToLayout,
  calculateHandPenalty,
  checkGameEnd,
  nextSeatIndex,
} from './engine.js';
import { chooseBotCard } from './botAI.js';

const BOT_THINK_MS = 650;
const AUTO_SKIP_MS = 1050;

export const meta = Object.freeze({
  id: 'bitful',
  name: 'Bitful',
  subtitle: 'Badam Saat · Sevens',
  description: 'Start with 7♥ and build each suit up to K and down to A. Empty your hand first!',
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  deckLabel: '52 cards (full deck)',
  emblem: '7♥',
  accent: 'ruby',
  tags: ['3–6 Players', '7♥ Starts', 'Low Score Wins'],
});

export const defaultSettings = Object.freeze({
  mode: 'maxRounds', // 'maxRounds' | 'targetScore'
  maxRounds: 3,
  targetScore: 100,
});

export function sanitizeSettings(input, current = defaultSettings) {
  const mode =
    input?.mode === 'targetScore'
      ? 'targetScore'
      : input?.mode === 'maxRounds'
        ? 'maxRounds'
        : current.mode;

  let maxRounds = Number(input?.maxRounds ?? current.maxRounds);
  if (!Number.isFinite(maxRounds)) maxRounds = current.maxRounds;
  maxRounds = Math.max(1, Math.min(15, Math.round(maxRounds)));

  let targetScore = Number(input?.targetScore ?? current.targetScore);
  if (!Number.isFinite(targetScore)) targetScore = current.targetScore;
  targetScore = Math.max(30, Math.min(500, Math.round(targetScore / 10) * 10));

  return { mode, maxRounds, targetScore };
}

export function initRoomState() {
  return {
    roundNumber: 0,
    layout: createEmptyLayout(),
    currentTurnIndex: 0,
    turnLocked: false,
    lastPlayed: null, // { playerId, playerName, card }
    lastSkipped: null, // { playerId, playerName }
    roundHistory: [],
    lastRoundSummary: null,
    gameResult: null,
    botTimer: null,
    skipTimer: null,
  };
}

export function initPlayerState() {
  return {
    hand: [],
    roundScore: 0,
    totalScore: 0,
    roundsWon: 0,
    skippedCount: 0,
  };
}

export function clearTimers(room) {
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }
  if (room.skipTimer) {
    clearTimeout(room.skipTimer);
    room.skipTimer = null;
  }
}

export function startGame(room, ctx) {
  clearTimers(room);
  room.roundNumber = 0;
  room.roundHistory = [];
  room.lastRoundSummary = null;
  room.gameResult = null;

  for (const p of room.players) {
    p.totalScore = 0;
    p.roundScore = 0;
    p.roundsWon = 0;
    p.skippedCount = 0;
    p.hand = [];
  }

  startNewRound(room, ctx);
}

export function playAgain(room, ctx) {
  startGame(room, ctx);
}

function startNewRound(room, ctx) {
  clearTimers(room);
  room.roundNumber += 1;

  const { hands, starterIndex } = dealBitfulCards(room.players.length);
  room.layout = createEmptyLayout();
  room.currentTurnIndex = starterIndex;
  room.turnLocked = false;
  room.lastPlayed = null;
  room.lastSkipped = null;
  room.lastRoundSummary = null;

  room.players.forEach((p, idx) => {
    p.hand = hands[idx];
    p.roundScore = 0;
    p.skippedCount = 0;
  });

  room.phase = 'playing';

  ctx.broadcastRoomState(room);
  ctx.broadcastGameState(room);
  scheduleNextTurn(room, ctx);
}

function applyCardPlay(room, playerId, cardId, ctx) {
  if (room.phase !== 'playing' || room.turnLocked) {
    throw new Error('Cannot play a card right now.');
  }

  const activePlayer = room.players[room.currentTurnIndex];
  if (!activePlayer || activePlayer.id !== playerId) {
    throw new Error('It is not your turn.');
  }

  const check = validateCardPlay(activePlayer.hand, cardId, room.layout);
  if (!check.valid) {
    throw new Error(check.reason);
  }

  activePlayer.hand = activePlayer.hand.filter((c) => c.id !== cardId);
  room.layout = applyCardToLayout(room.layout, check.card);
  room.lastPlayed = {
    playerId: activePlayer.id,
    playerName: activePlayer.name,
    card: { ...check.card },
  };
  room.lastSkipped = null;

  // Did this player empty their hand and win the round?
  if (activePlayer.hand.length === 0) {
    finishRound(room, activePlayer, ctx);
    return;
  }

  room.currentTurnIndex = nextSeatIndex(room.currentTurnIndex, room.players.length);
  ctx.broadcastGameState(room);
  scheduleNextTurn(room, ctx);
}

function finishRound(room, winner, ctx) {
  clearTimers(room);
  room.turnLocked = false;
  winner.roundsWon += 1;

  const breakdown = room.players.map((p) => {
    const penalty = p.id === winner.id ? 0 : calculateHandPenalty(p.hand);
    p.roundScore = penalty;
    p.totalScore += penalty;
    return {
      playerId: p.id,
      name: p.name,
      isBot: p.isBot,
      isWinner: p.id === winner.id,
      cardsLeft: p.hand.length,
      remainingCards: p.hand.map((c) => ({ ...c })),
      roundScore: penalty,
      totalScore: p.totalScore,
    };
  });

  const roundSummary = {
    roundNumber: room.roundNumber,
    winnerId: winner.id,
    winnerName: winner.name,
    settings: { ...room.settings },
    breakdown,
  };

  room.roundHistory.push(roundSummary);
  room.lastRoundSummary = roundSummary;

  const endCheck = checkGameEnd(room.players, room.roundNumber, room.settings);
  if (endCheck.ended) {
    room.phase = 'gameEnded';
    const standings = [...room.players]
      .sort((a, b) => a.totalScore - b.totalScore)
      .map((p, idx) => ({
        rank: idx + 1,
        playerId: p.id,
        name: p.name,
        isBot: p.isBot,
        totalScore: p.totalScore,
        lastRoundScore: p.roundScore,
        roundsWon: p.roundsWon,
      }));

    room.gameResult = {
      roundNumber: room.roundNumber,
      reason: endCheck.reason,
      winners: endCheck.winners,
      lowestScore: endCheck.lowestScore,
      standings,
      lastRound: roundSummary,
      roundHistory: room.roundHistory,
    };

    ctx.broadcastRoomState(room);
    ctx.broadcastGameState(room);
    ctx.io.to(room.code).emit('roundEnded', roundSummary);
    ctx.io.to(room.code).emit('gameEnded', room.gameResult);
    return;
  }

  room.phase = 'roundEnded';
  ctx.broadcastRoomState(room);
  ctx.broadcastGameState(room);
  ctx.io.to(room.code).emit('roundEnded', roundSummary);
}

/**
 * Inspects the active player:
 * - If they have NO legal cards -> auto-skip after a brief pause with a notice.
 * - Else if they are a bot -> schedule bot card play.
 */
function scheduleNextTurn(room, ctx) {
  clearTimers(room);
  if (room.phase !== 'playing') return;

  const activePlayer = room.players[room.currentTurnIndex];
  if (!activePlayer) return;

  const legal = getLegalCards(activePlayer.hand, room.layout);

  if (legal.length === 0) {
    room.turnLocked = true;
    activePlayer.skippedCount += 1;
    room.lastSkipped = {
      playerId: activePlayer.id,
      playerName: activePlayer.name,
      at: Date.now(),
    };

    ctx.io.to(room.code).emit('turnSkipped', {
      playerId: activePlayer.id,
      playerName: activePlayer.name,
    });
    ctx.broadcastGameState(room);

    const expectedRound = room.roundNumber;
    const expectedTurn = room.currentTurnIndex;

    room.skipTimer = setTimeout(() => {
      room.skipTimer = null;
      if (
        room.phase !== 'playing' ||
        room.roundNumber !== expectedRound ||
        room.currentTurnIndex !== expectedTurn
      ) {
        return;
      }
      room.turnLocked = false;
      room.currentTurnIndex = nextSeatIndex(room.currentTurnIndex, room.players.length);
      ctx.broadcastGameState(room);
      scheduleNextTurn(room, ctx);
    }, AUTO_SKIP_MS);
    return;
  }

  if (!activePlayer.isBot) return;

  const expectedRound = room.roundNumber;
  const expectedTurn = room.currentTurnIndex;

  room.botTimer = setTimeout(() => {
    room.botTimer = null;
    if (
      room.phase !== 'playing' ||
      room.roundNumber !== expectedRound ||
      room.currentTurnIndex !== expectedTurn ||
      room.turnLocked
    ) {
      return;
    }
    const card = chooseBotCard(activePlayer.hand, room.layout);
    if (card) {
      applyCardPlay(room, activePlayer.id, card.id, ctx);
    }
  }, BOT_THINK_MS);
}

export function handleAction(room, player, action, payload, ctx) {
  switch (action) {
    case 'playCard': {
      const cardId = typeof payload === 'string' ? payload : payload?.cardId;
      applyCardPlay(room, player.id, cardId, ctx);
      return { cardId };
    }
    case 'nextRound': {
      if (room.phase !== 'roundEnded') {
        throw new Error('The round has not ended yet.');
      }
      const hostConnected = room.players.some(
        (p) => p.id === room.hostId && !p.isBot && p.connected,
      );
      if (hostConnected && room.hostId !== player.id) {
        throw new Error('Only the room host can start the next round.');
      }
      startNewRound(room, ctx);
      return { advanced: true };
    }
    default:
      throw new Error(`Unknown Bitful action: ${action}`);
  }
}

export function handleReconnect(socket, room) {
  if (room.phase === 'roundEnded' && room.lastRoundSummary) {
    socket.emit('roundEnded', room.lastRoundSummary);
  }
  if (room.phase === 'gameEnded' && room.gameResult) {
    socket.emit('gameEnded', room.gameResult);
  }
}

export function serializeGameState(room, viewer) {
  const viewerSeat = room.players.findIndex((p) => p.id === viewer.id);
  const isViewerTurn =
    room.phase === 'playing' && !room.turnLocked && room.currentTurnIndex === viewerSeat;

  const legalCardIds = isViewerTurn
    ? getLegalCards(viewer.hand, room.layout).map((c) => c.id)
    : [];

  return {
    gameId: meta.id,
    roomCode: room.code,
    hostId: room.hostId,
    phase: room.phase,
    settings: { ...room.settings },
    roundNumber: room.roundNumber,
    layout: {
      H: { ...room.layout.H },
      S: { ...room.layout.S },
      D: { ...room.layout.D },
      C: { ...room.layout.C },
    },
    currentTurnIndex: room.currentTurnIndex,
    currentTurnPlayerId: room.players[room.currentTurnIndex]?.id ?? null,
    turnLocked: room.turnLocked,
    lastPlayed: room.lastPlayed,
    lastSkipped: room.lastSkipped,
    roundHistory: room.roundHistory,
    lastRoundSummary: room.lastRoundSummary,
    gameResult: room.gameResult,
    me: {
      id: viewer.id,
      name: viewer.name,
      seatIndex: viewerSeat,
      hand: viewer.hand.map((c) => ({ ...c })),
      handPoints: calculateHandPenalty(viewer.hand),
      legalCardIds,
      isMyTurn: isViewerTurn,
    },
    players: room.players.map((p, idx) => ({
      id: p.id,
      name: p.name,
      isBot: p.isBot,
      connected: p.connected,
      seatIndex: idx,
      cardCount: p.hand.length,
      roundScore: p.roundScore,
      totalScore: p.totalScore,
      roundsWon: p.roundsWon,
      isTurn:
        room.phase === 'playing' && idx === room.currentTurnIndex,
    })),
  };
}
