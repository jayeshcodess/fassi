<script setup>
import { computed, ref } from 'vue';
import { useGameStore } from '../../stores/gameStore.js';
import PlayingCard from '../../components/PlayingCard.vue';

const store = useGameStore();
const showRules = ref(false);
const dismissedSideShowKey = ref(null);

const gs = computed(() => store.gameState);
const me = computed(() => gs.value?.me || null);
const activePlayer = computed(() => store.currentTurnPlayer);

// Clockwise opponents starting after viewer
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

const isSideShowTarget = computed(
  () =>
    gs.value?.phase === 'playing' &&
    Boolean(gs.value?.pendingSideShow) &&
    gs.value.pendingSideShow.targetId === store.playerId,
);

const sideShowKey = computed(() => {
  const r = gs.value?.lastSideShowResult;
  if (!r || !r.accepted || !r.requesterHand || !r.targetHand) return null;
  return `${gs.value.handNumber}-${r.requesterId}-${r.targetId}-${r.loserId}`;
});

const showPrivateSideShowCard = computed(() => {
  if (!sideShowKey.value) return false;
  if (gs.value?.phase !== 'playing') return false;
  return dismissedSideShowKey.value !== sideShowKey.value;
});

const sortedResults = computed(() => {
  const list = gs.value?.lastHandSummary?.results || [];
  return [...list].sort((a, b) => Number(b.isWinner) - Number(a.isWinner) || b.chips - a.chips);
});

const callLabel = computed(() => {
  if (!me.value) return 'Call';
  const pay = Math.min(me.value.callAmount, me.value.chips);
  if (me.value.chips < me.value.callAmount) return `All-In (${fmt(pay)})`;
  return me.value.seen ? `Chaal (${fmt(pay)})` : `Blind (${fmt(pay)})`;
});

const showLabel = computed(() => {
  if (!me.value) return 'Show';
  const pay = Math.min(me.value.callAmount, me.value.chips);
  return `Show (${fmt(pay)})`;
});

const statusText = computed(() => {
  if (!gs.value) return '';
  if (gs.value.pendingSideShow) {
    const ps = gs.value.pendingSideShow;
    if (isSideShowTarget.value) {
      return `${ps.requesterName} challenged you to a Side Show!`;
    }
    return `Waiting for ${ps.targetName} to respond to ${ps.requesterName}'s Side Show…`;
  }
  if (gs.value.lastAction?.label && !isMyTurn.value) {
    return `${gs.value.lastAction.label} · ${activePlayer.value?.name || ''}'s turn`;
  }
  if (isMyTurn.value) {
    return me.value?.seen
      ? `Your turn (Seen) · Chaal is ${fmt(me.value.callAmount)}`
      : `Your turn (Blind) · Blind is ${fmt(me.value.callAmount)} or See Cards`;
  }
  if (me.value?.sittingOut) {
    return 'Sitting out — Rebuy chips to join the next hand!';
  }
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

function statusBadge(p) {
  if (p.sittingOut) return { label: 'SIT OUT', cls: 'sitout' };
  if (p.folded) return { label: 'PACKED', cls: 'packed' };
  if (p.allIn) return { label: 'ALL-IN', cls: 'allin' };
  if (p.seen) return { label: 'SEEN', cls: 'seen' };
  return { label: 'BLIND', cls: 'blind' };
}
</script>

<template>
  <div v-if="gs" class="tp-screen">
    <!-- Top bar -->
    <header class="top-bar">
      <div class="top-left">
        <span class="pill room">{{ gs.roomCode }}</span>
        <span class="pill game">3P Teen Patti</span>
        <span class="pill">Hand <strong>#{{ gs.handNumber }}</strong></span>
        <span class="pill">Boot <strong>{{ fmt(gs.settings.bootAmount) }}</strong></span>
        <span class="pill stake-pill">
          Stake <strong>{{ fmt(gs.stake) }}</strong>
          <span class="dim-sep">·</span>
          Chaal <strong>{{ fmt(gs.stake * 2) }}</strong>
        </span>
      </div>
      <div class="top-right">
        <button type="button" class="btn btn-ghost btn-sm" @click="showRules = !showRules">
          {{ showRules ? 'Hide Ranks' : 'Hand Ranks' }}
        </button>
        <button
          v-if="me?.canRebuy"
          type="button"
          class="btn btn-teal btn-sm"
          @click="store.tpRebuy()"
        >
          Rebuy +{{ fmt(gs.settings.startingChips) }}
        </button>
        <button type="button" class="btn btn-danger-ghost btn-sm" @click="store.leaveRoom()">
          Leave
        </button>
      </div>
    </header>

    <!-- Collapsible hand ranking reference -->
    <Transition name="fade">
      <div v-if="showRules" class="ranks-strip panel-card">
        <span><strong>1.</strong> Trail (AAA–222)</span>
        <span><strong>2.</strong> Pure Seq (AKQ &gt; A23 &gt; KQJ…)</span>
        <span><strong>3.</strong> Sequence (AKQ &gt; A23 &gt; KQJ…)</span>
        <span><strong>4.</strong> Color (Flush)</span>
        <span><strong>5.</strong> Pair</span>
        <span><strong>6.</strong> High Card</span>
      </div>
    </Transition>

    <!-- Table Arena -->
    <main class="arena-wrap">
      <div class="felt-table">
        <div class="felt-ring" />

        <!-- Opponents row inside top of felt table -->
        <section class="opponents-grid" :class="`count-${opponents.length}`">
          <div
            v-for="opp in opponents"
            :key="opp.id"
            class="opp-seat"
            :class="{
              active: opp.isTurn,
              folded: opp.folded || opp.sittingOut,
            }"
          >
            <span v-if="opp.isTurn" class="turn-badge">TURN</span>
            <div class="opp-head">
              <div class="opp-av" :class="{ bot: opp.isBot }">
                {{ opp.isBot ? '🤖' : opp.name.slice(0, 1).toUpperCase() }}
                <span v-if="opp.isDealer" class="dealer-dot" title="Dealer">D</span>
              </div>
              <div class="opp-meta">
                <div class="opp-name">{{ opp.name }}</div>
                <div class="opp-chips">
                  <span class="chip-dot" />
                  {{ fmt(opp.chips) }}
                </div>
              </div>
            </div>

            <div class="opp-badges">
              <span class="state-chip" :class="statusBadge(opp).cls">
                {{ statusBadge(opp).label }}
              </span>
              <span v-if="opp.lastMove" class="move-chip">{{ opp.lastMove }}</span>
            </div>

            <div class="opp-cards">
              <template v-if="opp.cardCount > 0 && !opp.folded && !opp.sittingOut">
                <span
                  v-for="n in opp.cardCount"
                  :key="n"
                  class="mini-card-back"
                  :class="{ seen: opp.seen }"
                />
              </template>
              <span v-else-if="opp.folded" class="packed-text">Folded</span>
              <span v-else class="packed-text">—</span>
            </div>
          </div>
        </section>

        <!-- Center Pot -->
        <div class="center-zone">
          <div class="pot-card">
            <div class="pot-chips" aria-hidden="true">
              <span class="c-stack s1" />
              <span class="c-stack s2" />
              <span class="c-stack s3" />
            </div>
            <div class="pot-info">
              <span class="pot-lbl">POT</span>
              <span class="pot-val">{{ fmt(gs.pot) }}</span>
              <span class="pot-cap">Limit {{ fmt(gs.potLimit) }}</span>
            </div>
          </div>

          <div
            class="status-ribbon"
            :class="{
              'my-turn': isMyTurn,
              challenge: isSideShowTarget,
            }"
          >
            {{ statusText }}
          </div>
        </div>
      </div>
    </main>

    <!-- Private Side Show Result Banner (only participants receive cards) -->
    <Transition name="fade">
      <div v-if="showPrivateSideShowCard && gs.lastSideShowResult" class="ss-banner-wrap">
        <div class="ss-banner panel-card">
          <div class="ss-head">
            <span class="kicker">
              PRIVATE SIDE SHOW · {{ gs.lastSideShowResult.loserName }} FOLDED
            </span>
            <button
              type="button"
              class="ss-close"
              @click="dismissedSideShowKey = sideShowKey"
            >
              Got it ×
            </button>
          </div>
          <div class="ss-hands">
            <div class="ss-side" :class="{ loser: gs.lastSideShowResult.loserId === gs.lastSideShowResult.requesterId }">
              <span class="ss-who">
                {{ gs.lastSideShowResult.requesterId === store.playerId ? 'You' : gs.lastSideShowResult.requesterName }}
                <small>{{ gs.lastSideShowResult.requesterEval?.description }}</small>
              </span>
              <div class="ss-cards">
                <PlayingCard
                  v-for="card in gs.lastSideShowResult.requesterHand"
                  :key="card.id"
                  :card="card"
                  size="sm"
                  trump-suit="NONE"
                />
              </div>
            </div>
            <span class="ss-vs">VS</span>
            <div class="ss-side" :class="{ loser: gs.lastSideShowResult.loserId === gs.lastSideShowResult.targetId }">
              <span class="ss-who">
                {{ gs.lastSideShowResult.targetId === store.playerId ? 'You' : gs.lastSideShowResult.targetName }}
                <small>{{ gs.lastSideShowResult.targetEval?.description }}</small>
              </span>
              <div class="ss-cards">
                <PlayingCard
                  v-for="card in gs.lastSideShowResult.targetHand"
                  :key="card.id"
                  :card="card"
                  size="sm"
                  trump-suit="NONE"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </Transition>

    <!-- Bottom Player Dock -->
    <footer v-if="me" class="player-dock">
      <div class="me-strip" :class="{ active: isMyTurn }">
        <div class="me-id">
          <span class="me-av">
            {{ me.name.slice(0, 1).toUpperCase() }}
            <span v-if="gs.players[gs.dealerIndex]?.id === store.playerId" class="dealer-dot">D</span>
          </span>
          <div>
            <span class="me-name">
              {{ me.name }}
              <span class="state-chip" :class="statusBadge(me).cls">
                {{ statusBadge(me).label }}
              </span>
            </span>
            <span class="me-sub">
              In pot: {{ fmt(me.handBet) }} · Won {{ me.handsWon }} hand{{ me.handsWon === 1 ? '' : 's' }}
              <template v-if="me.rebuys > 0"> · {{ me.rebuys }} rebuy{{ me.rebuys === 1 ? '' : 's' }}</template>
            </span>
          </div>
        </div>

        <div class="me-chips-box">
          <span class="m-lbl">Chips</span>
          <span class="m-val gold">
            <span class="chip-dot lg" />
            {{ fmt(me.chips) }}
          </span>
        </div>
      </div>

      <!-- Cards + Actions row -->
      <div class="dock-main">
        <div class="my-cards-area">
          <template v-if="me.hand.length === 3">
            <div class="face-up-row">
              <PlayingCard
                v-for="card in me.hand"
                :key="card.id"
                :card="card"
                size="md"
                trump-suit="NONE"
              />
            </div>
            <span v-if="me.handEval" class="hand-eval-pill">
              {{ me.handEval.description }}
            </span>
          </template>

          <template v-else-if="gs.phase === 'playing' && !me.folded && !me.sittingOut">
            <div class="blind-hand-wrap">
              <div class="blind-hand">
                <span v-for="n in 3" :key="n" class="big-card-back" />
              </div>
              <button
                v-if="me.canSeeCards"
                type="button"
                class="btn btn-gold see-btn"
                @click="store.seeCards()"
              >
                👁 See Cards
              </button>
            </div>
          </template>

          <template v-else>
            <div class="empty-hand-note">
              {{ me.sittingOut ? 'Rebuy to join next hand' : me.folded ? 'Packed for this hand' : 'Waiting for deal…' }}
            </div>
          </template>
        </div>

        <div v-if="gs.phase === 'playing'" class="action-bar">
          <button
            type="button"
            class="btn btn-danger-ghost act-btn"
            :disabled="!isMyTurn"
            @click="store.tpPack()"
          >
            Pack
          </button>

          <button
            type="button"
            class="btn btn-teal act-btn"
            :disabled="!isMyTurn"
            @click="store.tpCall()"
          >
            {{ callLabel }}
          </button>

          <button
            type="button"
            class="btn btn-gold act-btn"
            :disabled="!isMyTurn || !me.canRaise"
            @click="store.tpRaise()"
          >
            Raise ({{ fmt(me.raiseAmount) }})
          </button>

          <button
            v-if="me.canSideShow"
            type="button"
            class="btn btn-ghost act-btn ss-btn"
            @click="store.tpRequestSideShow()"
          >
            Side Show · {{ me.sideShowTargetName?.split(' ')[0] }}
          </button>

          <button
            v-if="gs.activeCount === 2"
            type="button"
            class="btn btn-gold act-btn show-btn"
            :disabled="!me.canShow"
            @click="store.tpShow()"
          >
            {{ showLabel }}
          </button>

          <button
            v-if="me.canRebuy"
            type="button"
            class="btn btn-teal act-btn"
            @click="store.tpRebuy()"
          >
            Rebuy +{{ fmt(gs.settings.startingChips) }}
          </button>
        </div>
      </div>
    </footer>

    <!-- Side Show Target Decision Modal -->
    <Transition name="fade">
      <div v-if="isSideShowTarget && gs.pendingSideShow" class="modal-backdrop">
        <div class="modal-card panel-card">
          <span class="kicker">SIDE SHOW CHALLENGE</span>
          <h2>{{ gs.pendingSideShow.requesterName }} wants a Side Show!</h2>
          <p class="modal-sub">
            If you accept, your 3 cards are compared privately against theirs — the lower hand folds (on a tie, the challenger folds).
          </p>
          <div v-if="me?.handEval" class="my-eval-preview">
            Your hand: <strong>{{ me.handEval.description }}</strong>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn btn-danger-ghost" @click="store.tpRespondSideShow(false)">
              Decline
            </button>
            <button type="button" class="btn btn-gold" @click="store.tpRespondSideShow(true)">
              Accept Side Show
            </button>
          </div>
        </div>
      </div>
    </Transition>

    <!-- Hand Result Modal -->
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
                  <span v-else-if="row.sittingOut" class="state-chip sitout">SIT OUT</span>
                  <span v-else-if="row.folded" class="state-chip packed">PACKED</span>
                </div>
                <div v-if="row.handEval" class="res-eval">{{ row.handEval.description }}</div>
                <div v-else-if="row.folded" class="res-eval muted">Hidden (packed)</div>
                <div v-else-if="row.isWinner" class="res-eval muted">Won by fold</div>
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
              @click="store.tpRebuy()"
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
.tp-screen {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  padding: 0.7rem clamp(0.6rem, 2vw, 1.4rem) 0.8rem;
  gap: 0.55rem;
  overflow-x: hidden;
  overflow-y: auto;
}

.top-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.top-left,
.top-right {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.pill {
  padding: 0.34rem 0.72rem;
  border-radius: 999px;
  font-size: 0.76rem;
  font-weight: 700;
  background: rgba(8, 22, 19, 0.85);
  border: 1px solid rgba(255, 255, 255, 0.12);
}
.pill.room {
  letter-spacing: 0.14em;
  color: var(--accent-gold-soft);
  border-color: rgba(201, 161, 85, 0.38);
}
.pill.game {
  color: #6ee7b7;
  border-color: rgba(52, 211, 153, 0.42);
}
.pill.stake-pill {
  color: #fef08a;
  border-color: rgba(234, 179, 8, 0.35);
}
.dim-sep { opacity: 0.45; margin: 0 0.25rem; }

.ranks-strip {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.45rem 1rem;
  padding: 0.55rem 0.9rem;
  font-size: 0.76rem;
  color: var(--text-muted);
}
.ranks-strip strong { color: var(--accent-gold-soft); }

/* Arena */
.arena-wrap {
  flex: 1;
  min-height: 300px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.felt-table {
  position: relative;
  width: min(1040px, 100%);
  min-height: clamp(300px, 46vh, 430px);
  border-radius: 170px;
  background: radial-gradient(ellipse at 50% 42%, var(--felt-light) 0%, var(--felt-base) 56%, var(--felt-dark) 100%);
  border: 10px solid #2b2114;
  box-shadow:
    inset 0 0 0 2px var(--rail-gold),
    inset 0 18px 60px rgba(0, 0, 0, 0.48),
    0 24px 65px rgba(0, 0, 0, 0.6);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  padding: 1.35rem clamp(1.2rem, 4vw, 3rem) 1.5rem;
  gap: 1rem;
}

.felt-ring {
  position: absolute;
  inset: 20px;
  border-radius: 150px;
  border: 1px dashed rgba(201, 161, 85, 0.22);
  pointer-events: none;
}

/* Opponents */
.opponents-grid {
  position: relative;
  z-index: 6;
  width: 100%;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.75rem;
}

.opp-seat {
  position: relative;
  min-width: 156px;
  max-width: 195px;
  padding: 0.55rem 0.72rem;
  border-radius: 14px;
  background: rgba(7, 20, 17, 0.92);
  border: 1.5px solid rgba(255, 255, 255, 0.14);
  display: flex;
  flex-direction: column;
  gap: 0.38rem;
}
.opp-seat.active {
  border-color: #facc15;
  box-shadow: 0 0 22px rgba(234, 179, 8, 0.42);
}
.opp-seat.folded { opacity: 0.62; }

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

.opp-head { display: flex; align-items: center; gap: 0.5rem; }
.opp-av {
  position: relative;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: linear-gradient(135deg, #1b6d56, #0d3e31);
  border: 1.5px solid rgba(201, 161, 85, 0.45);
  display: grid;
  place-items: center;
  font-size: 0.85rem;
  font-weight: 800;
  flex-shrink: 0;
}
.dealer-dot {
  position: absolute;
  bottom: -3px;
  right: -4px;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--accent-gold);
  color: #16130b;
  font-size: 0.55rem;
  font-weight: 900;
  display: grid;
  place-items: center;
}
.opp-name { font-size: 0.8rem; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 120px; }
.opp-chips {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.78rem;
  font-weight: 800;
  color: #fde047;
}
.chip-dot {
  display: inline-block;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: radial-gradient(circle at 35% 35%, #fef08a, #ca8a04);
  border: 1px solid #fff7;
}
.chip-dot.lg { width: 12px; height: 12px; }

.opp-badges { display: flex; align-items: center; gap: 0.3rem; flex-wrap: wrap; }
.state-chip {
  font-size: 0.58rem;
  font-weight: 900;
  letter-spacing: 0.06em;
  padding: 1px 6px;
  border-radius: 999px;
}
.state-chip.blind { background: rgba(255, 255, 255, 0.14); color: #e2e8f0; }
.state-chip.seen { background: rgba(52, 211, 153, 0.22); color: #6ee7b7; }
.state-chip.packed { background: rgba(248, 113, 113, 0.22); color: #fca5a5; }
.state-chip.allin { background: rgba(250, 204, 21, 0.25); color: #fde047; }
.state-chip.sitout { background: rgba(148, 163, 184, 0.22); color: #cbd5e1; }
.move-chip {
  font-size: 0.64rem;
  font-weight: 700;
  color: var(--text-muted);
}

.opp-cards {
  display: flex;
  align-items: center;
  gap: 3px;
  min-height: 28px;
}
.mini-card-back {
  width: 19px;
  height: 27px;
  border-radius: 4px;
  border: 1px solid rgba(255, 255, 255, 0.72);
  background: repeating-linear-gradient(45deg, #134e4a, #134e4a 3px, #0f3b38 3px, #0f3b38 6px);
}
.mini-card-back.seen {
  border-color: #34d399;
  background: repeating-linear-gradient(45deg, #065f46, #065f46 3px, #044c38 3px, #044c38 6px);
}
.packed-text { font-size: 0.7rem; color: var(--text-muted); font-style: italic; }

/* Center pot */
.center-zone {
  position: relative;
  z-index: 6;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.75rem;
  margin-top: auto;
  margin-bottom: auto;
}

.pot-card {
  display: flex;
  align-items: center;
  gap: 0.9rem;
  padding: 0.75rem 1.4rem;
  border-radius: 999px;
  background: rgba(5, 16, 14, 0.85);
  border: 2px solid rgba(250, 204, 21, 0.52);
  box-shadow: 0 0 30px rgba(234, 179, 8, 0.24), 0 12px 26px rgba(0, 0, 0, 0.45);
}
.pot-chips {
  position: relative;
  width: 34px;
  height: 30px;
}
.c-stack {
  position: absolute;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: 2.5px dashed rgba(255, 255, 255, 0.8);
  box-shadow: 0 3px 6px rgba(0, 0, 0, 0.45);
}
.c-stack.s1 { left: 0; top: 4px; background: #dc2626; }
.c-stack.s2 { left: 9px; top: 0; background: #eab308; }
.c-stack.s3 { left: 5px; top: 7px; background: #0f766e; }

.pot-info { display: flex; flex-direction: column; line-height: 1.05; }
.pot-lbl { font-size: 0.62rem; font-weight: 900; letter-spacing: 0.14em; color: var(--accent-gold-soft); }
.pot-val { font-family: var(--font-display); font-size: 1.7rem; font-weight: 800; color: #fef08a; }
.pot-cap { font-size: 0.66rem; color: var(--text-muted); }

.status-ribbon {
  padding: 0.36rem 0.9rem;
  border-radius: 999px;
  background: rgba(5, 16, 14, 0.78);
  border: 1px solid rgba(255, 255, 255, 0.14);
  font-size: 0.82rem;
  font-weight: 600;
  text-align: center;
}
.status-ribbon.my-turn { border-color: rgba(234, 179, 8, 0.6); color: var(--accent-gold-soft); }
.status-ribbon.challenge { border-color: #facc15; color: #fef08a; }

/* Private Side Show Banner */
.ss-banner-wrap { display: flex; justify-content: center; }
.ss-banner {
  width: min(680px, 100%);
  padding: 0.65rem 0.95rem;
  border-color: rgba(201, 161, 85, 0.45);
}
.ss-head { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; margin-bottom: 0.45rem; }
.ss-close {
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.08);
  color: var(--text-main);
  font-size: 0.72rem;
  font-weight: 700;
  border-radius: 999px;
  padding: 0.18rem 0.62rem;
  cursor: pointer;
}
.ss-hands {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 1rem;
  flex-wrap: wrap;
}
.ss-side { display: flex; flex-direction: column; align-items: center; gap: 0.3rem; }
.ss-side.loser { opacity: 0.6; }
.ss-who { font-size: 0.78rem; font-weight: 800; display: flex; flex-direction: column; align-items: center; }
.ss-who small { font-size: 0.68rem; color: var(--accent-gold-soft); font-weight: 600; }
.ss-cards { display: flex; gap: 0.3rem; }
.ss-vs { font-weight: 900; color: var(--accent-gold-soft); font-size: 0.85rem; }

/* Player dock */
.player-dock {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.55rem;
}

.me-strip {
  width: min(780px, 100%);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.48rem 1rem;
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

.me-chips-box { display: flex; flex-direction: column; align-items: flex-end; line-height: 1.1; }
.m-lbl { font-size: 0.62rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-muted); }
.m-val.gold {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 1.12rem;
  font-weight: 900;
  color: #fde047;
}

.dock-main {
  width: min(860px, 100%);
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

.my-cards-area {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.45rem;
  margin: 0 auto;
}
.face-up-row { display: flex; align-items: center; gap: 0.45rem; }
.hand-eval-pill {
  padding: 0.22rem 0.7rem;
  border-radius: 999px;
  background: rgba(52, 211, 153, 0.16);
  border: 1px solid rgba(52, 211, 153, 0.38);
  color: #6ee7b7;
  font-size: 0.76rem;
  font-weight: 800;
}

.blind-hand-wrap {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.85rem;
}
.blind-hand { display: flex; align-items: center; gap: 0.4rem; }
.big-card-back {
  width: 72px;
  height: 102px;
  border-radius: 10px;
  border: 2px solid rgba(255, 255, 255, 0.72);
  background: repeating-linear-gradient(
    45deg,
    #134e4a,
    #134e4a 5px,
    #0f3b38 5px,
    #0f3b38 10px
  );
  box-shadow: 0 10px 22px rgba(0, 0, 0, 0.42);
}
.see-btn { white-space: nowrap; }

.empty-hand-note {
  padding: 0.9rem 1.2rem;
  color: var(--text-muted);
  font-size: 0.86rem;
  font-style: italic;
}

.action-bar {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  flex: 1;
}
.act-btn { min-width: 108px; }
.ss-btn { border-color: rgba(250, 204, 21, 0.45); color: #fef08a; }
.show-btn { background: linear-gradient(135deg, #facc15, #d97706); }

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
  width: min(560px, 100%);
  padding: 1.5rem 1.65rem;
  border-color: rgba(201, 161, 85, 0.42);
  background: linear-gradient(165deg, rgba(13, 35, 30, 0.98), rgba(8, 22, 19, 0.98));
  text-align: center;
  max-height: 90dvh;
  overflow-y: auto;
}
.result-modal { width: min(680px, 100%); }
.kicker { font-size: 0.7rem; font-weight: 800; letter-spacing: 0.14em; color: var(--accent-gold-soft); }
.modal-card h2 { margin: 0.25rem 0 0; font-family: var(--font-display); font-size: 1.65rem; }
.modal-sub { margin: 0.35rem 0 1rem; color: var(--text-muted); font-size: 0.9rem; }
.my-eval-preview {
  display: inline-block;
  margin-bottom: 0.85rem;
  padding: 0.35rem 0.8rem;
  border-radius: 999px;
  background: rgba(52, 211, 153, 0.14);
  border: 1px solid rgba(52, 211, 153, 0.35);
  color: #6ee7b7;
  font-size: 0.84rem;
}

.results-list {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  margin-top: 0.5rem;
  text-align: left;
}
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
.res-row.winner {
  background: rgba(234, 179, 8, 0.12);
  border-color: rgba(250, 204, 21, 0.48);
}
.res-row.me { border-color: rgba(45, 212, 191, 0.45); }
.res-row.folded { opacity: 0.68; }
.res-name { display: flex; align-items: center; gap: 0.4rem; font-weight: 800; font-size: 0.9rem; }
.win-pill {
  font-size: 0.58rem;
  font-weight: 900;
  padding: 1px 6px;
  border-radius: 999px;
  background: linear-gradient(135deg, #facc15, #ca8a04);
  color: #16130b;
}
.res-eval { font-size: 0.76rem; color: #6ee7b7; font-weight: 600; margin-top: 2px; }
.res-eval.muted { color: var(--text-muted); }
.res-cards { display: flex; gap: 0.3rem; }
.res-right { display: flex; flex-direction: column; align-items: flex-end; line-height: 1.15; }
.res-delta { font-weight: 900; font-size: 0.95rem; }
.res-delta.pos { color: #6ee7b7; }
.res-delta.neg { color: #fca5a5; }
.res-stack { font-size: 0.72rem; color: var(--text-muted); }

.modal-actions {
  margin-top: 1.25rem;
  display: flex;
  justify-content: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}
.wait-note { font-size: 0.88rem; color: var(--text-muted); font-style: italic; }

@media (max-width: 720px) {
  .felt-table {
    border-radius: 40px;
    border-width: 6px;
    padding: 0.9rem 0.65rem 1.1rem;
    min-height: 250px;
  }
  .felt-ring { inset: 10px; border-radius: 30px; }
  .opp-seat { min-width: 136px; max-width: 48%; flex: 1 1 136px; }
  .big-card-back { width: 54px; height: 78px; }
  .blind-hand-wrap { flex-direction: column; gap: 0.55rem; }
  .dock-main { flex-direction: column; align-items: stretch; }
  .act-btn { flex: 1 1 44%; min-width: 0; }
}
</style>
