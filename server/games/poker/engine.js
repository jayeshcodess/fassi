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

export const POKER_CATEGORIES = Object.freeze({
  HIGH_CARD: 1,
  ONE_PAIR: 2,
  TWO_PAIR: 3,
  THREE_OF_A_KIND: 4,
  STRAIGHT: 5,
  FLUSH: 6,
  FULL_HOUSE: 7,
  FOUR_OF_A_KIND: 8,
  STRAIGHT_FLUSH: 9,
  ROYAL_FLUSH: 10,
});

export const POKER_CATEGORY_NAMES = Object.freeze({
  1: 'High Card',
  2: 'Pair',
  3: 'Two Pair',
  4: 'Three of a Kind',
  5: 'Straight',
  6: 'Flush',
  7: 'Full House',
  8: 'Four of a Kind',
  9: 'Straight Flush',
  10: 'Royal Flush',
});

const RANK_LABELS = Object.freeze({
  14: 'A',
  13: 'K',
  12: 'Q',
  11: 'J',
  10: '10',
  9: '9',
  8: '8',
  7: '7',
  6: '6',
  5: '5',
  4: '4',
  3: '3',
  2: '2',
});

export function createPokerDeck() {
  return createStandardDeck(RANK_VALUES);
}

export function createShuffledDeck(rng) {
  return shuffleDeck(createPokerDeck(), rng);
}

function getStraightHigh(sortedDescValues) {
  const unique = [...new Set(sortedDescValues)];
  if (unique.length < 5) return 0;

  // Normal straight check
  for (let i = 0; i <= unique.length - 5; i += 1) {
    if (unique[i] - unique[i + 4] === 4) {
      return unique[i];
    }
  }
  // Wheel straight: A-2-3-4-5 (5-high)
  if (
    unique.includes(14) &&
    unique.includes(5) &&
    unique.includes(4) &&
    unique.includes(3) &&
    unique.includes(2)
  ) {
    return 5;
  }
  return 0;
}

function compareTiebreakers(a, b) {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * Evaluate an exact 5-card poker hand.
 */
export function evaluateFiveCardHand(cards) {
  if (!Array.isArray(cards) || cards.length !== 5) {
    throw new Error('Must evaluate exactly 5 cards.');
  }

  const values = cards.map((c) => c.value).sort((a, b) => b - a);
  const isFlush = cards.every((c) => c.suit === cards[0].suit);
  const straightHigh = getStraightHigh(values);

  const freq = new Map();
  for (const v of values) {
    freq.set(v, (freq.get(v) || 0) + 1);
  }
  const groups = [...freq.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);

  if (isFlush && straightHigh === 14) {
    return {
      category: POKER_CATEGORIES.ROYAL_FLUSH,
      name: POKER_CATEGORY_NAMES[POKER_CATEGORIES.ROYAL_FLUSH],
      tiebreakers: [14],
      description: 'Royal Flush',
    };
  }
  if (isFlush && straightHigh > 0) {
    return {
      category: POKER_CATEGORIES.STRAIGHT_FLUSH,
      name: POKER_CATEGORY_NAMES[POKER_CATEGORIES.STRAIGHT_FLUSH],
      tiebreakers: [straightHigh],
      description: `Straight Flush (${RANK_LABELS[straightHigh]} high)`,
    };
  }
  if (groups[0][1] === 4) {
    const quad = groups[0][0];
    const kicker = groups[1][0];
    return {
      category: POKER_CATEGORIES.FOUR_OF_A_KIND,
      name: POKER_CATEGORY_NAMES[POKER_CATEGORIES.FOUR_OF_A_KIND],
      tiebreakers: [quad, kicker],
      description: `Four ${RANK_LABELS[quad]}s`,
    };
  }
  if (groups[0][1] === 3 && groups[1][1] === 2) {
    const trip = groups[0][0];
    const pair = groups[1][0];
    return {
      category: POKER_CATEGORIES.FULL_HOUSE,
      name: POKER_CATEGORY_NAMES[POKER_CATEGORIES.FULL_HOUSE],
      tiebreakers: [trip, pair],
      description: `Full House (${RANK_LABELS[trip]}s over ${RANK_LABELS[pair]}s)`,
    };
  }
  if (isFlush) {
    return {
      category: POKER_CATEGORIES.FLUSH,
      name: POKER_CATEGORY_NAMES[POKER_CATEGORIES.FLUSH],
      tiebreakers: values,
      description: `Flush (${RANK_LABELS[values[0]]} high)`,
    };
  }
  if (straightHigh > 0) {
    return {
      category: POKER_CATEGORIES.STRAIGHT,
      name: POKER_CATEGORY_NAMES[POKER_CATEGORIES.STRAIGHT],
      tiebreakers: [straightHigh],
      description: `Straight (${RANK_LABELS[straightHigh]} high)`,
    };
  }
  if (groups[0][1] === 3) {
    const trip = groups[0][0];
    const kickers = groups.slice(1).map((g) => g[0]);
    return {
      category: POKER_CATEGORIES.THREE_OF_A_KIND,
      name: POKER_CATEGORY_NAMES[POKER_CATEGORIES.THREE_OF_A_KIND],
      tiebreakers: [trip, ...kickers],
      description: `Three ${RANK_LABELS[trip]}s`,
    };
  }
  if (groups[0][1] === 2 && groups[1][1] === 2) {
    const highPair = groups[0][0];
    const lowPair = groups[1][0];
    const kicker = groups[2][0];
    return {
      category: POKER_CATEGORIES.TWO_PAIR,
      name: POKER_CATEGORY_NAMES[POKER_CATEGORIES.TWO_PAIR],
      tiebreakers: [highPair, lowPair, kicker],
      description: `Two Pair (${RANK_LABELS[highPair]}s & ${RANK_LABELS[lowPair]}s)`,
    };
  }
  if (groups[0][1] === 2) {
    const pair = groups[0][0];
    const kickers = groups.slice(1).map((g) => g[0]);
    return {
      category: POKER_CATEGORIES.ONE_PAIR,
      name: POKER_CATEGORY_NAMES[POKER_CATEGORIES.ONE_PAIR],
      tiebreakers: [pair, ...kickers],
      description: `Pair of ${RANK_LABELS[pair]}s`,
    };
  }
  return {
    category: POKER_CATEGORIES.HIGH_CARD,
    name: POKER_CATEGORY_NAMES[POKER_CATEGORIES.HIGH_CARD],
    tiebreakers: values,
    description: `${RANK_LABELS[values[0]]} High`,
  };
}

/**
 * Evaluate the best possible poker hand from 2..7 cards (hole + community).
 */
export function evaluateBestHand(cards) {
  if (!Array.isArray(cards) || cards.length < 2) {
    return null;
  }
  if (cards.length < 5) {
    // Preflop / partial hand summary for live UI pill
    const vals = cards.map((c) => c.value).sort((a, b) => b - a);
    const freq = new Map();
    for (const v of vals) freq.set(v, (freq.get(v) || 0) + 1);
    const groups = [...freq.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
    if (groups[0][1] === 2) {
      return {
        category: POKER_CATEGORIES.ONE_PAIR,
        name: 'Pocket Pair',
        tiebreakers: [groups[0][0]],
        description: `Pair of ${RANK_LABELS[groups[0][0]]}s`,
      };
    }
    return {
      category: POKER_CATEGORIES.HIGH_CARD,
      name: 'High Card',
      tiebreakers: vals,
      description: `${RANK_LABELS[vals[0]]}-${RANK_LABELS[vals[1]]} High`,
    };
  }

  let bestEval = null;
  let bestCards = null;
  const n = cards.length;

  for (let a = 0; a < n - 4; a += 1) {
    for (let b = a + 1; b < n - 3; b += 1) {
      for (let c = b + 1; c < n - 2; c += 1) {
        for (let d = c + 1; d < n - 1; d += 1) {
          for (let e = d + 1; e < n; e += 1) {
            const combo = [cards[a], cards[b], cards[c], cards[d], cards[e]];
            const ev = evaluateFiveCardHand(combo);
            if (!bestEval || compareHandEvals(ev, bestEval) > 0) {
              bestEval = ev;
              bestCards = combo;
            }
          }
        }
      }
    }
  }

  return { ...bestEval, bestCards };
}

export function compareHandEvals(evalA, evalB) {
  if (evalA.category !== evalB.category) {
    return evalA.category - evalB.category;
  }
  return compareTiebreakers(evalA.tiebreakers, evalB.tiebreakers);
}

/**
 * Find next clockwise seat index matching predicate, or -1.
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
 * Build main pot and side pots from players' totalHandBet contributions.
 * Folded players contribute chips to pots but cannot win them.
 */
export function calculateSidePots(players) {
  const contributors = players
    .filter((p) => (p.totalHandBet || 0) > 0)
    .map((p) => ({
      id: p.id,
      bet: p.totalHandBet,
      eligible: !p.folded && !p.sittingOut,
    }));

  if (contributors.length === 0) return [];

  const levels = [...new Set(contributors.map((c) => c.bet))].sort((a, b) => a - b);
  const pots = [];
  let prevLevel = 0;

  for (const level of levels) {
    const slice = level - prevLevel;
    let amount = 0;
    const eligibleIds = [];

    for (const c of contributors) {
      if (c.bet >= level) {
        amount += slice;
        if (c.eligible) eligibleIds.push(c.id);
      }
    }

    if (amount > 0) {
      pots.push({ amount, eligibleIds });
    }
    prevLevel = level;
  }

  return pots;
}

/**
 * Resolve showdown across all side pots.
 * Returns { payouts: Map<playerId, amount>, pots: [{ amount, winnerIds }] }.
 */
export function resolveShowdownPots(players, evalByPlayerId) {
  const sidePots = calculateSidePots(players);
  const payouts = new Map();
  const resolvedPots = [];

  for (const pot of sidePots) {
    const contenders = pot.eligibleIds.filter((id) => evalByPlayerId.has(id));
    if (contenders.length === 0) continue;

    let bestEval = evalByPlayerId.get(contenders[0]);
    let winnerIds = [contenders[0]];

    for (let i = 1; i < contenders.length; i += 1) {
      const id = contenders[i];
      const ev = evalByPlayerId.get(id);
      const cmp = compareHandEvals(ev, bestEval);
      if (cmp > 0) {
        bestEval = ev;
        winnerIds = [id];
      } else if (cmp === 0) {
        winnerIds.push(id);
      }
    }

    const base = Math.floor(pot.amount / winnerIds.length);
    let remainder = pot.amount - base * winnerIds.length;
    for (const wid of winnerIds) {
      const extra = remainder > 0 ? 1 : 0;
      if (remainder > 0) remainder -= 1;
      payouts.set(wid, (payouts.get(wid) || 0) + base + extra);
    }

    resolvedPots.push({ amount: pot.amount, winnerIds });
  }

  return { payouts, pots: resolvedPots };
}
