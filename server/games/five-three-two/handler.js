import { randomInt } from 'node:crypto';
import {
  SUITS,
  MIN_PLAYERS,
  MAX_PLAYERS,
  HAND_SIZE,
  getTargetsForDealer,
  dealInitialFive,
  dealRemainingFive,
  sortFiveThreeTwoHand,
  getLegalCards,
  validateCardPlay,
  determineTrickWinner,
  buildPullQueue,
  checkGameEnd,
  nextSeatIndex,
} from './engine.js';
import { chooseBotTrump, chooseBotReturnCard, chooseBotCard } from './botAI.js';

const TRICK_PAUSE_MS = 1450;
const BOT_THINK_MS = 720;

export const meta = Object.freeze({
  id: 'five-three-two',
  name: '5-3-2',
  subtitle: 'Teen Do Paanch · 3-Player',
  description: '30-card Indian trick-taking game with 5/3/2 targets, chosen trump & card pulling.',
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  deckLabel: '30 cards (8–A + 7♠, 7♥)',
  emblem: '5·3·2',
  accent: 'gold',
  tags: ['3 Players', '30 Cards', 'Card Pull'],
});

export const defaultSettings = Object.freeze({
  maxRounds: 3,
  enablePulling: true,
});

export function sanitizeSettings(input, current = defaultSettings) {
  let maxRounds = Number(input?.maxRounds ?? current.maxRounds);
  if (!Number.isFinite(maxRounds)) maxRounds = current.maxRounds;
  maxRounds = Math.max(1, Math.min(18, Math.round(maxRounds)));

  const enablePulling =
    typeof input?.enablePulling === 'boolean'
      ? input.enablePulling
      : Boolean(current.enablePulling);

  return { maxRounds, enablePulling };
}

export function initRoomState() {
  return {
    dealerIndex: 0,
    roundNumber: 0,
    handSize: HAND_SIZE,
    trumpSuit: null,
    trumpCallerIndex: 0,
    deckRemainder: [],
    currentTurnIndex: 0,
    trickNumber: 0,
    currentTrick: [],
    trickLocked: false,
    lastTrick: null,
    pendingPulls: [],
    activePull: null, // { pullerId, pullerName, victimId, victimName, stage: 'pick' | 'return', pulledCard: card | null }
    completedPullsThisRound: [],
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
    target: 0,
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
  room.pendingPulls = [];
  room.activePull = null;
  room.completedPullsThisRound = [];
  room.roundHistory = [];
  room.lastRoundSummary = null;
  room.gameResult = null;

  for (const p of room.players) {
    p.totalScore = 0;
    p.roundScore = 0;
    p.tricksWon = 0;
    p.target = 0;
    p.hand = [];
  }

  startNewRound(room, ctx);
}

export function playAgain(room, ctx) {
  clearTimers(room);
  room.roundNumber = 0;
  room.dealerIndex = nextSeatIndex(room.dealerIndex, room.players.length);
  room.pendingPulls = [];
  room.activePull = null;
  room.completedPullsThisRound = [];
  room.roundHistory = [];
  room.lastRoundSummary = null;
  room.gameResult = null;

  for (const p of room.players) {
    p.totalScore = 0;
    p.roundScore = 0;
    p.tricksWon = 0;
    p.target = 0;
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

  const targets = getTargetsForDealer(room.dealerIndex);
  const { hands, remainder } = dealInitialFive();

  room.trumpSuit = null;
  room.deckRemainder = remainder;
  room.trickNumber = 1;
  room.currentTrick = [];
  room.trickLocked = false;
  room.lastTrick = null;
  room.lastRoundSummary = null;
  room.completedPullsThisRound = [];
  room.activePull = null;

  room.players.forEach((p, idx) => {
    p.hand = hands[idx];
    p.target = targets[idx];
    p.tricksWon = 0;
    p.roundScore = 0;
  });

  // The player assigned target 5 selects trump and leads trick 1
  const callerIndex = targets.indexOf(5);
  room.trumpCallerIndex = callerIndex;
  room.currentTurnIndex = callerIndex;
  room.phase = 'trumpSelect';

  ctx.broadcastRoomState(room);
  ctx.broadcastGameState(room);
  maybeScheduleBotAction(room, ctx);
}

function applySelectTrump(room, playerId, suit, ctx) {
  if (room.phase !== 'trumpSelect') {
    throw new Error('Trump can only be selected right now.');
  }
  const caller = room.players[room.trumpCallerIndex];
  if (!caller || caller.id !== playerId) {
    throw new Error('Only the 5-target player can choose trump.');
  }
  if (!SUITS.includes(suit)) {
    throw new Error('Invalid trump suit.');
  }

  room.trumpSuit = suit;
  const fullHands = dealRemainingFive(
    room.players.map((p) => p.hand),
    room.deckRemainder,
    suit,
  );
  room.deckRemainder = [];
  room.players.forEach((p, idx) => {
    p.hand = fullHands[idx];
  });

  if (room.settings.enablePulling && room.pendingPulls.length > 0) {
    room.phase = 'pulling';
    advancePullQueue(room, ctx);
  } else {
    room.pendingPulls = [];
    room.activePull = null;
    room.phase = 'playing';
    room.currentTurnIndex = room.trumpCallerIndex;
    ctx.broadcastGameState(room);
    maybeScheduleBotAction(room, ctx);
  }
}

function advancePullQueue(room, ctx) {
  if (room.pendingPulls.length === 0) {
    room.activePull = null;
    room.phase = 'playing';
    room.currentTurnIndex = room.trumpCallerIndex;
    ctx.broadcastGameState(room);
    maybeScheduleBotAction(room, ctx);
    return;
  }

  const next = room.pendingPulls.shift();
  const pullerSeat = room.players.findIndex((p) => p.id === next.pullerId);
  room.activePull = {
    ...next,
    stage: 'pick',
    pulledCard: null,
  };
  room.currentTurnIndex = pullerSeat;
  ctx.broadcastGameState(room);
  maybeScheduleBotAction(room, ctx);
}

function applyPullCard(room, playerId, ctx) {
  if (room.phase !== 'pulling' || !room.activePull || room.activePull.stage !== 'pick') {
    throw new Error('No card pull is active right now.');
  }
  if (room.activePull.pullerId !== playerId) {
    throw new Error('It is not your turn to pull a card.');
  }

  const victim = room.players.find((p) => p.id === room.activePull.victimId);
  if (!victim || victim.hand.length === 0) {
    advancePullQueue(room, ctx);
    return;
  }

  // Strictly random server-side pick so puller cannot peek
  const randomIdx = randomInt(victim.hand.length);
  const [stolenCard] = victim.hand.splice(randomIdx, 1);
  room.activePull.pulledCard = stolenCard;
  room.activePull.stage = 'return';

  ctx.broadcastGameState(room);
  maybeScheduleBotAction(room, ctx);
}

function applyReturnCard(room, playerId, cardId, ctx) {
  if (room.phase !== 'pulling' || !room.activePull || room.activePull.stage !== 'return') {
    throw new Error('No card return is active right now.');
  }
  if (room.activePull.pullerId !== playerId) {
    throw new Error('It is not your turn to return a card.');
  }

  const puller = room.players.find((p) => p.id === room.activePull.pullerId);
  const victim = room.players.find((p) => p.id === room.activePull.victimId);
  const idx = puller.hand.findIndex((c) => c.id === cardId);
  if (idx === -1) {
    throw new Error('Selected card must come from your existing hand (not the card you just pulled).');
  }

  const [returnedCard] = puller.hand.splice(idx, 1);
  puller.hand.push(room.activePull.pulledCard);
  victim.hand.push(returnedCard);

  puller.hand = sortFiveThreeTwoHand(puller.hand, room.trumpSuit);
  victim.hand = sortFiveThreeTwoHand(victim.hand, room.trumpSuit);

  const swapRecord = {
    pullerId: puller.id,
    pullerName: puller.name,
    victimId: victim.id,
    victimName: victim.name,
    pulledCard: { ...room.activePull.pulledCard },
    returnedCard: { ...returnedCard },
  };
  room.completedPullsThisRound.push(swapRecord);

  // Only reveal the swapped cards to the puller and victim; bystanders see names only.
  for (const p of room.players) {
    if (p.isBot || !p.connected || !p.socketId) continue;
    const isParticipant = p.id === puller.id || p.id === victim.id;
    ctx.io.to(p.socketId).emit('cardSwapped', {
      pullerId: puller.id,
      pullerName: puller.name,
      victimId: victim.id,
      victimName: victim.name,
      ...(isParticipant
        ? {
            pulledCard: { ...swapRecord.pulledCard },
            returnedCard: { ...swapRecord.returnedCard },
          }
        : {}),
    });
  }

  advancePullQueue(room, ctx);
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
  const winnerEntry = determineTrickWinner(room.currentTrick, room.trumpSuit);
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
    const diff = p.tricksWon - p.target;
    p.roundScore = diff;
    p.totalScore += diff;
    return {
      playerId: p.id,
      name: p.name,
      isBot: p.isBot,
      target: p.target,
      tricksWon: p.tricksWon,
      roundScore: diff,
      totalScore: p.totalScore,
      status: diff === 0 ? 'exact' : diff > 0 ? 'over' : 'failed',
    };
  });

  const nextPullQueue = room.settings.enablePulling ? buildPullQueue(room.players) : [];
  room.pendingPulls = nextPullQueue;

  const roundSummary = {
    roundNumber: room.roundNumber,
    trumpSuit: room.trumpSuit,
    settings: { ...room.settings },
    breakdown,
    nextRoundPulls: nextPullQueue.map((q) => ({ ...q })),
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
        target: p.target,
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
  if (!['trumpSelect', 'pulling', 'playing'].includes(room.phase)) return;
  if (room.trickLocked) return;

  const activePlayer = room.players[room.currentTurnIndex];
  if (!activePlayer || !activePlayer.isBot) return;

  const expectedPhase = room.phase;
  const expectedTurn = room.currentTurnIndex;
  const expectedRound = room.roundNumber;
  const expectedStage = room.activePull?.stage ?? null;

  room.botTimer = setTimeout(() => {
    room.botTimer = null;
    if (
      room.phase !== expectedPhase ||
      room.currentTurnIndex !== expectedTurn ||
      room.roundNumber !== expectedRound ||
      room.trickLocked ||
      (room.activePull?.stage ?? null) !== expectedStage
    ) {
      return;
    }

    if (room.phase === 'trumpSelect') {
      const suit = chooseBotTrump(activePlayer.hand);
      applySelectTrump(room, activePlayer.id, suit, ctx);
    } else if (room.phase === 'pulling') {
      if (room.activePull.stage === 'pick') {
        applyPullCard(room, activePlayer.id, ctx);
      } else {
        const returnCard = chooseBotReturnCard(activePlayer.hand, room.trumpSuit);
        applyReturnCard(room, activePlayer.id, returnCard.id, ctx);
      }
    } else if (room.phase === 'playing') {
      const card = chooseBotCard(activePlayer.hand, room.currentTrick, room.trumpSuit);
      applyCardPlay(room, activePlayer.id, card.id, ctx);
    }
  }, BOT_THINK_MS);
}

export function handleAction(room, player, action, payload, ctx) {
  switch (action) {
    case 'selectTrump': {
      const suit = typeof payload === 'string' ? payload : payload?.suit;
      applySelectTrump(room, player.id, suit, ctx);
      return { suit };
    }
    case 'pullCard': {
      applyPullCard(room, player.id, ctx);
      return { pulled: true };
    }
    case 'returnCard': {
      const cardId = typeof payload === 'string' ? payload : payload?.cardId;
      applyReturnCard(room, player.id, cardId, ctx);
      return { cardId };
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
      throw new Error(`Unknown 5-3-2 action: ${action}`);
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
    room.currentTrick.length > 0
      ? determineTrickWinner(room.currentTrick, room.trumpSuit)
      : null;

  const isViewerTurn =
    ['trumpSelect', 'pulling', 'playing'].includes(room.phase) &&
    !room.trickLocked &&
    room.currentTurnIndex === viewerSeat;

  const legalCardIds =
    room.phase === 'playing' && isViewerTurn
      ? getLegalCards(viewer.hand, room.currentTrick).map((c) => c.id)
      : [];

  let activePullView = null;
  if (room.activePull) {
    const isPuller = room.activePull.pullerId === viewer.id;
    const isVictim = room.activePull.victimId === viewer.id;
    const victim = room.players.find((p) => p.id === room.activePull.victimId);
    activePullView = {
      pullerId: room.activePull.pullerId,
      pullerName: room.activePull.pullerName,
      victimId: room.activePull.victimId,
      victimName: room.activePull.victimName,
      victimCardCount: victim?.hand.length ?? 0,
      stage: room.activePull.stage,
      remainingAfter: room.pendingPulls.length,
      // Reveal the stolen card to the puller and victim only (never bystanders)
      pulledCard:
        (isPuller || isVictim) && room.activePull.pulledCard
          ? { ...room.activePull.pulledCard }
          : null,
    };
  }

  const completedPullsView = room.completedPullsThisRound.map((swap) => {
    const isParticipant = swap.pullerId === viewer.id || swap.victimId === viewer.id;
    const base = {
      pullerId: swap.pullerId,
      pullerName: swap.pullerName,
      victimId: swap.victimId,
      victimName: swap.victimName,
    };
    if (!isParticipant || !swap.pulledCard || !swap.returnedCard) {
      return base;
    }
    return {
      ...base,
      pulledCard: { ...swap.pulledCard },
      returnedCard: { ...swap.returnedCard },
    };
  });

  return {
    gameId: meta.id,
    roomCode: room.code,
    hostId: room.hostId,
    phase: room.phase,
    settings: { ...room.settings },
    trumpSuit: room.trumpSuit,
    trumpCallerIndex: room.trumpCallerIndex,
    roundNumber: room.roundNumber,
    handSize: room.handSize,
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
    activePull: activePullView,
    completedPullsThisRound: completedPullsView,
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
      target: p.target,
      tricksWon: p.tricksWon,
      roundScore: p.roundScore,
      totalScore: p.totalScore,
      isDealer: idx === room.dealerIndex,
      isTrumpCaller: idx === room.trumpCallerIndex,
      isTurn:
        ['trumpSelect', 'pulling', 'playing'].includes(room.phase) &&
        !room.trickLocked &&
        idx === room.currentTurnIndex,
    })),
  };
}
