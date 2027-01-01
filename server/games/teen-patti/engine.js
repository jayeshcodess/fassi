import {
  SUITS,
  RANK_VALUES,
  createStandardDeck,
  shuffleDeck,
  nextSeatIndex,
} from '../common/cards.js';

export { SUITS, nextSeatIndex };

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
export const CARDS_PER_PLAYER = 3;

export const HAND_CATEGORIES = Object.freeze({
  HIGH_CARD: 1,
  PAIR: 2,
  COLOR: 3,
  SEQUENCE: 4,
  PURE_SEQUENCE: 5,
  TRAIL: 6,
});

export const HAND_CATEGORY_NAMES = Object.freeze({
  1: 'High Card',
  2: 'Pair',
  3: 'Color',
  4: 'Sequence',
  5: 'Pure Sequence',
  6: 'Trail (Three of a Kind)',
});

export function createTeenPattiDeck() {
  return createStandardDeck(RANK_VALUES);
}

export function sortThreeCardsDesc(cards) {
  return [...cards].sort((a, b) => b.value - a.value);
}

/**
 * Determine if 3 cards form a classic Teen Patti sequence (run).
 * Ranking order (highest -> lowest):
 *   A-K-Q (15) > A-2-3 (14) > K-Q-J (13) > ... > 4-3-2 (4)
 * Returns the sequence rank integer (4..15) or 0 if not a sequence.
 * Note: K-A-2 is NOT a valid sequence.
 */
export function getSequenceRank(cards) {
  if (!Array.isArray(cards) || cards.length !== 3) return 0;
  const vals = cards.map((c) => c.value).sort((a, b) => a - b); // ascending
  const [low, mid, high] = vals;

  // A-K-Q => [12, 13, 14] (highest sequence)
  if (low === 12 && mid === 13 && high === 14) return 15;
  // A-2-3 => [2, 3, 14] (2nd highest sequence in Teen Patti)
  if (low === 2 && mid === 3 && high === 14) return 14;

  // Standard consecutive run (e.g. 4-3-2 => 4 ... K-Q-J => 13)
  if (mid === low + 1 && high === mid + 1) {
    return high;
  }
  return 0;
}

/**
 * Evaluate a 3-card Teen Patti hand.
 * Returns { category, name, tiebreakers: number[], description }.
 */
export function evaluateHand(cards) {
  if (!Array.isArray(cards) || cards.length !== 3) {
    throw new Error('A Teen Patti hand must contain exactly 3 cards.');
  }

  const sorted = sortThreeCardsDesc(cards);
  const [v1, v2, v3] = sorted.map((c) => c.value);
  const allSameSuit = sorted[0].suit === sorted[1].suit && sorted[1].suit === sorted[2].suit;
  const seqRank = getSequenceRank(sorted);

  if (v1 === v2 && v2 === v3) {
    return {
      category: HAND_CATEGORIES.TRAIL,
      name: HAND_CATEGORY_NAMES[HAND_CATEGORIES.TRAIL],
      tiebreakers: [v1],
      description: `Trail of ${sorted[0].rank}s`,
    };
  }

  if (allSameSuit && seqRank > 0) {
    const seqLabel = seqRank === 14 ? 'A-2-3' : sorted.map((c) => c.rank).join('-');
    return {
      category: HAND_CATEGORIES.PURE_SEQUENCE,
      name: HAND_CATEGORY_NAMES[HAND_CATEGORIES.PURE_SEQUENCE],
      tiebreakers: [seqRank],
      description: `Pure Sequence (${seqLabel})`,
    };
  }

  if (seqRank > 0) {
    const seqLabel = seqRank === 14 ? 'A-2-3' : sorted.map((c) => c.rank).join('-');
    return {
      category: HAND_CATEGORIES.SEQUENCE,
      name: HAND_CATEGORY_NAMES[HAND_CATEGORIES.SEQUENCE],
      tiebreakers: [seqRank],
      description: `Sequence (${seqLabel})`,
    };
  }

  if (allSameSuit) {
    return {
      category: HAND_CATEGORIES.COLOR,
      name: HAND_CATEGORY_NAMES[HAND_CATEGORIES.COLOR],
      tiebreakers: [v1, v2, v3],
      description: `Color (${sorted[0].rank} high)`,
    };
  }

  if (v1 === v2 || v2 === v3) {
    const pairCard = v1 === v2 ? sorted[0] : sorted[1];
    const kickerCard = v1 === v2 ? sorted[2] : sorted[0];
    return {
      category: HAND_CATEGORIES.PAIR,
      name: HAND_CATEGORY_NAMES[HAND_CATEGORIES.PAIR],
      tiebreakers: [pairCard.value, kickerCard.value],
      description: `Pair of ${pairCard.rank}s (${kickerCard.rank} high)`,
    };
  }

  return {
    category: HAND_CATEGORIES.HIGH_CARD,
    name: HAND_CATEGORY_NAMES[HAND_CATEGORIES.HIGH_CARD],
    tiebreakers: [v1, v2, v3],
    description: `${sorted[0].rank} High`,
  };
}

/**
 * Compare two 3-card hands.
 * Returns > 0 if handA wins, < 0 if handB wins, 0 for exact tie.
 */
export function compareHands(handA, handB) {
  const evalA = evaluateHand(handA);
  const evalB = evaluateHand(handB);

  if (evalA.category !== evalB.category) {
    return evalA.category - evalB.category;
  }

  const len = Math.max(evalA.tiebreakers.length, evalB.tiebreakers.length);
  for (let i = 0; i < len; i += 1) {
    const diff = (evalA.tiebreakers[i] ?? 0) - (evalB.tiebreakers[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * Deal 3 cards to each participating player.
 */
export function dealTeenPattiHands(playerCount, rng) {
  if (!Number.isInteger(playerCount) || playerCount < MIN_PLAYERS || playerCount > MAX_PLAYERS) {
    throw new Error(`Player count must be between ${MIN_PLAYERS} and ${MAX_PLAYERS}.`);
  }
  const deck = shuffleDeck(createTeenPattiDeck(), rng);
  const hands = Array.from({ length: playerCount }, () => []);
  for (let r = 0; r < CARDS_PER_PLAYER; r += 1) {
    for (let p = 0; p < playerCount; p += 1) {
      hands[p].push(deck[r * playerCount + p]);
    }
  }
  return hands.map(sortThreeCardsDesc);
}

/**
 * Find the next clockwise seat index matching a predicate, or -1 if none.
 */
export function findNextSeat(players, fromIndex, predicate) {
  const total = players.length;
  for (let offset = 1; offset <= total; offset += 1) {
    const idx = (fromIndex + offset) % total;
    if (predicate(players[idx], idx)) return idx;
  }
  return -1;
}

/**
 * Find the previous clockwise seat index matching a predicate, or -1 if none.
 */
export function findPrevSeat(players, fromIndex, predicate) {
  const total = players.length;
  for (let offset = 1; offset <= total; offset += 1) {
    const idx = (fromIndex - offset + total) % total;
    if (predicate(players[idx], idx)) return idx;
  }
  return -1;
}

/**
 * Compute legal betting amounts for a player given the current base (blind) stake.
 * - Blind player: call = stake, raise = stake * 2
 * - Seen player:  call = stake * 2, raise = stake * 4
 */
export function getBetAmounts(stake, isSeen, maxStake) {
  const callAmount = isSeen ? stake * 2 : stake;
  const canRaise = stake < maxStake;
  const raiseStake = canRaise ? Math.min(maxStake, stake * 2) : stake;
  const raiseAmount = isSeen ? raiseStake * 2 : raiseStake;
  return {
    callAmount,
    canRaise,
    raiseStake,
    raiseAmount,
  };
}

/**
 * Determine which players win the pot (handles ties cleanly).
 */
export function determineWinners(contenders) {
  if (!Array.isArray(contenders) || contenders.length === 0) return [];
  let best = contenders[0];
  let winners = [best];

  for (let i = 1; i < contenders.length; i += 1) {
    const candidate = contenders[i];
    const cmp = compareHands(candidate.hand, best.hand);
    if (cmp > 0) {
      best = candidate;
      winners = [candidate];
    } else if (cmp === 0) {
      winners.push(candidate);
    }
  }

  return winners;
}

/**
 * Split pot evenly among winners; any odd remainder chip goes to the earliest winner in the array.
 */
export function splitPot(pot, winnerCount) {
  if (winnerCount <= 0) return [];
  const base = Math.floor(pot / winnerCount);
  const remainder = pot - base * winnerCount;
  return Array.from({ length: winnerCount }, (_, idx) => base + (idx < remainder ? 1 : 0));
}
