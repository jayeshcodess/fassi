import {
  SUITS,
  RANKS,
  RANK_VALUES,
  SUIT_DISPLAY_ORDER,
  createCard,
  createStandardDeck,
  shuffleDeck,
  sortHand,
  getSuitName,
  nextSeatIndex,
} from '../common/cards.js';

export {
  SUITS,
  RANKS,
  RANK_VALUES,
  SUIT_DISPLAY_ORDER,
  createCard,
  createStandardDeck,
  shuffleDeck,
  sortHand,
  getSuitName,
  nextSeatIndex,
};

export const TRUMP_SUIT = 'S';
export const REMOVAL_SUIT_ORDER = Object.freeze(['C', 'D', 'H']);
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 6;

export function getRemovedCardIds(playerCount) {
  if (!Number.isInteger(playerCount) || playerCount < MIN_PLAYERS || playerCount > MAX_PLAYERS) {
    throw new Error(`Player count must be an integer between ${MIN_PLAYERS} and ${MAX_PLAYERS}`);
  }

  const removeCount = 52 % playerCount;
  const removed = [];

  for (const rank of RANKS) {
    if (removed.length >= removeCount) break;
    for (const suit of REMOVAL_SUIT_ORDER) {
      if (removed.length >= removeCount) break;
      removed.push(`${rank}${suit}`);
    }
  }

  return removed;
}

export function createAdjustedDeck(playerCount) {
  const removedCardIds = getRemovedCardIds(playerCount);
  const removedSet = new Set(removedCardIds);
  const deck = createStandardDeck().filter((card) => !removedSet.has(card.id));
  return { deck, removedCardIds };
}

export function dealCards(playerCount, rng) {
  const { deck, removedCardIds } = createAdjustedDeck(playerCount);
  const shuffled = shuffleDeck(deck, rng);
  const handSize = shuffled.length / playerCount;
  const hands = Array.from({ length: playerCount }, () => []);

  shuffled.forEach((card, idx) => {
    hands[idx % playerCount].push(card);
  });

  return {
    hands: hands.map((h) => sortHand(h)),
    removedCardIds,
    handSize,
    deckSize: shuffled.length,
  };
}

export function getLegalCards(hand, currentTrick = []) {
  if (!Array.isArray(hand) || hand.length === 0) return [];
  if (!currentTrick || currentTrick.length === 0) {
    return [...hand];
  }

  const ledSuit = currentTrick[0].card.suit;
  const matchingSuit = hand.filter((card) => card.suit === ledSuit);
  return matchingSuit.length > 0 ? matchingSuit : [...hand];
}

export function validateCardPlay(hand, cardId, currentTrick = []) {
  const card = hand.find((c) => c.id === cardId);
  if (!card) {
    return { valid: false, reason: 'Card is not in your hand.' };
  }

  if (currentTrick.length > 0) {
    const ledSuit = currentTrick[0].card.suit;
    const hasLedSuit = hand.some((c) => c.suit === ledSuit);
    if (hasLedSuit && card.suit !== ledSuit) {
      return {
        valid: false,
        reason: `You must follow the led suit (${getSuitName(ledSuit)}).`,
      };
    }
  }

  return { valid: true, card };
}

export function validateBid(bid, handSize) {
  if (typeof bid !== 'number' || !Number.isInteger(bid)) {
    return { valid: false, reason: 'Bid must be a whole number.' };
  }
  if (bid < 1) {
    return { valid: false, reason: 'Minimum bid is 1.' };
  }
  if (bid > handSize) {
    return { valid: false, reason: `Maximum bid is ${handSize}.` };
  }
  return { valid: true, bid };
}

export function determineTrickWinner(trickPlays) {
  if (!Array.isArray(trickPlays) || trickPlays.length === 0) {
    return null;
  }

  const ledSuit = trickPlays[0].card.suit;
  let winner = trickPlays[0];

  for (let i = 1; i < trickPlays.length; i += 1) {
    const candidate = trickPlays[i];
    const winnerIsTrump = winner.card.suit === TRUMP_SUIT;
    const candidateIsTrump = candidate.card.suit === TRUMP_SUIT;

    if (candidateIsTrump && !winnerIsTrump) {
      winner = candidate;
    } else if (candidateIsTrump && winnerIsTrump) {
      if (candidate.card.value > winner.card.value) {
        winner = candidate;
      }
    } else if (!winnerIsTrump && candidate.card.suit === ledSuit) {
      if (candidate.card.value > winner.card.value) {
        winner = candidate;
      }
    }
  }

  return winner;
}

export function calculateRoundScore(bid, tricksWon) {
  if (tricksWon < bid) {
    return -(bid * 10);
  }
  return bid * 10 + (tricksWon - bid);
}

export function checkGameEnd(players, roundNumber, settings) {
  const mode = settings?.mode === 'maxRounds' ? 'maxRounds' : 'targetScore';

  let ended = false;
  let reason = '';

  if (mode === 'maxRounds') {
    const maxRounds = Number(settings.maxRounds) || 5;
    if (roundNumber >= maxRounds) {
      ended = true;
      reason = `Completed ${maxRounds} round${maxRounds === 1 ? '' : 's'}.`;
    }
  } else {
    const targetScore = Number(settings.targetScore) || 100;
    const reachedTarget = players.some((p) => p.totalScore >= targetScore);
    if (reachedTarget) {
      ended = true;
      reason = `Target score of ${targetScore} reached.`;
    }
  }

  if (!ended) {
    return { ended: false, winners: [], reason: '' };
  }

  const highestScore = Math.max(...players.map((p) => p.totalScore));
  const winners = players
    .filter((p) => p.totalScore === highestScore)
    .map((p) => ({
      id: p.id,
      name: p.name,
      totalScore: p.totalScore,
    }));

  return { ended: true, winners, highestScore, reason };
}
