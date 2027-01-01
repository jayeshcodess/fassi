import { SUITS, shuffleDeck, nextSeatIndex } from '../common/cards.js';

export { SUITS, nextSeatIndex };

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
export const HAND_SIZE = 13;
export const DECK_COUNT = 3;
export const PRINTED_JOKERS_PER_DECK = 2;
export const FIRST_DROP_PENALTY = 20;
export const MIDDLE_DROP_PENALTY = 40;
export const MAX_ROUND_PENALTY = 80;
export const WRONG_SHOW_PENALTY = 80;

export const RUMMY_RANKS = Object.freeze([
  'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K',
]);

export const RUMMY_LOW_VALUES = Object.freeze({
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

export const RUMMY_POINTS = Object.freeze({
  A: 10,
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  '10': 10,
  J: 10,
  Q: 10,
  K: 10,
});

const SUIT_ORDER = Object.freeze({ S: 0, H: 1, D: 2, C: 3, J: 4 });

/**
 * Create a 3-deck Indian Rummy deck:
 * 3 × 52 standard cards (156) + 3 × 2 printed Jokers (6) = 162 cards.
 * Each card has a globally unique id like "d1-AS" or "d2-JK1".
 */
export function createRummyDeck() {
  const deck = [];
  for (let d = 1; d <= DECK_COUNT; d += 1) {
    for (const suit of SUITS) {
      for (const rank of RUMMY_RANKS) {
        deck.push({
          id: `d${d}-${rank}${suit}`,
          rank,
          suit,
          value: RUMMY_LOW_VALUES[rank],
          points: RUMMY_POINTS[rank],
          deck: d,
          isPrintedJoker: false,
        });
      }
    }
    for (let j = 1; j <= PRINTED_JOKERS_PER_DECK; j += 1) {
      deck.push({
        id: `d${d}-JK${j}`,
        rank: 'JK',
        suit: 'J',
        value: 0,
        points: 0,
        deck: d,
        isPrintedJoker: true,
      });
    }
  }
  return deck;
}

export function isJoker(card, wildRank) {
  if (!card) return false;
  if (card.isPrintedJoker) return true;
  return Boolean(wildRank && card.rank === wildRank);
}

export function getCardPoints(card, wildRank) {
  if (!card || isJoker(card, wildRank)) return 0;
  return RUMMY_POINTS[card.rank] ?? card.points ?? 0;
}

export function sortRummyCards(cards) {
  return [...cards].sort((a, b) => {
    if (a.isPrintedJoker !== b.isPrintedJoker) return a.isPrintedJoker ? 1 : -1;
    const sDiff = (SUIT_ORDER[a.suit] ?? 9) - (SUIT_ORDER[b.suit] ?? 9);
    if (sDiff !== 0) return sDiff;
    return a.value - b.value;
  });
}

/**
 * Deal 13 cards to each player, cut a face-up wildcard Joker card,
 * and flip the first open discard card.
 */
export function dealRummyRound(playerCount, rng) {
  if (!Number.isInteger(playerCount) || playerCount < MIN_PLAYERS || playerCount > MAX_PLAYERS) {
    throw new Error(`Player count must be between ${MIN_PLAYERS} and ${MAX_PLAYERS}.`);
  }

  const deck = shuffleDeck(createRummyDeck(), rng);
  const hands = Array.from({ length: playerCount }, () => []);
  for (let r = 0; r < HAND_SIZE; r += 1) {
    for (let p = 0; p < playerCount; p += 1) {
      hands[p].push(deck.shift());
    }
  }

  // Pull wildcard cut joker (if printed Joker is cut, Aces become wild)
  const wildCard = deck.shift();
  const wildRank = wildCard.isPrintedJoker ? 'A' : wildCard.rank;

  // Flip first open discard card
  const firstOpen = deck.shift();

  return {
    hands: hands.map(sortRummyCards),
    wildCard,
    wildRank,
    openPile: [firstOpen],
    closedPile: deck,
  };
}

function isConsecutive(values) {
  const sorted = [...values].sort((a, b) => a - b);
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i] !== sorted[i - 1] + 1) return false;
  }
  return true;
}

/**
 * A Pure Sequence is 3+ consecutive cards of the same suit with NO printed jokers.
 * Note: a natural card of the wildRank IS allowed inside its own natural sequence.
 */
export function isPureSequence(cards) {
  if (!Array.isArray(cards) || cards.length < 3) return false;
  if (cards.some((c) => c.isPrintedJoker)) return false;

  const suit = cards[0].suit;
  if (!cards.every((c) => c.suit === suit)) return false;

  const lowVals = cards.map((c) => RUMMY_LOW_VALUES[c.rank]);
  if (new Set(lowVals).size !== cards.length) return false;
  if (isConsecutive(lowVals)) return true;

  // Check Ace-high (e.g. Q-K-A, J-Q-K-A) without wrapping K-A-2
  if (cards.some((c) => c.rank === 'A')) {
    const highVals = cards.map((c) => (c.rank === 'A' ? 14 : RUMMY_LOW_VALUES[c.rank]));
    if (isConsecutive(highVals)) return true;
  }

  return false;
}

function naturalsFitWindow(naturals, totalLen, useHighAce) {
  const vals = naturals.map((c) =>
    useHighAce && c.rank === 'A' ? 14 : RUMMY_LOW_VALUES[c.rank],
  );
  if (new Set(vals).size !== vals.length) return false;
  const minVal = Math.min(...vals);
  const maxVal = Math.max(...vals);
  return maxVal - minVal <= totalLen - 1;
}

/**
 * An Impure Sequence is 3+ cards forming a sequence using printed or wild jokers.
 */
export function isImpureSequence(cards, wildRank) {
  if (!Array.isArray(cards) || cards.length < 3) return false;
  if (isPureSequence(cards)) return false; // natural pure sequences take precedence
  const naturals = cards.filter((c) => !isJoker(c, wildRank));
  const jokerCount = cards.length - naturals.length;

  // All jokers (3+) or 1 natural + 2+ jokers
  if (naturals.length <= 1) return cards.length >= 3 && jokerCount >= 2;
  if (jokerCount === 0) return false; // pure sequences are handled by isPureSequence

  const suit = naturals[0].suit;
  if (!naturals.every((c) => c.suit === suit)) return false;

  if (naturalsFitWindow(naturals, cards.length, false)) return true;
  if (naturals.some((c) => c.rank === 'A') && naturalsFitWindow(naturals, cards.length, true)) {
    return true;
  }

  return false;
}

/**
 * A Set is 3 or 4 cards of the same rank and DISTINCT suits (jokers may substitute).
 */
export function isSet(cards, wildRank) {
  if (!Array.isArray(cards) || cards.length < 3 || cards.length > 4) return false;
  const naturals = cards.filter((c) => !isJoker(c, wildRank));
  if (naturals.length === 0) return false; // all-joker group counts as impure sequence

  const rank = naturals[0].rank;
  if (!naturals.every((c) => c.rank === rank)) return false;

  const suits = naturals.map((c) => c.suit);
  return new Set(suits).size === suits.length;
}

/**
 * Classify a single meld group: 'pure' | 'impure' | 'set' | 'invalid'.
 */
export function classifyGroup(cards, wildRank) {
  if (!Array.isArray(cards) || cards.length === 0) return 'invalid';
  if (isPureSequence(cards)) return 'pure';
  if (isImpureSequence(cards, wildRank)) return 'impure';
  if (isSet(cards, wildRank)) return 'set';
  return 'invalid';
}

/**
 * Validate a complete 13-card Rummy declaration.
 * Requires:
 *  - Exactly 13 cards across all groups
 *  - Every group is valid ('pure', 'impure', or 'set')
 *  - At least 1 Pure Sequence
 *  - At least 2 Sequences total (pure + impure >= 2)
 */
export function validateDeclaration(groups, wildRank) {
  const nonEmpty = (groups || []).filter((g) => Array.isArray(g) && g.length > 0);
  const totalCards = nonEmpty.reduce((sum, g) => sum + g.length, 0);
  const groupTypes = nonEmpty.map((g) => classifyGroup(g, wildRank));

  const pureCount = groupTypes.filter((t) => t === 'pure').length;
  const impureCount = groupTypes.filter((t) => t === 'impure').length;
  const setCount = groupTypes.filter((t) => t === 'set').length;
  const seqCount = pureCount + impureCount;
  const hasInvalid = groupTypes.some((t) => t === 'invalid');

  if (totalCards !== HAND_SIZE) {
    return {
      valid: false,
      pureCount,
      seqCount,
      setCount,
      groupTypes,
      reason: `Declaration must contain ${HAND_SIZE} cards (found ${totalCards}).`,
    };
  }
  if (pureCount < 1) {
    return {
      valid: false,
      pureCount,
      seqCount,
      setCount,
      groupTypes,
      reason: 'You need at least 1 Pure Sequence (no jokers substituting).',
    };
  }
  if (seqCount < 2) {
    return {
      valid: false,
      pureCount,
      seqCount,
      setCount,
      groupTypes,
      reason: 'You need at least 2 Sequences (including 1 Pure Sequence).',
    };
  }
  if (hasInvalid) {
    return {
      valid: false,
      pureCount,
      seqCount,
      setCount,
      groupTypes,
      reason: 'One or more card groups are not valid sequences or sets.',
    };
  }

  return {
    valid: true,
    pureCount,
    seqCount,
    setCount,
    groupTypes,
    reason: 'Valid declaration!',
  };
}

/**
 * Calculate penalty points for a player's arranged groups (capped at 80).
 * - Valid declaration (1 pure + 2nd seq + all valid) => 0
 * - 0 pure sequences => all non-joker cards count
 * - 1 pure sequence, < 2 sequences => cards outside pure sequence(s) count
 * - 2+ sequences including 1 pure => only invalid group cards count
 */
export function calculateGroupsPenalty(groups, wildRank) {
  const nonEmpty = (groups || []).filter((g) => Array.isArray(g) && g.length > 0);
  const groupTypes = nonEmpty.map((g) => classifyGroup(g, wildRank));

  const pureCount = groupTypes.filter((t) => t === 'pure').length;
  const impureCount = groupTypes.filter((t) => t === 'impure').length;
  const seqCount = pureCount + impureCount;
  const hasInvalid = groupTypes.some((t) => t === 'invalid');

  if (pureCount >= 1 && seqCount >= 2 && !hasInvalid && nonEmpty.reduce((s, g) => s + g.length, 0) === HAND_SIZE) {
    return 0;
  }

  let sum = 0;
  nonEmpty.forEach((group, idx) => {
    const type = groupTypes[idx];
    const countsAsDeadwood =
      pureCount === 0
        ? true
        : seqCount < 2
          ? type !== 'pure'
          : type === 'invalid';

    if (countsAsDeadwood) {
      for (const card of group) {
        sum += getCardPoints(card, wildRank);
      }
    }
  });

  return Math.min(MAX_ROUND_PENALTY, sum);
}

/**
 * Extract one candidate pure sequence (longest natural run >= 3) from a pool of cards.
 * Returns { meld, rest } or null.
 */
function extractPureSequence(pool) {
  const nonPrinted = pool.filter((c) => !c.isPrintedJoker);
  let bestRun = null;

  for (const suit of SUITS) {
    const suited = nonPrinted.filter((c) => c.suit === suit);
    if (suited.length < 3) continue;

    // Build rank -> card map preferring low-ace and high-ace passes
    for (const highAce of [false, true]) {
      const byVal = new Map();
      for (const c of suited) {
        const v = highAce && c.rank === 'A' ? 14 : RUMMY_LOW_VALUES[c.rank];
        if (!byVal.has(v)) byVal.set(v, c);
      }
      const vals = [...byVal.keys()].sort((a, b) => a - b);
      let run = [];
      for (let i = 0; i < vals.length; i += 1) {
        if (run.length === 0 || vals[i] === vals[i - 1] + 1) {
          run.push(vals[i]);
        } else {
          if (run.length >= 3 && (!bestRun || run.length > bestRun.length)) {
            bestRun = run.map((v) => byVal.get(v));
          }
          run = [vals[i]];
        }
      }
      if (run.length >= 3 && (!bestRun || run.length > bestRun.length)) {
        bestRun = run.map((v) => byVal.get(v));
      }
    }
  }

  if (!bestRun) return null;
  // Cap pure sequence extraction at 3 cards if extracting 4 would starve another meld — prefer 3+ naturally
  const usedIds = new Set(bestRun.map((c) => c.id));
  return {
    meld: sortRummyCards(bestRun),
    rest: pool.filter((c) => !usedIds.has(c.id)),
  };
}

/**
 * Extract one impure sequence using available jokers (prefers pairs with gap <= 2).
 */
function extractImpureSequence(pool, wildRank) {
  const jokers = pool.filter((c) => isJoker(c, wildRank));
  if (jokers.length === 0) return null;

  const naturals = pool.filter((c) => !isJoker(c, wildRank));
  let best = null;

  for (const suit of SUITS) {
    const suited = naturals.filter((c) => c.suit === suit);
    for (const highAce of [false, true]) {
      const byVal = new Map();
      for (const c of suited) {
        const v = highAce && c.rank === 'A' ? 14 : RUMMY_LOW_VALUES[c.rank];
        if (!byVal.has(v)) byVal.set(v, c);
      }
      const vals = [...byVal.keys()].sort((a, b) => a - b);
      for (let i = 0; i < vals.length; i += 1) {
        for (let j = i + 1; j < vals.length; j += 1) {
          const span = vals[j] - vals[i] + 1;
          const naturalCount = j - i + 1;
          const neededJokers = Math.max(span - naturalCount, 3 - naturalCount);
          if (neededJokers >= 1 && neededJokers <= jokers.length && span <= 4) {
            const score = vals.slice(i, j + 1).reduce((s, v) => s + getCardPoints(byVal.get(v), wildRank), 0) - neededJokers * 15;
            if (!best || score > best.score) {
              const meldCards = vals.slice(i, j + 1).map((v) => byVal.get(v));
              const usedJokers = jokers.slice(0, neededJokers);
              best = { meld: [...meldCards, ...usedJokers], score };
            }
          }
        }
      }
    }
  }

  if (!best) return null;
  const usedIds = new Set(best.meld.map((c) => c.id));
  return {
    meld: best.meld,
    rest: pool.filter((c) => !usedIds.has(c.id)),
  };
}

/**
 * Extract one valid Set (3 or 4 cards of same rank, distinct suits).
 */
function extractSet(pool, wildRank, allowJokers = true) {
  const jokers = allowJokers ? pool.filter((c) => isJoker(c, wildRank)) : [];
  const naturals = pool.filter((c) => !isJoker(c, wildRank));
  let best = null;

  for (const rank of RUMMY_RANKS) {
    const bySuit = new Map();
    for (const c of naturals) {
      if (c.rank === rank && !bySuit.has(c.suit)) {
        bySuit.set(c.suit, c);
      }
    }
    const cards = [...bySuit.values()];
    if (cards.length >= 3) {
      const pick = cards.slice(0, 4);
      const score = pick.length * RUMMY_POINTS[rank];
      if (!best || score > best.score) best = { meld: pick, score };
    } else if (cards.length === 2 && jokers.length >= 1) {
      const pick = [...cards, jokers[0]];
      const score = 2 * RUMMY_POINTS[rank] - 8;
      if (!best || score > best.score) best = { meld: pick, score };
    }
  }

  if (!best) return null;
  const usedIds = new Set(best.meld.map((c) => c.id));
  return {
    meld: best.meld,
    rest: pool.filter((c) => !usedIds.has(c.id)),
  };
}

/**
 * Smart greedy auto-grouper for Rummy hands.
 * Always prioritizes forming 1 Pure Sequence, then a 2nd Sequence (pure or impure),
 * then additional Sets/Sequences, grouping any leftover cards cleanly by suit.
 */
export function autoGroupHand(hand, wildRank) {
  let pool = [...hand];
  const groups = [];

  // 1. Extract all possible Pure Sequences (preferring exact 3-card slices when a 4+ run exists? Keep natural first)
  while (true) {
    const pure = extractPureSequence(pool);
    if (!pure) break;
    groups.push(pure.meld);
    pool = pure.rest;
  }

  // 2. Extract Impure Sequences (important especially if we have < 2 sequences)
  while (true) {
    const imp = extractImpureSequence(pool, wildRank);
    if (!imp) break;
    groups.push(imp.meld);
    pool = imp.rest;
  }

  // 3. Extract pure sets first, then joker sets
  while (true) {
    const s = extractSet(pool, wildRank, false);
    if (!s) break;
    groups.push(s.meld);
    pool = s.rest;
  }
  while (true) {
    const s = extractSet(pool, wildRank, true);
    if (!s) break;
    groups.push(s.meld);
    pool = s.rest;
  }

  // 4. If we still have 3+ jokers left and < 2 sequences, group them as an impure sequence
  const remJokers = pool.filter((c) => isJoker(c, wildRank));
  if (remJokers.length >= 3) {
    groups.push(remJokers.slice(0, 3));
    const used = new Set(remJokers.slice(0, 3).map((c) => c.id));
    pool = pool.filter((c) => !used.has(c.id));
  }

  // 5. Leftovers sorted neatly as a trailing group
  if (pool.length > 0) {
    groups.push(sortRummyCards(pool));
  }

  return groups;
}

/**
 * Check if a 14-card hand has ANY valid 13-card declaration by discarding 1 card.
 * Returns { discardCard, groups } or null.
 */
export function findWinningDeclaration(hand14, wildRank) {
  if (!Array.isArray(hand14) || hand14.length !== HAND_SIZE + 1) return null;

  for (let i = 0; i < hand14.length; i += 1) {
    const discardCard = hand14[i];
    const remaining = hand14.filter((_, idx) => idx !== i);
    const groups = autoGroupHand(remaining, wildRank);
    if (validateDeclaration(groups, wildRank).valid) {
      return { discardCard, groups };
    }
  }
  return null;
}

/**
 * Compute match end condition (lowest total points wins!).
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
    const limit = Number(settings.targetScore) || 200;
    if (players.some((p) => p.totalScore >= limit)) {
      ended = true;
      reason = `Point limit of ${limit} reached. Lowest total points wins!`;
    }
  }

  if (!ended) return { ended: false, winners: [], reason: '' };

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
