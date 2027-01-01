import test from 'node:test';
import assert from 'node:assert/strict';
import { createCard, RANK_VALUES } from '../common/cards.js';
import {
  HAND_CATEGORIES,
  evaluateHand,
  compareHands,
  dealTeenPattiHands,
  getBetAmounts,
  splitPot,
} from './engine.js';
import { initRoomState, initPlayerState, serializeGameState } from './handler.js';

const c = (rank, suit) => createCard(rank, suit, RANK_VALUES);

test('evaluateHand recognizes all 6 Teen Patti categories accurately', () => {
  assert.equal(evaluateHand([c('A', 'S'), c('A', 'H'), c('A', 'D')]).category, HAND_CATEGORIES.TRAIL);
  assert.equal(evaluateHand([c('A', 'H'), c('K', 'H'), c('Q', 'H')]).category, HAND_CATEGORIES.PURE_SEQUENCE);
  assert.equal(evaluateHand([c('A', 'S'), c('2', 'S'), c('3', 'S')]).category, HAND_CATEGORIES.PURE_SEQUENCE);
  assert.equal(evaluateHand([c('4', 'D'), c('5', 'H'), c('6', 'C')]).category, HAND_CATEGORIES.SEQUENCE);
  assert.equal(evaluateHand([c('2', 'C'), c('7', 'C'), c('K', 'C')]).category, HAND_CATEGORIES.COLOR);
  assert.equal(evaluateHand([c('9', 'S'), c('9', 'D'), c('K', 'H')]).category, HAND_CATEGORIES.PAIR);
  assert.equal(evaluateHand([c('2', 'S'), c('7', 'D'), c('K', 'H')]).category, HAND_CATEGORIES.HIGH_CARD);
  // K-A-2 is NOT a sequence
  assert.equal(evaluateHand([c('K', 'S'), c('A', 'D'), c('2', 'H')]).category, HAND_CATEGORIES.HIGH_CARD);
});

test('compareHands respects classic Teen Patti ranking (Trail > Pure Seq > Seq > Color > Pair > High)', () => {
  const trail2 = [c('2', 'S'), c('2', 'H'), c('2', 'D')];
  const pureAKQ = [c('A', 'S'), c('K', 'S'), c('Q', 'S')];
  const pureA23 = [c('A', 'H'), c('2', 'H'), c('3', 'H')];
  const pureKQJ = [c('K', 'D'), c('Q', 'D'), c('J', 'D')];
  const seqA23 = [c('A', 'S'), c('2', 'H'), c('3', 'D')];
  const colorAKJ = [c('A', 'C'), c('K', 'C'), c('J', 'C')];
  const pairKK2 = [c('K', 'S'), c('K', 'H'), c('2', 'D')];
  const pairQQA = [c('Q', 'S'), c('Q', 'H'), c('A', 'D')];
  const highAKJ = [c('A', 'S'), c('K', 'H'), c('J', 'D')];

  assert.ok(compareHands(trail2, pureAKQ) > 0);
  // A-K-Q > A-2-3 > K-Q-J
  assert.ok(compareHands(pureAKQ, pureA23) > 0);
  assert.ok(compareHands(pureA23, pureKQJ) > 0);
  assert.ok(compareHands(pureKQJ, seqA23) > 0);
  assert.ok(compareHands(seqA23, colorAKJ) > 0);
  assert.ok(compareHands(colorAKJ, pairKK2) > 0);
  assert.ok(compareHands(pairKK2, pairQQA) > 0);
  assert.ok(compareHands(pairQQA, highAKJ) > 0);
  assert.equal(compareHands([c('A', 'S'), c('K', 'H'), c('J', 'D')], [c('A', 'C'), c('K', 'D'), c('J', 'H')]), 0);
});

test('dealTeenPattiHands deals 3 unique cards per player for 2..6 players', () => {
  for (const count of [2, 3, 4, 5, 6]) {
    const hands = dealTeenPattiHands(count);
    assert.equal(hands.length, count);
    assert.equal(hands.every((h) => h.length === 3), true);
    const ids = hands.flatMap((h) => h.map((card) => card.id));
    assert.equal(new Set(ids).size, count * 3);
  }
});

test('getBetAmounts doubles Seen bets over Blind bets and caps raises at maxStake', () => {
  assert.deepEqual(getBetAmounts(50, false, 1600), {
    callAmount: 50,
    canRaise: true,
    raiseStake: 100,
    raiseAmount: 100,
  });
  assert.deepEqual(getBetAmounts(50, true, 1600), {
    callAmount: 100,
    canRaise: true,
    raiseStake: 100,
    raiseAmount: 200,
  });
  assert.deepEqual(getBetAmounts(1600, true, 1600), {
    callAmount: 3200,
    canRaise: false,
    raiseStake: 1600,
    raiseAmount: 3200,
  });
});

test('splitPot divides evenly and assigns odd remainder chip cleanly', () => {
  assert.deepEqual(splitPot(1000, 2), [500, 500]);
  assert.deepEqual(splitPot(1001, 2), [501, 500]);
  assert.deepEqual(splitPot(100, 3), [34, 33, 33]);
});

test('serializeGameState keeps blind cards hidden and reveals side show cards only to participants', () => {
  const p1 = { id: 'p1', name: 'Alice', isBot: false, connected: true, ...initPlayerState(5000) };
  const p2 = { id: 'p2', name: 'Bob', isBot: false, connected: true, ...initPlayerState(5000) };
  const p3 = { id: 'p3', name: 'Cara', isBot: false, connected: true, ...initPlayerState(5000) };

  p1.hand = [c('A', 'S'), c('K', 'S'), c('Q', 'S')];
  p1.seen = true;
  p2.hand = [c('9', 'H'), c('9', 'D'), c('4', 'C')];
  p2.seen = false;
  p3.hand = [c('2', 'C'), c('7', 'D'), c('J', 'H')];
  p3.seen = true;

  const room = {
    code: 'TP123',
    hostId: 'p1',
    phase: 'playing',
    settings: { startingChips: 5000, bootAmount: 50 },
    players: [p1, p2, p3],
    ...initRoomState(),
    stake: 50,
    pot: 250,
    currentTurnIndex: 0,
    lastSideShowResult: {
      requesterId: 'p1',
      requesterName: 'Alice',
      targetId: 'p3',
      targetName: 'Cara',
      accepted: true,
      loserId: 'p3',
      loserName: 'Cara',
      requesterHand: p1.hand,
      targetHand: p3.hand,
      requesterEval: evaluateHand(p1.hand),
      targetEval: evaluateHand(p3.hand),
    },
  };

  const v1 = serializeGameState(room, p1);
  const v2 = serializeGameState(room, p2);
  const v3 = serializeGameState(room, p3);

  // p1 (seen) sees own hand and side show details
  assert.equal(v1.me.hand.length, 3);
  assert.equal(v1.me.handEval.category, HAND_CATEGORIES.PURE_SEQUENCE);
  assert.equal(v1.lastSideShowResult.targetHand.length, 3);

  // p2 (blind bystander) sees NO cards and NO side show hands
  assert.equal(v2.me.hand.length, 0);
  assert.equal(v2.me.handEval, null);
  assert.equal(v2.lastSideShowResult.requesterHand, null);
  assert.equal(v2.lastSideShowResult.targetHand, null);

  // p3 (seen participant) sees own hand and side show details
  assert.equal(v3.me.hand.length, 3);
  assert.equal(v3.lastSideShowResult.requesterHand.length, 3);
});
