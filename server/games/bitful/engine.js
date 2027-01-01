import {
  SUITS,
  SUIT_DISPLAY_ORDER,
  createCard,
  shuffleDeck,
  sortHand,
  nextSeatIndex,
} from '../common/cards.js';

export { SUITS, nextSeatIndex };

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 6;
export const OPENER_CARD_ID = '7H';
export const MAX_KINGS_PER_HAND = 2;
const MAX_DEAL_ATTEMPTS = 100;

export const BITFUL_RANKS = Object.freeze([
  'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K',
]);

export const BITFUL_VALUES = Object.freeze({
  A: 1,
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  '10': 10,
  J: 11,
  Q: 12,
  K: 13,
});

// Display Hearts first since 7♥ opens the game
export const BITFUL_SUIT_ORDER = Object.freeze({
  H: 0,
  S: 1,
  D: 2,
  C: 3,
});

export function createBitfulCard(rank, suit) {
  return createCard(rank, suit, BITFUL_VALUES);
}

export function createBitfulDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of BITFUL_RANKS) {
      deck.push(createBitfulCard(rank, suit));
    }
  }
  return deck;
}

export function sortBitfulHand(hand) {
  return sortHand(hand, BITFUL_SUIT_ORDER, true);
}

function hasTooManyKings(hands, maxKings = MAX_KINGS_PER_HAND) {
  return hands.some(
    (hand) => hand.filter((card) => card.rank === 'K').length > maxKings,
  );
}

/**
 * Deal all 52 cards round-robin among 3..6 players.
 * When 52 % playerCount !== 0, the first `52 % playerCount` seats hold 1 extra card.
 * Re-shuffles if any player receives 3 or more Kings.
 */
export function dealBitfulCards(playerCount, rng) {
  if (!Number.isInteger(playerCount) || playerCount < MIN_PLAYERS || playerCount > MAX_PLAYERS) {
    throw new Error(`Player count must be between ${MIN_PLAYERS} and ${MAX_PLAYERS}.`);
  }

  let hands = [];
  for (let attempt = 0; attempt < MAX_DEAL_ATTEMPTS; attempt += 1) {
    const deck = shuffleDeck(createBitfulDeck(), rng);
    hands = Array.from({ length: playerCount }, () => []);
    deck.forEach((card, idx) => {
      hands[idx % playerCount].push(card);
    });
    if (!hasTooManyKings(hands)) {
      break;
    }
  }

  const sortedHands = hands.map(sortBitfulHand);
  const starterIndex = sortedHands.findIndex((h) => h.some((c) => c.id === OPENER_CARD_ID));

  return {
    hands: sortedHands,
    starterIndex: starterIndex >= 0 ? starterIndex : 0,
  };
}

/**
 * Empty board layout across all 4 suits.
 * Each suit tracks { low, high } values (1=A .. 13=K) or null if unopened.
 */
export function createEmptyLayout() {
  return {
    H: { low: null, high: null },
    S: { low: null, high: null },
    D: { low: null, high: null },
    C: { low: null, high: null },
  };
}

/**
 * Determine legal cards a player can play given the current board layout.
 * - Before 7♥ is placed: ONLY 7♥ is legal.
 * - After 7♥ is placed:
 *   - Any 7 of an unopened suit is legal.
 *   - Any card immediately below `low` (low - 1) or above `high` (high + 1) of an open suit is legal.
 */
export function getLegalCards(hand, layout) {
  if (!Array.isArray(hand) || hand.length === 0) return [];

  if (layout.H.low === null) {
    return hand.filter((c) => c.id === OPENER_CARD_ID);
  }

  return hand.filter((card) => {
    const row = layout[card.suit];
    if (!row) return false;
    if (row.low === null) {
      return card.value === 7;
    }
    return card.value === row.low - 1 || card.value === row.high + 1;
  });
}

export function validateCardPlay(hand, cardId, layout) {
  const card = hand.find((c) => c.id === cardId);
  if (!card) {
    return { valid: false, reason: 'Card is not in your hand.' };
  }

  const legal = getLegalCards(hand, layout);
  if (!legal.some((c) => c.id === cardId)) {
    if (layout.H.low === null) {
      return { valid: false, reason: 'The round must start with the 7 of Hearts (7♥).' };
    }
    return { valid: false, reason: 'That card cannot be placed on the board yet.' };
  }

  return { valid: true, card };
}

/**
 * Return a new layout object with `card` placed into its suit sequence.
 */
export function applyCardToLayout(layout, card) {
  const next = {
    H: { ...layout.H },
    S: { ...layout.S },
    D: { ...layout.D },
    C: { ...layout.C },
  };
  const row = next[card.suit];
  if (row.low === null) {
    row.low = card.value;
    row.high = card.value;
  } else if (card.value < row.low) {
    row.low = card.value;
  } else if (card.value > row.high) {
    row.high = card.value;
  }
  return next;
}

/**
 * Sum the penalty value of remaining cards in a hand (A=1, 2..10 face, J=11, Q=12, K=13).
 */
export function calculateHandPenalty(hand) {
  return (hand || []).reduce((sum, card) => sum + (BITFUL_VALUES[card.rank] ?? card.value ?? 0), 0);
}

/**
 * Check match end condition. Remember: LOWER total penalty points WINS!
 */
export function checkGameEnd(players, roundNumber, settings) {
  const mode = settings?.mode === 'targetScore' ? 'targetScore' : 'maxRounds';
  let ended = false;
  let reason = '';

  if (mode === 'maxRounds') {
    const maxRounds = Number(settings.maxRounds) || 3;
    if (roundNumber >= maxRounds) {
      ended = true;
      reason = `Completed ${maxRounds} round${maxRounds === 1 ? '' : 's'}. Lowest total points wins!`;
    }
  } else {
    const limit = Number(settings.targetScore) || 100;
    if (players.some((p) => p.totalScore >= limit)) {
      ended = true;
      reason = `Point limit of ${limit} reached. Lowest total points wins!`;
    }
  }

  if (!ended) {
    return { ended: false, winners: [], reason: '' };
  }

  const lowestScore = Math.min(...players.map((p) => p.totalScore));
  const winners = players
    .filter((p) => p.totalScore === lowestScore)
    .map((p) => ({
      id: p.id,
      name: p.name,
      totalScore: p.totalScore,
    }));

  return { ended: true, winners, lowestScore, reason };
}
