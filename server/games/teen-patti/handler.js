import {
  MIN_PLAYERS,
  MAX_PLAYERS,
  evaluateHand,
  compareHands,
  dealTeenPattiHands,
  findNextSeat,
  findPrevSeat,
  getBetAmounts,
  determineWinners,
  splitPot,
  nextSeatIndex,
} from './engine.js';
import { chooseBotAction, chooseBotSideShowResponse } from './botAI.js';

const BOT_THINK_MS = 850;
const SIDE_SHOW_BOT_MS = 950;

export const meta = Object.freeze({
  id: 'teen-patti',
  name: 'Teen Patti',
  subtitle: '3 Patti · Virtual Chips',
  description: 'Classic 3-card Indian poker with Boot, Blind/Seen, Chaal, Side Show & Show using virtual chips.',
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  deckLabel: '52 cards (3 each)',
  emblem: '3P',
  accent: 'emerald',
  tags: ['2–6 Players', '5,000 Chips', 'Blind & Chaal'],
});

export const defaultSettings = Object.freeze({
  startingChips: 5000,
  bootAmount: 50,
});

export function sanitizeSettings(input, current = defaultSettings) {
  let startingChips = Number(input?.startingChips ?? current.startingChips);
  if (!Number.isFinite(startingChips)) startingChips = current.startingChips;
  startingChips = Math.max(500, Math.min(100000, Math.round(startingChips / 100) * 100));

  let bootAmount = Number(input?.bootAmount ?? current.bootAmount);
  if (!Number.isFinite(bootAmount)) bootAmount = current.bootAmount;
  bootAmount = Math.max(10, Math.min(2000, Math.round(bootAmount / 10) * 10));
  const maxBoot = Math.max(10, Math.floor(startingChips / 4 / 10) * 10);
  bootAmount = Math.min(bootAmount, maxBoot);

  return { startingChips, bootAmount };
}

export function initRoomState() {
  return {
    handNumber: 0,
    dealerIndex: 0,
    currentTurnIndex: 0,
    pot: 0,
    stake: 50, // Current base (blind) stake; Seen Chaal = stake * 2
    maxStake: 1600,
    potLimit: 12800,
    pendingSideShow: null, // { requesterId, requesterName, targetId, targetName, cost }
    lastSideShowResult: null,
    lastAction: null, // { playerId, playerName, type, amount, label }
    lastHandSummary: null,
    actionLocked: false,
    botTimer: null,
    sideShowTimer: null,
  };
}

export function initPlayerState(startingChips = defaultSettings.startingChips) {
  return {
    chips: startingChips,
    rebuys: 0,
    handsWon: 0,
    hand: [],
    seen: false,
    folded: false,
    allIn: false,
    sittingOut: false,
    handBet: 0,
    lastMove: null, // short badge text e.g. 'Blind 50', 'Chaal 100', 'Pack'
  };
}

export function clearTimers(room) {
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }
  if (room.sideShowTimer) {
    clearTimeout(room.sideShowTimer);
    room.sideShowTimer = null;
  }
}

function getActivePlayers(room) {
  return room.players.filter((p) => !p.folded && !p.sittingOut);
}

function getSideShowTarget(room, seatIndex) {
  const active = getActivePlayers(room);
  if (active.length < 3) return null;
  const requester = room.players[seatIndex];
  if (!requester || !requester.seen || requester.folded || requester.sittingOut) return null;

  const prevIdx = findPrevSeat(
    room.players,
    seatIndex,
    (p) => !p.folded && !p.sittingOut,
  );
  if (prevIdx === -1 || prevIdx === seatIndex) return null;
  const target = room.players[prevIdx];
  if (!target.seen || target.allIn) return null;

  const { callAmount } = getBetAmounts(room.stake, true, room.maxStake);
  if (requester.chips < callAmount) return null;
  return target;
}

export function startGame(room, ctx) {
  clearTimers(room);
  room.handNumber = 0;
  room.dealerIndex = Math.floor(Math.random() * room.players.length);
  room.lastSideShowResult = null;
  room.lastHandSummary = null;
  room.pendingSideShow = null;

  for (const p of room.players) {
    p.chips = room.settings.startingChips;
    p.rebuys = 0;
    p.handsWon = 0;
    p.hand = [];
    p.seen = false;
    p.folded = false;
    p.allIn = false;
    p.sittingOut = false;
    p.handBet = 0;
    p.lastMove = null;
  }

  startNewHand(room, ctx);
}

export function playAgain(room, ctx) {
  startGame(room, ctx);
}

function startNewHand(room, ctx) {
  clearTimers(room);
  const boot = room.settings.bootAmount;

  room.handNumber += 1;
  if (room.handNumber > 1) {
    room.dealerIndex = nextSeatIndex(room.dealerIndex, room.players.length);
  }

  room.pot = 0;
  room.stake = boot;
  room.maxStake = boot * 32;
  room.potLimit = boot * 256;
  room.pendingSideShow = null;
  room.lastSideShowResult = null;
  room.lastAction = null;
  room.lastHandSummary = null;
  room.actionLocked = false;

  // Auto-rebuy busted bots; mark busted humans as sitting out until they rebuy
  const eligible = [];
  for (const p of room.players) {
    p.hand = [];
    p.seen = false;
    p.folded = false;
    p.allIn = false;
    p.handBet = 0;
    p.lastMove = null;

    if (p.chips < boot) {
      if (p.isBot) {
        p.chips += room.settings.startingChips;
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
      message: 'Need at least 2 players with enough chips to start the next hand. Rebuy to continue!',
      pot: 0,
      revealedShowdown: false,
      winners: [],
      results: room.players.map((p) => ({
        playerId: p.id,
        name: p.name,
        isBot: p.isBot,
        chips: p.chips,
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

  const dealtHands = dealTeenPattiHands(eligible.length);
  eligible.forEach((p, idx) => {
    p.hand = dealtHands[idx];
    p.chips -= boot;
    p.handBet = boot;
    p.lastMove = `Boot ${boot}`;
    room.pot += boot;
  });

  const firstIdx = findNextSeat(
    room.players,
    room.dealerIndex,
    (p) => !p.folded && !p.sittingOut,
  );
  room.currentTurnIndex = firstIdx >= 0 ? firstIdx : 0;
  room.phase = 'playing';

  ctx.broadcastRoomState(room);
  ctx.broadcastGameState(room);
  scheduleBotIfNeeded(room, ctx);
}

function finishHand(room, winners, reason, revealedIds, ctx) {
  clearTimers(room);
  room.pendingSideShow = null;
  room.actionLocked = false;
  room.phase = 'roundEnded';

  const potTotal = room.pot;
  const shares = splitPot(potTotal, winners.length);
  const winnerShareMap = new Map();
  winners.forEach((w, idx) => {
    w.chips += shares[idx];
    w.handsWon += 1;
    winnerShareMap.set(w.id, shares[idx]);
  });

  const showSet = new Set(revealedIds);
  const results = room.players.map((p) => {
    const share = winnerShareMap.get(p.id) ?? 0;
    const isRevealed = showSet.has(p.id) && p.hand.length === 3;
    return {
      playerId: p.id,
      name: p.name,
      isBot: p.isBot,
      chips: p.chips,
      wonAmount: share,
      handBet: p.handBet,
      delta: share - p.handBet,
      folded: p.folded,
      sittingOut: p.sittingOut,
      seen: p.seen,
      isWinner: winnerShareMap.has(p.id),
      hand: isRevealed ? p.hand.map((c) => ({ ...c })) : null,
      handEval: isRevealed ? evaluateHand(p.hand) : null,
    };
  });

  const winnerNames = winners.map((w) => w.name).join(' & ');
  let message = `${winnerNames} wins ${potTotal.toLocaleString()} chips!`;
  if (reason === 'fold') {
    message = `Everyone else packed — ${winnerNames} wins ${potTotal.toLocaleString()} chips!`;
  } else if (reason === 'potLimit') {
    message = `Pot limit reached! Auto showdown — ${winnerNames} wins ${potTotal.toLocaleString()} chips!`;
  } else if (winners.length > 1) {
    message = `Tie showdown! Split pot (${potTotal.toLocaleString()}) between ${winnerNames}!`;
  }

  room.lastHandSummary = {
    handNumber: room.handNumber,
    reason,
    message,
    pot: potTotal,
    revealedShowdown: showSet.size > 0,
    winners: winners.map((w, idx) => ({
      id: w.id,
      name: w.name,
      wonAmount: shares[idx],
      handEval: showSet.has(w.id) && w.hand.length === 3 ? evaluateHand(w.hand) : null,
    })),
    results,
  };

  ctx.broadcastRoomState(room);
  ctx.broadcastGameState(room);
  ctx.io.to(room.code).emit('roundEnded', room.lastHandSummary);
}

function triggerShowdown(room, reason, ctx) {
  const contenders = getActivePlayers(room);
  const winners = determineWinners(contenders);
  finishHand(
    room,
    winners,
    reason,
    contenders.map((p) => p.id),
    ctx,
  );
}

function checkAfterAction(room, lastActorIndex, ctx) {
  const active = getActivePlayers(room);
  if (active.length <= 1) {
    finishHand(room, active, 'fold', [], ctx);
    return;
  }

  if (room.pot >= room.potLimit) {
    triggerShowdown(room, 'potLimit', ctx);
    return;
  }

  const actionable = active.filter((p) => !p.allIn);
  if (actionable.length === 0) {
    triggerShowdown(room, 'allIn', ctx);
    return;
  }

  const nextIdx = findNextSeat(
    room.players,
    lastActorIndex,
    (p) => !p.folded && !p.sittingOut && !p.allIn,
  );

  // If only 1 non-all-in player remains and it's already back to them after acting, showdown
  if (actionable.length === 1 && nextIdx === lastActorIndex) {
    triggerShowdown(room, 'allIn', ctx);
    return;
  }

  room.currentTurnIndex = nextIdx >= 0 ? nextIdx : lastActorIndex;
  ctx.broadcastGameState(room);
  scheduleBotIfNeeded(room, ctx);
}

function assertTurnPlayer(room, playerId) {
  if (room.phase !== 'playing' || room.pendingSideShow) {
    throw new Error('Cannot take a turn action right now.');
  }
  const activePlayer = room.players[room.currentTurnIndex];
  if (!activePlayer || activePlayer.id !== playerId) {
    throw new Error('It is not your turn.');
  }
  return { activePlayer, seatIndex: room.currentTurnIndex };
}

function applySeeCards(room, player, ctx) {
  if (room.phase !== 'playing') {
    throw new Error('Cannot see cards right now.');
  }
  if (player.folded || player.sittingOut || player.hand.length !== 3) {
    throw new Error('You are not active in this hand.');
  }
  if (player.seen) return;
  player.seen = true;
  player.lastMove = 'Seen';
  room.lastAction = {
    playerId: player.id,
    playerName: player.name,
    type: 'see',
    amount: 0,
    label: `${player.name} saw their cards`,
  };
  ctx.broadcastGameState(room);
  // If it was this player's turn and they are a bot, re-schedule their betting move
  if (player.isBot && room.players[room.currentTurnIndex]?.id === player.id) {
    scheduleBotIfNeeded(room, ctx);
  }
}

function applyBet(room, playerId, mode, ctx) {
  const { activePlayer, seatIndex } = assertTurnPlayer(room, playerId);
  const { callAmount, canRaise, raiseStake, raiseAmount } = getBetAmounts(
    room.stake,
    activePlayer.seen,
    room.maxStake,
  );

  if (mode === 'raise') {
    if (!canRaise) {
      throw new Error('Maximum stake limit reached.');
    }
    if (activePlayer.chips < raiseAmount) {
      throw new Error(`Need ${raiseAmount} chips to raise.`);
    }
    activePlayer.chips -= raiseAmount;
    activePlayer.handBet += raiseAmount;
    room.pot += raiseAmount;
    room.stake = raiseStake;
    if (activePlayer.chips === 0) activePlayer.allIn = true;

    const verb = activePlayer.seen ? 'Chaal ×2' : 'Blind ×2';
    activePlayer.lastMove = `${verb} (${raiseAmount})`;
    room.lastAction = {
      playerId: activePlayer.id,
      playerName: activePlayer.name,
      type: 'raise',
      amount: raiseAmount,
      label: `${activePlayer.name} raised ${verb}: ${raiseAmount}`,
    };
  } else {
    const pay = Math.min(callAmount, activePlayer.chips);
    activePlayer.chips -= pay;
    activePlayer.handBet += pay;
    room.pot += pay;
    const isAllIn = activePlayer.chips === 0 && pay < callAmount;
    if (isAllIn) activePlayer.allIn = true;

    const verb = isAllIn ? 'All-In' : activePlayer.seen ? 'Chaal' : 'Blind';
    activePlayer.lastMove = `${verb} ${pay}`;
    room.lastAction = {
      playerId: activePlayer.id,
      playerName: activePlayer.name,
      type: isAllIn ? 'allIn' : 'call',
      amount: pay,
      label: `${activePlayer.name} played ${verb} (${pay})`,
    };
  }

  checkAfterAction(room, seatIndex, ctx);
}

function applyPack(room, playerId, ctx) {
  const { activePlayer, seatIndex } = assertTurnPlayer(room, playerId);
  activePlayer.folded = true;
  activePlayer.lastMove = 'Packed';
  room.lastAction = {
    playerId: activePlayer.id,
    playerName: activePlayer.name,
    type: 'pack',
    amount: 0,
    label: `${activePlayer.name} packed`,
  };
  checkAfterAction(room, seatIndex, ctx);
}

function applyShow(room, playerId, ctx) {
  const { activePlayer } = assertTurnPlayer(room, playerId);
  const active = getActivePlayers(room);
  if (active.length !== 2) {
    throw new Error('Show is only available when 2 players remain.');
  }
  const { callAmount } = getBetAmounts(room.stake, activePlayer.seen, room.maxStake);
  const pay = Math.min(callAmount, activePlayer.chips);
  activePlayer.chips -= pay;
  activePlayer.handBet += pay;
  room.pot += pay;
  activePlayer.lastMove = `Show (${pay})`;
  room.lastAction = {
    playerId: activePlayer.id,
    playerName: activePlayer.name,
    type: 'show',
    amount: pay,
    label: `${activePlayer.name} called Show (${pay})`,
  };
  triggerShowdown(room, 'show', ctx);
}

function applyRequestSideShow(room, playerId, ctx) {
  const { activePlayer, seatIndex } = assertTurnPlayer(room, playerId);
  const target = getSideShowTarget(room, seatIndex);
  if (!target) {
    throw new Error('Side Show is only allowed when 3+ players remain and the previous active player is Seen.');
  }
  const { callAmount } = getBetAmounts(room.stake, true, room.maxStake);
  activePlayer.chips -= callAmount;
  activePlayer.handBet += callAmount;
  room.pot += callAmount;
  activePlayer.lastMove = `Side Show (${callAmount})`;

  room.pendingSideShow = {
    requesterId: activePlayer.id,
    requesterName: activePlayer.name,
    requesterSeat: seatIndex,
    targetId: target.id,
    targetName: target.name,
    cost: callAmount,
  };
  room.lastAction = {
    playerId: activePlayer.id,
    playerName: activePlayer.name,
    type: 'sideShowRequest',
    amount: callAmount,
    label: `${activePlayer.name} requested a Side Show with ${target.name}`,
  };

  ctx.broadcastGameState(room);

  if (target.isBot) {
    const expectedHand = room.handNumber;
    room.sideShowTimer = setTimeout(() => {
      room.sideShowTimer = null;
      if (
        room.phase !== 'playing' ||
        room.handNumber !== expectedHand ||
        !room.pendingSideShow ||
        room.pendingSideShow.targetId !== target.id
      ) {
        return;
      }
      const decision = chooseBotSideShowResponse(target);
      applyRespondSideShow(room, target.id, decision === 'accept', ctx);
    }, SIDE_SHOW_BOT_MS);
  }
}

function applyRespondSideShow(room, playerId, accept, ctx) {
  if (room.phase !== 'playing' || !room.pendingSideShow) {
    throw new Error('No Side Show request is pending.');
  }
  if (room.pendingSideShow.targetId !== playerId) {
    throw new Error('Only the challenged player can respond to this Side Show.');
  }
  if (room.sideShowTimer) {
    clearTimeout(room.sideShowTimer);
    room.sideShowTimer = null;
  }

  const req = room.pendingSideShow;
  room.pendingSideShow = null;

  const requester = room.players.find((p) => p.id === req.requesterId);
  const target = room.players.find((p) => p.id === req.targetId);
  if (!requester || !target) return;

  let result;
  if (!accept) {
    target.lastMove = 'Declined Side Show';
    result = {
      requesterId: requester.id,
      requesterName: requester.name,
      targetId: target.id,
      targetName: target.name,
      accepted: false,
      loserId: null,
      loserName: null,
      requesterHand: null,
      targetHand: null,
      requesterEval: null,
      targetEval: null,
    };
    room.lastAction = {
      playerId: target.id,
      playerName: target.name,
      type: 'sideShowDecline',
      amount: 0,
      label: `${target.name} declined ${requester.name}'s Side Show`,
    };
  } else {
    // Classic Teen Patti rule: on an exact tie in Side Show, the requester folds
    const cmp = compareHands(requester.hand, target.hand);
    const loser = cmp > 0 ? target : requester;
    loser.folded = true;
    loser.lastMove = 'Lost Side Show';
    const winner = loser.id === requester.id ? target : requester;
    winner.lastMove = 'Won Side Show';

    result = {
      requesterId: requester.id,
      requesterName: requester.name,
      targetId: target.id,
      targetName: target.name,
      accepted: true,
      loserId: loser.id,
      loserName: loser.name,
      requesterHand: requester.hand.map((c) => ({ ...c })),
      targetHand: target.hand.map((c) => ({ ...c })),
      requesterEval: evaluateHand(requester.hand),
      targetEval: evaluateHand(target.hand),
    };
    room.lastAction = {
      playerId: loser.id,
      playerName: loser.name,
      type: 'sideShowAccept',
      amount: 0,
      label: `Side Show: ${loser.name} folded`,
    };
  }

  room.lastSideShowResult = result;

  // Send private Side Show cards only to the 2 participants
  for (const p of room.players) {
    if (p.isBot || !p.connected || !p.socketId) continue;
    const isParticipant = p.id === requester.id || p.id === target.id;
    ctx.io.to(p.socketId).emit('sideShowResult', {
      requesterId: result.requesterId,
      requesterName: result.requesterName,
      targetId: result.targetId,
      targetName: result.targetName,
      accepted: result.accepted,
      loserId: result.loserId,
      loserName: result.loserName,
      ...(isParticipant && result.accepted
        ? {
            requesterHand: result.requesterHand,
            targetHand: result.targetHand,
            requesterEval: result.requesterEval,
            targetEval: result.targetEval,
          }
        : {}),
    });
  }

  checkAfterAction(room, req.requesterSeat, ctx);
}

function applyRebuy(room, player, ctx) {
  if (player.chips >= room.settings.bootAmount) {
    throw new Error('You still have enough chips to play — rebuy is available when busted.');
  }
  const amount = room.settings.startingChips;
  player.chips += amount;
  player.rebuys += 1;
  room.lastAction = {
    playerId: player.id,
    playerName: player.name,
    type: 'rebuy',
    amount,
    label: `${player.name} rebought +${amount.toLocaleString()} chips`,
  };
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
  if (room.phase !== 'playing' || room.pendingSideShow) return;

  const bot = room.players[room.currentTurnIndex];
  if (!bot || !bot.isBot || bot.folded || bot.sittingOut || bot.allIn) return;

  const expectedHand = room.handNumber;
  const expectedTurn = room.currentTurnIndex;

  room.botTimer = setTimeout(() => {
    room.botTimer = null;
    if (
      room.phase !== 'playing' ||
      room.handNumber !== expectedHand ||
      room.currentTurnIndex !== expectedTurn ||
      room.pendingSideShow
    ) {
      return;
    }

    const active = getActivePlayers(room);
    const decision = chooseBotAction({
      bot,
      activeCount: active.length,
      stake: room.stake,
      bootAmount: room.settings.bootAmount,
      maxStake: room.maxStake,
      pot: room.pot,
      potLimit: room.potLimit,
      canSideShow: Boolean(getSideShowTarget(room, expectedTurn)),
    });

    switch (decision.action) {
      case 'seeCards':
        applySeeCards(room, bot, ctx);
        break;
      case 'raise':
        applyBet(room, bot.id, 'raise', ctx);
        break;
      case 'pack':
        applyPack(room, bot.id, ctx);
        break;
      case 'show':
        applyShow(room, bot.id, ctx);
        break;
      case 'sideShow':
        applyRequestSideShow(room, bot.id, ctx);
        break;
      default:
        applyBet(room, bot.id, 'call', ctx);
        break;
    }
  }, BOT_THINK_MS);
}

export function handleAction(room, player, action, payload, ctx) {
  switch (action) {
    case 'seeCards':
      applySeeCards(room, player, ctx);
      return { seen: true };
    case 'call':
      applyBet(room, player.id, 'call', ctx);
      return { action: 'call' };
    case 'raise':
      applyBet(room, player.id, 'raise', ctx);
      return { action: 'raise' };
    case 'pack':
      applyPack(room, player.id, ctx);
      return { action: 'pack' };
    case 'show':
      applyShow(room, player.id, ctx);
      return { action: 'show' };
    case 'requestSideShow':
      applyRequestSideShow(room, player.id, ctx);
      return { requested: true };
    case 'respondSideShow':
      applyRespondSideShow(room, player.id, Boolean(payload?.accept), ctx);
      return { accepted: Boolean(payload?.accept) };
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
      throw new Error(`Unknown Teen Patti action: ${action}`);
  }
}

export function handleReconnect(socket, room) {
  if (room.phase === 'roundEnded' && room.lastHandSummary) {
    socket.emit('roundEnded', room.lastHandSummary);
  }
}

export function serializeGameState(room, viewer) {
  const viewerSeat = room.players.findIndex((p) => p.id === viewer.id);
  const active = getActivePlayers(room);
  const isViewerTurn =
    room.phase === 'playing' &&
    !room.pendingSideShow &&
    room.currentTurnIndex === viewerSeat &&
    !viewer.folded &&
    !viewer.sittingOut &&
    !viewer.allIn;

  const betInfo = getBetAmounts(room.stake, viewer.seen, room.maxStake);
  const sideShowTarget = isViewerTurn ? getSideShowTarget(room, viewerSeat) : null;
  const revealOwnCards =
    viewer.hand.length === 3 &&
    (viewer.seen ||
      (room.phase === 'roundEnded' &&
        room.lastHandSummary?.results?.some((r) => r.playerId === viewer.id && r.hand)));

  let sideShowResultView = null;
  if (room.lastSideShowResult) {
    const r = room.lastSideShowResult;
    const isParticipant = r.requesterId === viewer.id || r.targetId === viewer.id;
    sideShowResultView = {
      requesterId: r.requesterId,
      requesterName: r.requesterName,
      targetId: r.targetId,
      targetName: r.targetName,
      accepted: r.accepted,
      loserId: r.loserId,
      loserName: r.loserName,
      requesterHand: isParticipant && r.requesterHand ? r.requesterHand.map((c) => ({ ...c })) : null,
      targetHand: isParticipant && r.targetHand ? r.targetHand.map((c) => ({ ...c })) : null,
      requesterEval: isParticipant ? r.requesterEval : null,
      targetEval: isParticipant ? r.targetEval : null,
    };
  }

  return {
    gameId: meta.id,
    roomCode: room.code,
    hostId: room.hostId,
    phase: room.phase,
    settings: { ...room.settings },
    handNumber: room.handNumber,
    dealerIndex: room.dealerIndex,
    currentTurnIndex: room.currentTurnIndex,
    currentTurnPlayerId: room.players[room.currentTurnIndex]?.id ?? null,
    pot: room.pot,
    stake: room.stake,
    maxStake: room.maxStake,
    potLimit: room.potLimit,
    activeCount: active.length,
    pendingSideShow: room.pendingSideShow ? { ...room.pendingSideShow } : null,
    lastSideShowResult: sideShowResultView,
    lastAction: room.lastAction,
    lastHandSummary: room.lastHandSummary,
    me: {
      id: viewer.id,
      name: viewer.name,
      seatIndex: viewerSeat,
      chips: viewer.chips,
      rebuys: viewer.rebuys,
      handsWon: viewer.handsWon,
      seen: viewer.seen,
      folded: viewer.folded,
      allIn: viewer.allIn,
      sittingOut: viewer.sittingOut,
      handBet: viewer.handBet,
      hand: revealOwnCards ? viewer.hand.map((c) => ({ ...c })) : [],
      handEval: revealOwnCards ? evaluateHand(viewer.hand) : null,
      isMyTurn: isViewerTurn,
      canSeeCards: room.phase === 'playing' && !viewer.seen && !viewer.folded && !viewer.sittingOut && viewer.hand.length === 3,
      canRebuy: viewer.chips < room.settings.bootAmount,
      callAmount: betInfo.callAmount,
      canRaise: isViewerTurn && betInfo.canRaise && viewer.chips >= betInfo.raiseAmount,
      raiseAmount: betInfo.raiseAmount,
      canShow: isViewerTurn && active.length === 2,
      canSideShow: Boolean(sideShowTarget),
      sideShowTargetName: sideShowTarget?.name ?? null,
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
      seen: p.seen,
      folded: p.folded,
      allIn: p.allIn,
      sittingOut: p.sittingOut,
      handBet: p.handBet,
      lastMove: p.lastMove,
      cardCount: p.hand.length,
      isDealer: idx === room.dealerIndex,
      isTurn:
        room.phase === 'playing' &&
        !room.pendingSideShow &&
        idx === room.currentTurnIndex &&
        !p.folded &&
        !p.sittingOut &&
        !p.allIn,
    })),
  };
}
