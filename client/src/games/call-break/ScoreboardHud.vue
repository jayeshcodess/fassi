<script setup>
import { computed } from 'vue';

const props = defineProps({
  players: {
    type: Array,
    default: () => [],
  },
  myPlayerId: {
    type: String,
    default: '',
  },
  roundNumber: {
    type: Number,
    default: 0,
  },
  settings: {
    type: Object,
    required: true,
  },
  open: {
    type: Boolean,
    default: false,
  },
  roundHistory: {
    type: Array,
    default: () => [],
  },
});

const emit = defineEmits(['toggle']);

const sortedPlayers = computed(() =>
  [...props.players].sort((a, b) => b.totalScore - a.totalScore),
);

const goalLabel = computed(() => {
  if (props.settings.mode === 'maxRounds') {
    return `Round ${props.roundNumber} / ${props.settings.maxRounds}`;
  }
  return `Target ${props.settings.targetScore} pts`;
});
</script>

<template>
  <div class="hud-wrap">
    <!-- Compact always-visible pill bar -->
    <button
      type="button"
      class="hud-toggle"
      @click="emit('toggle')"
      :aria-expanded="open"
    >
      <span class="goal-chip">{{ goalLabel }}</span>
      <span class="divider">|</span>
      <span class="scores-preview">
        <span
          v-for="p in players"
          :key="p.id"
          class="preview-item"
          :class="{ me: p.id === myPlayerId }"
        >
          <span class="p-name">{{ p.name.split(' ')[0] }}</span>
          <span class="p-stat">{{ p.tricksWon }}/{{ p.bid ?? '–' }}</span>
          <span class="p-score" :class="{ neg: p.totalScore < 0 }">{{ p.totalScore }}</span>
        </span>
      </span>
      <span class="caret">{{ open ? '▴' : '▾' }}</span>
    </button>

    <!-- Collapsible detailed drawer -->
    <Transition name="pop">
      <div v-if="open" class="hud-drawer panel-card">
        <div class="drawer-head">
          <h4>Scoreboard</h4>
          <span class="drawer-goal">{{ goalLabel }}</span>
        </div>

        <table class="score-table">
          <thead>
            <tr>
              <th>Player</th>
              <th>Bid</th>
              <th>Won</th>
              <th class="right">Total</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(p, idx) in sortedPlayers"
              :key="p.id"
              :class="{ me: p.id === myPlayerId }"
            >
              <td class="name-cell">
                <span class="rank-dot">{{ idx + 1 }}</span>
                <span>{{ p.name }}</span>
                <span v-if="p.id === myPlayerId" class="you-tag">You</span>
              </td>
              <td>{{ p.bid ?? '—' }}</td>
              <td>
                <span
                  class="won-pill"
                  :class="{
                    met: p.bid !== null && p.tricksWon >= p.bid,
                  }"
                >
                  {{ p.tricksWon }} / {{ p.bid ?? '–' }}
                </span>
              </td>
              <td class="right total-cell" :class="{ neg: p.totalScore < 0 }">
                {{ p.totalScore }}
              </td>
            </tr>
          </tbody>
        </table>

        <div v-if="roundHistory.length > 0" class="history-section">
          <h5>Recent Rounds</h5>
          <div class="history-list">
            <div
              v-for="r in [...roundHistory].reverse().slice(0, 4)"
              :key="r.roundNumber"
              class="history-row"
            >
              <span class="h-round">R{{ r.roundNumber }}</span>
              <div class="h-items">
                <span v-for="b in r.breakdown" :key="b.playerId" class="h-chip">
                  {{ b.name.split(' ')[0] }}:
                  <strong :class="b.roundScore < 0 ? 'neg' : 'pos'">
                    {{ b.roundScore > 0 ? `+${b.roundScore}` : b.roundScore }}
                  </strong>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.hud-wrap {
  position: relative;
  z-index: 40;
}

.hud-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.65rem;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(8, 22, 19, 0.85);
  color: var(--text-main);
  padding: 0.42rem 0.85rem;
  border-radius: 999px;
  backdrop-filter: blur(12px);
  font-size: 0.78rem;
  transition: border-color 0.16s ease, background 0.16s ease;
  max-width: min(680px, 68vw);
  overflow: hidden;
}

.hud-toggle:hover {
  border-color: rgba(234, 179, 8, 0.45);
  background: rgba(12, 32, 27, 0.92);
}

.goal-chip {
  font-weight: 700;
  color: var(--accent-gold-soft);
  white-space: nowrap;
}

.divider {
  color: rgba(255, 255, 255, 0.18);
}

.scores-preview {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  overflow-x: auto;
  scrollbar-width: none;
}

.scores-preview::-webkit-scrollbar {
  display: none;
}

.preview-item {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  white-space: nowrap;
  color: var(--text-muted);
}

.preview-item.me {
  color: var(--text-main);
}

.p-name {
  font-weight: 600;
}

.p-stat {
  font-size: 0.72rem;
  padding: 1px 5px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.08);
}

.p-score {
  font-weight: 800;
  color: #6ee7b7;
}

.p-score.neg {
  color: #fca5a5;
}

.caret {
  color: var(--text-muted);
  font-size: 0.72rem;
}

.hud-drawer {
  position: absolute;
  top: calc(100% + 10px);
  right: 0;
  width: min(390px, calc(100vw - 24px));
  padding: 1rem 1.15rem;
  border-radius: 16px;
}

.drawer-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.7rem;
}

.drawer-head h4 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.05rem;
}

.drawer-goal {
  font-size: 0.76rem;
  font-weight: 700;
  color: var(--accent-gold-soft);
}

.score-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.84rem;
}

.score-table th {
  text-align: left;
  font-size: 0.7rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--text-muted);
  padding: 0.35rem 0.25rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
}

.score-table td {
  padding: 0.52rem 0.25rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}

.score-table tr.me td {
  background: rgba(45, 212, 191, 0.07);
}

.right {
  text-align: right;
}

.name-cell {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  font-weight: 600;
}

.rank-dot {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.1);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.68rem;
  font-weight: 800;
  color: var(--accent-gold-soft);
}

.you-tag {
  font-size: 0.64rem;
  padding: 1px 5px;
  border-radius: 999px;
  background: rgba(45, 212, 191, 0.18);
  color: #5eead4;
}

.won-pill {
  font-size: 0.78rem;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.07);
}

.won-pill.met {
  background: rgba(52, 211, 153, 0.18);
  color: #6ee7b7;
}

.total-cell {
  font-weight: 800;
  color: #6ee7b7;
}

.total-cell.neg {
  color: #fca5a5;
}

.history-section {
  margin-top: 0.85rem;
  padding-top: 0.7rem;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}

.history-section h5 {
  margin: 0 0 0.45rem;
  font-size: 0.72rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--text-muted);
}

.history-list {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.history-row {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  font-size: 0.76rem;
}

.h-round {
  font-weight: 800;
  color: var(--accent-gold-soft);
  min-width: 24px;
}

.h-items {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem 0.6rem;
  color: var(--text-muted);
}

.pos {
  color: #6ee7b7;
}

.neg {
  color: #fca5a5;
}

@media (max-width: 820px) {
  .scores-preview,
  .divider {
    display: none;
  }
}
</style>
