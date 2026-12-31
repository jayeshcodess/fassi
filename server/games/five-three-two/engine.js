import {
  SUITS,
  RANK_VALUES,
  SUIT_DISPLAY_ORDER,
  createCard,
  shuffleDeck,
  sortHand,
  getSuitName,
  nextSeatIndex,
} from '../common/cards.js';

export { SUITS, getSuitName, nextSeatIndex, createCard };

export const PLAYER_COUNT = 3;
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 3;
export const HAND_SIZE = 10;
export const INITIAL_DEAL_SIZE = 5;

const HIGH_RANKS = Object.freeze(['8', '9', '10', 'J', 'Q', 'K', 'A']);
const EXTRA_SEVEN_SUITS = Object.freeze(['S', 'H']); // Keep 7♠ and 7♥; remove 7♣ and 7♦

/**
 * Build the 30-card deck used in 5-3-2 (3-2-5 / Teen Do Paanch).
 * Keeps 8..A in all 4 suits (28 cards) plus 7♠ and 7♥ (2 cards).
 */
export function createThirtyCardDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of HIGH_RANKS) {
      deck.push(createCard(rank, suit, RANK_VALUES));
    }
    if (EXTRA_SEVEN_SUITS.includes(suit)) {
      deck.push(createCard('7', suit, RANK_VALUES));
    }
  }
  return deck;
}

/**
 * Build a suit display order placing the current trump suit first.
 */
export function getTrumpFirstSuitOrder(trumpSuit) {
  if (!trumpSuit || !SUITS.includes(trumpSuit)) return SUIT_DISPLAY_ORDER;
  const order = { [trumpSuit]: 0 };
  let idx = 1;
  for (const suit of ['S', 'H', 'C', 'D']) {
    if (suit !== trumpSuit) {
      order[suit] = idx;
      idx += 1;
    }
  }
  return order;
}

export function sortFiveThreeTwoHand(hand, trumpSuit = null) {
  return sortHand(hand, getTrumpFirstSuitOrder(trumpSuit), false);
}

/**
 * Assign asymmetric trick targets relative to the dealer seat:
 * - Seat after dealer -> 5 (chooses trump & leads first trick)
 * - Next seat clockwise -> 3
 * - Dealer -> 2
 */
export function getTargetsForDealer(dealerIndex) {
  const targets = [0, 0, 0];
  targets[(dealerIndex + 1) % PLAYER_COUNT] = 5;
  targets[(dealerIndex + 2) % PLAYER_COUNT] = 3;
  targets[dealerIndex % PLAYER_COUNT] = 2;
  return targets;
}

/**
 * Start a round by shuffling the 30-card deck and dealing 5 cards each.
 * Keeps the remaining 15 cards to be dealt after trump is selected.
 */
export function dealInitialFive(rng) {
  const deck = shuffleDeck(createThirtyCardDeck(), rng);
  const hands = [[], [], []];
  for (let i = 0; i < INITIAL_DEAL_SIZE * PLAYER_COUNT; i += 1) {
    hands[i % PLAYER_COUNT].push(deck[i]);
  }
  const remainder = deck.slice(INITIAL_DEAL_SIZE * PLAYER_COUNT);
  return {
    hands: hands.map((h) => sortFiveThreeTwoHand(h)),
    remainder,
  };
}

/**
 * Deal the remaining 5 cards to each player after trump is declared.
 */
export function dealRemainingFive(hands, remainder, trumpSuit) {
  const updated = hands.map((h) => [...h]);
  remainder.forEach((card, idx) => {
    updated[idx % PLAYER_COUNT].push(card);
  });
  return updated.map((h) => sortFiveThreeTwoHand(h, trumpSuit));
}

export function getLegalCards(hand, currentTrick = []) {
  if (!Array.isArray(hand) || hand.length === 0) return [];
  if (!currentTrick || currentTrick.length === 0) return [...hand];

  const ledSuit = currentTrick[0].card.suit;
  const matching = hand.filter((card) => card.suit === ledSuit);
  return matching.length > 0 ? matching : [...hand];
}

export function validateCardPlay(hand, cardId, currentTrick = []) {
  const card = hand.find((c) => c.id === cardId);
  if (!card) {
    return { valid: false, reason: 'Card is not in your hand.' };
  }
  if (currentTrick.length > 0) {
    const ledSuit = currentTrick[0].card.suit;
    const hasLed = hand.some((c) => c.suit === ledSuit);
    if (hasLed && card.suit !== ledSuit) {
      return {
        valid: false,
        reason: `You must follow the led suit (${getSuitName(ledSuit)}).`,
      };
    }
  }
  return { valid: true, card };
}

export function determineTrickWinner(trickPlays, trumpSuit) {
  if (!Array.isArray(trickPlays) || trickPlays.length === 0) return null;

  const ledSuit = trickPlays[0].card.suit;
  let winner = trickPlays[0];

  for (let i = 1; i < trickPlays.length; i += 1) {
    const candidate = trickPlays[i];
    const winnerIsTrump = winner.card.suit === trumpSuit;
    const candidateIsTrump = candidate.card.suit === trumpSuit;

    if (candidateIsTrump && !winnerIsTrump) {
      winner = candidate;
    } else if (candidateIsTrump && winnerIsTrump) {
      if (candidate.card.value > winner.card.value) winner = candidate;
    } else if (!winnerIsTrump && candidate.card.suit === ledSuit) {
      if (candidate.card.value > winner.card.value) winner = candidate;
    }
  }

  return winner;
}

/**
 * Build the between-round card-pull queue from round trick deltas.
 * Surplus players (tricksWon > target) pull 1 card per extra trick from
 * deficit players (tricksWon < target). Always balanced since sum(targets) === 10.
 */
export function buildPullQueue(players) {
  const surplus = [];
  const deficit = [];

  for (const p of players) {
    const diff = p.tricksWon - p.target;
    if (diff > 0) {
      surplus.push({ id: p.id, name: p.name, remaining: diff });
    } else if (diff < 0) {
      deficit.push({ id: p.id, name: p.name, remaining: -diff });
    }
  }

  const queue = [];
  let sIdx = 0;
  let dIdx = 0;

  while (sIdx < surplus.length && dIdx < deficit.length) {
    const puller = surplus[sIdx];
    const victim = deficit[dIdx];
    queue.push({
      pullerId: puller.id,
      pullerName: puller.name,
      victimId: victim.id,
      victimName: victim.name,
    });
    puller.remaining -= 1;
    victim.remaining -= 1;
    if (puller.remaining === 0) sIdx += 1;
    if (victim.remaining === 0) dIdx += 1;
  }

  return queue;
}

export function checkGameEnd(players, roundNumber, settings) {
  const maxRounds = Number(settings?.maxRounds) || 3;
  if (roundNumber < maxRounds) {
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

  return {
    ended: true,
    winners,
    highestScore,
    reason: `Completed ${maxRounds} round${maxRounds === 1 ? '' : 's'}.`,
  };
}
