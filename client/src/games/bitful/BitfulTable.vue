<script setup>
import { computed, onMounted, ref } from 'vue';
import { useGameStore } from '../../stores/gameStore.js';
import { getSuitMeta } from '../../utils/cards.js';
import PlayingCard from '../../components/PlayingCard.vue';

const store = useGameStore();
const boardRef = ref(null);

onMounted(() => {
  const el = boardRef.value;
  if (el && el.scrollHeight > el.clientHeight) {
    el.scrollTop = Math.max(0, (el.scrollHeight - el.clientHeight) / 2);
  }
});
const gs = computed(() => store.gameState);
const me = computed(() => store.mePlayer);
const myHand = computed(() => store.myHand);
const legalSet = computed(() => store.legalCardSet);
const activePlayer = computed(() => store.currentTurnPlayer);

const SUIT_ORDER = ['H', 'S', 'D', 'C'];
const RANKS = [
  { rank: 'A', value: 1 },
  { rank: '2', value: 2 },
  { rank: '3', value: 3 },
  { rank: '4', value: 4 },
  { rank: '5', value: 5 },
  { rank: '6', value: 6 },
  { rank: '7', value: 7 },
  { rank: '8', value: 8 },
  { rank: '9', value: 9 },
  { rank: '10', value: 10 },
  { rank: 'J', value: 11 },
  { rank: 'Q', value: 12 },
  { rank: 'K', value: 13 },
];

const isMyPlayingTurn = computed(
  () => gs.value?.phase === 'playing' && store.isMyTurn && !gs.value?.turnLocked,
);

function getCellState(suit, value) {
  const layout = gs.value?.layout;
  if (!layout) return 'empty';
  const row = layout[suit];
  if (row && row.low !== null && value >= row.low && value <= row.high) {
    return 'placed';
  }
  // Is this slot currently open to play?
  if (layout.H.low === null) {
    return suit === 'H' && value === 7 ? 'open' : 'empty';
  }
  if (row.low === null) {
    return value === 7 ? 'open' : 'empty';
  }
  if (value === row.low - 1 || value === row.high + 1) {
    return 'open';
  }
  return 'empty';
}

function canPlayFromBoard(suit, rank) {
  if (!isMyPlayingTurn.value) return false;
  return legalSet.value.has(`${rank}${suit}`);
}

function handleBoardClick(suit, rank) {
  const cardId = `${rank}${suit}`;
  if (!canPlayFromBoard(suit, rank)) return;
  store.playCard(cardId);
}

function isCardPlayable(card) {
  return isMyPlayingTurn.value && legalSet.value.has(card.id);
}

function isCardDimmed(card) {
  return isMyPlayingTurn.value && !legalSet.value.has(card.id);
}

function suitChangedBefore(idx) {
  if (idx === 0) return false;
  return myHand.value[idx].suit !== myHand.value[idx - 1].suit;
}

const goalLabel = computed(() => {
  const s = store.settings;
  if (s.mode === 'targetScore') return `Limit ${s.targetScore} pts`;
  return `Round ${gs.value?.roundNumber || 0} / ${s.maxRounds}`;
});

const statusText = computed(() => {
  if (!gs.value) return '';
  if (store.skipNotice) {
    return `${store.skipNotice.playerName} had no playable card — skipped!`;
  }
  if (gs.value.layout?.H?.low === null) {
    return isMyPlayingTurn.value
      ? 'You hold 7♥ — place it first to start the round!'
      : `Waiting for ${activePlayer.value?.name || 'player'} to open with 7♥…`;
  }
  if (isMyPlayingTurn.value) {
    const count = legalSet.value.size;
    return `Your turn · ${count} playable card${count === 1 ? '' : 's'} highlighted`;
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
</script>

<template>
  <div v-if="gs" class="bitful-screen">
    <header class="top-bar">
      <div class="top-left">
        <span class="pill room">{{ gs.roomCode }}</span>
        <span class="pill game">7♥ Bitful</span>
        <span class="pill">{{ goalLabel }}</span>
        <span class="pill hint">A=1 · J=11 · Q=12 · K=13 · Lowest wins</span>
      </div>
      <div class="top-right">
        <button type="button" class="btn btn-danger-ghost btn-sm" @click="store.leaveRoom()">
          Leave
        </button>
      </div>
    </header>

    <!-- Compact player row -->
    <section class="players-strip">
      <div
        v-for="p in gs.players"
        :key="p.id"
        class="p-pill"
        :class="{
          active: p.isTurn,
          me: p.id === store.playerId,
          skipped: store.skipNotice?.playerId === p.id,
        }"
      >
        <div class="p-av" :class="{ bot: p.isBot }">
          {{ p.isBot ? '🤖' : p.name.slice(0, 1).toUpperCase() }}
        </div>
        <div class="p-info">
          <div class="p-name">
            {{ p.id === store.playerId ? 'You' : p.name }}
            <span v-if="p.isTurn" class="turn-dot" />
          </div>
          <div class="p-meta">
            <span>{{ p.cardCount }} cards</span>
            <span class="dot-sep">·</span>
            <span class="pts">{{ p.totalScore }} pts</span>
          </div>
        </div>
      </div>
    </section>

    <!-- Status ribbon -->
    <div class="status-wrap">
      <div class="status-ribbon" :class="{ 'my-turn': isMyPlayingTurn, skipped: Boolean(store.skipNotice) }">
        <span>{{ statusText }}</span>
        <span v-if="gs.lastPlayed && !store.skipNotice" class="last-chip">
          Last: {{ gs.lastPlayed.card.rank }}{{ getSuitMeta(gs.lastPlayed.card.suit).symbol }}
          by {{ gs.lastPlayed.playerId === store.playerId ? 'You' : gs.lastPlayed.playerName.split(' ')[0] }}
        </span>
      </div>
    </div>

    <!-- Center 4-suit Sevens board -->
    <main class="board-wrap">
      <div ref="boardRef" class="sevens-board">
        <div v-for="suit in SUIT_ORDER" :key="suit" class="suit-row">
          <div class="suit-label" :class="`col-${getSuitMeta(suit).color}`">
            {{ getSuitMeta(suit).symbol }}
          </div>
          <div class="slots-track">
            <button
              v-for="r in RANKS"
              :key="`${suit}-${r.rank}`"
              type="button"
              class="slot-cell"
              :class="[
                getCellState(suit, r.value),
                `col-${getSuitMeta(suit).color}`,
                {
                  anchor: r.value === 7,
                  'mine-open': canPlayFromBoard(suit, r.rank),
                  'just-played': gs.lastPlayed?.card?.id === `${r.rank}${suit}`,
                },
              ]"
              :disabled="!canPlayFromBoard(suit, r.rank)"
              @click="handleBoardClick(suit, r.rank)"
            >
              <span class="slot-rank">{{ r.rank }}</span>
              <span class="slot-suit">{{ getSuitMeta(suit).symbol }}</span>
            </button>
          </div>
        </div>
      </div>
    </main>

    <!-- Bottom player hand -->
    <footer class="player-dock">
      <div v-if="me" class="me-bar">
        <span><strong>{{ me.cardCount }}</strong> cards remaining</span>
        <span class="hand-pts">Hand penalty if ended now: <strong>{{ gs.me.handPoints }} pts</strong></span>
      </div>

      <div class="hand-tray" :class="{ 'turn-glow': isMyPlayingTurn }">
        <div class="hand-row">
          <div
            v-for="(card, idx) in myHand"
            :key="card.id"
            class="hand-slot"
            :class="{ 'suit-gap': suitChangedBefore(idx), first: idx === 0 }"
          >
            <PlayingCard
              :card="card"
              size="md"
              :playable="isCardPlayable(card)"
              :dimmed="isCardDimmed(card)"
              @select="(c) => isCardPlayable(c) && store.playCard(c.id)"
            />
          </div>
        </div>
      </div>
    </footer>

    <!-- Round End / Game Over Modal -->
    <Transition name="fade">
      <div v-if="gs.phase === 'roundEnded' || gs.phase === 'gameEnded'" class="modal-backdrop">
        <div class="modal-card panel-card">
          <template v-if="gs.phase === 'gameEnded' && gs.gameResult">
            <div class="modal-head">
              <div class="trophy">🏆</div>
              <span class="kicker">GAME OVER · {{ gs.gameResult.roundNumber }} ROUNDS</span>
              <h2>{{ winnerText }}</h2>
              <p class="modal-sub">{{ gs.gameResult.reason }}</p>
            </div>
            <table class="res-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Player</th>
                  <th>Wins</th>
                  <th>Last</th>
                  <th class="right">Total Pts</th>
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
                  <td>{{ row.roundsWon }}</td>
                  <td>+{{ row.lastRoundScore }}</td>
                  <td class="right bold">{{ row.totalScore }}</td>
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
            <div class="modal-head">
              <span class="kicker">ROUND {{ gs.lastRoundSummary.roundNumber }} COMPLETE</span>
              <h2>{{ gs.lastRoundSummary.winnerName }} emptied their hand!</h2>
            </div>
            <table class="res-table">
              <thead>
                <tr>
                  <th>Player</th>
                  <th>Remaining Cards</th>
                  <th>Round</th>
                  <th class="right">Total</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="row in sortedRoundRows"
                  :key="row.playerId"
                  :class="{ winner: row.isWinner, me: row.playerId === store.playerId }"
                >
                  <td class="bold">
                    {{ row.name }}
                    <span v-if="row.isWinner" class="win-tag">WIN</span>
                  </td>
                  <td>
                    <span v-if="row.isWinner" class="empty-txt">0 cards!</span>
                    <span v-else class="rem-list">
                      <span
                        v-for="c in row.remainingCards"
                        :key="c.id"
                        class="rem-chip"
                        :class="`col-${getSuitMeta(c.suit).color}`"
                      >
                        {{ c.rank }}{{ getSuitMeta(c.suit).symbol }}
                      </span>
                    </span>
                  </td>
                  <td class="bold" :class="row.roundScore === 0 ? 'pos' : 'neg'">
                    {{ row.roundScore === 0 ? '0' : `+${row.roundScore}` }}
                  </td>
                  <td class="right bold">{{ row.totalScore }}</td>
                </tr>
              </tbody>
            </table>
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
.bitful-screen {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  padding: 0.7rem clamp(0.6rem, 2vw, 1.4rem) 0.7rem;
  gap: 0.55rem;
  overflow-x: hidden;
}

.top-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.top-left, .top-right { display: flex; align-items: center; gap: 0.45rem; flex-wrap: wrap; }
.pill {
  padding: 0.34rem 0.72rem;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 700;
  background: rgba(8, 22, 19, 0.85);
  border: 1px solid rgba(255, 255, 255, 0.12);
}
.pill.room { letter-spacing: 0.14em; color: var(--accent-gold-soft); border-color: rgba(201, 161, 85, 0.38); }
.pill.game { color: #fca5a5; border-color: rgba(248, 113, 113, 0.42); }
.pill.hint { color: var(--text-muted); font-weight: 600; }

/* Players strip */
.players-strip {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 0.55rem;
}
.p-pill {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.42rem 0.78rem;
  border-radius: 999px;
  background: rgba(7, 20, 17, 0.85);
  border: 1.5px solid rgba(255, 255, 255, 0.12);
  transition: all 0.18s ease;
}
.p-pill.me { border-color: rgba(45, 212, 191, 0.45); }
.p-pill.active {
  border-color: #facc15;
  background: rgba(34, 34, 10, 0.9);
  box-shadow: 0 0 18px rgba(234, 179, 8, 0.38);
}
.p-pill.skipped {
  border-color: #f87171;
  background: rgba(90, 20, 20, 0.78);
}
.p-av {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: linear-gradient(135deg, #1b6d56, #0d3e31);
  display: grid;
  place-items: center;
  font-size: 0.78rem;
  font-weight: 800;
}
.p-name { font-size: 0.8rem; font-weight: 700; display: flex; align-items: center; gap: 0.35rem; }
.turn-dot { width: 7px; height: 7px; border-radius: 50%; background: #facc15; }
.p-meta { font-size: 0.7rem; color: var(--text-muted); display: flex; align-items: center; gap: 0.25rem; }
.pts { color: var(--accent-gold-soft); font-weight: 700; }

.status-wrap { display: flex; justify-content: center; }
.status-ribbon {
  display: inline-flex;
  align-items: center;
  gap: 0.65rem;
  flex-wrap: wrap;
  justify-content: center;
  padding: 0.38rem 0.95rem;
  border-radius: 999px;
  background: rgba(5, 16, 14, 0.78);
  border: 1px solid rgba(255, 255, 255, 0.14);
  font-size: 0.84rem;
  font-weight: 600;
}
.status-ribbon.my-turn { border-color: rgba(234, 179, 8, 0.55); color: var(--accent-gold-soft); }
.status-ribbon.skipped { border-color: rgba(248, 113, 113, 0.65); color: #fecaca; }
.last-chip {
  font-size: 0.74rem;
  padding: 1px 8px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  color: var(--text-muted);
}

/* Sevens Board */
.board-wrap {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0.2rem 0;
}

.sevens-board {
  width: min(1040px, 100%);
  padding: clamp(0.75rem, 2vw, 1.35rem);
  border-radius: 26px;
  background: radial-gradient(ellipse at 50% 42%, var(--felt-light) 0%, var(--felt-base) 58%, var(--felt-dark) 100%);
  border: 7px solid #2b2114;
  box-shadow:
    inset 0 0 0 2px var(--rail-gold),
    inset 0 14px 48px rgba(0, 0, 0, 0.45),
    0 20px 55px rgba(0, 0, 0, 0.55);
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  overflow-x: auto;
}

.suit-row {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  min-width: 660px;
}

.suit-label {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.92);
  display: grid;
  place-items: center;
  font-size: 1.25rem;
  flex-shrink: 0;
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.25);
}

.col-red { color: var(--card-red); }
.col-black { color: var(--card-black); }

.slots-track {
  flex: 1;
  display: grid;
  grid-template-columns: repeat(13, minmax(0, 1fr));
  gap: 0.34rem;
}

.slot-cell {
  height: clamp(56px, 7.5vw, 76px);
  border-radius: 9px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  border: 1.5px dashed rgba(255, 255, 255, 0.14);
  background: rgba(0, 0, 0, 0.16);
  color: rgba(255, 255, 255, 0.22);
  transition: transform 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease;
}

.slot-cell:disabled {
  cursor: default;
  opacity: 1;
}

.slot-cell.anchor.empty {
  border-color: rgba(234, 179, 8, 0.34);
  background: rgba(234, 179, 8, 0.08);
  color: rgba(253, 224, 71, 0.45);
}

.slot-cell.open {
  border-style: dashed;
  border-color: rgba(255, 255, 255, 0.38);
  background: rgba(255, 255, 255, 0.08);
  color: rgba(255, 255, 255, 0.55);
}

.slot-cell.mine-open {
  border-style: solid;
  border-color: #facc15;
  background: rgba(250, 204, 21, 0.24);
  color: #fef08a;
  cursor: pointer;
  box-shadow: 0 0 14px rgba(250, 204, 21, 0.42);
}

.slot-cell.mine-open:hover {
  transform: translateY(-4px) scale(1.05);
  background: rgba(250, 204, 21, 0.36);
}

.slot-cell.placed {
  border-style: solid;
  border-color: #d7d2c6;
  background: linear-gradient(155deg, #ffffff 0%, #f5f3ec 100%);
  box-shadow: 0 6px 14px rgba(0, 0, 0, 0.32);
}

.slot-cell.placed.col-red { color: var(--card-red); }
.slot-cell.placed.col-black { color: var(--card-black); }

.slot-cell.placed.just-played {
  border-color: #facc15;
  box-shadow: 0 0 0 2px rgba(250, 204, 21, 0.65), 0 8px 20px rgba(250, 204, 21, 0.35);
}

.slot-rank { font-size: clamp(0.82rem, 1.3vw, 1.05rem); font-weight: 800; line-height: 1; }
.slot-suit { font-size: clamp(0.75rem, 1.1vw, 0.95rem); line-height: 1; }

/* Hand dock */
.player-dock {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.4rem;
}
.me-bar {
  width: min(760px, 100%);
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.82rem;
  padding: 0.32rem 0.95rem;
  border-radius: 999px;
  background: rgba(8, 22, 19, 0.85);
  border: 1px solid rgba(255, 255, 255, 0.1);
}
.hand-pts strong { color: var(--accent-gold-soft); }

.hand-tray {
  width: 100%;
  padding: 1.25rem 0.9rem 0.85rem;
  border-radius: 20px;
  background: rgba(5, 16, 14, 0.58);
  border: 1px solid rgba(255, 255, 255, 0.08);
  overflow-x: auto;
  overflow-y: hidden;
  display: flex;
  justify-content: center;
}
.hand-tray.turn-glow { border-color: rgba(234, 179, 8, 0.48); }
.hand-row { display: flex; align-items: flex-end; justify-content: center; padding: 0 12px 4px; }
.hand-slot { margin-left: -22px; transition: transform 0.14s ease; }
.hand-slot.first { margin-left: 0; }
.hand-slot.suit-gap { margin-left: -2px; }
.hand-slot:hover { z-index: 40; }

/* Modal */
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 120;
  background: rgba(3, 10, 9, 0.76);
  backdrop-filter: blur(8px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
}
.modal-card {
  width: min(640px, 100%);
  padding: 1.6rem 1.7rem;
  border-color: rgba(201, 161, 85, 0.4);
  background: linear-gradient(165deg, rgba(13, 35, 30, 0.98), rgba(8, 22, 19, 0.98));
  text-align: center;
  max-height: 90vh;
  overflow-y: auto;
}
.kicker { font-size: 0.7rem; font-weight: 800; letter-spacing: 0.14em; color: var(--accent-gold-soft); }
.modal-card h2 { margin: 0.25rem 0 0; font-family: var(--font-display); font-size: 1.6rem; }
.modal-sub { margin: 0.28rem 0 0.8rem; color: var(--text-muted); font-size: 0.9rem; }
.trophy { font-size: 2.4rem; }

.res-table { width: 100%; border-collapse: collapse; margin-top: 0.95rem; text-align: left; font-size: 0.88rem; }
.res-table th {
  font-size: 0.7rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--text-muted);
  padding: 0.45rem 0.4rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.12);
}
.res-table td { padding: 0.6rem 0.4rem; border-bottom: 1px solid rgba(255, 255, 255, 0.07); vertical-align: top; }
.res-table tr.me td { background: rgba(45, 212, 191, 0.06); }
.res-table tr.winner td { background: rgba(234, 179, 8, 0.12); }
.right { text-align: right; }
.bold { font-weight: 800; }
.pos { color: #6ee7b7; }
.neg { color: #fca5a5; }
.win-tag {
  margin-left: 0.35rem;
  font-size: 0.62rem;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(52, 211, 153, 0.22);
  color: #6ee7b7;
}
.empty-txt { color: #6ee7b7; font-weight: 700; font-size: 0.8rem; }
.rem-list { display: flex; flex-wrap: wrap; gap: 0.25rem; }
.rem-chip {
  background: #f5f3ec;
  border-radius: 5px;
  padding: 1px 5px;
  font-size: 0.72rem;
  font-weight: 800;
}
.modal-actions { margin-top: 1.25rem; display: flex; justify-content: center; gap: 0.75rem; flex-wrap: wrap; }
.wait-note { font-size: 0.88rem; color: var(--text-muted); font-style: italic; }

@media (max-width: 780px) {
  .bitful-screen {
    height: 100dvh;
    max-height: 100dvh;
    min-height: 0;
    overflow: hidden;
    padding: 0.45rem 0.5rem 0.5rem;
    gap: 0.4rem;
  }

  .top-bar {
    flex-shrink: 0;
  }

  .pill.hint { display: none; }

  .players-strip {
    flex-shrink: 0;
    gap: 0.35rem;
  }

  .status-wrap {
    flex-shrink: 0;
  }

  .p-pill {
    padding: 0.3rem 0.58rem;
    gap: 0.35rem;
  }

  .board-wrap {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    padding: 0;
  }

  /* 4 vertical columns filling all available space right down to player cards */
  .sevens-board {
    flex: 1;
    min-height: 0;
    width: 100%;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.42rem;
    padding: 0.45rem 0.5rem 0.6rem;
    border-radius: 20px;
    border-width: 5px;
    overflow-y: auto;
    overflow-x: hidden;
    -webkit-overflow-scrolling: touch;
  }

  .suit-row {
    min-width: 0;
    flex-direction: column;
    align-items: stretch;
    gap: 0.32rem;
  }

  .suit-label {
    position: sticky;
    top: 0;
    z-index: 6;
    width: 100%;
    height: 30px;
    font-size: 1.15rem;
    border-radius: 8px;
    box-shadow: 0 6px 10px -2px rgba(8, 34, 27, 0.92);
  }

  .slots-track {
    display: flex;
    flex-direction: column-reverse; /* A at bottom -> 7 middle -> K at top */
    gap: 0.28rem;
  }

  .slot-cell {
    width: 100%;
    height: 38px;
    flex-direction: row;
    gap: 0.22rem;
    border-radius: 8px;
  }

  .slot-rank { font-size: 0.86rem; }
  .slot-suit { font-size: 0.82rem; }

  .player-dock {
    flex-shrink: 0;
  }

  .me-bar {
    font-size: 0.76rem;
    padding: 0.28rem 0.75rem;
  }

  .hand-tray {
    justify-content: flex-start;
    padding: 0.75rem 0.65rem 0.65rem;
    border-radius: 16px;
  }

  .hand-row {
    padding: 0 6px 2px;
  }

  .hand-slot {
    margin-left: -20px;
  }

  .hand-slot.first {
    margin-left: 0;
  }

  .hand-slot.suit-gap {
    margin-left: -6px;
  }
}
</style>
