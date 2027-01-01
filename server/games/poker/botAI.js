import { evaluateBestHand, POKER_CATEGORIES } from './engine.js';

function preflopStrength(hole) {
  if (!hole || hole.length !== 2) return 0.2;
  const [a, b] = [...hole].sort((x, y) => y.value - x.value);
  const paired = a.value === b.value;
  const suited = a.suit === b.suit;
  const gap = a.value - b.value;

  if (paired) {
    return 0.55 + ((a.value - 2) / 12) * 0.43; // 22 ~ 0.55 .. AA ~ 0.98
  }
  let score = ((a.value + b.value) / 27) * 0.52;
  if (suited) score += 0.08;
  if (gap === 1) score += 0.07;
  else if (gap === 2) score += 0.04;
  if (a.value === 14 && b.value >= 10) score += 0.16;
  return Math.min(0.95, score);
}

function postflopStrength(hole, community) {
  const ev = evaluateBestHand([...hole, ...community]);
  if (!ev) return 0.2;
  const primary = ev.tiebreakers[0] ?? 2;
  switch (ev.category) {
    case POKER_CATEGORIES.ROYAL_FLUSH:
    case POKER_CATEGORIES.STRAIGHT_FLUSH:
      return 0.99;
    case POKER_CATEGORIES.FOUR_OF_A_KIND:
      return 0.96;
    case POKER_CATEGORIES.FULL_HOUSE:
      return 0.92;
    case POKER_CATEGORIES.FLUSH:
      return 0.84;
    case POKER_CATEGORIES.STRAIGHT:
      return 0.78;
    case POKER_CATEGORIES.THREE_OF_A_KIND:
      return 0.7 + ((primary - 2) / 12) * 0.06;
    case POKER_CATEGORIES.TWO_PAIR:
      return 0.58 + ((primary - 2) / 12) * 0.1;
    case POKER_CATEGORIES.ONE_PAIR:
      return 0.36 + ((primary - 2) / 12) * 0.2;
    default:
      return 0.08 + ((primary - 2) / 12) * 0.2;
  }
}

/**
 * Choose a Texas Hold'em bot action.
 * Returns { action: 'fold' | 'check' | 'call' | 'raise' | 'allIn', amount?: number }.
 */
export function chooseBotPokerAction({
  bot,
  community,
  pot,
  currentBet,
  minRaiseTo,
  bigBlind,
}) {
  const toCall = Math.max(0, currentBet - bot.streetBet);
  const maxBetTo = bot.streetBet + bot.chips;
  const strength =
    community.length < 3
      ? preflopStrength(bot.hand)
      : postflopStrength(bot.hand, community);

  const canCheck = toCall === 0;
  const canRaise = maxBetTo >= minRaiseTo;
  const potOdds = toCall > 0 ? toCall / (pot + toCall) : 0;

  // Free check / occasional bet or bluff
  if (canCheck) {
    if (canRaise && strength >= 0.62 && Math.random() < 0.65) {
      const target = Math.min(maxBetTo, Math.max(minRaiseTo, Math.round((pot * 0.6) / bigBlind) * bigBlind));
      return { action: 'raise', amount: target };
    }
    if (canRaise && strength >= 0.38 && Math.random() < 0.25) {
      return { action: 'raise', amount: minRaiseTo };
    }
    if (canRaise && Math.random() < 0.08) {
      return { action: 'raise', amount: minRaiseTo };
    }
    return { action: 'check' };
  }

  // Facing a bet
  if (strength >= 0.8) {
    if (canRaise && Math.random() < 0.62) {
      const target = Math.min(
        maxBetTo,
        Math.max(minRaiseTo, Math.round((currentBet + pot * 0.75) / bigBlind) * bigBlind),
      );
      return { action: 'raise', amount: target };
    }
    return bot.chips <= toCall ? { action: 'allIn' } : { action: 'call' };
  }

  if (strength >= 0.56) {
    if (canRaise && toCall <= bigBlind * 4 && Math.random() < 0.28) {
      return { action: 'raise', amount: minRaiseTo };
    }
    return bot.chips <= toCall ? { action: 'allIn' } : { action: 'call' };
  }

  // Marginal hand: compare against pot odds
  if (strength >= potOdds + 0.14) {
    return bot.chips <= toCall ? { action: 'allIn' } : { action: 'call' };
  }

  // Occasional bluff-call when very cheap
  if (toCall <= bigBlind && Math.random() < 0.28) {
    return { action: 'call' };
  }

  return { action: 'fold' };
}
