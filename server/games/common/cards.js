import { randomInt } from 'node:crypto';

export const SUITS = Object.freeze(['S', 'H', 'D', 'C']);
export const RANKS = Object.freeze([
  '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A',
]);

export const RANK_VALUES = Object.freeze({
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
  A: 14,
});

export const SUIT_DISPLAY_ORDER = Object.freeze({
  S: 0,
  H: 1,
  C: 2,
  D: 3,
});

/**
 * Create a card object with a canonical ID like "AS", "10H", "2C".
 */
export function createCard(rank, suit, valueMap = RANK_VALUES) {
  if (!valueMap[rank]) {
    throw new Error(`Invalid rank: ${rank}`);
  }
  if (!SUITS.includes(suit)) {
    throw new Error(`Invalid suit: ${suit}`);
  }
  return {
    id: `${rank}${suit}`,
    rank,
    suit,
    value: valueMap[rank],
  };
}

/**
 * Build a standard 52-card deck.
 */
export function createStandardDeck(valueMap = RANK_VALUES) {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push(createCard(rank, suit, valueMap));
    }
  }
  return deck;
}

/**
 * Unbiased Fisher-Yates shuffle returning a new array.
 * Accepts an optional rng function returning an integer in [0, max) for deterministic tests.
 */
export function shuffleDeck(deck, rng = (max) => randomInt(max)) {
  const copy = [...deck];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = rng(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Sort a hand by suit (Spades, Hearts, Clubs, Diamonds) and descending rank.
 */
export function sortHand(hand, suitOrder = SUIT_DISPLAY_ORDER, ascending = false) {
  return [...hand].sort((a, b) => {
    const suitDiff = (suitOrder[a.suit] ?? 9) - (suitOrder[b.suit] ?? 9);
    if (suitDiff !== 0) return suitDiff;
    return ascending ? a.value - b.value : b.value - a.value;
  });
}

/**
 * Utility label for error messages and UI hints.
 */
export function getSuitName(suit) {
  switch (suit) {
    case 'S':
      return 'Spades';
    case 'H':
      return 'Hearts';
    case 'D':
      return 'Diamonds';
    case 'C':
      return 'Clubs';
    default:
      return suit;
  }
}

/**
 * Compute next turn seat index clockwise.
 */
export function nextSeatIndex(currentIndex, playerCount) {
  return (currentIndex + 1) % playerCount;
}
