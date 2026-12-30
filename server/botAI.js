import {
  TRUMP_SUIT,
  determineTrickWinner,
  getLegalCards,
} from './gameEngine.js';

/**
 * Estimate a sensible bid (1..handSize) based on high cards and trump strength.
 */
export function chooseBotBid(hand, handSize) {
  let expectedTricks = 0;
  const suitCounts = { S: 0, H: 0, D: 0, C: 0 };

  for (const card of hand) {
    suitCounts[card.suit] += 1;
    if (card.suit === TRUMP_SUIT) {
      if (card.value >= 13) expectedTricks += 0.95;
      else if (card.value >= 11) expectedTricks += 0.65;
      else if (card.value >= 9) expectedTricks += 0.45;
      else expectedTricks += 0.25;
    } else {
      if (card.value === 14) expectedTricks += 0.85;
      else if (card.value === 13) expectedTricks += 0.55;
      else if (card.value === 12) expectedTricks += 0.25;
    }
  }

  // Slight bonus for void/singleton non-trump suits when holding spades.
  if (suitCounts.S > 0) {
    for (const suit of ['H', 'D', 'C']) {
      if (suitCounts[suit] === 0) expectedTricks += 0.55;
      else if (suitCounts[suit] === 1) expectedTricks += 0.25;
    }
  }

  const bid = Math.round(expectedTricks);
  return Math.max(1, Math.min(handSize, bid));
}

/**
 * Pick a legal card for a bot.
 * Respects all server-side rules via `getLegalCards`.
 */
export function chooseBotCard(hand, currentTrick = [], needMoreTricks = true) {
  const legal = getLegalCards(hand, currentTrick);
  if (legal.length === 1) return legal[0];

  const ascending = [...legal].sort((a, b) => a.value - b.value);

  // Leading a trick
  if (currentTrick.length === 0) {
    if (!needMoreTricks) {
      const nonTrump = ascending.filter((c) => c.suit !== TRUMP_SUIT);
      return nonTrump[0] || ascending[0];
    }
    const nonTrump = ascending.filter((c) => c.suit !== TRUMP_SUIT);
    const highNonTrump = nonTrump.findLast((c) => c.value >= 13);
    if (highNonTrump) return highNonTrump;
    // Lead lowest non-trump if available, else lowest trump
    return nonTrump[0] || ascending[0];
  }

  const currentWinner = determineTrickWinner(currentTrick);
  const winningCandidates = legal.filter((card) => {
    const simulated = [...currentTrick, { playerId: '__bot__', seatIndex: -1, card }];
    return determineTrickWinner(simulated).playerId === '__bot__';
  });

  if (winningCandidates.length > 0 && needMoreTricks) {
    // Prefer winning with non-trump first, using the cheapest winning card.
    const nonTrumpWins = winningCandidates
      .filter((c) => c.suit !== TRUMP_SUIT)
      .sort((a, b) => a.value - b.value);
    if (nonTrumpWins.length > 0) return nonTrumpWins[0];

    const trumpWins = winningCandidates
      .filter((c) => c.suit === TRUMP_SUIT)
      .sort((a, b) => a.value - b.value);
    // Avoid over-killing with a very high spade early unless current winner is already high
    if (trumpWins.length > 0 && currentWinner.card.value >= 9) {
      return trumpWins[0];
    }
    if (trumpWins.length > 0 && legal.every((c) => c.suit === TRUMP_SUIT)) {
      return trumpWins[0];
    }
    return trumpWins[0] || ascending[0];
  }

  // Try to dump the lowest non-trump card if we can't or don't want to win.
  const nonTrump = ascending.filter((c) => c.suit !== TRUMP_SUIT);
  if (nonTrump.length > 0) {
    // If we don't need tricks, shed highest non-winning card to avoid accidental future wins
    if (!needMoreTricks) {
      const safeNonTrump = nonTrump.filter(
        (c) => !winningCandidates.some((w) => w.id === c.id),
      );
      if (safeNonTrump.length > 0) return safeNonTrump[safeNonTrump.length - 1];
    }
    return nonTrump[0];
  }

  return ascending[0];
}
