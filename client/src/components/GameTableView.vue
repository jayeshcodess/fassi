<script setup>
import { computed } from 'vue';
import { useGameStore } from '../stores/gameStore.js';
import { getSuitMeta, getRemovedCardSummary } from '../utils/cards.js';
import PlayingCard from './PlayingCard.vue';
import BiddingBar from './BiddingBar.vue';
import ScoreboardHud from './ScoreboardHud.vue';
import RoundResultModal from './RoundResultModal.vue';

const store = useGameStore();

const gs = computed(() => store.gameState);
const myHand = computed(() => store.myHand);
const legalSet = computed(() => store.legalCardSet);

const me = computed(() => store.mePlayer);
const activePlayer = computed(() => store.currentTurnPlayer);

// Order opponents clockwise starting after me
const opponents = computed(() => {
  if (!gs.value || !me.value) return [];
  const total = gs.value.players.length;
  const mySeat = me.value.seatIndex;
  const list = [];
  for (let offset = 1; offset < total; offset += 1) {
    list.push(gs.value.players[(mySeat + offset) % total]);
  }
  return list;
});

// Pre-computed seat coordinates (%) on the oval table for 2..5 opponents (3..6 total players)
function getSeatStyle(index, totalOpponents) {
  const layouts = {
    2: [
      { left: '16%', top: '24%' },
      { left: '84%', top: '24%' },
    ],
    3: [
      { left: '13%', top: '44%' },
      { left: '50%', top: '11%' },
      { left: '87%', top: '44%' },
    ],
    4: [
      { left: '13%', top: '52%' },
      { left: '26%', top: '14%' },
      { left: '74%', top: '14%' },
      { left: '87%', top: '52%' },
    ],
    5: [
      { left: '12%', top: '56%' },
      { left: '20%', top: '17%' },
      { left: '50%', top: '9%' },
      { left: '80%', top: '17%' },
      { left: '88%', top: '56%' },
    ],
  };
  const coords = (layouts[totalOpponents] || layouts[3])[index] || { left: '50%', top: '12%' };
  return coords;
}

const ledSuitMeta = computed(() => {
  if (!gs.value?.ledSuit) return null;
  return getSuitMeta(gs.value.ledSuit);
});

const removedSummary = computed(() => getRemovedCardSummary(gs.value?.removedCardIds || []));

const isMyPlayingTurn = computed(
  () => gs.value?.phase === 'playing' && store.isMyTurn && !gs.value?.trickLocked,
);

const isCardPlayable = (card) => {
  if (!isMyPlayingTurn.value) return false;
  return legalSet.value.has(card.id);
};

const isCardDimmed = (card) => {
  if (!isMyPlayingTurn.value) return false;
  return !legalSet.value.has(card.id);
};

// Group hand visually by adding a subtle extra gap when suit changes
function suitChangedBefore(idx) {
  if (idx === 0) return false;
  return myHand.value[idx].suit !== myHand.value[idx - 1].suit;
}

// First card of Spades group gets a clean "CUT" badge
function shouldShowCutBadge(card, idx) {
  if (card.suit !== 'S') return false;
  return idx === 0 || myHand.value[idx - 1].suit !== 'S';
}

// Slight gentle fan angle for natural hand feel
function getFanStyle(idx, total) {
  const spread = total <= 8 ? 2.4 : total <= 13 ? 1.8 : 1.25;
  const center = (total - 1) / 2;
  const deg = (idx - center) * spread;
  const liftY = Math.abs(idx - center) * Math.abs(idx - center) * (total > 12 ? 0.45 : 0.75);
  return {
    transform: `rotate(${deg.toFixed(2)}deg) translateY(${liftY.toFixed(1)}px)`,
    zIndex: idx + 1,
  };
}

function handleCardSelect(card) {
  if (!isCardPlayable(card)) return;
  store.playCard(card.id);
}

const playHintText = computed(() => {
  if (!gs.value) return '';
  if (gs.value.phase === 'bidding') {
    return store.isMyTurn
      ? 'Select your bid below'
      : `Waiting for ${activePlayer.value?.name || 'player'} to bid…`;
  }
  if (gs.value.trickLocked && store.lastTrickBanner) {
    return `${store.lastTrickBanner.winnerName} wins Trick ${store.lastTrickBanner.trickNumber}!`;
  }
  if (isMyPlayingTurn.value) {
    if (!gs.value.ledSuit) return 'Your turn · Lead any card (♠ Spades allowed)';
    const hasLed = myHand.value.some((c) => c.suit === gs.value.ledSuit);
    if (hasLed) return `Your turn · Play a ${ledSuitMeta.value.name} (${ledSuitMeta.value.symbol}) card`;
    return `Void in ${ledSuitMeta.value.name} · Play any card (♠ CUT or discard)`;
  }
  return `Waiting for ${activePlayer.value?.name || 'player'}…`;
});
</script>

<template>
  <div v-if="gs" class="table-screen">
    <!-- Top bar -->
    <header class="top-bar">
      <div class="top-left">
        <span class="room-pill">{{ gs.roomCode }}</span>
        <span class="trump-pill" title="Spades are always the Cut (trump) suit">
          ♠ <strong>CUT</strong>
        </span>
        <span class="trick-pill">
          Trick <strong>{{ gs.trickNumber }}</strong> / {{ gs.handSize }}
        </span>
        <span v-if="removedSummary" class="removed-pill" :title="`Removed for even deal: ${removedSummary}`">
          Out: {{ removedSummary }}
        </span>
      </div>

      <div class="top-right">
        <ScoreboardHud
          :players="gs.players"
          :my-player-id="store.playerId"
          :round-number="gs.roundNumber"
          :settings="store.settings"
          :open="store.scoreboardOpen"
          :round-history="gs.roundHistory"
          @toggle="store.scoreboardOpen = !store.scoreboardOpen"
        />
        <button type="button" class="btn btn-danger-ghost btn-sm" @click="store.leaveRoom()">
          Leave
        </button>
      </div>
    </header>

    <!-- Main felt arena -->
    <main class="arena-wrap">
      <div class="felt-table">
        <div class="felt-ring" />

        <!-- Opponents seated around the oval -->
        <div
          v-for="(opp, idx) in opponents"
          :key="opp.id"
          class="opponent-seat"
          :class="{
            active: opp.isTurn,
            offline: !opp.connected && !opp.isBot,
          }"
          :style="getSeatStyle(idx, opponents.length)"
        >
          <div class="seat-top">
            <div class="seat-avatar" :class="{ bot: opp.isBot }">
              {{ opp.isBot ? '🤖' : opp.name.slice(0, 1).toUpperCase() }}
              <span v-if="opp.isDealer" class="dealer-badge" title="Dealer">D</span>
            </div>
            <div class="seat-meta">
              <div class="seat-name">
                {{ opp.name }}
                <span v-if="!opp.connected && !opp.isBot" class="disc-dot" title="Disconnected" />
              </div>
              <div class="seat-stats">
                <span class="stat-pill">
                  {{ opp.tricksWon }}/{{ opp.bid ?? '–' }}
                </span>
                <span class="score-text" :class="{ neg: opp.totalScore < 0 }">
                  {{ opp.totalScore }} pts
                </span>
              </div>
            </div>
          </div>

          <div v-if="opp.cardCount > 0" class="card-backs" :title="`${opp.cardCount} cards`">
            <span
              v-for="n in Math.min(opp.cardCount, 5)"
              :key="n"
              class="card-back"
              :style="{ marginLeft: n === 1 ? '0' : '-12px' }"
            />
            <span class="card-count-num">{{ opp.cardCount }}</span>
          </div>
        </div>

        <!-- Center trick play area -->
        <div class="center-zone">
          <!-- Led suit & status pill -->
          <div class="status-ribbon" :class="{ 'my-turn': isMyPlayingTurn, winner: Boolean(store.lastTrickBanner) }">
            <span v-if="ledSuitMeta" class="led-indicator" :class="`col-${ledSuitMeta.color}`">
              Led: {{ ledSuitMeta.symbol }} {{ ledSuitMeta.name }}
            </span>
            <span class="status-text">{{ playHintText }}</span>
          </div>

          <!-- Played cards in active trick -->
          <div class="trick-cards">
            <TransitionGroup name="card-fly">
              <div
                v-for="(play, i) in gs.currentTrick"
                :key="`${gs.trickNumber}-${play.playerId}`"
                class="trick-slot"
                :class="{ winner: play.card.id === gs.winningCardId }"
              >
                <PlayingCard
                  :card="play.card"
                  size="lg"
                  :winning="play.card.id === gs.winningCardId"
                  :led-suit="i === 0"
                />
                <span class="trick-owner">
                  {{ play.playerId === store.playerId ? 'You' : play.playerName.split(' ')[0] }}
                </span>
              </div>
            </TransitionGroup>

            <div v-if="gs.currentTrick.length === 0 && gs.phase === 'playing'" class="empty-trick">
              <span class="watermark-spade">♠</span>
              <span>Lead the trick</span>
            </div>
          </div>
        </div>
      </div>

      <!-- Floating bidding dock -->
      <Transition name="pop">
        <div v-if="gs.phase === 'bidding'" class="bidding-overlay">
          <BiddingBar
            :hand-size="gs.handSize"
            :is-my-turn="store.isMyTurn"
            :active-bidder-name="activePlayer?.name || 'Player'"
            :my-bid="me?.bid ?? null"
            :players="gs.players"
            @bid="store.placeBid"
          />
        </div>
      </Transition>
    </main>

    <!-- Bottom player dock & fanned hand -->
    <footer class="player-dock">
      <div v-if="me" class="me-strip" :class="{ active: store.isMyTurn }">
        <div class="me-identity">
          <span class="me-avatar">{{ me.name.slice(0, 1).toUpperCase() }}</span>
          <div>
            <span class="me-name">
              {{ me.name }}
              <span v-if="me.isDealer" class="dealer-inline">DEALER</span>
            </span>
            <span class="me-sub">
              {{ me.cardCount }} cards left
            </span>
          </div>
        </div>

        <div class="me-metrics">
          <div class="metric">
            <span class="m-label">Bid</span>
            <span class="m-val">{{ me.bid ?? '—' }}</span>
          </div>
          <div class="metric">
            <span class="m-label">Won</span>
            <span
              class="m-val"
              :class="{ met: me.bid !== null && me.tricksWon >= me.bid }"
            >
              {{ me.tricksWon }} / {{ me.bid ?? '–' }}
            </span>
          </div>
          <div class="metric">
            <span class="m-label">Total</span>
            <span class="m-val" :class="{ neg: me.totalScore < 0 }">{{ me.totalScore }}</span>
          </div>
        </div>
      </div>

      <div class="hand-tray" :class="{ 'turn-glow': isMyPlayingTurn }">
        <div class="hand-fan">
          <div
            v-for="(card, idx) in myHand"
            :key="card.id"
            class="fan-slot"
            :class="{
              'suit-gap': suitChangedBefore(idx),
              first: idx === 0,
            }"
            :style="getFanStyle(idx, myHand.length)"
          >
            <PlayingCard
              :card="card"
              size="md"
              :playable="isCardPlayable(card)"
              :dimmed="isCardDimmed(card)"
              :show-cut-badge="shouldShowCutBadge(card, idx)"
              @select="handleCardSelect"
            />
          </div>
        </div>
      </div>
    </footer>

    <!-- End-of-round & Game Over modal -->
    <Transition name="fade">
      <RoundResultModal
        v-if="gs.phase === 'roundEnded' || gs.phase === 'gameEnded'"
        :phase="gs.phase"
        :round-summary="gs.lastRoundSummary"
        :game-result="gs.gameResult"
        :is-host="store.isHost"
        :my-player-id="store.playerId"
        @next-round="store.nextRound()"
        @play-again="store.playAgain()"
        @leave-room="store.leaveRoom()"
      />
    </Transition>
  </div>
</template>

<style scoped>
.table-screen {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  padding: 0.7rem clamp(0.6rem, 2vw, 1.4rem) 0.65rem;
  gap: 0.55rem;
  overflow: hidden;
}

/* Top Bar */
.top-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  z-index: 45;
}

.top-left,
.top-right {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.room-pill,
.trump-pill,
.trick-pill,
.removed-pill {
  padding: 0.34rem 0.72rem;
  border-radius: 999px;
  font-size: 0.76rem;
  font-weight: 700;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(8, 22, 19, 0.82);
  backdrop-filter: blur(10px);
}

.room-pill {
  letter-spacing: 0.14em;
  color: var(--accent-gold-soft);
  border-color: rgba(201, 161, 85, 0.35);
}

.trump-pill {
  color: #5eead4;
  border-color: rgba(45, 212, 191, 0.35);
  background: rgba(15, 58, 52, 0.7);
}

.removed-pill {
  color: var(--text-muted);
  font-weight: 600;
}

/* Felt Oval Table */
.arena-wrap {
  position: relative;
  flex: 1;
  min-height: 360px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0.8rem 0;
}

.felt-table {
  position: relative;
  width: min(1040px, 100%);
  height: clamp(340px, 50vh, 470px);
  border-radius: 220px;
  background:
    radial-gradient(ellipse at 50% 42%, var(--felt-light) 0%, var(--felt-base) 56%, var(--felt-dark) 100%);
  border: 10px solid #2b2114;
  box-shadow:
    inset 0 0 0 2px var(--rail-gold),
    inset 0 18px 60px rgba(0, 0, 0, 0.48),
    0 24px 65px rgba(0, 0, 0, 0.6),
    0 0 0 1px rgba(201, 161, 85, 0.3);
  display: flex;
  align-items: center;
  justify-content: center;
}

.felt-ring {
  position: absolute;
  inset: 22px;
  border-radius: 200px;
  border: 1px dashed rgba(201, 161, 85, 0.22);
  pointer-events: none;
}

/* Opponents */
.opponent-seat {
  position: absolute;
  transform: translate(-50%, -50%);
  z-index: 12;
  min-width: 138px;
  padding: 0.5rem 0.72rem;
  border-radius: 14px;
  background: rgba(7, 20, 17, 0.88);
  border: 1.5px solid rgba(255, 255, 255, 0.14);
  backdrop-filter: blur(10px);
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.45);
  transition: border-color 0.2s ease, box-shadow 0.2s ease, transform 0.2s ease;
}

.opponent-seat.active {
  border-color: #eab308;
  box-shadow:
    0 0 0 3px rgba(234, 179, 8, 0.24),
    0 0 26px rgba(234, 179, 8, 0.35),
    0 12px 28px rgba(0, 0, 0, 0.5);
  transform: translate(-50%, -50%) scale(1.04);
}

.opponent-seat.offline {
  opacity: 0.65;
}

.seat-top {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}

.seat-avatar {
  position: relative;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: linear-gradient(135deg, #1b6d56, #0d3e31);
  border: 1.5px solid rgba(201, 161, 85, 0.45);
  display: grid;
  place-items: center;
  font-size: 0.82rem;
  font-weight: 800;
  flex-shrink: 0;
}

.seat-avatar.bot {
  background: rgba(45, 212, 191, 0.14);
  border-color: rgba(45, 212, 191, 0.35);
}

.dealer-badge {
  position: absolute;
  bottom: -3px;
  right: -4px;
  width: 15px;
  height: 15px;
  border-radius: 50%;
  background: var(--accent-gold);
  color: #16130b;
  font-size: 0.58rem;
  font-weight: 900;
  display: grid;
  place-items: center;
  border: 1px solid #14120c;
}

.seat-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.seat-name {
  font-size: 0.82rem;
  font-weight: 700;
  white-space: nowrap;
  display: flex;
  align-items: center;
  gap: 0.3rem;
}

.disc-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #f87171;
}

.seat-stats {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin-top: 0.12rem;
}

.stat-pill {
  font-size: 0.7rem;
  font-weight: 800;
  padding: 1px 6px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.1);
  color: var(--text-main);
}

.score-text {
  font-size: 0.72rem;
  font-weight: 700;
  color: #6ee7b7;
}

.score-text.neg {
  color: #fca5a5;
}

.card-backs {
  display: flex;
  align-items: center;
  margin-top: 0.38rem;
  padding-left: 2px;
}

.card-back {
  width: 16px;
  height: 22px;
  border-radius: 3px;
  border: 1px solid rgba(255, 255, 255, 0.7);
  background: repeating-linear-gradient(
    45deg,
    #134e4a,
    #134e4a 3px,
    #0f3b38 3px,
    #0f3b38 6px
  );
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.35);
}

.card-count-num {
  margin-left: 0.45rem;
  font-size: 0.7rem;
  font-weight: 700;
  color: var(--text-muted);
}

/* Center Trick Area */
.center-zone {
  position: relative;
  z-index: 8;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.85rem;
  padding: 0 1rem;
}

.status-ribbon {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  flex-wrap: wrap;
  justify-content: center;
  padding: 0.38rem 0.9rem;
  border-radius: 999px;
  background: rgba(5, 16, 14, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.12);
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--text-muted);
  backdrop-filter: blur(8px);
}

.status-ribbon.my-turn {
  color: var(--accent-gold-soft);
  border-color: rgba(234, 179, 8, 0.5);
  background: rgba(24, 24, 10, 0.75);
}

.status-ribbon.winner {
  color: #fef08a;
  border-color: rgba(250, 204, 21, 0.65);
  background: rgba(66, 46, 10, 0.82);
}

.led-indicator {
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.92);
  font-size: 0.75rem;
  font-weight: 800;
}

.led-indicator.col-red {
  color: var(--card-red);
}

.led-indicator.col-black {
  color: var(--card-black);
}

.trick-cards {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: clamp(0.45rem, 1.8vw, 1.15rem);
  min-height: 152px;
  flex-wrap: nowrap;
}

.trick-slot {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.55rem;
}

.trick-owner {
  font-size: 0.74rem;
  font-weight: 700;
  color: var(--text-main);
  padding: 2px 9px;
  border-radius: 999px;
  background: rgba(5, 16, 14, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.12);
}

.trick-slot.winner .trick-owner {
  background: rgba(234, 179, 8, 0.25);
  border-color: rgba(234, 179, 8, 0.65);
  color: #fef08a;
}

.empty-trick {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.25rem;
  color: rgba(255, 255, 255, 0.34);
  font-size: 0.88rem;
  font-weight: 600;
}

.watermark-spade {
  font-size: 2.6rem;
  line-height: 1;
  opacity: 0.35;
}

/* Bidding overlay */
.bidding-overlay {
  position: absolute;
  bottom: 8px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 30;
}

/* Bottom player dock */
.player-dock {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.45rem;
  z-index: 25;
}

.me-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1.2rem;
  width: min(680px, 100%);
  padding: 0.45rem 0.95rem;
  border-radius: 999px;
  background: rgba(8, 22, 19, 0.88);
  border: 1.5px solid rgba(255, 255, 255, 0.12);
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}

.me-strip.active {
  border-color: rgba(234, 179, 8, 0.72);
  box-shadow: 0 0 22px rgba(234, 179, 8, 0.24);
}

.me-identity {
  display: flex;
  align-items: center;
  gap: 0.6rem;
}

.me-avatar {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: linear-gradient(135deg, #ecc55e, #c8962e);
  color: #16130b;
  display: grid;
  place-items: center;
  font-weight: 900;
  font-size: 0.84rem;
}

.me-name {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-weight: 700;
  font-size: 0.9rem;
}

.dealer-inline {
  font-size: 0.58rem;
  font-weight: 900;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(234, 179, 8, 0.22);
  color: #facc15;
}

.me-sub {
  display: block;
  font-size: 0.72rem;
  color: var(--text-muted);
}

.me-metrics {
  display: flex;
  align-items: center;
  gap: 1rem;
}

.metric {
  display: flex;
  flex-direction: column;
  align-items: center;
  line-height: 1.1;
}

.m-label {
  font-size: 0.64rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--text-muted);
}

.m-val {
  font-size: 0.95rem;
  font-weight: 800;
}

.m-val.met {
  color: #6ee7b7;
}

.m-val.neg {
  color: #fca5a5;
}

/* Hand tray */
.hand-tray {
  width: 100%;
  padding: 1.1rem 1rem 0.55rem;
  border-radius: 20px;
  background: rgba(5, 16, 14, 0.58);
  border: 1px solid rgba(255, 255, 255, 0.07);
  overflow-x: auto;
  display: flex;
  justify-content: center;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}

.hand-tray.turn-glow {
  border-color: rgba(234, 179, 8, 0.42);
  box-shadow: inset 0 0 36px rgba(234, 179, 8, 0.08);
}

.hand-fan {
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding: 0 12px 6px;
}

.fan-slot {
  margin-left: -24px;
  transform-origin: bottom center;
  transition: transform 0.16s ease, z-index 0s;
}

.fan-slot.first {
  margin-left: 0;
}

.fan-slot.suit-gap {
  margin-left: -4px;
}

.fan-slot:hover {
  z-index: 40 !important;
}

@media (max-width: 780px) {
  .felt-table {
    border-radius: 120px;
    border-width: 7px;
    height: 360px;
  }

  .opponent-seat {
    min-width: 108px;
    padding: 0.36rem 0.52rem;
  }

  .seat-name {
    font-size: 0.72rem;
  }

  .fan-slot {
    margin-left: -26px;
  }

  .fan-slot.suit-gap {
    margin-left: -10px;
  }

  .removed-pill {
    display: none;
  }

  .hand-tray {
    justify-content: flex-start;
  }
}
</style>
