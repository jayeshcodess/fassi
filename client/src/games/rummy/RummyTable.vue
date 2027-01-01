<script setup>
import { computed, ref, watch } from 'vue';
import { useGameStore } from '../../stores/gameStore.js';
import PlayingCard from '../../components/PlayingCard.vue';

const store = useGameStore();
const selectedIds = ref([]);
const showRules = ref(false);
const confirmDrop = ref(false);
const confirmWrongShow = ref(false);

const gs = computed(() => store.gameState);
const me = computed(() => gs.value?.me || null);
const activePlayer = computed(() => store.currentTurnPlayer);

const selectedSet = computed(() => new Set(selectedIds.value));
const singleSelectedId = computed(() => (selectedIds.value.length === 1 ? selectedIds.value[0] : null));

// Clean up stale selections whenever the hand changes
watch(
  () => me.value?.hand?.map((c) => c.id).join(',') || '',
  () => {
    const valid = new Set((me.value?.hand || []).map((c) => c.id));
    selectedIds.value = selectedIds.value.filter((id) => valid.has(id));
    confirmDrop.value = false;
    confirmWrongShow.value = false;
  },
);

const opponents = computed(() => {
  if (!gs.value || !me.value) return [];
  const total = gs.value.players.length;
  const list = [];
  for (let offset = 1; offset < total; offset += 1) {
    list.push(gs.value.players[(me.value.seatIndex + offset) % total]);
  }
  return list;
});

const goalLabel = computed(() => {
  const s = store.settings;
  if (s.mode === 'targetScore') return `Limit ${s.targetScore} pts`;
  return `Round ${gs.value?.roundNumber || 0} / ${s.maxRounds}`;
});

const statusText = computed(() => {
  if (!gs.value || !me.value) return '';
  if (me.value.dropped) {
    return me.value.dropType === 'wrongShow'
      ? 'Wrong Show (80 pts) — waiting for round to finish…'
      : `Dropped (${me.value.dropType === 'first' ? 20 : 40} pts) — waiting for round to finish…`;
  }
  if (me.value.canDraw) {
    return 'Your turn · Draw from Closed Deck or Open Pile (or Drop)';
  }
  if (me.value.canDiscard) {
    return 'Select 1 card to Discard (or Declare if your 13 cards are melded!)';
  }
  return `Waiting for ${activePlayer.value?.name || 'player'}…`;
});

const sortedRoundRows = computed(() => {
  const list = gs.value?.lastRoundSummary?.breakdown || [];
  return [...list].sort((a, b) => a.totalScore - b.totalScore);
});

const winnerText = computed(() => {
  const w = gs.value?.gameResult?.winners || [];
  if (!w.length) return '';
  if (w.length === 1) return `${w[0].name} wins!`;
  return `Tie: ${w.map((x) => x.name).join(' & ')}`;
});

function groupLabel(type) {
  switch (type) {
    case 'pure':
      return 'PURE SEQ';
    case 'impure':
      return 'IMPURE SEQ';
    case 'set':
      return 'SET';
    default:
      return 'INVALID';
  }
}

function toggleSelect(card) {
  const idx = selectedIds.value.indexOf(card.id);
  if (idx >= 0) {
    selectedIds.value.splice(idx, 1);
  } else {
    selectedIds.value.push(card.id);
  }
}

function clearSelection() {
  selectedIds.value = [];
}

function buildGroupIdArrays() {
  return (me.value?.groups || []).map((g) => g.cards.map((c) => c.id));
}

function groupSelectedIntoNew() {
  if (selectedIds.value.length === 0 || !me.value) return;
  const pick = new Set(selectedIds.value);
  const next = buildGroupIdArrays()
    .map((g) => g.filter((id) => !pick.has(id)))
    .filter((g) => g.length > 0);
  next.push([...selectedIds.value]);
  selectedIds.value = [];
  store.rummySaveGroups(next);
}

function moveSelectedToGroup(targetGroupIdx) {
  if (selectedIds.value.length === 0 || !me.value) return;
  const pick = new Set(selectedIds.value);
  const groups = buildGroupIdArrays();
  const next = groups.map((g, idx) => {
    const filtered = g.filter((id) => !pick.has(id));
    if (idx === targetGroupIdx) {
      return [...filtered, ...selectedIds.value];
    }
    return filtered;
  }).filter((g) => g.length > 0);
  selectedIds.value = [];
  store.rummySaveGroups(next);
}

async function handleDiscard() {
  if (!me.value?.canDiscard || !singleSelectedId.value) return;
  const id = singleSelectedId.value;
  selectedIds.value = [];
  await store.rummyDiscard(id);
}

async function handleDeclare(force = false) {
  if (!me.value?.canDiscard || !singleSelectedId.value) return;
  const discardId = singleSelectedId.value;
  const groupsWithoutDiscard = buildGroupIdArrays()
    .map((g) => g.filter((id) => id !== discardId))
    .filter((g) => g.length > 0);

  // Warn gently if player's current groups look incomplete before risking an 80-pt Wrong Show
  if (!force && (me.value.pureCount < 1 || me.value.seqCount < 2)) {
    confirmWrongShow.value = true;
    return;
  }
  confirmWrongShow.value = false;
  selectedIds.value = [];
  await store.rummyDeclare(discardId, groupsWithoutDiscard);
}

async function handleDrop() {
  if (!me.value?.canDrop) return;
  if (!confirmDrop.value) {
    confirmDrop.value = true;
    return;
  }
  confirmDrop.value = false;
  await store.rummyDrop();
}

function statusPill(p) {
  if (p.dropped) {
    if (p.dropType === 'wrongShow') return { label: 'WRONG SHOW · 80', cls: 'bad' };
    if (p.dropType === 'first') return { label: 'DROP · 20', cls: 'drop' };
    return { label: 'DROP · 40', cls: 'drop' };
  }
  return { label: `${p.cardCount} cards`, cls: 'ok' };
}
</script>

<template>
  <div v-if="gs" class="rm-screen">
    <!-- Top Bar -->
    <header class="top-bar">
      <div class="top-left">
        <span class="pill room">{{ gs.roomCode }}</span>
        <span class="pill game">13R Rummy</span>
        <span class="pill">{{ goalLabel }}</span>
        <span class="pill wild-pill">
          🃏 Wild Rank: <strong>{{ gs.wildRank }}</strong>
        </span>
      </div>
      <div class="top-right">
        <button type="button" class="btn btn-ghost btn-sm" @click="showRules = !showRules">
          {{ showRules ? 'Hide Rules' : 'Rules' }}
        </button>
        <button type="button" class="btn btn-danger-ghost btn-sm" @click="store.leaveRoom()">
          Leave
        </button>
      </div>
    </header>

    <Transition name="fade">
      <div v-if="showRules" class="rules-strip panel-card">
        <span><strong>3 Decks (162 cards)</strong> incl. 6 printed Jokers</span>
        <span>Need <strong>1 Pure Seq</strong> + <strong>1 more Seq</strong> + valid Sets/Seqs</span>
        <span>Sets: 3–4 same rank, <strong>distinct suits</strong></span>
        <span>Drop: <strong>20</strong> (first) / <strong>40</strong> (mid) · Cap <strong>80 pts</strong> · Lowest wins</span>
      </div>
    </Transition>

    <!-- Opponents Strip -->
    <section class="opponents-strip">
      <div
        v-for="opp in opponents"
        :key="opp.id"
        class="opp-pill"
        :class="{ active: opp.isTurn, dropped: opp.dropped }"
      >
        <div class="opp-av" :class="{ bot: opp.isBot }">
          {{ opp.isBot ? '🤖' : opp.name.slice(0, 1).toUpperCase() }}
          <span v-if="opp.isDealer" class="dealer-dot">D</span>
        </div>
        <div class="opp-info">
          <div class="opp-name">{{ opp.name }}</div>
          <div class="opp-meta">
            <span class="mini-tag" :class="statusPill(opp).cls">{{ statusPill(opp).label }}</span>
            <span class="pts">{{ opp.totalScore }} pts</span>
          </div>
        </div>
      </div>
    </section>

    <!-- Center Decks Table -->
    <main class="table-zone">
      <div class="decks-row">
        <!-- Closed Deck + tucked Wildcard Cut Joker -->
        <div class="deck-cluster">
          <div v-if="gs.wildCard" class="wild-under" title="Wildcard Cut Joker">
            <PlayingCard
              :card="gs.wildCard"
              size="sm"
              :is-wild="true"
              trump-suit="NONE"
            />
          </div>
          <button
            type="button"
            class="closed-pile"
            :class="{ drawable: me?.canDraw }"
            :disabled="!me?.canDraw"
            @click="store.rummyDrawClosed()"
          >
            <span class="cp-top">CLOSED</span>
            <span class="cp-count">{{ gs.closedCount }}</span>
            <span v-if="me?.canDraw" class="cp-hint">TAP TO DRAW</span>
          </button>
          <span class="pile-lbl">Closed Deck</span>
        </div>

        <!-- Open Discard Pile -->
        <div class="deck-cluster">
          <div
            class="open-pile-slot"
            :class="{ drawable: me?.canDraw && gs.canPickOpen }"
          >
            <PlayingCard
              v-if="gs.openTop"
              :card="gs.openTop"
              size="lg"
              :playable="Boolean(me?.canDraw && gs.canPickOpen)"
              :is-wild="Boolean(gs.openTop.isWild)"
              trump-suit="NONE"
              @select="() => me?.canDraw && gs.canPickOpen && store.rummyDrawOpen()"
            />
            <span v-else class="empty-slot">OPEN</span>
          </div>
          <span class="pile-lbl">
            Open Pile
            <span v-if="gs.openTop && !gs.canPickOpen" class="no-pick">(Joker locked)</span>
          </span>
        </div>

        <!-- Finish / Declare Slot -->
        <div class="deck-cluster">
          <button
            type="button"
            class="finish-slot"
            :class="{ ready: me?.canDiscard && singleSelectedId }"
            :disabled="!me?.canDiscard || !singleSelectedId"
            @click="handleDeclare(false)"
          >
            <span class="fs-star">★</span>
            <span class="fs-lbl">FINISH</span>
            <span class="fs-sub">
              {{ me?.canDiscard && singleSelectedId ? 'Declare!' : 'Show Slot' }}
            </span>
          </button>
          <span class="pile-lbl">Declare Slot</span>
        </div>
      </div>

      <div class="status-ribbon" :class="{ 'my-turn': me?.isMyTurn }">
        <span>{{ statusText }}</span>
        <span v-if="gs.lastAction && !me?.isMyTurn" class="last-act">· {{ gs.lastAction }}</span>
      </div>
    </main>

    <!-- Player Meld Groups Dock -->
    <footer v-if="me" class="player-dock">
      <!-- Live validation & quick tools -->
      <div class="dock-toolbar">
        <div class="live-stats">
          <span class="stat-pill" :class="{ ok: me.pureCount >= 1 }">
            Pure Seq: <strong>{{ me.pureCount }} / 1</strong>
          </span>
          <span class="stat-pill" :class="{ ok: me.seqCount >= 2 }">
            Total Seqs: <strong>{{ me.seqCount }} / 2</strong>
          </span>
          <span class="stat-pill" :class="{ ok: me.livePenalty === 0, warn: me.livePenalty > 0 }">
            Score: <strong>{{ me.livePenalty }} pts</strong>
          </span>
          <span class="stat-pill total">
            Total: <strong>{{ me.totalScore }} pts</strong>
          </span>
        </div>

        <div class="group-tools">
          <button
            type="button"
            class="btn btn-ghost btn-sm"
            :disabled="selectedIds.length === 0"
            @click="groupSelectedIntoNew()"
          >
            Group ({{ selectedIds.length }})
          </button>
          <button
            v-if="selectedIds.length > 0"
            type="button"
            class="btn btn-ghost btn-sm"
            @click="clearSelection()"
          >
            Clear
          </button>
          <button
            type="button"
            class="btn btn-teal btn-sm"
            :disabled="me.hand.length === 0"
            @click="store.rummyAutoArrange()"
          >
            Auto Arrange
          </button>
        </div>
      </div>

      <!-- Card Groups Tray -->
      <div class="groups-tray">
        <div
          v-for="(group, gIdx) in me.groups"
          :key="gIdx"
          class="meld-group"
          :class="`type-${group.type}`"
        >
          <div class="mg-head">
            <span class="mg-badge" :class="`type-${group.type}`">
              {{ group.type === 'invalid' ? '✗' : '✓' }} {{ groupLabel(group.type) }}
            </span>
            <button
              v-if="selectedIds.length > 0"
              type="button"
              class="mg-move-btn"
              @click="moveSelectedToGroup(gIdx)"
            >
              + Move
            </button>
          </div>
          <div class="mg-cards">
            <div
              v-for="(card, cIdx) in group.cards"
              :key="card.id"
              class="mg-card-slot"
              :class="{ first: cIdx === 0 }"
            >
              <PlayingCard
                :card="card"
                size="md"
                :playable="true"
                :selected="selectedSet.has(card.id)"
                :is-wild="Boolean(card.isWild)"
                trump-suit="NONE"
                @select="toggleSelect"
              />
            </div>
          </div>
        </div>
      </div>

      <!-- Action Bar -->
      <div v-if="gs.phase === 'playing' && !me.dropped" class="action-bar">
        <template v-if="me.canDraw">
          <button type="button" class="btn btn-teal" @click="store.rummyDrawClosed()">
            Draw Closed
          </button>
          <button
            type="button"
            class="btn btn-ghost"
            :disabled="!gs.canPickOpen"
            @click="store.rummyDrawOpen()"
          >
            Pick Open
          </button>
          <button
            type="button"
            class="btn btn-danger-ghost"
            @click="handleDrop()"
          >
            {{ confirmDrop ? `Confirm Drop (${me.dropPenalty} pts)` : `Drop (${me.dropPenalty} pts)` }}
          </button>
        </template>

        <template v-else-if="me.canDiscard">
          <button
            type="button"
            class="btn btn-teal"
            :disabled="!singleSelectedId"
            @click="handleDiscard()"
          >
            Discard Selected
          </button>
          <button
            type="button"
            class="btn btn-gold"
            :disabled="!singleSelectedId"
            @click="handleDeclare(false)"
          >
            Declare / Show
          </button>
          <span v-if="!singleSelectedId" class="hint-txt">
            Tap exactly 1 card to discard or declare
          </span>
        </template>
      </div>
    </footer>

    <!-- Wrong Show Confirmation Modal -->
    <Transition name="fade">
      <div v-if="confirmWrongShow" class="modal-backdrop">
        <div class="modal-card panel-card">
          <span class="kicker">WARNING · INVALID DECLARATION</span>
          <h2>Are you sure you want to Declare?</h2>
          <p class="modal-sub">
            Your current groups don't meet the requirement (<strong>1 Pure Sequence + 2nd Sequence</strong>).
            Submitting an invalid declaration costs an immediate <strong>80-point Wrong Show</strong> penalty!
          </p>
          <div class="modal-actions">
            <button type="button" class="btn btn-ghost" @click="confirmWrongShow = false">
              Keep Playing
            </button>
            <button type="button" class="btn btn-danger-ghost" @click="handleDeclare(true)">
              Declare Anyway (Risk 80)
            </button>
          </div>
        </div>
      </div>
    </Transition>

    <!-- Round End / Game Over Modal -->
    <Transition name="fade">
      <div v-if="gs.phase === 'roundEnded' || gs.phase === 'gameEnded'" class="modal-backdrop">
        <div class="modal-card panel-card result-modal">
          <template v-if="gs.phase === 'gameEnded' && gs.gameResult">
            <div class="trophy">🏆</div>
            <span class="kicker">GAME OVER · {{ gs.gameResult.roundNumber }} ROUNDS</span>
            <h2>{{ winnerText }}</h2>
            <p class="modal-sub">{{ gs.gameResult.reason }}</p>
            <table class="res-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Player</th>
                  <th>Last</th>
                  <th class="right">Total</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="row in gs.gameResult.standings"
                  :key="row.playerId"
                  :class="{
                    winner: gs.gameResult.winners.some((w) => w.id === row.playerId),
                    me: row.playerId === store.playerId,
                  }"
                >
                  <td>{{ row.rank }}</td>
                  <td class="bold">{{ row.name }}</td>
                  <td>+{{ row.lastRoundScore }}</td>
                  <td class="right bold">{{ row.totalScore }} pts</td>
                </tr>
              </tbody>
            </table>
            <div class="modal-actions">
              <button type="button" class="btn btn-ghost" @click="store.leaveRoom()">Back Home</button>
              <button v-if="store.isHost" type="button" class="btn btn-gold" @click="store.playAgain()">
                Play Again
              </button>
              <span v-else class="wait-note">Waiting for host…</span>
            </div>
          </template>

          <template v-else-if="gs.lastRoundSummary">
            <span class="kicker">ROUND {{ gs.lastRoundSummary.roundNumber }} COMPLETE</span>
            <h2>{{ gs.lastRoundSummary.winnerName }} wins the round!</h2>
            <p class="modal-sub">
              Wild Rank: <strong>{{ gs.lastRoundSummary.wildRank }}</strong>
              · Lowest cumulative points wins
            </p>

            <div class="summary-rows">
              <div
                v-for="row in sortedRoundRows"
                :key="row.playerId"
                class="sum-row"
                :class="{ winner: row.isWinner, me: row.playerId === store.playerId }"
              >
                <div class="sr-top">
                  <span class="bold">
                    {{ row.name }}
                    <span v-if="row.isWinner" class="win-pill">WINNER · 0</span>
                    <span v-else-if="row.status === 'wrongShow'" class="bad-pill">WRONG SHOW</span>
                    <span v-else-if="row.status === 'first' || row.status === 'middle'" class="drop-pill">
                      {{ row.status === 'first' ? 'FIRST DROP' : 'MIDDLE DROP' }}
                    </span>
                  </span>
                  <span class="sr-scores">
                    <span class="round-pts">+{{ row.roundScore }}</span>
                    <span class="tot-pts">{{ row.totalScore }} total</span>
                  </span>
                </div>
                <div v-if="row.groups?.length" class="sr-groups">
                  <div v-for="(g, i) in row.groups" :key="i" class="sr-group" :class="`type-${g.type}`">
                    <span class="sr-g-lbl">{{ groupLabel(g.type) }}</span>
                    <div class="sr-g-cards">
                      <PlayingCard
                        v-for="c in g.cards"
                        :key="c.id"
                        :card="c"
                        size="sm"
                        :is-wild="Boolean(c.isPrintedJoker || c.rank === gs.lastRoundSummary.wildRank)"
                        trump-suit="NONE"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div class="modal-actions">
              <button v-if="store.isHost" type="button" class="btn btn-gold" @click="store.nextRound()">
                Next Round →
              </button>
              <span v-else class="wait-note">Waiting for host to deal next round…</span>
            </div>
          </template>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.rm-screen {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  padding: 0.65rem clamp(0.55rem, 2vw, 1.3rem) 0.85rem;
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
.top-right { display: flex; align-items: center; gap: 0.45rem; flex-wrap: wrap; }

.pill {
  padding: 0.32rem 0.7rem;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 700;
  background: rgba(8, 22, 19, 0.88);
  border: 1px solid rgba(255, 255, 255, 0.12);
}
.pill.room { color: var(--accent-gold-soft); border-color: rgba(201, 161, 85, 0.38); letter-spacing: 0.14em; }
.pill.game { color: #c4b5fd; border-color: rgba(167, 139, 250, 0.45); }
.pill.wild-pill { color: #ddd6fe; border-color: rgba(167, 139, 250, 0.45); background: rgba(76, 29, 149, 0.35); }

.rules-strip {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.45rem 1.1rem;
  padding: 0.55rem 0.9rem;
  font-size: 0.76rem;
  color: var(--text-muted);
}
.rules-strip strong { color: #ddd6fe; }

.opponents-strip {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.55rem;
}
.opp-pill {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.4rem 0.72rem;
  border-radius: 12px;
  background: rgba(7, 20, 17, 0.9);
  border: 1.5px solid rgba(255, 255, 255, 0.12);
}
.opp-pill.active { border-color: #facc15; box-shadow: 0 0 18px rgba(234, 179, 8, 0.36); }
.opp-pill.dropped { opacity: 0.6; }
.opp-av {
  position: relative;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: linear-gradient(135deg, #5b21b6, #3b0764);
  border: 1.5px solid rgba(167, 139, 250, 0.55);
  display: grid;
  place-items: center;
  font-size: 0.82rem;
  font-weight: 800;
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
.opp-name { font-size: 0.8rem; font-weight: 700; }
.opp-meta { display: flex; align-items: center; gap: 0.35rem; font-size: 0.68rem; }
.mini-tag { padding: 1px 5px; border-radius: 6px; font-weight: 800; font-size: 0.6rem; }
.mini-tag.ok { background: rgba(255, 255, 255, 0.1); color: var(--text-muted); }
.mini-tag.drop { background: rgba(250, 204, 21, 0.2); color: #fde047; }
.mini-tag.bad { background: rgba(248, 113, 113, 0.22); color: #fca5a5; }
.pts { color: var(--accent-gold-soft); font-weight: 800; }

/* Table center */
.table-zone {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.85rem;
  padding: 1.1rem 1rem;
  border-radius: 26px;
  background: radial-gradient(ellipse at 50% 45%, var(--felt-light) 0%, var(--felt-base) 58%, var(--felt-dark) 100%);
  border: 6px solid #2b2114;
  box-shadow: inset 0 0 0 1.5px var(--rail-gold), 0 18px 40px rgba(0, 0, 0, 0.45);
}

.decks-row {
  display: flex;
  align-items: flex-end;
  justify-content: center;
  gap: clamp(1.2rem, 4vw, 3rem);
  flex-wrap: wrap;
}

.deck-cluster {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.4rem;
}

.wild-under {
  position: absolute;
  left: -38px;
  bottom: 34px;
  transform: rotate(-90deg);
  z-index: 1;
  pointer-events: none;
}

.closed-pile {
  position: relative;
  z-index: 2;
  width: 92px;
  height: 132px;
  border-radius: 13px;
  border: 2px solid rgba(255, 255, 255, 0.78);
  background: repeating-linear-gradient(45deg, #134e4a, #134e4a 6px, #0f3b38 6px, #0f3b38 12px);
  color: #f8fafc;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.25rem;
  box-shadow: 4px 4px 0 #0a2926, 8px 8px 0 #061c1a, 0 16px 32px rgba(0, 0, 0, 0.5);
  transition: transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease;
}
.closed-pile.drawable {
  cursor: pointer;
  border-color: #facc15;
  box-shadow: 4px 4px 0 #0a2926, 0 0 28px rgba(250, 204, 21, 0.5);
}
.closed-pile.drawable:hover { transform: translateY(-6px); }
.closed-pile:disabled { opacity: 0.9; cursor: default; }
.cp-top { font-size: 0.65rem; font-weight: 900; letter-spacing: 0.12em; color: #fde047; }
.cp-count { font-family: var(--font-display); font-size: 1.7rem; font-weight: 800; line-height: 1; }
.cp-hint { font-size: 0.52rem; font-weight: 900; letter-spacing: 0.08em; color: #6ee7b7; }

.open-pile-slot {
  width: 92px;
  height: 132px;
  border-radius: 13px;
  border: 2px dashed rgba(255, 255, 255, 0.25);
  display: grid;
  place-items: center;
}
.open-pile-slot.drawable {
  border-color: transparent;
  cursor: pointer;
}
.empty-slot { font-size: 0.72rem; color: var(--text-muted); font-weight: 800; }

.finish-slot {
  width: 92px;
  height: 132px;
  border-radius: 13px;
  border: 2px dashed rgba(250, 204, 21, 0.35);
  background: rgba(234, 179, 8, 0.08);
  color: var(--accent-gold-soft);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.25rem;
  transition: transform 0.15s ease, border-color 0.15s ease, background 0.15s ease;
}
.finish-slot.ready {
  cursor: pointer;
  border: 2px solid #facc15;
  background: rgba(234, 179, 8, 0.22);
  box-shadow: 0 0 28px rgba(250, 204, 21, 0.45);
}
.finish-slot.ready:hover { transform: translateY(-6px); }
.finish-slot:disabled { opacity: 0.7; cursor: default; }
.fs-star { font-size: 1.65rem; }
.fs-lbl { font-size: 0.68rem; font-weight: 900; letter-spacing: 0.12em; }
.fs-sub { font-size: 0.62rem; color: var(--text-muted); }

.pile-lbl { font-size: 0.72rem; font-weight: 700; color: var(--text-muted); }
.no-pick { color: #fca5a5; font-size: 0.66rem; }

.status-ribbon {
  padding: 0.35rem 0.9rem;
  border-radius: 999px;
  background: rgba(5, 16, 14, 0.78);
  border: 1px solid rgba(255, 255, 255, 0.12);
  font-size: 0.82rem;
  font-weight: 600;
  text-align: center;
}
.status-ribbon.my-turn { border-color: rgba(234, 179, 8, 0.58); color: var(--accent-gold-soft); }
.last-act { color: var(--text-muted); margin-left: 0.3rem; }

/* Player dock */
.player-dock {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.dock-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
  flex-wrap: wrap;
}
.live-stats,
.group-tools { display: flex; align-items: center; gap: 0.4rem; flex-wrap: wrap; }

.stat-pill {
  padding: 0.28rem 0.68rem;
  border-radius: 999px;
  font-size: 0.74rem;
  background: rgba(8, 22, 19, 0.88);
  border: 1px solid rgba(255, 255, 255, 0.12);
  color: var(--text-muted);
}
.stat-pill strong { color: var(--text-main); }
.stat-pill.ok { border-color: rgba(52, 211, 153, 0.45); color: #6ee7b7; }
.stat-pill.ok strong { color: #a7f3d0; }
.stat-pill.warn { border-color: rgba(248, 113, 113, 0.42); color: #fca5a5; }
.stat-pill.total strong { color: #fde047; }

.groups-tray {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: center;
  gap: 0.75rem;
  padding: 0.9rem 0.75rem 0.75rem;
  border-radius: 18px;
  background: rgba(5, 16, 14, 0.68);
  border: 1px solid rgba(255, 255, 255, 0.08);
  overflow-x: auto;
}

.meld-group {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 0.5rem 0.6rem 0.55rem;
  border-radius: 13px;
  background: rgba(255, 255, 255, 0.035);
  border: 1.5px solid rgba(255, 255, 255, 0.12);
}
.meld-group.type-pure { border-color: rgba(52, 211, 153, 0.55); background: rgba(6, 78, 59, 0.25); }
.meld-group.type-impure { border-color: rgba(45, 212, 191, 0.48); background: rgba(17, 94, 89, 0.22); }
.meld-group.type-set { border-color: rgba(250, 204, 21, 0.48); background: rgba(113, 63, 18, 0.22); }
.meld-group.type-invalid { border-color: rgba(248, 113, 113, 0.35); }

.mg-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem;
}
.mg-badge {
  font-size: 0.58rem;
  font-weight: 900;
  letter-spacing: 0.06em;
  padding: 2px 7px;
  border-radius: 999px;
}
.mg-badge.type-pure { background: rgba(52, 211, 153, 0.22); color: #6ee7b7; }
.mg-badge.type-impure { background: rgba(45, 212, 191, 0.22); color: #5eead4; }
.mg-badge.type-set { background: rgba(250, 204, 21, 0.22); color: #fde047; }
.mg-badge.type-invalid { background: rgba(248, 113, 113, 0.2); color: #fca5a5; }

.mg-move-btn {
  border: 1px dashed rgba(250, 204, 21, 0.55);
  background: rgba(234, 179, 8, 0.14);
  color: #fde047;
  font-size: 0.62rem;
  font-weight: 800;
  border-radius: 999px;
  padding: 1px 7px;
  cursor: pointer;
}

.mg-cards {
  display: flex;
  align-items: flex-end;
  padding-top: 10px;
}
.mg-card-slot { margin-left: -18px; }
.mg-card-slot.first { margin-left: 0; }

.action-bar {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.55rem;
  flex-wrap: wrap;
}
.hint-txt { font-size: 0.78rem; color: var(--text-muted); font-style: italic; }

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
  border-color: rgba(167, 139, 250, 0.45);
  background: linear-gradient(165deg, rgba(13, 35, 30, 0.98), rgba(8, 22, 19, 0.98));
  text-align: center;
  max-height: 90dvh;
  overflow-y: auto;
}
.result-modal { width: min(760px, 100%); }
.kicker { font-size: 0.7rem; font-weight: 800; letter-spacing: 0.14em; color: #c4b5fd; }
.modal-card h2 { margin: 0.25rem 0 0; font-family: var(--font-display); font-size: 1.65rem; }
.modal-sub { margin: 0.3rem 0 1rem; color: var(--text-muted); font-size: 0.9rem; }
.trophy { font-size: 2.4rem; }

.summary-rows {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  text-align: left;
}
.sum-row {
  padding: 0.65rem 0.85rem;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.09);
}
.sum-row.winner { border-color: rgba(52, 211, 153, 0.55); background: rgba(6, 78, 59, 0.24); }
.sum-row.me { border-color: rgba(167, 139, 250, 0.45); }
.sr-top { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; margin-bottom: 0.45rem; flex-wrap: wrap; }
.sr-scores { display: flex; align-items: center; gap: 0.65rem; }
.round-pts { font-weight: 900; color: #fca5a5; }
.sum-row.winner .round-pts { color: #6ee7b7; }
.tot-pts { font-size: 0.78rem; color: var(--text-muted); font-weight: 700; }

.win-pill, .bad-pill, .drop-pill {
  font-size: 0.56rem;
  font-weight: 900;
  padding: 1px 6px;
  border-radius: 999px;
  margin-left: 0.35rem;
}
.win-pill { background: rgba(52, 211, 153, 0.25); color: #6ee7b7; }
.bad-pill { background: rgba(248, 113, 113, 0.25); color: #fca5a5; }
.drop-pill { background: rgba(250, 204, 21, 0.25); color: #fde047; }

.sr-groups { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.sr-group {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  padding: 0.3rem 0.4rem;
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.24);
  border: 1px solid rgba(255, 255, 255, 0.08);
}
.sr-group.type-pure { border-color: rgba(52, 211, 153, 0.45); }
.sr-group.type-impure { border-color: rgba(45, 212, 191, 0.45); }
.sr-group.type-set { border-color: rgba(250, 204, 21, 0.45); }
.sr-g-lbl { font-size: 0.52rem; font-weight: 900; letter-spacing: 0.06em; color: var(--text-muted); }
.sr-g-cards { display: flex; gap: 2px; }

.res-table { width: 100%; border-collapse: collapse; margin-top: 0.8rem; text-align: left; font-size: 0.9rem; }
.res-table th { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-muted); padding: 0.45rem 0.4rem; border-bottom: 1px solid rgba(255, 255, 255, 0.12); }
.res-table td { padding: 0.6rem 0.4rem; border-bottom: 1px solid rgba(255, 255, 255, 0.07); }
.res-table tr.winner td { background: rgba(52, 211, 153, 0.12); }
.right { text-align: right; }
.bold { font-weight: 800; }

.modal-actions { margin-top: 1.2rem; display: flex; justify-content: center; gap: 0.75rem; flex-wrap: wrap; }
.wait-note { font-size: 0.88rem; color: var(--text-muted); font-style: italic; }

@media (max-width: 720px) {
  .wild-under { left: -24px; bottom: 26px; transform: rotate(-90deg) scale(0.8); }
  .closed-pile, .open-pile-slot, .finish-slot { width: 74px; height: 106px; }
  .mg-card-slot { margin-left: -22px; }
}
</style>
