import {
  isJoker,
  getCardPoints,
  autoGroupHand,
  classifyGroup,
  calculateGroupsPenalty,
  findWinningDeclaration,
} from './engine.js';

/**
 * Evaluate the best discard penalty achievable from a 14-card hand.
 */
function bestDiscardChoice(hand14, wildRank) {
  let bestIdx = 0;
  let bestPenalty = Infinity;
  let bestCardPts = -1;

  for (let i = 0; i < hand14.length; i += 1) {
    const candidate = hand14[i];
    // Strongly avoid discarding jokers
    const jokerPenalty = isJoker(candidate, wildRank) ? 500 : 0;
    const rem = hand14.filter((_, idx) => idx !== i);
    const groups = autoGroupHand(rem, wildRank);
    const deadwood = calculateGroupsPenalty(groups, wildRank) + jokerPenalty;
    const cPts = getCardPoints(candidate, wildRank);

    if (
      deadwood < bestPenalty ||
      (deadwood === bestPenalty && cPts > bestCardPts)
    ) {
      bestPenalty = deadwood;
      bestCardPts = cPts;
      bestIdx = i;
    }
  }

  return { card: hand14[bestIdx], penalty: bestPenalty };
}

/**
 * Decide whether a bot draws from 'open' or 'closed' (or drops).
 */
export function chooseBotDrawAction({ hand, openTop, wildRank, turnCount, canPickOpen }) {
  const currentGroups = autoGroupHand(hand, wildRank);
  const currentPenalty = calculateGroupsPenalty(currentGroups, wildRank);
  const hasPure = currentGroups.some((g) => classifyGroup(g, wildRank) === 'pure');

  // Occasionally drop early if hand is terrible (75+ deadwood, no pure seq)
  if (turnCount === 0 && !hasPure && currentPenalty >= 75 && Math.random() < 0.12) {
    return { action: 'drop' };
  }

  if (canPickOpen && openTop) {
    // Check if taking openTop yields an immediate win
    const withOpen = [...hand, openTop];
    if (findWinningDeclaration(withOpen, wildRank)) {
      return { action: 'drawOpen' };
    }
    const { penalty: newPenalty } = bestDiscardChoice(withOpen, wildRank);
    if (newPenalty + 4 < currentPenalty) {
      return { action: 'drawOpen' };
    }
  }

  return { action: 'drawClosed' };
}

/**
 * Decide whether a bot declares (wins) or discards a card from its 14-card hand.
 */
export function chooseBotDiscardAction(hand14, wildRank) {
  const winning = findWinningDeclaration(hand14, wildRank);
  if (winning) {
    return {
      action: 'declare',
      discardCardId: winning.discardCard.id,
      groups: winning.groups.map((g) => g.map((c) => c.id)),
    };
  }

  const { card } = bestDiscardChoice(hand14, wildRank);
  return {
    action: 'discard',
    cardId: card.id,
  };
}
