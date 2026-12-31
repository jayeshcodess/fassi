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
} from './engine.js';
import { chooseBotBid, chooseBotCard } from './botAI.js';

const TRICK_PAUSE_MS = 1450;
const BOT_THINK_MS = 680;

export const meta = Object.freeze({
  id: 'call-break',
  name: 'Call Break',
  subtitle: 'Lakadi · Trick-Taking',
  description: 'Bid your tricks and outplay the table. Spades are always CUT (trump).',
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  deckLabel: '52 cards (auto-adjusted)',
  emblem: '♠',
  accent: 'teal',
  tags: ['3–6 Players', 'Spades CUT', 'Bidding'],
});

export const defaultSettings = Object.freeze({
  mode: 'maxRounds', // 'maxRounds' | 'targetScore'
  maxRounds: 5,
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
  maxRounds = Math.max(1, Math.min(20, Math.round(maxRounds)));

  let targetScore = Number(input?.targetScore ?? current.targetScore);
  if (!Number.isFinite(targetScore)) targetScore = current.targetScore;
  targetScore = Math.max(20, Math.min(1000, Math.round(targetScore / 10) * 10));

  return { mode, maxRounds, targetScore };
}

export function initRoomState() {
  return {
    dealerIndex: 0,
    roundNumber: 0,
    handSize: 0,
    removedCardIds: [],
    currentTurnIndex: 0,
    trickNumber: 0,
    currentTrick: [],
    trickLocked: false,
    lastTrick: null,
    roundHistory: [],
    lastRoundSummary: null,
    gameResult: null,
    trickTimer: null,
    botTimer: null,
  };
}

export function initPlayerState() {
  return {
    hand: [],
    bid: null,
    tricksWon: 0,
    roundScore: 0,
    totalScore: 0,
  };
}

export function clearTimers(room) {
  if (room.trickTimer) {
    clearTimeout(room.trickTimer);
    room.trickTimer = null;
  }
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }
}

export function startGame(room, ctx) {
  clearTimers(room);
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

  startNewRound(room, ctx);
}

export function playAgain(room, ctx) {
  clearTimers(room);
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

  startNewRound(room, ctx);
}

function startNewRound(room, ctx) {
  clearTimers(room);

  room.roundNumber += 1;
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

  room.currentTurnIndex = nextSeatIndex(room.dealerIndex, room.players.length);
  room.phase = 'bidding';

  ctx.broadcastRoomState(room);
  ctx.broadcastGameState(room);
  maybeScheduleBotAction(room, ctx);
}

function applyBid(room, playerId, bidValue, ctx) {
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

  ctx.broadcastGameState(room);
  maybeScheduleBotAction(room, ctx);
}

function applyCardPlay(room, playerId, cardId, ctx) {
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

  activePlayer.hand = activePlayer.hand.filter((c) => c.id !== cardId);
  room.currentTrick.push({
    playerId: activePlayer.id,
    playerName: activePlayer.name,
    seatIndex,
    card: validation.card,
  });

  if (room.currentTrick.length < room.players.length) {
    room.currentTurnIndex = nextSeatIndex(room.currentTurnIndex, room.players.length);
    ctx.broadcastGameState(room);
    maybeScheduleBotAction(room, ctx);
    return;
  }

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
  ctx.broadcastGameState(room);
  ctx.io.to(room.code).emit('trickResolved', trickSummary);

  room.trickTimer = setTimeout(() => {
    room.trickTimer = null;
    finishTrickPause(room, winnerEntry.seatIndex, ctx);
  }, TRICK_PAUSE_MS);
}

function finishTrickPause(room, winnerSeatIndex, ctx) {
  if (room.phase !== 'playing') return;

  const cardsRemaining = room.players.some((p) => p.hand.length > 0);
  if (cardsRemaining) {
    room.currentTrick = [];
    room.trickLocked = false;
    room.trickNumber += 1;
    room.currentTurnIndex = winnerSeatIndex;
    ctx.broadcastGameState(room);
    maybeScheduleBotAction(room, ctx);
    return;
  }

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

function maybeScheduleBotAction(room, ctx) {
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
      applyBid(room, activePlayer.id, bid, ctx);
    } else if (room.phase === 'playing') {
      const needMore = activePlayer.tricksWon < (activePlayer.bid ?? 1);
      const card = chooseBotCard(activePlayer.hand, room.currentTrick, needMore);
      applyCardPlay(room, activePlayer.id, card.id, ctx);
    }
  }, BOT_THINK_MS);
}

export function handleAction(room, player, action, payload, ctx) {
  switch (action) {
    case 'placeBid': {
      const bid = typeof payload === 'number' ? payload : payload?.bid;
      applyBid(room, player.id, Number(bid), ctx);
      return { bid: Number(bid) };
    }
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
      throw new Error(`Unknown Call Break action: ${action}`);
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
    gameId: meta.id,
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
      cardCount: p.hand.length,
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
