import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createThirtyCardDeck,
  getTargetsForDealer,
  dealInitialFive,
  dealRemainingFive,
  determineTrickWinner,
  buildPullQueue,
  createCard,
  checkGameEnd,
} from './engine.js';

test('30-card deck excludes 2-6 and 7C/7D while keeping 7S and 7H', () => {
  const deck = createThirtyCardDeck();
  assert.equal(deck.length, 30);
  const ids = new Set(deck.map((c) => c.id));
  assert.equal(ids.size, 30);
  assert.equal(ids.has('7S'), true);
  assert.equal(ids.has('7H'), true);
  assert.equal(ids.has('7C'), false);
  assert.equal(ids.has('7D'), false);
  assert.equal(ids.has('6S'), false);
  assert.equal(ids.has('AS'), true);
  assert.equal(ids.has('8C'), true);
});

test('getTargetsForDealer assigns 5, 3, 2 clockwise starting after dealer', () => {
  assert.deepEqual(getTargetsForDealer(0), [2, 5, 3]);
  assert.deepEqual(getTargetsForDealer(1), [3, 2, 5]);
  assert.deepEqual(getTargetsForDealer(2), [5, 3, 2]);
});

test('5+5 deal distributes all 30 unique cards evenly across 3 players', () => {
  const initial = dealInitialFive();
  assert.equal(initial.hands.every((h) => h.length === 5), true);
  assert.equal(initial.remainder.length, 15);

  const full = dealRemainingFive(initial.hands, initial.remainder, 'H');
  assert.equal(full.every((h) => h.length === 10), true);
  const allIds = full.flatMap((h) => h.map((c) => c.id));
  assert.equal(allIds.length, 30);
  assert.equal(new Set(allIds).size, 30);
});

test('determineTrickWinner respects dynamic trump suit', () => {
  const trick = [
    { playerId: 'p1', seatIndex: 0, card: createCard('A', 'S') },
    { playerId: 'p2', seatIndex: 1, card: createCard('7', 'H') },
    { playerId: 'p3', seatIndex: 2, card: createCard('K', 'S') },
  ];
  assert.equal(determineTrickWinner(trick, 'H').playerId, 'p2');
  assert.equal(determineTrickWinner(trick, 'S').playerId, 'p1');
});

test('buildPullQueue balances surplus and deficit pairs exactly', () => {
  const players = [
    { id: 'a', name: 'A', target: 5, tricksWon: 3 }, // -2
    { id: 'b', name: 'B', target: 3, tricksWon: 4 }, // +1
    { id: 'c', name: 'C', target: 2, tricksWon: 3 }, // +1
  ];
  const queue = buildPullQueue(players);
  assert.equal(queue.length, 2);
  assert.equal(queue.every((q) => q.victimId === 'a'), true);
  assert.deepEqual(queue.map((q) => q.pullerId).sort(), ['b', 'c']);
});

test('checkGameEnd picks highest cumulative net trick score', () => {
  const players = [
    { id: 'a', name: 'A', totalScore: -1 },
    { id: 'b', name: 'B', totalScore: 2 },
    { id: 'c', name: 'C', totalScore: -1 },
  ];
  assert.equal(checkGameEnd(players, 2, { maxRounds: 3 }).ended, false);
  const end = checkGameEnd(players, 3, { maxRounds: 3 });
  assert.equal(end.ended, true);
  assert.deepEqual(end.winners.map((w) => w.id), ['b']);
});
