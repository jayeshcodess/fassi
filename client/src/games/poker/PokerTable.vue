<script setup>
import { computed, ref, watch } from 'vue';
import { useGameStore } from '../../stores/gameStore.js';
import PlayingCard from '../../components/PlayingCard.vue';

const store = useGameStore();
const showRanks = ref(false);
const raiseTarget = ref(0);

const gs = computed(() => store.gameState);
const me = computed(() => gs.value?.me || null);
const activePlayer = computed(() => store.currentTurnPlayer);

const opponents = computed(() => {
  if (!gs.value || !me.value) return [];
  const total = gs.value.players.length;
  const list = [];
  for (let offset = 1; offset < total; offset += 1) {
    list.push(gs.value.players[(me.value.seatIndex + offset) % total]);
  }
  return list;
});

const isMyTurn = computed(() => Boolean(me.value?.isMyTurn && gs.value?.phase === 'playing'));

watch(
  () => [me.value?.minRaiseTo, me.value?.maxBetTo, isMyTurn.value],
  () => {
    if (!me.value) return;
    const min = me.value.minRaiseTo || 0;
    const max = me.value.maxBetTo || min;
    raiseTarget.value = Math.min(max, Math.max(min, raiseTarget.value || min));
  },
  { immediate: true },
);

const communitySlots = computed(() => {
  const board = gs.value?.community || [];
  return Array.from({ length: 5 }, (_, i) => board[i] || null);
});

const sortedResults = computed(() => {
  const list = gs.value?.lastHandSummary?.results || [];
  return [...list].sort((a, b) => Number(b.isWinner) - Number(a.isWinner) || b.wonAmount - a.wonAmount || b.chips - a.chips);
});

const streetLabel = computed(() => {
  const s = gs.value?.street || 'preflop';
  return s.toUpperCase();
});

const callLabel = computed(() => {
  if (!me.value) return 'Call';
  if (me.value.toCall <= 0) return 'Check';
  if (me.value.chips <= me.value.toCall) return `All-In (${fmt(me.value.chips)})`;
  return `Call (${fmt(me.value.toCall)})`;
});

const statusText = computed(() => {
  if (!gs.value || !me.value) return '';
  if (me.value.sittingOut) return 'Sitting out — Rebuy chips to join next hand!';
  if (isMyTurn.value) {
    if (me.value.canCheck) return 'Your turn · Check or Bet';
    return `Your turn · ${fmt(me.value.toCall)} to call`;
  }
  if (gs.value.lastAction) return `${gs.value.lastAction} · ${activePlayer.value?.name || ''}'s turn`;
  return `Waiting for ${activePlayer.value?.name || 'player'}…`;
});

function fmt(n) {
  return Number(n || 0).toLocaleString();
}

function formatDelta(val) {
  const num = Number(val || 0);
  if (num > 0) return `+${fmt(num)}`;
  return fmt(num);
}

function setRaisePreset(kind) {
  if (!me.value || !gs.value) return;
  const min = me.value.minRaiseTo;
  const max = me.value.maxBetTo;
  const pot = gs.value.pot || 0;
  let val = min;
  if (kind === 'half') val = Math.round((gs.value.currentBet + pot * 0.5) / 10) * 10;
  if (kind === 'pot') val = Math.round((gs.value.currentBet + pot) / 10) * 10;
  if (kind === 'max') val = max;
  raiseTarget.value = Math.min(max, Math.max(min, val));
}

function handlePrimaryCall() {
  if (!me.value) return;
  if (me.value.canCheck) {
    store.pokerCheck();
  } else {
    store.pokerCall();
  }
}

function handleRaise() {
  if (!me.value?.canRaise) return;
  store.pokerRaise(Number(raiseTarget.value));
}

function seatRole(p) {
  if (p.isDealer) return 'D';
  if (p.isSB) return 'SB';
  if (p.isBB) return 'BB';
  return '';
}
</script>

<template>
  <div v-if="gs" class="pk-screen">
    <!-- Top bar -->
    <header class="top-bar">
      <div class="top-left">
        <span class="pill room">{{ gs.roomCode }}</span>
        <span class="pill game">PK Texas Hold'em</span>
        <span class="pill">Hand <strong>#{{ gs.handNumber }}</strong></span>
        <span class="pill blinds">Blinds <strong>{{ gs.settings.smallBlind }} / {{ gs.settings.bigBlind }}</strong></span>
        <span class="pill street">{{ streetLabel }}</span>
      </div>
      <div class="top-right">
        <button type="button" class="btn btn-ghost btn-sm" @click="showRanks = !showRanks">
          {{ showRanks ? 'Hide Ranks' : 'Hand Ranks' }}
        </button>
        <button
          v-if="me?.canRebuy"
          type="button"
          class="btn btn-teal btn-sm"
          @click="store.pokerRebuy()"
        >
          Rebuy +{{ fmt(gs.settings.startingChips) }}
        </button>
        <button type="button" class="btn btn-danger-ghost btn-sm" @click="store.leaveRoom()">
          Leave
        </button>
      </div>
    </header>

    <Transition name="fade">
      <div v-if="showRanks" class="ranks-strip panel-card">
        <span><strong>1.</strong> Royal Flush</span>
        <span><strong>2.</strong> Straight Flush</span>
        <span><strong>3.</strong> Four of a Kind</span>
        <span><strong>4.</strong> Full House</span>
        <span><strong>5.</strong> Flush</span>
        <span><strong>6.</strong> Straight</span>
        <span><strong>7.</strong> Three of a Kind</span>
        <span><strong>8.</strong> Two Pair</span>
        <span><strong>9.</strong> Pair</span>
        <span><strong>10.</strong> High Card</span>
      </div>
    </Transition>

    <!-- Felt Table -->
    <main class="arena-wrap">
      <div class="felt-table">
        <div class="felt-ring" />

        <!-- Opponents -->
        <section class="opponents-grid">
          <div
            v-for="opp in opponents"
            :key="opp.id"
            class="opp-seat"
            :class="{ active: opp.isTurn, folded: opp.folded || opp.sittingOut }"
          >
            <span v-if="opp.isTurn" class="turn-badge">TURN</span>
            <div class="opp-head">
              <div class="opp-av" :class="{ bot: opp.isBot }">
                {{ opp.isBot ? '🤖' : opp.name.slice(0, 1).toUpperCase() }}
                <span v-if="seatRole(opp)" class="role-dot">{{ seatRole(opp) }}</span>
              </div>
              <div class="opp-meta">
                <div class="opp-name">{{ opp.name }}</div>
                <div class="opp-chips">
                  <span class="chip-dot" />
                  {{ fmt(opp.chips) }}
                </div>
              </div>
            </div>
            <div class="opp-status">
              <span v-if="opp.allIn" class="st-pill allin">ALL-IN</span>
              <span v-else-if="opp.folded" class="st-pill fold">FOLDED</span>
              <span v-else-if="opp.sittingOut" class="st-pill fold">SIT OUT</span>
              <span v-else-if="opp.lastMove" class="st-move">{{ opp.lastMove }}</span>
              <span v-if="opp.streetBet > 0 && !opp.folded" class="st-bet">Bet {{ fmt(opp.streetBet) }}</span>
            </div>
            <div class="opp-cards">
              <template v-if="opp.cardCount === 2 && !opp.folded && !opp.sittingOut">
                <span class="mini-card-back" />
                <span class="mini-card-back" />
              </template>
              <span v-else class="folded-txt">—</span>
            </div>
          </div>
        </section>

        <!-- Center Board & Pot -->
        <div class="center-zone">
          <div class="pot-strip">
            <span class="pot-lbl">POT</span>
            <span class="pot-val">{{ fmt(gs.pot) }}</span>
            <span v-if="gs.sidePots?.length > 1" class="side-pot-note">
              ({{ gs.sidePots.length }} pots)
            </span>
          </div>

          <div class="board-row">
            <div
              v-for="(card, idx) in communitySlots"
              :key="idx"
              class="board-slot"
              :class="{ filled: Boolean(card) }"
            >
              <PlayingCard v-if="card" :card="card" size="lg" trump-suit="NONE" />
              <span v-else class="slot-mark">{{ idx < 3 ? 'F' : idx === 3 ? 'T' : 'R' }}</span>
            </div>
          </div>

          <div class="status-ribbon" :class="{ 'my-turn': isMyTurn }">
            {{ statusText }}
          </div>
        </div>
      </div>
    </main>

    <!-- Bottom Player Dock -->
    <footer v-if="me" class="player-dock">
      <div class="me-strip" :class="{ active: isMyTurn }">
        <div class="me-id">
          <span class="me-av">
            {{ me.name.slice(0, 1).toUpperCase() }}
            <span v-if="seatRole(gs.players[me.seatIndex] || {})" class="role-dot">
              {{ seatRole(gs.players[me.seatIndex] || {}) }}
            </span>
          </span>
          <div>
            <span class="me-name">
              {{ me.name }}
              <span v-if="me.allIn" class="st-pill allin">ALL-IN</span>
              <span v-else-if="me.folded" class="st-pill fold">FOLDED</span>
            </span>
            <span class="me-sub">
              Street bet: {{ fmt(me.streetBet) }} · Hand bet: {{ fmt(me.totalHandBet) }} · Won {{ me.handsWon }}
            </span>
          </div>
        </div>
        <div class="me-chips">
          <span class="m-lbl">Chips</span>
          <span class="m-val">
            <span class="chip-dot lg" />
            {{ fmt(me.chips) }}
          </span>
        </div>
      </div>

      <div class="dock-main">
        <!-- Hole Cards -->
        <div class="hole-area">
          <div v-if="me.hand.length === 2" class="hole-row">
            <PlayingCard
              v-for="card in me.hand"
              :key="card.id"
              :card="card"
              size="md"
              trump-suit="NONE"
            />
          </div>
          <span v-if="me.handEval && !me.folded" class="eval-pill">
            {{ me.handEval.description }}
          </span>
          <span v-else-if="me.folded" class="folded-note">Folded this hand</span>
        </div>

        <!-- Action Controls -->
        <div v-if="gs.phase === 'playing'" class="bet-controls">
          <div class="primary-btns">
            <button
              type="button"
              class="btn btn-danger-ghost act-btn"
              :disabled="!isMyTurn"
              @click="store.pokerFold()"
            >
              Fold
            </button>
            <button
              type="button"
              class="btn btn-teal act-btn"
              :disabled="!isMyTurn"
              @click="handlePrimaryCall()"
            >
              {{ callLabel }}
            </button>
            <button
              type="button"
              class="btn btn-gold act-btn"
              :disabled="!me.canRaise"
              @click="handleRaise()"
            >
              {{ gs.currentBet === 0 ? `Bet ${fmt(raiseTarget)}` : `Raise ${fmt(raiseTarget)}` }}
            </button>
            <button
              v-if="me.canRebuy"
              type="button"
              class="btn btn-teal act-btn"
              @click="store.pokerRebuy()"
            >
              Rebuy +{{ fmt(gs.settings.startingChips) }}
            </button>
          </div>

          <div v-if="me.canRaise" class="raise-bar">
            <div class="raise-presets">
              <button type="button" class="mini-preset" @click="setRaisePreset('min')">Min</button>
              <button type="button" class="mini-preset" @click="setRaisePreset('half')">½ Pot</button>
              <button type="button" class="mini-preset" @click="setRaisePreset('pot')">Pot</button>
              <button type="button" class="mini-preset allin" @click="setRaisePreset('max')">All-In</button>
            </div>
            <input
              v-model.number="raiseTarget"
              type="range"
              :min="me.minRaiseTo"
              :max="me.maxBetTo"
              :step="10"
              class="raise-slider"
            />
            <span class="raise-val">{{ fmt(raiseTarget) }}</span>
          </div>
        </div>
      </div>
    </footer>

    <!-- Showdown / Hand Result Modal -->
    <Transition name="fade">
      <div v-if="gs.phase === 'roundEnded' && gs.lastHandSummary" class="modal-backdrop">
        <div class="modal-card panel-card result-modal">
          <span class="kicker">HAND #{{ gs.lastHandSummary.handNumber }} COMPLETE</span>
          <h2>
            {{
              gs.lastHandSummary.winners.length === 0
                ? 'Rebuy Needed'
                : gs.lastHandSummary.winners.length === 1
                  ? `${gs.lastHandSummary.winners[0].name} wins!`
                  : `Split Pot: ${gs.lastHandSummary.winners.map((w) => w.name).join(' & ')}`
            }}
          </h2>
          <p class="modal-sub">{{ gs.lastHandSummary.message }}</p>

          <div v-if="gs.lastHandSummary.community?.length" class="sum-board">
            <PlayingCard
              v-for="c in gs.lastHandSummary.community"
              :key="c.id"
              :card="c"
              size="sm"
              trump-suit="NONE"
            />
          </div>

          <div class="results-list">
            <div
              v-for="row in sortedResults"
              :key="row.playerId"
              class="res-row"
              :class="{
                winner: row.isWinner,
                me: row.playerId === store.playerId,
                folded: row.folded && !row.isWinner,
              }"
            >
              <div class="res-left">
                <div class="res-name">
                  {{ row.name }}
                  <span v-if="row.isWinner" class="win-pill">WIN</span>
                  <span v-else-if="row.sittingOut" class="st-pill fold">SIT OUT</span>
                  <span v-else-if="row.folded" class="st-pill fold">FOLDED</span>
                </div>
                <div v-if="row.handEval" class="res-eval">{{ row.handEval.description }}</div>
                <div v-else-if="row.folded" class="res-eval muted">Hidden (folded)</div>
                <div v-else-if="row.isWinner" class="res-eval muted">Won uncontested</div>
              </div>

              <div v-if="row.hand" class="res-cards">
                <PlayingCard
                  v-for="card in row.hand"
                  :key="card.id"
                  :card="card"
                  size="sm"
                  :winning="row.isWinner"
                  trump-suit="NONE"
                />
              </div>

              <div class="res-right">
                <span class="res-delta" :class="row.delta >= 0 ? 'pos' : 'neg'">
                  {{ formatDelta(row.delta) }}
                </span>
                <span class="res-stack">{{ fmt(row.chips) }} chips</span>
              </div>
            </div>
          </div>

          <div class="modal-actions">
            <button
              v-if="me?.canRebuy"
              type="button"
              class="btn btn-teal"
              @click="store.pokerRebuy()"
            >
              Rebuy +{{ fmt(gs.settings.startingChips) }}
            </button>
            <button v-if="store.isHost" type="button" class="btn btn-gold" @click="store.nextRound()">
              Next Hand →
            </button>
            <span v-else class="wait-note">Waiting for host to deal next hand…</span>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.pk-screen {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  padding: 0.7rem clamp(0.6rem, 2vw, 1.4rem) 0.8rem;
  gap: 0.55rem;
  overflow-x: hidden;
  overflow-y: auto;
}

.top-bar { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; flex-wrap: wrap; }
.top-left, .top-right { display: flex; align-items: center; gap: 0.45rem; flex-wrap: wrap; }
.pill {
  padding: 0.34rem 0.72rem;
  border-radius: 999px;
  font-size: 0.76rem;
  font-weight: 700;
  background: rgba(8, 22, 19, 0.88);
  border: 1px solid rgba(255, 255, 255, 0.12);
}
.pill.room { color: var(--accent-gold-soft); border-color: rgba(201, 161, 85, 0.38); letter-spacing: 0.14em; }
.pill.game { color: #fdba74; border-color: rgba(251, 146, 60, 0.45); }
.pill.blinds { color: #fef08a; border-color: rgba(234, 179, 8, 0.35); }
.pill.street { color: #6ee7b7; border-color: rgba(52, 211, 153, 0.38); letter-spacing: 0.08em; }

.ranks-strip {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.35rem 0.85rem;
  padding: 0.5rem 0.85rem;
  font-size: 0.74rem;
  color: var(--text-muted);
}
.ranks-strip strong { color: #fdba74; }

.arena-wrap { flex: 1; min-height: 300px; display: flex; align-items: center; justify-content: center; }

.felt-table {
  position: relative;
  width: min(1060px, 100%);
  min-height: clamp(320px, 48vh, 450px);
  border-radius: 170px;
  background: radial-gradient(ellipse at 50% 44%, var(--felt-light) 0%, var(--felt-base) 56%, var(--felt-dark) 100%);
  border: 10px solid #2b2114;
  box-shadow:
    inset 0 0 0 2px var(--rail-gold),
    inset 0 18px 60px rgba(0, 0, 0, 0.48),
    0 24px 65px rgba(0, 0, 0, 0.6);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  padding: 1.25rem clamp(1rem, 4vw, 2.8rem) 1.45rem;
  gap: 1rem;
}
.felt-ring {
  position: absolute;
  inset: 20px;
  border-radius: 150px;
  border: 1px dashed rgba(201, 161, 85, 0.22);
  pointer-events: none;
}

.opponents-grid {
  position: relative;
  z-index: 6;
  width: 100%;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.7rem;
}
.opp-seat {
  position: relative;
  min-width: 148px;
  max-width: 185px;
  padding: 0.5rem 0.68rem;
  border-radius: 14px;
  background: rgba(7, 20, 17, 0.92);
  border: 1.5px solid rgba(255, 255, 255, 0.14);
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}
.opp-seat.active { border-color: #facc15; box-shadow: 0 0 22px rgba(234, 179, 8, 0.42); }
.opp-seat.folded { opacity: 0.58; }

.turn-badge {
  position: absolute;
  top: -10px;
  left: 50%;
  transform: translateX(-50%);
  padding: 1px 8px;
  border-radius: 999px;
  background: linear-gradient(135deg, #facc15, #ca8a04);
  color: #16130b;
  font-size: 0.58rem;
  font-weight: 900;
  letter-spacing: 0.08em;
}

.opp-head { display: flex; align-items: center; gap: 0.48rem; }
.opp-av {
  position: relative;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: linear-gradient(135deg, #9a3412, #7c2d12);
  border: 1.5px solid rgba(251, 146, 60, 0.55);
  display: grid;
  place-items: center;
  font-size: 0.85rem;
  font-weight: 800;
  flex-shrink: 0;
}
.role-dot {
  position: absolute;
  bottom: -4px;
  right: -5px;
  min-width: 16px;
  height: 16px;
  padding: 0 3px;
  border-radius: 999px;
  background: var(--accent-gold);
  color: #16130b;
  font-size: 0.52rem;
  font-weight: 900;
  display: grid;
  place-items: center;
}
.opp-name { font-size: 0.78rem; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 112px; }
.opp-chips { display: inline-flex; align-items: center; gap: 0.28rem; font-size: 0.76rem; font-weight: 800; color: #fde047; }
.chip-dot {
  display: inline-block;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: radial-gradient(circle at 35% 35%, #fef08a, #ca8a04);
  border: 1px solid #fff7;
}
.chip-dot.lg { width: 12px; height: 12px; }

.opp-status { display: flex; align-items: center; gap: 0.3rem; flex-wrap: wrap; min-height: 16px; }
.st-pill { font-size: 0.56rem; font-weight: 900; padding: 1px 6px; border-radius: 999px; letter-spacing: 0.05em; }
.st-pill.allin { background: rgba(250, 204, 21, 0.26); color: #fde047; }
.st-pill.fold { background: rgba(248, 113, 113, 0.22); color: #fca5a5; }
.st-move { font-size: 0.64rem; color: var(--text-muted); font-weight: 700; }
.st-bet { font-size: 0.64rem; color: #6ee7b7; font-weight: 800; }
.opp-cards { display: flex; align-items: center; gap: 3px; min-height: 24px; }
.mini-card-back {
  width: 18px;
  height: 25px;
  border-radius: 4px;
  border: 1px solid rgba(255, 255, 255, 0.72);
  background: repeating-linear-gradient(45deg, #134e4a, #134e4a 3px, #0f3b38 3px, #0f3b38 6px);
}
.folded-txt { font-size: 0.68rem; color: var(--text-muted); }

/* Center Board */
.center-zone {
  position: relative;
  z-index: 6;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.7rem;
  margin: auto 0;
}

.pot-strip {
  display: inline-flex;
  align-items: baseline;
  gap: 0.5rem;
  padding: 0.35rem 1.15rem;
  border-radius: 999px;
  background: rgba(5, 16, 14, 0.85);
  border: 1.5px solid rgba(250, 204, 21, 0.5);
  box-shadow: 0 0 24px rgba(234, 179, 8, 0.22);
}
.pot-lbl { font-size: 0.66rem; font-weight: 900; letter-spacing: 0.14em; color: var(--accent-gold-soft); }
.pot-val { font-family: var(--font-display); font-size: 1.5rem; font-weight: 800; color: #fef08a; }
.side-pot-note { font-size: 0.72rem; color: #fdba74; font-weight: 700; }

.board-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.55rem;
  flex-wrap: wrap;
}
.board-slot {
  width: 92px;
  height: 132px;
  border-radius: 13px;
  border: 2px dashed rgba(255, 255, 255, 0.22);
  background: rgba(0, 0, 0, 0.16);
  display: grid;
  place-items: center;
}
.board-slot.filled { border-color: transparent; background: transparent; }
.slot-mark { font-size: 1.05rem; font-weight: 800; color: rgba(255, 255, 255, 0.2); letter-spacing: 0.1em; }

.status-ribbon {
  padding: 0.34rem 0.9rem;
  border-radius: 999px;
  background: rgba(5, 16, 14, 0.78);
  border: 1px solid rgba(255, 255, 255, 0.14);
  font-size: 0.82rem;
  font-weight: 600;
  text-align: center;
}
.status-ribbon.my-turn { border-color: rgba(234, 179, 8, 0.6); color: var(--accent-gold-soft); }

/* Dock */
.player-dock { display: flex; flex-direction: column; align-items: center; gap: 0.5rem; }

.me-strip {
  width: min(820px, 100%);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.46rem 1rem;
  border-radius: 999px;
  background: rgba(8, 22, 19, 0.9);
  border: 1.5px solid rgba(255, 255, 255, 0.12);
}
.me-strip.active { border-color: #facc15; box-shadow: 0 0 22px rgba(234, 179, 8, 0.32); }
.me-id { display: flex; align-items: center; gap: 0.55rem; }
.me-av {
  position: relative;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: linear-gradient(135deg, #ecc55e, #c8962e);
  color: #16130b;
  display: grid;
  place-items: center;
  font-weight: 900;
}
.me-name { display: flex; align-items: center; gap: 0.4rem; font-weight: 800; font-size: 0.9rem; }
.me-sub { display: block; font-size: 0.72rem; color: var(--text-muted); }
.me-chips { display: flex; flex-direction: column; align-items: flex-end; line-height: 1.1; }
.m-lbl { font-size: 0.62rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-muted); }
.m-val { display: inline-flex; align-items: center; gap: 0.35rem; font-size: 1.12rem; font-weight: 900; color: #fde047; }

.dock-main {
  width: min(880px, 100%);
  padding: 0.85rem 1.1rem;
  border-radius: 20px;
  background: rgba(5, 16, 14, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.08);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}
.hole-area { display: flex; flex-direction: column; align-items: center; gap: 0.4rem; margin: 0 auto; }
.hole-row { display: flex; gap: 0.45rem; }
.eval-pill {
  padding: 0.22rem 0.72rem;
  border-radius: 999px;
  background: rgba(251, 146, 60, 0.16);
  border: 1px solid rgba(251, 146, 60, 0.42);
  color: #fdba74;
  font-size: 0.75rem;
  font-weight: 800;
}
.folded-note { font-size: 0.8rem; color: var(--text-muted); font-style: italic; }

.bet-controls { display: flex; flex-direction: column; gap: 0.55rem; flex: 1; min-width: 260px; }
.primary-btns { display: flex; align-items: center; justify-content: center; gap: 0.5rem; flex-wrap: wrap; }
.act-btn { min-width: 102px; }

.raise-bar {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.6rem;
  flex-wrap: wrap;
}
.raise-presets { display: flex; gap: 0.3rem; }
.mini-preset {
  padding: 0.22rem 0.52rem;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.07);
  color: var(--text-main);
  font-size: 0.68rem;
  font-weight: 800;
  cursor: pointer;
}
.mini-preset:hover { border-color: #facc15; color: #fde047; }
.mini-preset.allin { border-color: rgba(251, 146, 60, 0.55); color: #fdba74; }
.raise-slider { flex: 1; min-width: 110px; max-width: 220px; accent-color: #eab308; }
.raise-val { font-size: 0.82rem; font-weight: 900; color: #fde047; min-width: 56px; text-align: right; }

/* Modals */
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 120;
  background: rgba(3, 10, 9, 0.78);
  backdrop-filter: blur(8px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
}
.modal-card {
  width: min(680px, 100%);
  padding: 1.5rem 1.65rem;
  border-color: rgba(251, 146, 60, 0.45);
  background: linear-gradient(165deg, rgba(13, 35, 30, 0.98), rgba(8, 22, 19, 0.98));
  text-align: center;
  max-height: 90dvh;
  overflow-y: auto;
}
.kicker { font-size: 0.7rem; font-weight: 800; letter-spacing: 0.14em; color: #fdba74; }
.modal-card h2 { margin: 0.25rem 0 0; font-family: var(--font-display); font-size: 1.65rem; }
.modal-sub { margin: 0.3rem 0 0.85rem; color: var(--text-muted); font-size: 0.9rem; }
.sum-board { display: flex; justify-content: center; gap: 0.35rem; margin-bottom: 1rem; flex-wrap: wrap; }

.results-list { display: flex; flex-direction: column; gap: 0.55rem; text-align: left; }
.res-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.6rem 0.85rem;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.045);
  border: 1px solid rgba(255, 255, 255, 0.09);
  flex-wrap: wrap;
}
.res-row.winner { background: rgba(234, 179, 8, 0.12); border-color: rgba(250, 204, 21, 0.48); }
.res-row.me { border-color: rgba(251, 146, 60, 0.48); }
.res-row.folded { opacity: 0.65; }
.res-name { display: flex; align-items: center; gap: 0.4rem; font-weight: 800; font-size: 0.9rem; }
.win-pill { font-size: 0.56rem; font-weight: 900; padding: 1px 6px; border-radius: 999px; background: linear-gradient(135deg, #facc15, #ca8a04); color: #16130b; }
.res-eval { font-size: 0.76rem; color: #fdba74; font-weight: 600; margin-top: 2px; }
.res-eval.muted { color: var(--text-muted); }
.res-cards { display: flex; gap: 0.3rem; }
.res-right { display: flex; flex-direction: column; align-items: flex-end; line-height: 1.15; }
.res-delta { font-weight: 900; font-size: 0.95rem; }
.res-delta.pos { color: #6ee7b7; }
.res-delta.neg { color: #fca5a5; }
.res-stack { font-size: 0.72rem; color: var(--text-muted); }

.modal-actions { margin-top: 1.25rem; display: flex; justify-content: center; gap: 0.75rem; flex-wrap: wrap; }
.wait-note { font-size: 0.88rem; color: var(--text-muted); font-style: italic; }

@media (max-width: 720px) {
  .felt-table { border-radius: 38px; border-width: 6px; padding: 0.9rem 0.65rem 1.1rem; min-height: 250px; }
  .felt-ring { inset: 10px; border-radius: 28px; }
  .board-slot { width: 58px; height: 84px; border-radius: 9px; }
  .board-slot :deep(.playing-card.size-lg) { width: 58px; height: 84px; padding: 4px; border-radius: 9px; }
  .board-slot :deep(.size-lg .rank) { font-size: 0.82rem; }
  .board-slot :deep(.size-lg .suit) { font-size: 0.76rem; }
  .board-slot :deep(.size-lg .num-pip) { font-size: 1.5rem; }
  .board-slot :deep(.size-lg .ace-pip) { font-size: 1.9rem; }
  .board-slot :deep(.size-lg .court-rank) { font-size: 1rem; }
  .opp-seat { min-width: 132px; max-width: 48%; flex: 1 1 132px; }
  .dock-main { flex-direction: column; align-items: stretch; }
  .act-btn { flex: 1 1 30%; min-width: 0; }
}
</style>
