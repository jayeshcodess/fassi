import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createCard,
  createStandardDeck,
  getRemovedCardIds,
  createAdjustedDeck,
  dealCards,
  getLegalCards,
  validateCardPlay,
  validateBid,
  determineTrickWinner,
  calculateRoundScore,
  checkGameEnd,
} from './gameEngine.js';

test('standard deck has 52 unique cards', () => {
  const deck = createStandardDeck();
  assert.equal(deck.length, 52);
  assert.equal(new Set(deck.map((c) => c.id)).size, 52);
  assert.equal(deck.find((c) => c.id === 'AS').value, 14);
  assert.equal(deck.find((c) => c.id === '2C').value, 2);
});

test('uneven player card removal follows C, D, H order excluding Spades', () => {
  assert.deepEqual(getRemovedCardIds(3), ['2C']);
  assert.deepEqual(getRemovedCardIds(4), []);
  assert.deepEqual(getRemovedCardIds(5), ['2C', '2D']);
  assert.deepEqual(getRemovedCardIds(6), ['2C', '2D', '2H', '3C']);

  assert.equal(createAdjustedDeck(3).deck.length, 51);
  assert.equal(createAdjustedDeck(4).deck.length, 52);
  assert.equal(createAdjustedDeck(5).deck.length, 50);
  assert.equal(createAdjustedDeck(6).deck.length, 48);
});

test('dealCards distributes all adjusted cards equally with no duplicates', () => {
  for (const playerCount of [3, 4, 5, 6]) {
    const result = dealCards(playerCount);
    assert.equal(result.hands.length, playerCount);
    const allIds = result.hands.flatMap((h) => h.map((c) => c.id));
    assert.equal(allIds.length, 52 - (52 % playerCount));
    assert.equal(new Set(allIds).size, allIds.length);
    for (const hand of result.hands) {
      assert.equal(hand.length, result.handSize);
    }
    for (const removedId of result.removedCardIds) {
      assert.equal(allIds.includes(removedId), false);
    }
  }
});

test('leader can play any card including Spades on the very first trick', () => {
  const hand = [createCard('A', 'S'), createCard('5', 'H'), createCard('2', 'C')];
  assert.equal(validateCardPlay(hand, 'AS', []).valid, true);
  assert.equal(getLegalCards(hand, []).length, 3);
});

test('must follow led suit if holding it, and NOT forced to beat', () => {
  const hand = [createCard('3', 'H'), createCard('A', 'S'), createCard('9', 'C')];
  const trick = [
    { playerId: 'p1', seatIndex: 0, card: createCard('K', 'H') },
  ];

  // Lower heart is allowed (NOT forced to beat)
  assert.equal(validateCardPlay(hand, '3H', trick).valid, true);
  // Playing spade or club when holding a heart is illegal
  assert.equal(validateCardPlay(hand, 'AS', trick).valid, false);
  assert.equal(validateCardPlay(hand, '9C', trick).valid, false);

  const legal = getLegalCards(hand, trick).map((c) => c.id);
  assert.deepEqual(legal, ['3H']);
});

test('when void in led suit, player is NOT forced to cut and may discard any card', () => {
  const hand = [createCard('A', 'S'), createCard('4', 'D'), createCard('9', 'C')];
  const trick = [
    { playerId: 'p1', seatIndex: 0, card: createCard('K', 'H') },
  ];

  assert.equal(validateCardPlay(hand, 'AS', trick).valid, true);
  assert.equal(validateCardPlay(hand, '4D', trick).valid, true);
  assert.equal(validateCardPlay(hand, '9C', trick).valid, true);
  assert.equal(getLegalCards(hand, trick).length, 3);
});

test('validateBid enforces integer between 1 and handSize', () => {
  assert.equal(validateBid(0, 13).valid, false);
  assert.equal(validateBid(-1, 13).valid, false);
  assert.equal(validateBid(1.5, 13).valid, false);
  assert.equal(validateBid(14, 13).valid, false);
  assert.equal(validateBid(1, 13).valid, true);
  assert.equal(validateBid(13, 13).valid, true);
});

test('determineTrickWinner prioritizes highest Spade over led suit', () => {
  const trickNoTrump = [
    { playerId: 'p1', seatIndex: 0, card: createCard('10', 'H') },
    { playerId: 'p2', seatIndex: 1, card: createCard('A', 'D') },
    { playerId: 'p3', seatIndex: 2, card: createCard('Q', 'H') },
    { playerId: 'p4', seatIndex: 3, card: createCard('2', 'C') },
  ];
  assert.equal(determineTrickWinner(trickNoTrump).playerId, 'p3');

  const trickWithTrump = [
    { playerId: 'p1', seatIndex: 0, card: createCard('A', 'H') },
    { playerId: 'p2', seatIndex: 1, card: createCard('2', 'S') },
    { playerId: 'p3', seatIndex: 2, card: createCard('K', 'H') },
    { playerId: 'p4', seatIndex: 3, card: createCard('7', 'S') },
  ];
  assert.equal(determineTrickWinner(trickWithTrump).playerId, 'p4');

  const trickLedSpade = [
    { playerId: 'p1', seatIndex: 0, card: createCard('J', 'S') },
    { playerId: 'p2', seatIndex: 1, card: createCard('A', 'H') },
    { playerId: 'p3', seatIndex: 2, card: createCard('A', 'S') },
  ];
  assert.equal(determineTrickWinner(trickLedSpade).playerId, 'p3');
});

test('calculateRoundScore handles exact, over-trick, and under-bid correctly', () => {
  assert.equal(calculateRoundScore(3, 3), 30);
  assert.equal(calculateRoundScore(3, 4), 31);
  assert.equal(calculateRoundScore(3, 6), 33);
  assert.equal(calculateRoundScore(3, 2), -30);
  assert.equal(calculateRoundScore(3, 1), -30);
  assert.equal(calculateRoundScore(3, 0), -30);
  assert.equal(calculateRoundScore(1, 1), 10);
});

test('checkGameEnd handles targetScore and maxRounds modes', () => {
  const players = [
    { id: 'a', name: 'Alice', totalScore: 95 },
    { id: 'b', name: 'Bob', totalScore: 112 },
    { id: 'c', name: 'Cara', totalScore: 80 },
  ];

  assert.equal(
    checkGameEnd(players, 3, { mode: 'targetScore', targetScore: 120 }).ended,
    false,
  );
  const scoreEnd = checkGameEnd(players, 3, { mode: 'targetScore', targetScore: 100 });
  assert.equal(scoreEnd.ended, true);
  assert.deepEqual(scoreEnd.winners.map((w) => w.id), ['b']);

  assert.equal(
    checkGameEnd(players, 3, { mode: 'maxRounds', maxRounds: 5 }).ended,
    false,
  );
  const roundEnd = checkGameEnd(players, 5, { mode: 'maxRounds', maxRounds: 5 });
  assert.equal(roundEnd.ended, true);
  assert.deepEqual(roundEnd.winners.map((w) => w.id), ['b']);
});
