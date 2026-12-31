import {
  SUITS,
  determineTrickWinner,
  getLegalCards,
} from './engine.js';

/**
 * Pick the strongest trump suit from the initial 5-card hand.
 */
export function chooseBotTrump(hand) {
  let bestSuit = 'S';
  let bestScore = -1;

  for (const suit of SUITS) {
    const cards = hand.filter((c) => c.suit === suit);
    let score = cards.length * 10;
    for (const c of cards) {
      if (c.value === 14) score += 12;
      else if (c.value === 13) score += 8;
      else if (c.value === 12) score += 5;
      else if (c.value === 11) score += 3;
      else score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestSuit = suit;
    }
  }

  return bestSuit;
}

/**
 * Choose which card to return to a victim after pulling a card from them.
 * Gives back the lowest non-trump card (prefers non-Ace/King).
 */
export function chooseBotReturnCard(hand, trumpSuit) {
  const nonTrump = hand
    .filter((c) => c.suit !== trumpSuit)
    .sort((a, b) => a.value - b.value);
  if (nonTrump.length > 0) return nonTrump[0];
  return [...hand].sort((a, b) => a.value - b.value)[0];
}

/**
 * Pick a legal card to play in the current trick.
 */
export function chooseBotCard(hand, currentTrick, trumpSuit) {
  const legal = getLegalCards(hand, currentTrick);
  if (legal.length === 1) return legal[0];

  const ascending = [...legal].sort((a, b) => a.value - b.value);

  // Leading
  if (currentTrick.length === 0) {
    const nonTrumpHigh = legal
      .filter((c) => c.suit !== trumpSuit && c.value >= 13)
      .sort((a, b) => b.value - a.value);
    if (nonTrumpHigh.length > 0) return nonTrumpHigh[0];

    const trumpHigh = legal
      .filter((c) => c.suit === trumpSuit && c.value >= 13)
      .sort((a, b) => b.value - a.value);
    if (trumpHigh.length > 0) return trumpHigh[0];

    const nonTrump = ascending.filter((c) => c.suit !== trumpSuit);
    return nonTrump[0] || ascending[0];
  }

  // Following
  const winningCandidates = legal.filter((card) => {
    const sim = [...currentTrick, { playerId: '__bot__', seatIndex: -1, card }];
    return determineTrickWinner(sim, trumpSuit).playerId === '__bot__';
  });

  if (winningCandidates.length > 0) {
    const nonTrumpWins = winningCandidates
      .filter((c) => c.suit !== trumpSuit)
      .sort((a, b) => a.value - b.value);
    if (nonTrumpWins.length > 0) return nonTrumpWins[0];

    const trumpWins = winningCandidates
      .filter((c) => c.suit === trumpSuit)
      .sort((a, b) => a.value - b.value);
    if (trumpWins.length > 0) return trumpWins[0];
  }

  const nonTrump = ascending.filter((c) => c.suit !== trumpSuit);
  return nonTrump[0] || ascending[0];
}
