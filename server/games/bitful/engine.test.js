import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBitfulCard,
  createBitfulDeck,
  dealBitfulCards,
  MAX_KINGS_PER_HAND,
  createEmptyLayout,
  getLegalCards,
  validateCardPlay,
  applyCardToLayout,
  calculateHandPenalty,
  checkGameEnd,
} from './engine.js';

test('Bitful deck has 52 cards with A=1 and K=13', () => {
  const deck = createBitfulDeck();
  assert.equal(deck.length, 52);
  assert.equal(new Set(deck.map((c) => c.id)).size, 52);
  assert.equal(deck.find((c) => c.id === 'AH').value, 1);
  assert.equal(deck.find((c) => c.id === '7H').value, 7);
  assert.equal(deck.find((c) => c.id === 'JH').value, 11);
  assert.equal(deck.find((c) => c.id === 'QH').value, 12);
  assert.equal(deck.find((c) => c.id === 'KH').value, 13);
});

test('dealBitfulCards deals all 52 cards and finds holder of 7H', () => {
  for (const count of [3, 4, 5, 6]) {
    const { hands, starterIndex } = dealBitfulCards(count);
    assert.equal(hands.length, count);
    const allIds = hands.flatMap((h) => h.map((c) => c.id));
    assert.equal(allIds.length, 52);
    assert.equal(new Set(allIds).size, 52);
    assert.equal(hands[starterIndex].some((c) => c.id === '7H'), true);
    for (const hand of hands) {
      assert.equal(hand.filter((c) => c.rank === 'K').length <= MAX_KINGS_PER_HAND, true);
    }
  }
});

test('dealBitfulCards re-shuffles when any player gets 3 or more Kings', () => {
  // With 4 players and Fisher-Yates, an identity shuffle leaves Kings at indices
  // 12, 25, 38, 51 -> seats 0, 1, 2, 3 (1 King each).
  // Put 3 Kings into seat 0 (indices 0, 4, 8) on the first shuffle attempt, then
  // return an identity shuffle on the second attempt.
  let calls = 0;
  const rng = (max) => {
    calls += 1;
    // First shuffle has 51 calls (i = 51..1)
    if (calls <= 51) {
      const i = max - 1;
      // Swap KS(12)->0, KH(25)->4, KD(38)->8
      if (i === 12) return 0;
      if (i === 25) return 4;
      if (i === 38) return 8;
      return i;
    }
    return max - 1;
  };

  // Sanity check that our crafted first shuffle actually puts 3 Kings in one hand
  const { hands, starterIndex } = dealBitfulCards(4, rng);
  assert.equal(calls, 102);
  assert.equal(hands[starterIndex].some((c) => c.id === '7H'), true);
  for (const hand of hands) {
    assert.equal(hand.filter((c) => c.rank === 'K').length <= MAX_KINGS_PER_HAND, true);
  }
});

test('7H must open the round before any other 7 or adjacent card', () => {
  const empty = createEmptyLayout();
  const hand = [
    createBitfulCard('7', 'H'),
    createBitfulCard('7', 'S'),
    createBitfulCard('6', 'H'),
  ];
  assert.deepEqual(getLegalCards(hand, empty).map((c) => c.id), ['7H']);
  assert.equal(validateCardPlay(hand, '7S', empty).valid, false);
  assert.equal(validateCardPlay(hand, '7H', empty).valid, true);
});

test('after 7H is placed, 6H, 8H, and other 7s become legal', () => {
  let layout = createEmptyLayout();
  layout = applyCardToLayout(layout, createBitfulCard('7', 'H'));

  const hand = [
    createBitfulCard('6', 'H'),
    createBitfulCard('8', 'H'),
    createBitfulCard('5', 'H'),
    createBitfulCard('7', 'S'),
    createBitfulCard('8', 'S'),
    createBitfulCard('K', 'D'),
  ];
  const legal = getLegalCards(hand, layout).map((c) => c.id).sort();
  assert.deepEqual(legal, ['6H', '7S', '8H']);
});

test('returns empty legal list when player has no playable card (auto-skip)', () => {
  let layout = createEmptyLayout();
  layout = applyCardToLayout(layout, createBitfulCard('7', 'H'));
  const hand = [createBitfulCard('K', 'H'), createBitfulCard('2', 'C')];
  assert.deepEqual(getLegalCards(hand, layout), []);
});

test('calculateHandPenalty uses A=1, 2-10 face, J=11, Q=12, K=13', () => {
  const hand = [
    createBitfulCard('A', 'H'),
    createBitfulCard('5', 'S'),
    createBitfulCard('J', 'D'),
    createBitfulCard('Q', 'C'),
    createBitfulCard('K', 'H'),
  ];
  assert.equal(calculateHandPenalty(hand), 1 + 5 + 11 + 12 + 13);
});

test('checkGameEnd selects lowest total penalty score as winner', () => {
  const players = [
    { id: 'a', name: 'Alice', totalScore: 105 },
    { id: 'b', name: 'Bob', totalScore: 22 },
    { id: 'c', name: 'Cara', totalScore: 48 },
  ];
  assert.equal(checkGameEnd(players, 2, { mode: 'maxRounds', maxRounds: 3 }).ended, false);
  const byRounds = checkGameEnd(players, 3, { mode: 'maxRounds', maxRounds: 3 });
  assert.equal(byRounds.ended, true);
  assert.deepEqual(byRounds.winners.map((w) => w.id), ['b']);

  const byLimit = checkGameEnd(players, 2, { mode: 'targetScore', targetScore: 100 });
  assert.equal(byLimit.ended, true);
  assert.deepEqual(byLimit.winners.map((w) => w.id), ['b']);
});
