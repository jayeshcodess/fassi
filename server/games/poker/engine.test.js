import test from 'node:test';
import assert from 'node:assert/strict';
import { createCard, RANK_VALUES } from '../common/cards.js';
import {
  POKER_CATEGORIES,
  evaluateBestHand,
  compareHandEvals,
  calculateSidePots,
  resolveShowdownPots,
} from './engine.js';

const c = (rank, suit) => createCard(rank, suit, RANK_VALUES);

test('evaluateBestHand detects all 10 Texas Holdem hand categories', () => {
  const royal = [c('A', 'S'), c('K', 'S'), c('Q', 'S'), c('J', 'S'), c('10', 'S'), c('2', 'H'), c('3', 'D')];
  assert.equal(evaluateBestHand(royal).category, POKER_CATEGORIES.ROYAL_FLUSH);

  const wheelSF = [c('A', 'H'), c('2', 'H'), c('3', 'H'), c('4', 'H'), c('5', 'H'), c('K', 'S'), c('Q', 'D')];
  const sf = evaluateBestHand(wheelSF);
  assert.equal(sf.category, POKER_CATEGORIES.STRAIGHT_FLUSH);
  assert.equal(sf.tiebreakers[0], 5);

  const quads = [c('9', 'S'), c('9', 'H'), c('9', 'D'), c('9', 'C'), c('A', 'S'), c('2', 'H'), c('3', 'D')];
  assert.equal(evaluateBestHand(quads).category, POKER_CATEGORIES.FOUR_OF_A_KIND);

  const fullHouse = [c('K', 'S'), c('K', 'H'), c('K', 'D'), c('7', 'S'), c('7', 'C'), c('2', 'H'), c('3', 'D')];
  assert.equal(evaluateBestHand(fullHouse).category, POKER_CATEGORIES.FULL_HOUSE);

  const flush = [c('A', 'D'), c('J', 'D'), c('8', 'D'), c('5', 'D'), c('2', 'D'), c('K', 'S'), c('Q', 'C')];
  assert.equal(evaluateBestHand(flush).category, POKER_CATEGORIES.FLUSH);

  const straight = [c('9', 'S'), c('8', 'H'), c('7', 'D'), c('6', 'C'), c('5', 'S'), c('K', 'H'), c('A', 'D')];
  assert.equal(evaluateBestHand(straight).category, POKER_CATEGORIES.STRAIGHT);

  const trips = [c('Q', 'S'), c('Q', 'H'), c('Q', 'D'), c('A', 'C'), c('4', 'S'), c('7', 'H'), c('2', 'D')];
  assert.equal(evaluateBestHand(trips).category, POKER_CATEGORIES.THREE_OF_A_KIND);

  const twoPair = [c('A', 'S'), c('A', 'H'), c('5', 'D'), c('5', 'C'), c('K', 'S'), c('2', 'H'), c('3', 'D')];
  assert.equal(evaluateBestHand(twoPair).category, POKER_CATEGORIES.TWO_PAIR);

  const pair = [c('J', 'S'), c('J', 'H'), c('A', 'D'), c('8', 'C'), c('4', 'S'), c('2', 'H'), c('3', 'D')];
  assert.equal(evaluateBestHand(pair).category, POKER_CATEGORIES.ONE_PAIR);

  const high = [c('A', 'S'), c('K', 'H'), c('9', 'D'), c('7', 'C'), c('4', 'S'), c('2', 'H'), c('3', 'D')];
  assert.equal(evaluateBestHand(high).category, POKER_CATEGORIES.HIGH_CARD);
});

test('compareHandEvals ranks hands and kickers accurately', () => {
  const highSF = evaluateBestHand([c('6', 'H'), c('5', 'H'), c('4', 'H'), c('3', 'H'), c('2', 'H')]);
  const wheelSF = evaluateBestHand([c('A', 'H'), c('2', 'H'), c('3', 'H'), c('4', 'H'), c('5', 'H')]);
  assert.ok(compareHandEvals(highSF, wheelSF) > 0);

  const pairAK = evaluateBestHand([c('A', 'S'), c('A', 'H'), c('K', 'D'), c('5', 'C'), c('2', 'S')]);
  const pairAQ = evaluateBestHand([c('A', 'D'), c('A', 'C'), c('Q', 'S'), c('J', 'H'), c('9', 'D')]);
  assert.ok(compareHandEvals(pairAK, pairAQ) > 0);
});

test('calculateSidePots and resolveShowdownPots handle short all-ins properly', () => {
  const players = [
    { id: 'short', totalHandBet: 100, folded: false, sittingOut: false },
    { id: 'mid', totalHandBet: 300, folded: false, sittingOut: false },
    { id: 'deep', totalHandBet: 300, folded: false, sittingOut: false },
  ];

  const pots = calculateSidePots(players);
  assert.equal(pots.length, 2);
  assert.deepEqual(pots[0], { amount: 300, eligibleIds: ['short', 'mid', 'deep'] });
  assert.deepEqual(pots[1], { amount: 400, eligibleIds: ['mid', 'deep'] });

  const evals = new Map([
    ['short', { category: POKER_CATEGORIES.ROYAL_FLUSH, tiebreakers: [14] }],
    ['mid', { category: POKER_CATEGORIES.ONE_PAIR, tiebreakers: [10, 14, 9, 2] }],
    ['deep', { category: POKER_CATEGORIES.HIGH_CARD, tiebreakers: [14, 13, 9, 5, 2] }],
  ]);
  const { payouts } = resolveShowdownPots(players, evals);
  assert.equal(payouts.get('short'), 300);
  assert.equal(payouts.get('mid'), 400);
  assert.equal(payouts.get('deep') || 0, 0);
});
