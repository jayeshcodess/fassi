import { evaluateHand, HAND_CATEGORIES, getBetAmounts } from './engine.js';

/**
 * Estimate normalized Teen Patti hand strength in [0, 1].
 */
export function estimateHandStrength(hand) {
  const ev = evaluateHand(hand);
  const high = ev.tiebreakers[0] ?? 2;
  switch (ev.category) {
    case HAND_CATEGORIES.TRAIL:
      return 0.94 + ((high - 2) / 12) * 0.06;
    case HAND_CATEGORIES.PURE_SEQUENCE:
      return 0.85 + ((high - 4) / 11) * 0.08;
    case HAND_CATEGORIES.SEQUENCE:
      return 0.72 + ((high - 4) / 11) * 0.11;
    case HAND_CATEGORIES.COLOR:
      return 0.56 + ((high - 5) / 9) * 0.14;
    case HAND_CATEGORIES.PAIR:
      return 0.34 + ((high - 2) / 12) * 0.2;
    default:
      return 0.05 + ((high - 5) / 9) * 0.24;
  }
}

/**
 * Decide whether a bot responds 'accept' or 'reject' to a Side Show request.
 */
export function chooseBotSideShowResponse(bot) {
  const strength = estimateHandStrength(bot.hand);
  if (strength >= 0.55) return 'accept';
  if (strength >= 0.36) return Math.random() < 0.65 ? 'accept' : 'reject';
  return Math.random() < 0.3 ? 'accept' : 'reject';
}

/**
 * Choose a bot's action on its Teen Patti turn.
 * Returns one of:
 *   { action: 'seeCards' }
 *   { action: 'call' }
 *   { action: 'pack' }
 *   { action: 'show' }
 *   { action: 'sideShow' }
 */
export function chooseBotAction({
  bot,
  activeCount,
  stake,
  pot,
  potLimit,
  canSideShow,
}) {
  const { callAmount } = getBetAmounts(stake, bot.seen);
  const potRatio = pot / potLimit;

  // Decide if a Blind bot peeks at its cards
  if (!bot.seen) {
    const seeChance = potRatio >= 0.12 ? 0.52 : 0.3;
    if (Math.random() < seeChance) {
      return { action: 'seeCards' };
    }
    // Blind play
    if (activeCount === 2 && (potRatio >= 0.08 || Math.random() < 0.28)) {
      return { action: 'show' };
    }
    if (bot.chips <= callAmount && activeCount === 2) {
      return { action: 'show' };
    }
    return { action: 'call' };
  }

  // Seen play
  const strength = estimateHandStrength(bot.hand);

  // Heads-up show decision
  if (activeCount === 2) {
    if (bot.chips <= callAmount) return { action: 'show' };
    if (potRatio >= 0.15) {
      return strength < 0.2 && Math.random() < 0.45 ? { action: 'pack' } : { action: 'show' };
    }
    if (strength < 0.2 && Math.random() < 0.52) return { action: 'pack' };
    if (strength >= 0.36 && Math.random() < 0.42) return { action: 'show' };
    return { action: 'call' };
  }

  // Multi-player seen play
  if (strength < 0.22) {
    if (canSideShow && Math.random() < 0.32) return { action: 'sideShow' };
    return Math.random() < 0.62 ? { action: 'pack' } : { action: 'call' };
  }

  if (strength < 0.38) {
    if (canSideShow && Math.random() < 0.36) return { action: 'sideShow' };
    return potRatio >= 0.1 && Math.random() < 0.42 ? { action: 'pack' } : { action: 'call' };
  }

  if (strength < 0.65 && canSideShow && Math.random() < 0.25) {
    return { action: 'sideShow' };
  }

  return { action: 'call' };
}
