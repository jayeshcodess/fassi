import { randomInt } from 'node:crypto';

export const SUITS = Object.freeze(['S', 'H', 'D', 'C']);
export const TRUMP_SUIT = 'S';
export const REMOVAL_SUIT_ORDER = Object.freeze(['C', 'D', 'H']);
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

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 6;

/**
 * Create a card object with a canonical ID like "AS", "10H", "2C".
 */
export function createCard(rank, suit) {
  if (!RANK_VALUES[rank]) {
    throw new Error(`Invalid rank: ${rank}`);
  }
  if (!SUITS.includes(suit)) {
    throw new Error(`Invalid suit: ${suit}`);
  }
  return {
    id: `${rank}${suit}`,
    rank,
    suit,
    value: RANK_VALUES[rank],
  };
}

/**
 * Build a standard 52-card deck.
 */
export function createStandardDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push(createCard(rank, suit));
    }
  }
  return deck;
}

/**
 * Return the list of card IDs that must be removed so `52 - removed.length`
 * is evenly divisible by `playerCount`.
 * Lowest cards are removed from non-Spade suits in order: C, D, H.
 * Example (5 players): removes 2C, 2D (50 cards -> 10 each).
 * Example (6 players): removes 2C, 2D, 2H, 3C (48 cards -> 8 each).
 */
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

/**
 * Build the adjusted deck for `playerCount` players before shuffling.
 */
export function createAdjustedDeck(playerCount) {
  const removedCardIds = getRemovedCardIds(playerCount);
  const removedSet = new Set(removedCardIds);
  const deck = createStandardDeck().filter((card) => !removedSet.has(card.id));
  return { deck, removedCardIds };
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
 * Sort a hand by suit (Spades first, then Hearts, Clubs, Diamonds)
 * and descending rank (A down to 2).
 */
export function sortHand(hand) {
  return [...hand].sort((a, b) => {
    const suitDiff = SUIT_DISPLAY_ORDER[a.suit] - SUIT_DISPLAY_ORDER[b.suit];
    if (suitDiff !== 0) return suitDiff;
    return b.value - a.value;
  });
}

/**
 * Deal all adjusted deck cards equally among `playerCount` players.
 */
export function dealCards(playerCount, rng) {
  const { deck, removedCardIds } = createAdjustedDeck(playerCount);
  const shuffled = shuffleDeck(deck, rng);
  const handSize = shuffled.length / playerCount;
  const hands = Array.from({ length: playerCount }, () => []);

  shuffled.forEach((card, idx) => {
    hands[idx % playerCount].push(card);
  });

  return {
    hands: hands.map(sortHand),
    removedCardIds,
    handSize,
    deckSize: shuffled.length,
  };
}

/**
 * Compute legal card IDs a player can play given their hand and the current trick.
 * Rules:
 * - Leader may play any card (including Spades on the very first trick).
 * - Followers MUST follow the led suit if they hold at least one card of that suit.
 * - NOT forced to beat the current winning card.
 * - If void in the led suit, player may play ANY card (optional Spade cut or discard).
 */
export function getLegalCards(hand, currentTrick = []) {
  if (!Array.isArray(hand) || hand.length === 0) return [];
  if (!currentTrick || currentTrick.length === 0) {
    return [...hand];
  }

  const ledSuit = currentTrick[0].card.suit;
  const matchingSuit = hand.filter((card) => card.suit === ledSuit);
  return matchingSuit.length > 0 ? matchingSuit : [...hand];
}

/**
 * Validate whether playing `cardId` from `hand` is legal in `currentTrick`.
 */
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

/**
 * Validate a player's bid for the current round.
 * Minimum bid is 1; maximum bid is `handSize`.
 */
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

/**
 * Determine the current or final winning entry of a trick.
 * Each entry in `trickPlays` has shape `{ playerId, seatIndex, card }`.
 * Rules:
 * - If one or more Spades (trump) are played, the highest Spade wins.
 * - Otherwise, the highest card of the led suit wins.
 */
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

/**
 * Calculate the round score for a single player.
 * - Exact bid (tricksWon === bid): +(bid * 10)
 * - Over-trick (tricksWon > bid): +(bid * 10 + (tricksWon - bid))
 * - Under-bid (tricksWon < bid): -(bid * 10)
 */
export function calculateRoundScore(bid, tricksWon) {
  if (tricksWon < bid) {
    return -(bid * 10);
  }
  return bid * 10 + (tricksWon - bid);
}

/**
 * Check whether the game end condition is satisfied after a round finishes.
 * settings: { mode: 'targetScore' | 'maxRounds', targetScore: number, maxRounds: number }
 */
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
