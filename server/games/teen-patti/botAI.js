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
 *   { action: 'raise' }
 *   { action: 'pack' }
 *   { action: 'show' }
 *   { action: 'sideShow' }
 */
export function chooseBotAction({
  bot,
  activeCount,
  stake,
  bootAmount,
  maxStake,
  pot,
  potLimit,
  canSideShow,
}) {
  const { callAmount, canRaise } = getBetAmounts(stake, bot.seen, maxStake);
  const stakeRatio = stake / bootAmount;
  const potRatio = pot / potLimit;

  // Decide if a Blind bot peeks at its cards
  if (!bot.seen) {
    const seeChance = stakeRatio >= 4 ? 0.75 : stakeRatio >= 2 ? 0.48 : 0.28;
    if (Math.random() < seeChance) {
      return { action: 'seeCards' };
    }
    // Blind play
    if (activeCount === 2 && (potRatio >= 0.25 || stakeRatio >= 4 || Math.random() < 0.22)) {
      return { action: 'show' };
    }
    if (bot.chips <= callAmount) {
      return activeCount === 2 ? { action: 'show' } : { action: 'call' };
    }
    if (canRaise && stakeRatio < 4 && Math.random() < 0.2) {
      return { action: 'raise' };
    }
    return { action: 'call' };
  }

  // Seen play
  const strength = estimateHandStrength(bot.hand);

  // Heads-up show decision
  if (activeCount === 2) {
    if (bot.chips <= callAmount) return { action: 'show' };
    if (strength >= 0.72 && stakeRatio < 4 && canRaise && Math.random() < 0.35) {
      return { action: 'raise' };
    }
    if (potRatio >= 0.3 || stakeRatio >= 8) {
      return strength < 0.22 && Math.random() < 0.45 ? { action: 'pack' } : { action: 'show' };
    }
    if (strength < 0.2 && Math.random() < 0.55) return { action: 'pack' };
    if (strength >= 0.36 && Math.random() < 0.38) return { action: 'show' };
    return { action: 'call' };
  }

  // Multi-player seen play
  if (strength < 0.22) {
    if (stakeRatio >= 2) return { action: 'pack' };
    if (canSideShow && Math.random() < 0.3) return { action: 'sideShow' };
    return Math.random() < 0.58 ? { action: 'pack' } : { action: 'call' };
  }

  if (strength < 0.38) {
    if (stakeRatio >= 8 && Math.random() < 0.7) return { action: 'pack' };
    if (canSideShow && Math.random() < 0.32) return { action: 'sideShow' };
    return stakeRatio >= 4 && Math.random() < 0.45 ? { action: 'pack' } : { action: 'call' };
  }

  if (strength < 0.65) {
    if (canSideShow && Math.random() < 0.22) return { action: 'sideShow' };
    if (canRaise && stakeRatio < 4 && Math.random() < 0.22) return { action: 'raise' };
    return { action: 'call' };
  }

  // Strong hand (Color / Sequence / Pure Sequence / Trail)
  if (canRaise && stakeRatio < 8 && bot.chips > callAmount * 2 && Math.random() < 0.42) {
    return { action: 'raise' };
  }
  return { action: 'call' };
}
