import {
  MIN_PLAYERS,
  MAX_PLAYERS,
  createShuffledDeck,
  evaluateBestHand,
  findNextSeat,
  calculateSidePots,
  resolveShowdownPots,
  nextSeatIndex,
} from './engine.js';
import { chooseBotPokerAction } from './botAI.js';

const BOT_THINK_MS = 850;
const STREETS = ['preflop', 'flop', 'turn', 'river'];

export const meta = Object.freeze({
  id: 'poker',
  name: "Texas Hold'em",
  subtitle: 'Poker · Virtual Chips',
  description: "Classic No-Limit Texas Hold'em with community cards, side pots, Check/Call/Raise/Fold & virtual chips.",
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  deckLabel: '52 cards (2 hole + 5 board)',
  emblem: 'PK',
  accent: 'amber',
  tags: ['2–6 Players', '5,000 Chips', '25/50 Blinds'],
});

export const defaultSettings = Object.freeze({
  startingChips: 5000,
  smallBlind: 25,
  bigBlind: 50,
});

export function sanitizeSettings(input, current = defaultSettings) {
  let startingChips = Number(input?.startingChips ?? current.startingChips);
  if (!Number.isFinite(startingChips)) startingChips = current.startingChips;
  startingChips = Math.max(500, Math.min(100000, Math.round(startingChips / 100) * 100));

  let bigBlind = Number(input?.bigBlind ?? current.bigBlind);
  if (!Number.isFinite(bigBlind)) bigBlind = current.bigBlind;
  bigBlind = Math.max(20, Math.min(2000, Math.round(bigBlind / 10) * 10));
  const maxBB = Math.max(20, Math.floor(startingChips / 10 / 10) * 10);
  bigBlind = Math.min(bigBlind, maxBB);

  const smallBlind = Math.max(10, Math.floor(bigBlind / 2));
  return { startingChips, smallBlind, bigBlind };
}

export function initRoomState() {
  return {
    handNumber: 0,
    dealerIndex: 0,
    smallBlindIndex: 0,
    bigBlindIndex: 1,
    currentTurnIndex: 0,
    street: 'preflop', // 'preflop' | 'flop' | 'turn' | 'river'
    deck: [],
    community: [],
    currentBet: 0,
    lastRaiseSize: 50,
    lastAction: null,
    lastHandSummary: null,
    botTimer: null,
  };
}

export function initPlayerState(startingChips = defaultSettings.startingChips) {
  return {
    chips: startingChips,
    rebuys: 0,
    handsWon: 0,
    hand: [],
    folded: false,
    allIn: false,
    sittingOut: false,
    streetBet: 0,
    totalHandBet: 0,
    actedThisStreet: false,
    lastMove: null,
  };
}

export function clearTimers(room) {
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }
}

function getActivePlayers(room) {
  return room.players.filter((p) => !p.folded && !p.sittingOut);
}

function getTotalPot(room) {
  return room.players.reduce((sum, p) => sum + (p.totalHandBet || 0), 0);
}

function postChips(player, amount) {
  const pay = Math.max(0, Math.min(amount, player.chips));
  player.chips -= pay;
  player.streetBet += pay;
  player.totalHandBet += pay;
  if (player.chips === 0) player.allIn = true;
  return pay;
}

export function startGame(room, ctx) {
  clearTimers(room);
  room.handNumber = 0;
  room.dealerIndex = Math.floor(Math.random() * room.players.length);
  room.lastHandSummary = null;

  for (const p of room.players) {
    p.chips = room.settings.startingChips;
    p.rebuys = 0;
    p.handsWon = 0;
    p.hand = [];
    p.folded = false;
    p.allIn = false;
    p.sittingOut = false;
    p.streetBet = 0;
    p.totalHandBet = 0;
    p.actedThisStreet = false;
    p.lastMove = null;
  }

  startNewHand(room, ctx);
}

export function playAgain(room, ctx) {
  startGame(room, ctx);
}

function startNewHand(room, ctx) {
  clearTimers(room);
  const { smallBlind, bigBlind, startingChips } = room.settings;

  room.handNumber += 1;
  if (room.handNumber > 1) {
    room.dealerIndex = nextSeatIndex(room.dealerIndex, room.players.length);
  }

  room.deck = createShuffledDeck();
  room.community = [];
  room.street = 'preflop';
  room.currentBet = 0;
  room.lastRaiseSize = bigBlind;
  room.lastAction = null;
  room.lastHandSummary = null;

  const eligible = [];
  for (const p of room.players) {
    p.hand = [];
    p.folded = false;
    p.allIn = false;
    p.streetBet = 0;
    p.totalHandBet = 0;
    p.actedThisStreet = false;
    p.lastMove = null;

    if (p.chips < bigBlind) {
      if (p.isBot) {
        p.chips += startingChips;
        p.rebuys += 1;
        p.sittingOut = false;
        eligible.push(p);
      } else {
        p.sittingOut = true;
        p.folded = true;
      }
    } else {
      p.sittingOut = false;
      eligible.push(p);
    }
  }

  if (eligible.length < 2) {
    room.phase = 'roundEnded';
    room.lastHandSummary = {
      handNumber: room.handNumber,
      reason: 'needRebuy',
      message: 'Need at least 2 players with enough chips to play. Rebuy to continue!',
      pot: 0,
      community: [],
      revealedShowdown: false,
      winners: [],
      results: room.players.map((p) => ({
        playerId: p.id,
        name: p.name,
        chips: p.chips,
        wonAmount: 0,
        delta: 0,
        folded: p.folded,
        sittingOut: p.sittingOut,
        isWinner: false,
        hand: null,
        handEval: null,
      })),
    };
    ctx.broadcastRoomState(room);
    ctx.broadcastGameState(room);
    return;
  }

  // Deal 2 hole cards to each eligible player
  for (let r = 0; r < 2; r += 1) {
    for (const p of eligible) {
      p.hand.push(room.deck.pop());
    }
  }

  // Heads-up rule: Dealer is Small Blind; otherwise SB is seat after Dealer
  const isEligibleSeat = (p) => !p.sittingOut && !p.folded;
  const dealerSeat = isEligibleSeat(room.players[room.dealerIndex])
    ? room.dealerIndex
    : findNextSeat(room.players, room.dealerIndex, isEligibleSeat);
  room.dealerIndex = dealerSeat;

  let sbIdx;
  let bbIdx;
  if (eligible.length === 2) {
    sbIdx = dealerSeat;
    bbIdx = findNextSeat(room.players, sbIdx, isEligibleSeat);
  } else {
    sbIdx = findNextSeat(room.players, dealerSeat, isEligibleSeat);
    bbIdx = findNextSeat(room.players, sbIdx, isEligibleSeat);
  }

  room.smallBlindIndex = sbIdx;
  room.bigBlindIndex = bbIdx;

  const sbPlayer = room.players[sbIdx];
  const bbPlayer = room.players[bbIdx];
  const sbPosted = postChips(sbPlayer, smallBlind);
  const bbPosted = postChips(bbPlayer, bigBlind);
  sbPlayer.lastMove = `SB ${sbPosted}`;
  bbPlayer.lastMove = `BB ${bbPosted}`;
  room.currentBet = Math.max(sbPosted, bbPosted);

  const firstToAct =
    eligible.length === 2
      ? sbIdx
      : findNextSeat(room.players, bbIdx, (p) => !p.folded && !p.sittingOut && !p.allIn);
  room.currentTurnIndex = firstToAct >= 0 ? firstToAct : sbIdx;
  room.phase = 'playing';

  ctx.broadcastRoomState(room);
  ctx.broadcastGameState(room);
  scheduleBotIfNeeded(room, ctx);
}

function dealNextCommunityCards(room) {
  if (room.street === 'preflop') {
    room.deck.pop(); // burn
    room.community.push(room.deck.pop(), room.deck.pop(), room.deck.pop());
    room.street = 'flop';
  } else if (room.street === 'flop') {
    room.deck.pop(); // burn
    room.community.push(room.deck.pop());
    room.street = 'turn';
  } else if (room.street === 'turn') {
    room.deck.pop(); // burn
    room.community.push(room.deck.pop());
    room.street = 'river';
  }
}

function finishByFold(room, winner, ctx) {
  clearTimers(room);
  const potTotal = getTotalPot(room);
  winner.chips += potTotal;
  winner.handsWon += 1;
  room.phase = 'roundEnded';

  room.lastHandSummary = {
    handNumber: room.handNumber,
    reason: 'fold',
    message: `Everyone else folded — ${winner.name} wins ${potTotal.toLocaleString()} chips!`,
    pot: potTotal,
    community: room.community.map((c) => ({ ...c })),
    revealedShowdown: false,
    winners: [{ id: winner.id, name: winner.name, wonAmount: potTotal, handEval: null }],
    results: room.players.map((p) => {
      const won = p.id === winner.id ? potTotal : 0;
      return {
        playerId: p.id,
        name: p.name,
        chips: p.chips,
        wonAmount: won,
        totalHandBet: p.totalHandBet,
        delta: won - p.totalHandBet,
        folded: p.folded,
        sittingOut: p.sittingOut,
        isWinner: p.id === winner.id,
        hand: null,
        handEval: null,
      };
    }),
  };

  ctx.broadcastRoomState(room);
  ctx.broadcastGameState(room);
  ctx.io.to(room.code).emit('roundEnded', room.lastHandSummary);
}

function finishShowdown(room, ctx) {
  clearTimers(room);
  while (room.community.length < 5) {
    dealNextCommunityCards(room);
  }

  const active = getActivePlayers(room);
  const evalById = new Map();
  for (const p of active) {
    evalById.set(p.id, evaluateBestHand([...p.hand, ...room.community]));
  }

  const { payouts } = resolveShowdownPots(room.players, evalById);
  const potTotal = getTotalPot(room);
  const winnerList = [];

  for (const p of active) {
    const won = payouts.get(p.id) || 0;
    if (won > 0) {
      p.chips += won;
      p.handsWon += 1;
      winnerList.push({
        id: p.id,
        name: p.name,
        wonAmount: won,
        handEval: evalById.get(p.id),
      });
    }
  }

  room.phase = 'roundEnded';
  const summaryNames = winnerList.map((w) => w.name).join(' & ');
  const message =
    winnerList.length === 1
      ? `${summaryNames} wins ${potTotal.toLocaleString()} chips (${winnerList[0].handEval?.description || ''})!`
      : `Split pot (${potTotal.toLocaleString()}) between ${summaryNames}!`;

  room.lastHandSummary = {
    handNumber: room.handNumber,
    reason: 'showdown',
    message,
    pot: potTotal,
    community: room.community.map((c) => ({ ...c })),
    revealedShowdown: true,
    winners: winnerList,
    results: room.players.map((p) => {
      const isActive = !p.folded && !p.sittingOut && p.hand.length === 2;
      const won = payouts.get(p.id) || 0;
      const ev = isActive ? evalById.get(p.id) : null;
      return {
        playerId: p.id,
        name: p.name,
        chips: p.chips,
        wonAmount: won,
        totalHandBet: p.totalHandBet,
        delta: won - p.totalHandBet,
        folded: p.folded,
        sittingOut: p.sittingOut,
        isWinner: won > 0,
        hand: isActive ? p.hand.map((c) => ({ ...c })) : null,
        handEval: ev,
      };
    }),
  };

  ctx.broadcastRoomState(room);
  ctx.broadcastGameState(room);
  ctx.io.to(room.code).emit('roundEnded', room.lastHandSummary);
}

function advanceAfterAction(room, lastActorIndex, ctx) {
  const active = getActivePlayers(room);
  if (active.length <= 1) {
    finishByFold(room, active[0], ctx);
    return;
  }

  const actionable = active.filter((p) => !p.allIn);
  const allMatched = actionable.every(
    (p) => p.actedThisStreet && p.streetBet === room.currentBet,
  );

  // If betting round is complete (or everyone remaining is all-in)
  if (actionable.length === 0 || allMatched) {
    if (room.street === 'river' || actionable.length <= 1) {
      finishShowdown(room, ctx);
      return;
    }

    // Advance to next street
    dealNextCommunityCards(room);
    room.currentBet = 0;
    room.lastRaiseSize = room.settings.bigBlind;
    for (const p of room.players) {
      p.streetBet = 0;
      p.actedThisStreet = false;
      if (!p.folded && !p.sittingOut && !p.allIn) {
        p.lastMove = null;
      }
    }

    const firstPostflop = findNextSeat(
      room.players,
      room.dealerIndex,
      (p) => !p.folded && !p.sittingOut && !p.allIn,
    );
    room.currentTurnIndex = firstPostflop >= 0 ? firstPostflop : room.dealerIndex;
    ctx.broadcastGameState(room);
    scheduleBotIfNeeded(room, ctx);
    return;
  }

  const nextIdx = findNextSeat(
    room.players,
    lastActorIndex,
    (p) => !p.folded && !p.sittingOut && !p.allIn,
  );
  room.currentTurnIndex = nextIdx >= 0 ? nextIdx : lastActorIndex;
  ctx.broadcastGameState(room);
  scheduleBotIfNeeded(room, ctx);
}

function assertTurnPlayer(room, playerId) {
  if (room.phase !== 'playing') {
    throw new Error('Hand is not active.');
  }
  const active = room.players[room.currentTurnIndex];
  if (!active || active.id !== playerId || active.folded || active.allIn || active.sittingOut) {
    throw new Error('It is not your turn.');
  }
  return { active, seatIndex: room.currentTurnIndex };
}

function applyFold(room, playerId, ctx) {
  const { active, seatIndex } = assertTurnPlayer(room, playerId);
  active.folded = true;
  active.actedThisStreet = true;
  active.lastMove = 'Fold';
  room.lastAction = `${active.name} folded`;
  advanceAfterAction(room, seatIndex, ctx);
}

function applyCheck(room, playerId, ctx) {
  const { active, seatIndex } = assertTurnPlayer(room, playerId);
  if (active.streetBet < room.currentBet) {
    throw new Error('Cannot check — you must call, raise, or fold.');
  }
  active.actedThisStreet = true;
  active.lastMove = 'Check';
  room.lastAction = `${active.name} checked`;
  advanceAfterAction(room, seatIndex, ctx);
}

function applyCall(room, playerId, ctx) {
  const { active, seatIndex } = assertTurnPlayer(room, playerId);
  const toCall = Math.max(0, room.currentBet - active.streetBet);
  const paid = postChips(active, toCall);
  active.actedThisStreet = true;
  active.lastMove = active.allIn && paid < toCall ? `All-In ${paid}` : paid === 0 ? 'Check' : `Call ${paid}`;
  room.lastAction =
    active.allIn && paid < toCall
      ? `${active.name} went All-In (${paid})`
      : paid === 0
        ? `${active.name} checked`
        : `${active.name} called ${paid}`;
  advanceAfterAction(room, seatIndex, ctx);
}

function applyRaise(room, playerId, targetBetRaw, ctx) {
  const { active, seatIndex } = assertTurnPlayer(room, playerId);
  const maxBetTo = active.streetBet + active.chips;
  const minRaiseTo = room.currentBet + room.lastRaiseSize;

  let target = Number(targetBetRaw);
  if (!Number.isFinite(target)) target = minRaiseTo;
  target = Math.round(target);

  // Allow short-stack all-in even if below minRaiseTo
  if (target < minRaiseTo && target !== maxBetTo) {
    throw new Error(`Minimum raise is to ${minRaiseTo}.`);
  }
  target = Math.min(target, maxBetTo);

  const delta = target - active.streetBet;
  if (delta <= 0) {
    throw new Error('Raise amount must exceed your current bet.');
  }

  const prevBet = room.currentBet;
  postChips(active, delta);
  active.actedThisStreet = true;

  if (active.streetBet > prevBet) {
    const raiseSize = active.streetBet - prevBet;
    if (raiseSize >= room.lastRaiseSize) {
      room.lastRaiseSize = raiseSize;
    }
    room.currentBet = active.streetBet;
    // Everyone else must act again after a raise
    for (const p of room.players) {
      if (p.id !== active.id && !p.folded && !p.allIn && !p.sittingOut) {
        p.actedThisStreet = false;
      }
    }
  }

  const verb = active.allIn ? 'All-In' : prevBet === 0 ? 'Bet' : 'Raise';
  active.lastMove = `${verb} ${active.streetBet}`;
  room.lastAction = `${active.name} ${verb === 'All-In' ? 'went All-In' : `${verb.toLowerCase()} to`} ${active.streetBet}`;
  advanceAfterAction(room, seatIndex, ctx);
}

function applyRebuy(room, player, ctx) {
  if (player.chips >= room.settings.bigBlind) {
    throw new Error('Rebuy is only available when you cannot cover the Big Blind.');
  }
  const amount = room.settings.startingChips;
  player.chips += amount;
  player.rebuys += 1;
  room.lastAction = `${player.name} rebought +${amount.toLocaleString()} chips`;
  ctx.io.to(room.code).emit('chipsRebought', {
    playerId: player.id,
    playerName: player.name,
    amount,
  });
  ctx.broadcastGameState(room);
}

function scheduleBotIfNeeded(room, ctx) {
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }
  if (room.phase !== 'playing') return;

  const bot = room.players[room.currentTurnIndex];
  if (!bot || !bot.isBot || bot.folded || bot.allIn || bot.sittingOut) return;

  const expectedHand = room.handNumber;
  const expectedTurn = room.currentTurnIndex;
  const expectedStreet = room.street;

  room.botTimer = setTimeout(() => {
    room.botTimer = null;
    if (
      room.phase !== 'playing' ||
      room.handNumber !== expectedHand ||
      room.currentTurnIndex !== expectedTurn ||
      room.street !== expectedStreet
    ) {
      return;
    }

    const move = chooseBotPokerAction({
      bot,
      community: room.community,
      pot: getTotalPot(room),
      currentBet: room.currentBet,
      minRaiseTo: room.currentBet + room.lastRaiseSize,
      bigBlind: room.settings.bigBlind,
    });

    if (move.action === 'fold') {
      applyFold(room, bot.id, ctx);
    } else if (move.action === 'check') {
      applyCheck(room, bot.id, ctx);
    } else if (move.action === 'allIn') {
      applyRaise(room, bot.id, bot.streetBet + bot.chips, ctx);
    } else if (move.action === 'raise') {
      applyRaise(room, bot.id, move.amount, ctx);
    } else {
      applyCall(room, bot.id, ctx);
    }
  }, BOT_THINK_MS);
}

export function handleAction(room, player, action, payload, ctx) {
  switch (action) {
    case 'fold':
      applyFold(room, player.id, ctx);
      return { folded: true };
    case 'check':
      applyCheck(room, player.id, ctx);
      return { checked: true };
    case 'call':
      applyCall(room, player.id, ctx);
      return { called: true };
    case 'raise':
      applyRaise(room, player.id, payload?.amount, ctx);
      return { raised: true };
    case 'allIn':
      applyRaise(room, player.id, player.streetBet + player.chips, ctx);
      return { allIn: true };
    case 'rebuy':
      applyRebuy(room, player, ctx);
      return { chips: player.chips };
    case 'nextRound': {
      if (room.phase !== 'roundEnded') {
        throw new Error('The current hand has not finished yet.');
      }
      const hostConnected = room.players.some(
        (p) => p.id === room.hostId && !p.isBot && p.connected,
      );
      if (hostConnected && room.hostId !== player.id) {
        throw new Error('Only the room host can deal the next hand.');
      }
      startNewHand(room, ctx);
      return { advanced: true };
    }
    default:
      throw new Error(`Unknown Poker action: ${action}`);
  }
}

export function handleReconnect(socket, room) {
  if (room.phase === 'roundEnded' && room.lastHandSummary) {
    socket.emit('roundEnded', room.lastHandSummary);
  }
}

export function serializeGameState(room, viewer) {
  const viewerSeat = room.players.findIndex((p) => p.id === viewer.id);
  const isViewerTurn =
    room.phase === 'playing' &&
    room.currentTurnIndex === viewerSeat &&
    !viewer.folded &&
    !viewer.allIn &&
    !viewer.sittingOut;

  const toCall = Math.max(0, room.currentBet - viewer.streetBet);
  const minRaiseTo = room.currentBet + room.lastRaiseSize;
  const maxBetTo = viewer.streetBet + viewer.chips;
  const liveEval =
    viewer.hand.length === 2 ? evaluateBestHand([...viewer.hand, ...room.community]) : null;
  const sidePots = calculateSidePots(room.players);

  return {
    gameId: meta.id,
    roomCode: room.code,
    hostId: room.hostId,
    phase: room.phase,
    settings: { ...room.settings },
    handNumber: room.handNumber,
    street: room.street,
    dealerIndex: room.dealerIndex,
    smallBlindIndex: room.smallBlindIndex,
    bigBlindIndex: room.bigBlindIndex,
    currentTurnIndex: room.currentTurnIndex,
    currentTurnPlayerId: room.players[room.currentTurnIndex]?.id ?? null,
    pot: getTotalPot(room),
    sidePots,
    currentBet: room.currentBet,
    minRaiseTo,
    community: room.community.map((c) => ({ ...c })),
    lastAction: room.lastAction,
    lastHandSummary: room.lastHandSummary,
    me: {
      id: viewer.id,
      name: viewer.name,
      seatIndex: viewerSeat,
      chips: viewer.chips,
      rebuys: viewer.rebuys,
      handsWon: viewer.handsWon,
      streetBet: viewer.streetBet,
      totalHandBet: viewer.totalHandBet,
      folded: viewer.folded,
      allIn: viewer.allIn,
      sittingOut: viewer.sittingOut,
      hand: viewer.hand.map((c) => ({ ...c })),
      handEval: liveEval,
      isMyTurn: isViewerTurn,
      toCall,
      canCheck: isViewerTurn && toCall === 0,
      canRaise: isViewerTurn && maxBetTo > room.currentBet,
      minRaiseTo: Math.min(minRaiseTo, maxBetTo),
      maxBetTo,
      canRebuy: viewer.chips < room.settings.bigBlind,
    },
    players: room.players.map((p, idx) => ({
      id: p.id,
      name: p.name,
      isBot: p.isBot,
      connected: p.connected,
      seatIndex: idx,
      chips: p.chips,
      rebuys: p.rebuys,
      handsWon: p.handsWon,
      streetBet: p.streetBet,
      totalHandBet: p.totalHandBet,
      folded: p.folded,
      allIn: p.allIn,
      sittingOut: p.sittingOut,
      lastMove: p.lastMove,
      cardCount: p.hand.length,
      isDealer: idx === room.dealerIndex,
      isSB: idx === room.smallBlindIndex,
      isBB: idx === room.bigBlindIndex,
      isTurn:
        room.phase === 'playing' &&
        idx === room.currentTurnIndex &&
        !p.folded &&
        !p.allIn &&
        !p.sittingOut,
    })),
  };
}
