import { shuffleDeck } from '../common/cards.js';
import {
  MIN_PLAYERS,
  MAX_PLAYERS,
  HAND_SIZE,
  FIRST_DROP_PENALTY,
  MIDDLE_DROP_PENALTY,
  WRONG_SHOW_PENALTY,
  dealRummyRound,
  isJoker,
  classifyGroup,
  validateDeclaration,
  calculateGroupsPenalty,
  autoGroupHand,
  checkGameEnd,
  nextSeatIndex,
} from './engine.js';
import { chooseBotDrawAction, chooseBotDiscardAction } from './botAI.js';

const BOT_THINK_MS = 820;

export const meta = Object.freeze({
  id: 'rummy',
  name: 'Rummy',
  subtitle: '13-Card Indian Rummy',
  description: '3-deck 13-card Rummy with all Jokers & wildcard cut Joker. Make 1 Pure + 2nd Sequence to declare!',
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  deckLabel: '3 decks (162 cards)',
  emblem: '13R',
  accent: 'violet',
  tags: ['2–6 Players', '3 Decks + Jokers', 'Drop 20/40'],
});

export const defaultSettings = Object.freeze({
  mode: 'maxRounds', // 'maxRounds' | 'targetScore'
  maxRounds: 3,
  targetScore: 200,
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
  targetScore = Math.max(100, Math.min(1000, Math.round(targetScore / 50) * 50));

  return { mode, maxRounds, targetScore };
}

export function initRoomState() {
  return {
    roundNumber: 0,
    dealerIndex: 0,
    currentTurnIndex: 0,
    turnStage: 'draw', // 'draw' | 'discard'
    closedPile: [],
    openPile: [],
    wildCard: null,
    wildRank: null,
    lastAction: null,
    roundHistory: [],
    lastRoundSummary: null,
    gameResult: null,
    botTimer: null,
  };
}

export function initPlayerState() {
  return {
    hand: [],
    groupIds: [], // array of arrays of cardIds matching hand
    turnCount: 0,
    lastDrawnCardId: null,
    lastDrawnSource: null, // 'closed' | 'open' | null
    dropped: false,
    dropType: null, // 'first' | 'middle' | 'wrongShow' | null
    roundScore: 0,
    totalScore: 0,
    roundsWon: 0,
  };
}

export function clearTimers(room) {
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }
}

function getActivePlayers(room) {
  return room.players.filter((p) => !p.dropped);
}

function findNextActiveSeat(room, fromIndex) {
  const total = room.players.length;
  for (let offset = 1; offset <= total; offset += 1) {
    const idx = (fromIndex + offset) % total;
    if (!room.players[idx].dropped) return idx;
  }
  return -1;
}

/**
 * Rebuild card object groups from a player's saved groupIds, keeping every card in hand once.
 */
function resolvePlayerGroups(player, wildRank) {
  const byId = new Map(player.hand.map((c) => [c.id, c]));
  const used = new Set();
  const resolved = [];

  for (const group of player.groupIds || []) {
    if (!Array.isArray(group)) continue;
    const cards = [];
    for (const id of group) {
      if (byId.has(id) && !used.has(id)) {
        cards.push(byId.get(id));
        used.add(id);
      }
    }
    if (cards.length > 0) resolved.push(cards);
  }

  const leftover = player.hand.filter((c) => !used.has(c.id));
  if (leftover.length > 0) {
    if (resolved.length === 0) {
      return autoGroupHand(player.hand, wildRank);
    }
    resolved.push(leftover);
  }
  return resolved;
}

function syncGroupIdsAfterAdd(player, cardId) {
  if (!Array.isArray(player.groupIds) || player.groupIds.length === 0) {
    player.groupIds = [player.hand.map((c) => c.id)];
    return;
  }
  player.groupIds[player.groupIds.length - 1].push(cardId);
}

function syncGroupIdsAfterRemove(player, cardId) {
  if (!Array.isArray(player.groupIds)) return;
  player.groupIds = player.groupIds
    .map((g) => g.filter((id) => id !== cardId))
    .filter((g) => g.length > 0);
}

function reshuffleClosedIfNeeded(room) {
  if (room.closedPile.length > 0) return;
  if (room.openPile.length <= 1) return;
  const top = room.openPile.pop();
  room.closedPile = shuffleDeck(room.openPile);
  room.openPile = [top];
}

function canPickOpenPile(room) {
  if (room.openPile.length === 0) return false;
  const top = room.openPile[room.openPile.length - 1];
  // Classic rule: cannot pick a printed joker from open pile after the very first flipped card
  if (room.openPile.length > 1 && top.isPrintedJoker) return false;
  return true;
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
    p.roundsWon = 0;
    p.hand = [];
    p.groupIds = [];
    p.turnCount = 0;
    p.lastDrawnCardId = null;
    p.lastDrawnSource = null;
    p.dropped = false;
    p.dropType = null;
  }

  startNewRound(room, ctx);
}

export function playAgain(room, ctx) {
  startGame(room, ctx);
}

function startNewRound(room, ctx) {
  clearTimers(room);
  room.roundNumber += 1;
  if (room.roundNumber > 1) {
    room.dealerIndex = nextSeatIndex(room.dealerIndex, room.players.length);
  }

  const deal = dealRummyRound(room.players.length);
  room.closedPile = deal.closedPile;
  room.openPile = deal.openPile;
  room.wildCard = deal.wildCard;
  room.wildRank = deal.wildRank;
  room.turnStage = 'draw';
  room.lastAction = null;
  room.lastRoundSummary = null;

  room.players.forEach((p, idx) => {
    p.hand = deal.hands[idx];
    p.groupIds = [deal.hands[idx].map((c) => c.id)];
    p.turnCount = 0;
    p.lastDrawnCardId = null;
    p.lastDrawnSource = null;
    p.dropped = false;
    p.dropType = null;
    p.roundScore = 0;
  });

  room.currentTurnIndex = nextSeatIndex(room.dealerIndex, room.players.length);
  room.phase = 'playing';

  ctx.broadcastRoomState(room);
  ctx.broadcastGameState(room);
  scheduleBotIfNeeded(room, ctx);
}

function finishRound(room, winner, winnerGroups, reason, ctx) {
  clearTimers(room);
  winner.roundsWon += 1;

  const breakdown = room.players.map((p) => {
    let penalty = 0;
    let displayGroups = [];
    let status = 'winner';

    if (p.id === winner.id) {
      penalty = 0;
      displayGroups = winnerGroups || autoGroupHand(p.hand, room.wildRank);
      status = 'winner';
    } else if (p.dropped) {
      penalty = p.roundScore;
      status = p.dropType || 'drop';
      displayGroups = autoGroupHand(p.hand, room.wildRank);
    } else {
      const playerGroups = resolvePlayerGroups(p, room.wildRank);
      const autoGroups = autoGroupHand(p.hand, room.wildRank);
      const pPenalty = calculateGroupsPenalty(playerGroups, room.wildRank);
      const aPenalty = calculateGroupsPenalty(autoGroups, room.wildRank);
      // Use whichever grouping gives the player the fairer (lower) penalty
      if (aPenalty < pPenalty) {
        penalty = aPenalty;
        displayGroups = autoGroups;
      } else {
        penalty = pPenalty;
        displayGroups = playerGroups;
      }
      status = 'lost';
    }

    p.roundScore = penalty;
    p.totalScore += penalty;

    return {
      playerId: p.id,
      name: p.name,
      isBot: p.isBot,
      isWinner: p.id === winner.id,
      status,
      roundScore: penalty,
      totalScore: p.totalScore,
      groups: displayGroups.map((g) => ({
        type: classifyGroup(g, room.wildRank),
        cards: g.map((c) => ({ ...c })),
      })),
    };
  });

  const roundSummary = {
    roundNumber: room.roundNumber,
    winnerId: winner.id,
    winnerName: winner.name,
    reason,
    wildCard: room.wildCard ? { ...room.wildCard } : null,
    wildRank: room.wildRank,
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

function assertTurn(room, playerId, expectedStage) {
  if (room.phase !== 'playing') {
    throw new Error('The round is not active.');
  }
  const active = room.players[room.currentTurnIndex];
  if (!active || active.id !== playerId || active.dropped) {
    throw new Error('It is not your turn.');
  }
  if (expectedStage && room.turnStage !== expectedStage) {
    throw new Error(
      expectedStage === 'draw'
        ? 'You must draw a card first.'
        : 'You need to discard or declare now.',
    );
  }
  return active;
}

function applyDrawClosed(room, playerId, ctx) {
  const player = assertTurn(room, playerId, 'draw');
  reshuffleClosedIfNeeded(room);
  const card = room.closedPile.pop();
  if (!card) {
    throw new Error('No cards left to draw.');
  }
  player.hand.push(card);
  player.lastDrawnCardId = card.id;
  player.lastDrawnSource = 'closed';
  syncGroupIdsAfterAdd(player, card.id);
  room.turnStage = 'discard';
  room.lastAction = `${player.name} drew from Closed Deck`;
  ctx.broadcastGameState(room);
  scheduleBotIfNeeded(room, ctx);
}

function applyDrawOpen(room, playerId, ctx) {
  const player = assertTurn(room, playerId, 'draw');
  if (!canPickOpenPile(room)) {
    throw new Error('Cannot pick that card from the Open Pile.');
  }
  const card = room.openPile.pop();
  player.hand.push(card);
  player.lastDrawnCardId = card.id;
  player.lastDrawnSource = 'open';
  syncGroupIdsAfterAdd(player, card.id);
  room.turnStage = 'discard';
  room.lastAction = `${player.name} picked ${card.isPrintedJoker ? 'Joker' : card.rank} from Open Pile`;
  ctx.broadcastGameState(room);
  scheduleBotIfNeeded(room, ctx);
}

function applyDiscard(room, playerId, cardId, ctx) {
  const player = assertTurn(room, playerId, 'discard');
  const idx = player.hand.findIndex((c) => c.id === cardId);
  if (idx === -1) {
    throw new Error('Card is not in your hand.');
  }
  const [discarded] = player.hand.splice(idx, 1);
  syncGroupIdsAfterRemove(player, discarded.id);
  room.openPile.push(discarded);
  player.turnCount += 1;
  player.lastDrawnCardId = null;
  player.lastDrawnSource = null;
  room.turnStage = 'draw';
  room.lastAction = `${player.name} discarded ${discarded.isPrintedJoker ? 'Joker' : discarded.rank}`;

  const nextIdx = findNextActiveSeat(room, room.currentTurnIndex);
  room.currentTurnIndex = nextIdx >= 0 ? nextIdx : room.currentTurnIndex;
  ctx.broadcastGameState(room);
  scheduleBotIfNeeded(room, ctx);
}

function applyDrop(room, playerId, ctx) {
  const player = assertTurn(room, playerId, 'draw');
  const isFirst = player.turnCount === 0;
  const penalty = isFirst ? FIRST_DROP_PENALTY : MIDDLE_DROP_PENALTY;
  player.dropped = true;
  player.lastDrawnCardId = null;
  player.lastDrawnSource = null;
  player.dropType = isFirst ? 'first' : 'middle';
  player.roundScore = penalty;
  room.lastAction = `${player.name} took a ${isFirst ? 'First' : 'Middle'} Drop (${penalty} pts)`;

  const active = getActivePlayers(room);
  if (active.length <= 1) {
    if (active.length === 1) {
      finishRound(room, active[0], null, 'drop', ctx);
    }
    return;
  }

  const nextIdx = findNextActiveSeat(room, room.currentTurnIndex);
  room.currentTurnIndex = nextIdx >= 0 ? nextIdx : room.currentTurnIndex;
  ctx.broadcastGameState(room);
  scheduleBotIfNeeded(room, ctx);
}

function applyDeclare(room, playerId, payload, ctx) {
  const player = assertTurn(room, playerId, 'discard');
  const discardCardId = payload?.discardCardId;
  const idx = player.hand.findIndex((c) => c.id === discardCardId);
  if (idx === -1) {
    throw new Error('Select a valid card from your hand to discard and declare.');
  }

  const remainingHand = player.hand.filter((c) => c.id !== discardCardId);
  let submittedGroups = [];

  if (Array.isArray(payload?.groups) && payload.groups.length > 0) {
    const byId = new Map(remainingHand.map((c) => [c.id, c]));
    const seen = new Set();
    for (const g of payload.groups) {
      if (!Array.isArray(g)) continue;
      const cards = [];
      for (const id of g) {
        if (byId.has(id) && !seen.has(id)) {
          cards.push(byId.get(id));
          seen.add(id);
        }
      }
      if (cards.length > 0) submittedGroups.push(cards);
    }
    if (seen.size !== HAND_SIZE) {
      submittedGroups = autoGroupHand(remainingHand, room.wildRank);
    }
  } else {
    submittedGroups = autoGroupHand(remainingHand, room.wildRank);
  }

  const check = validateDeclaration(submittedGroups, room.wildRank);
  if (check.valid) {
    const [discarded] = player.hand.splice(idx, 1);
    player.lastDrawnCardId = null;
    player.lastDrawnSource = null;
    syncGroupIdsAfterRemove(player, discarded.id);
    room.openPile.push(discarded);
    room.lastAction = `${player.name} declared a valid Rummy!`;
    finishRound(room, player, submittedGroups, 'declare', ctx);
    return;
  }

  // Wrong Show penalty (80 pts) — player is eliminated from this round
  const [discarded] = player.hand.splice(idx, 1);
  player.lastDrawnCardId = null;
  player.lastDrawnSource = null;
  syncGroupIdsAfterRemove(player, discarded.id);
  room.openPile.push(discarded);
  player.dropped = true;
  player.dropType = 'wrongShow';
  player.roundScore = WRONG_SHOW_PENALTY;
  room.turnStage = 'draw';
  room.lastAction = `${player.name} made a Wrong Show (${WRONG_SHOW_PENALTY} pts penalty)!`;

  ctx.io.to(room.code).emit('wrongShow', {
    playerId: player.id,
    playerName: player.name,
    reason: check.reason,
    penalty: WRONG_SHOW_PENALTY,
  });

  const active = getActivePlayers(room);
  if (active.length <= 1) {
    if (active.length === 1) {
      finishRound(room, active[0], null, 'wrongShow', ctx);
    }
    return;
  }

  const nextIdx = findNextActiveSeat(room, room.currentTurnIndex);
  room.currentTurnIndex = nextIdx >= 0 ? nextIdx : room.currentTurnIndex;
  ctx.broadcastGameState(room);
  scheduleBotIfNeeded(room, ctx);
}

function applySaveGroups(room, player, groupIds, ctx) {
  if (!Array.isArray(groupIds)) return;
  const byId = new Set(player.hand.map((c) => c.id));
  const used = new Set();
  const clean = [];

  for (const g of groupIds) {
    if (!Array.isArray(g)) continue;
    const ids = [];
    for (const id of g) {
      if (byId.has(id) && !used.has(id)) {
        ids.push(id);
        used.add(id);
      }
    }
    if (ids.length > 0) clean.push(ids);
  }

  const leftover = player.hand.filter((c) => !used.has(c.id)).map((c) => c.id);
  if (leftover.length > 0) clean.push(leftover);

  player.groupIds = clean;
  ctx.emitGameStateToPlayer(room, player);
}

function scheduleBotIfNeeded(room, ctx) {
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }
  if (room.phase !== 'playing') return;

  const bot = room.players[room.currentTurnIndex];
  if (!bot || !bot.isBot || bot.dropped) return;

  const expectedRound = room.roundNumber;
  const expectedTurn = room.currentTurnIndex;
  const expectedStage = room.turnStage;

  room.botTimer = setTimeout(() => {
    room.botTimer = null;
    if (
      room.phase !== 'playing' ||
      room.roundNumber !== expectedRound ||
      room.currentTurnIndex !== expectedTurn ||
      room.turnStage !== expectedStage
    ) {
      return;
    }

    if (room.turnStage === 'draw') {
      const openTop = room.openPile[room.openPile.length - 1] || null;
      const move = chooseBotDrawAction({
        hand: bot.hand,
        openTop,
        wildRank: room.wildRank,
        turnCount: bot.turnCount,
        canPickOpen: canPickOpenPile(room),
      });
      if (move.action === 'drop') {
        applyDrop(room, bot.id, ctx);
      } else if (move.action === 'drawOpen') {
        applyDrawOpen(room, bot.id, ctx);
      } else {
        applyDrawClosed(room, bot.id, ctx);
      }
    } else {
      const move = chooseBotDiscardAction(bot.hand, room.wildRank);
      if (move.action === 'declare') {
        applyDeclare(room, bot.id, { discardCardId: move.discardCardId, groups: move.groups }, ctx);
      } else {
        applyDiscard(room, bot.id, move.cardId, ctx);
      }
    }
  }, BOT_THINK_MS);
}

export function handleAction(room, player, action, payload, ctx) {
  switch (action) {
    case 'drawClosed':
      applyDrawClosed(room, player.id, ctx);
      return { drawn: 'closed' };
    case 'drawOpen':
      applyDrawOpen(room, player.id, ctx);
      return { drawn: 'open' };
    case 'discardCard':
      applyDiscard(room, player.id, typeof payload === 'string' ? payload : payload?.cardId, ctx);
      return { discarded: true };
    case 'drop':
      applyDrop(room, player.id, ctx);
      return { dropped: true };
    case 'declare':
      applyDeclare(room, player.id, payload, ctx);
      return { declared: true };
    case 'saveGroups':
      applySaveGroups(room, player, payload?.groupIds, ctx);
      return { saved: true };
    case 'autoArrange': {
      const arranged = autoGroupHand(player.hand, room.wildRank);
      player.groupIds = arranged.map((g) => g.map((c) => c.id));
      ctx.emitGameStateToPlayer(room, player);
      return { arranged: true };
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
      throw new Error(`Unknown Rummy action: ${action}`);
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
    room.phase === 'playing' &&
    !viewer.dropped &&
    room.currentTurnIndex === viewerSeat;

  const myGroups = resolvePlayerGroups(viewer, room.wildRank);
  const groupDetails = myGroups.map((cards) => ({
    type: classifyGroup(cards, room.wildRank),
    cards: cards.map((c) => ({ ...c, isWild: isJoker(c, room.wildRank) })),
  }));
  const pureCount = groupDetails.filter((g) => g.type === 'pure').length;
  const seqCount = groupDetails.filter((g) => g.type === 'pure' || g.type === 'impure').length;
  const livePenalty = calculateGroupsPenalty(myGroups, room.wildRank);
  const topOpen = room.openPile.length > 0 ? room.openPile[room.openPile.length - 1] : null;
  const drawnCardRaw =
    viewer.lastDrawnCardId && isViewerTurn && room.turnStage === 'discard'
      ? viewer.hand.find((c) => c.id === viewer.lastDrawnCardId) || null
      : null;

  return {
    gameId: meta.id,
    roomCode: room.code,
    hostId: room.hostId,
    phase: room.phase,
    settings: { ...room.settings },
    roundNumber: room.roundNumber,
    dealerIndex: room.dealerIndex,
    currentTurnIndex: room.currentTurnIndex,
    currentTurnPlayerId: room.players[room.currentTurnIndex]?.id ?? null,
    turnStage: room.turnStage,
    closedCount: room.closedPile.length,
    openCount: room.openPile.length,
    openTop: topOpen ? { ...topOpen, isWild: isJoker(topOpen, room.wildRank) } : null,
    canPickOpen: canPickOpenPile(room),
    wildCard: room.wildCard ? { ...room.wildCard } : null,
    wildRank: room.wildRank,
    lastAction: room.lastAction,
    lastRoundSummary: room.lastRoundSummary,
    gameResult: room.gameResult,
    me: {
      id: viewer.id,
      name: viewer.name,
      seatIndex: viewerSeat,
      hand: viewer.hand.map((c) => ({ ...c, isWild: isJoker(c, room.wildRank) })),
      groups: groupDetails,
      pureCount,
      seqCount,
      livePenalty,
      lastDrawnCardId: drawnCardRaw ? drawnCardRaw.id : null,
      lastDrawnSource: drawnCardRaw ? viewer.lastDrawnSource : null,
      lastDrawnCard: drawnCardRaw ? { ...drawnCardRaw, isWild: isJoker(drawnCardRaw, room.wildRank) } : null,
      totalScore: viewer.totalScore,
      roundScore: viewer.roundScore,
      dropped: viewer.dropped,
      dropType: viewer.dropType,
      dropPenalty: viewer.turnCount === 0 ? FIRST_DROP_PENALTY : MIDDLE_DROP_PENALTY,
      turnCount: viewer.turnCount,
      isMyTurn: isViewerTurn,
      canDraw: isViewerTurn && room.turnStage === 'draw',
      canDiscard: isViewerTurn && room.turnStage === 'discard',
      canDrop: isViewerTurn && room.turnStage === 'draw',
    },
    players: room.players.map((p, idx) => ({
      id: p.id,
      name: p.name,
      isBot: p.isBot,
      connected: p.connected,
      seatIndex: idx,
      cardCount: p.hand.length,
      dropped: p.dropped,
      dropType: p.dropType,
      roundScore: p.roundScore,
      totalScore: p.totalScore,
      roundsWon: p.roundsWon,
      isDealer: idx === room.dealerIndex,
      isTurn: room.phase === 'playing' && !p.dropped && idx === room.currentTurnIndex,
    })),
  };
}
