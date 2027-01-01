import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createRummyDeck,
  dealRummyRound,
  isPureSequence,
  isImpureSequence,
  isSet,
  classifyGroup,
  validateDeclaration,
  calculateGroupsPenalty,
  autoGroupHand,
  findWinningDeclaration,
  RUMMY_LOW_VALUES,
  RUMMY_POINTS,
} from './engine.js';

let seqId = 1;
const card = (rank, suit = 'S') => {
  seqId += 1;
  if (rank === 'JK') {
    return { id: `t-JK-${seqId}`, rank: 'JK', suit: 'J', value: 0, points: 0, isPrintedJoker: true };
  }
  return {
    id: `t-${rank}${suit}-${seqId}`,
    rank,
    suit,
    value: RUMMY_LOW_VALUES[rank],
    points: RUMMY_POINTS[rank],
    isPrintedJoker: false,
  };
};

test('3-deck Rummy deck has 162 unique cards (156 standard + 6 printed jokers)', () => {
  const deck = createRummyDeck();
  assert.equal(deck.length, 162);
  assert.equal(new Set(deck.map((c) => c.id)).size, 162);
  assert.equal(deck.filter((c) => c.isPrintedJoker).length, 6);
});

test('dealRummyRound deals 13 cards each, wild card, open pile, and closed pile', () => {
  for (const count of [2, 4, 6]) {
    const deal = dealRummyRound(count);
    assert.equal(deal.hands.length, count);
    assert.equal(deal.hands.every((h) => h.length === 13), true);
    assert.equal(deal.openPile.length, 1);
    assert.ok(deal.wildCard);
    assert.ok(deal.wildRank);
    assert.equal(count * 13 + 2 + deal.closedPile.length, 162);
  }
});

test('isPureSequence handles A-2-3, Q-K-A, natural wild cards, and rejects K-A-2 and printed jokers', () => {
  assert.equal(isPureSequence([card('A', 'H'), card('2', 'H'), card('3', 'H')]), true);
  assert.equal(isPureSequence([card('Q', 'S'), card('K', 'S'), card('A', 'S')]), true);
  assert.equal(isPureSequence([card('4', 'D'), card('5', 'D'), card('6', 'D')]), true);
  assert.equal(isPureSequence([card('K', 'C'), card('A', 'C'), card('2', 'C')]), false);
  assert.equal(isPureSequence([card('4', 'D'), card('JK'), card('6', 'D')]), false);
  assert.equal(isPureSequence([card('4', 'D'), card('5', 'H'), card('6', 'D')]), false);
});

test('isImpureSequence and isSet validate joker substitution and distinct suits', () => {
  // wildRank = '7'
  assert.equal(isImpureSequence([card('4', 'H'), card('7', 'C'), card('6', 'H')], '7'), true);
  assert.equal(isImpureSequence([card('Q', 'S'), card('JK'), card('A', 'S')], '7'), true);
  assert.equal(isImpureSequence([card('4', 'H'), card('5', 'H'), card('6', 'H')], '5'), false); // natural pure sequence
  assert.equal(classifyGroup([card('4', 'H'), card('5', 'H'), card('6', 'H')], '5'), 'pure');

  assert.equal(isSet([card('K', 'S'), card('K', 'H'), card('K', 'D')], '2'), true);
  assert.equal(isSet([card('K', 'S'), card('K', 'H'), card('JK'), card('K', 'C')], '2'), true);
  assert.equal(isSet([card('K', 'S'), card('K', 'S'), card('K', 'D')], '2'), false); // duplicate suit invalid
  assert.equal(isSet([card('K', 'S'), card('K', 'H'), card('K', 'D'), card('K', 'C'), card('JK')], '2'), false); // max 4
});

test('validateDeclaration enforces 13 cards, 1 pure sequence, and 2nd sequence', () => {
  const wildRank = '9';
  const pure = [card('4', 'H'), card('5', 'H'), card('6', 'H')];
  const impure = [card('7', 'S'), card('9', 'C'), card('9', 'D')]; // 7S + 2 wild 9s
  const set1 = [card('K', 'S'), card('K', 'H'), card('K', 'D')];
  const set2 = [card('A', 'S'), card('A', 'H'), card('A', 'D'), card('A', 'C')];

  assert.equal(validateDeclaration([pure, impure, set1, set2], wildRank).valid, true);
  assert.equal(calculateGroupsPenalty([pure, impure, set1, set2], wildRank), 0);

  // Missing pure sequence
  assert.equal(validateDeclaration([impure, [card('2', 'C'), card('JK'), card('4', 'C')], set1, set2], wildRank).valid, false);
  // Only 1 sequence (even though sets are valid)
  assert.equal(validateDeclaration([pure, [card('Q', 'S'), card('Q', 'H'), card('Q', 'D')], set1, set2], wildRank).valid, false);
});

test('calculateGroupsPenalty caps at 80 and credits pure sequences properly', () => {
  const wildRank = '2';
  const pure = [card('4', 'H'), card('5', 'H'), card('6', 'H')];
  const junk = [card('K', 'S'), card('Q', 'S'), card('J', 'D'), card('A', 'C')]; // 40 pts

  // With 1 pure seq and no 2nd seq, pure seq is excluded from deadwood
  assert.equal(calculateGroupsPenalty([pure, junk], wildRank), 40);

  // With 0 pure seq, everything non-joker counts (capped at 80)
  const bigJunk = [
    card('K', 'S'), card('Q', 'S'), card('J', 'S'), card('A', 'S'),
    card('K', 'H'), card('Q', 'H'), card('J', 'H'), card('A', 'H'),
    card('10', 'D'),
  ];
  assert.equal(calculateGroupsPenalty([bigJunk], wildRank), 80);
});

test('autoGroupHand and findWinningDeclaration detect a valid 13-card Rummy finish', () => {
  const wildRank = '8';
  const hand14 = [
    card('4', 'H'), card('5', 'H'), card('6', 'H'), // pure
    card('Q', 'S'), card('8', 'C'), card('A', 'S'), // impure (Q-K-A)
    card('K', 'S'), card('K', 'H'), card('K', 'D'), // set
    card('2', 'C'), card('2', 'H'), card('2', 'D'), card('2', 'S'), // set
    card('J', 'C'), // discard
  ];
  const win = findWinningDeclaration(hand14, wildRank);
  assert.ok(win);
  assert.equal(win.discardCard.rank, 'J');
  assert.equal(validateDeclaration(win.groups, wildRank).valid, true);

  const grouped = autoGroupHand(hand14.slice(0, 13), wildRank);
  assert.equal(validateDeclaration(grouped, wildRank).valid, true);
});
