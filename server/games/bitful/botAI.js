import { getLegalCards } from './engine.js';

/**
 * Choose a smart legal card for a Bitful (Sevens) bot:
 * - Prefers cards that keep high-value cards (K, Q, J, 10) moving toward play.
 * - Slightly favors playing cards where the bot holds the next adjacent card in that suit.
 * - Slightly delays opening a new 7 if it has other good non-blocking plays.
 */
export function chooseBotCard(hand, layout) {
  const legal = getLegalCards(hand, layout);
  if (legal.length === 0) return null;
  if (legal.length === 1) return legal[0];

  let bestCard = legal[0];
  let bestScore = -Infinity;

  for (const card of legal) {
    let score = 0;

    // Prioritize shedding high penalty cards and unlocking high cards in same suit
    if (card.value > 7) {
      score += card.value * 1.4;
      const higherCount = hand.filter((c) => c.suit === card.suit && c.value > card.value).length;
      const highestInHand = hand
        .filter((c) => c.suit === card.suit && c.value > card.value)
        .reduce((max, c) => Math.max(max, c.value), 0);
      score += higherCount * 4 + highestInHand * 0.6;
    } else if (card.value < 7) {
      score += (8 - card.value) * 0.8;
      const lowerCount = hand.filter((c) => c.suit === card.suit && c.value < card.value).length;
      score += lowerCount * 3;
    } else {
      // Opening a 7 unlocks a whole suit for opponents — do it happily if we hold many cards in it
      const sameSuit = hand.filter((c) => c.suit === card.suit);
      const suitPenalty = sameSuit.reduce((sum, c) => sum + c.value, 0);
      score += suitPenalty * 0.55 - 6;
    }

    // Bonus for having immediate adjacent card so we don't stall ourselves
    const hasNext =
      card.value >= 7
        ? hand.some((c) => c.suit === card.suit && c.value === card.value + 1)
        : hand.some((c) => c.suit === card.suit && c.value === card.value - 1);
    if (hasNext) score += 8;

    if (score > bestScore) {
      bestScore = score;
      bestCard = card;
    }
  }

  return bestCard;
}
