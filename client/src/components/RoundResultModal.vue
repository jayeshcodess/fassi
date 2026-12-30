<script setup>
import { computed } from 'vue';

const props = defineProps({
  phase: {
    type: String,
    required: true, // 'roundEnded' | 'gameEnded'
  },
  roundSummary: {
    type: Object,
    default: null,
  },
  gameResult: {
    type: Object,
    default: null,
  },
  isHost: {
    type: Boolean,
    default: false,
  },
  myPlayerId: {
    type: String,
    default: '',
  },
});

const emit = defineEmits(['nextRound', 'playAgain', 'leaveRoom']);

const isGameOver = computed(() => props.phase === 'gameEnded' && Boolean(props.gameResult));

const activeRows = computed(() => {
  const list = props.roundSummary?.breakdown || props.gameResult?.lastRound?.breakdown || [];
  return [...list].sort((a, b) => b.totalScore - a.totalScore);
});

const winnerText = computed(() => {
  if (!props.gameResult?.winners?.length) return '';
  if (props.gameResult.winners.length === 1) {
    return `${props.gameResult.winners[0].name} wins!`;
  }
  return `Tie: ${props.gameResult.winners.map((w) => w.name).join(' & ')}`;
});

const settingsGoalText = computed(() => {
  const s = props.roundSummary?.settings;
  if (!s) return '';
  if (s.mode === 'maxRounds') {
    return `Round ${props.roundSummary.roundNumber} of ${s.maxRounds}`;
  }
  return `First to ${s.targetScore} pts`;
});
</script>

<template>
  <div class="modal-backdrop">
    <div class="modal-card panel-card">
      <template v-if="isGameOver">
        <div class="trophy-banner">
          <div class="trophy-icon">🏆</div>
          <span class="kicker">GAME OVER · {{ gameResult.roundNumber }} ROUNDS</span>
          <h2 class="modal-title">{{ winnerText }}</h2>
          <p class="modal-sub">{{ gameResult.reason }}</p>
        </div>

        <table class="result-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Player</th>
              <th>Last Round</th>
              <th class="right">Final Score</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in gameResult.standings"
              :key="row.playerId"
              :class="{
                winner: gameResult.winners.some((w) => w.id === row.playerId),
                me: row.playerId === myPlayerId,
              }"
            >
              <td class="rank-cell">{{ row.rank }}</td>
              <td class="player-cell">
                {{ row.name }}
                <span v-if="row.playerId === myPlayerId" class="you-pill">You</span>
              </td>
              <td>
                <span :class="row.lastRoundScore < 0 ? 'neg' : 'pos'">
                  {{ row.lastRoundScore > 0 ? `+${row.lastRoundScore}` : row.lastRoundScore }}
                </span>
                <span class="mini-detail">({{ row.tricksWon }}/{{ row.bid }})</span>
              </td>
              <td class="right total-score" :class="{ neg: row.totalScore < 0 }">
                {{ row.totalScore }}
              </td>
            </tr>
          </tbody>
        </table>

        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" @click="emit('leaveRoom')">
            Back to Home
          </button>
          <button
            v-if="isHost"
            type="button"
            class="btn btn-gold"
            @click="emit('playAgain')"
          >
            Play Again
          </button>
          <span v-else class="wait-note">Waiting for host to start a rematch…</span>
        </div>
      </template>

      <template v-else-if="roundSummary">
        <div class="round-head">
          <span class="kicker">ROUND {{ roundSummary.roundNumber }} COMPLETE</span>
          <h2 class="modal-title">Round Breakdown</h2>
          <p class="modal-sub">{{ settingsGoalText }}</p>
        </div>

        <table class="result-table">
          <thead>
            <tr>
              <th>Player</th>
              <th>Bid</th>
              <th>Won</th>
              <th>Round</th>
              <th class="right">Total</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in activeRows"
              :key="row.playerId"
              :class="{ me: row.playerId === myPlayerId }"
            >
              <td class="player-cell">
                {{ row.name }}
                <span v-if="row.playerId === myPlayerId" class="you-pill">You</span>
              </td>
              <td>{{ row.bid }}</td>
              <td>
                <span class="status-pill" :class="row.status">
                  {{ row.tricksWon }}
                  <template v-if="row.status === 'exact'">✓</template>
                  <template v-else-if="row.status === 'over'">+{{ row.tricksWon - row.bid }}</template>
                  <template v-else>✗</template>
                </span>
              </td>
              <td class="round-pts" :class="row.roundScore < 0 ? 'neg' : 'pos'">
                {{ row.roundScore > 0 ? `+${row.roundScore}` : row.roundScore }}
              </td>
              <td class="right total-score" :class="{ neg: row.totalScore < 0 }">
                {{ row.totalScore }}
              </td>
            </tr>
          </tbody>
        </table>

        <div class="scoring-legend">
          <span><strong>Exact:</strong> bid × 10</span>
          <span><strong>Over:</strong> bid × 10 + extra</span>
          <span><strong>Missed:</strong> −(bid × 10)</span>
        </div>

        <div class="modal-actions">
          <button
            v-if="isHost"
            type="button"
            class="btn btn-gold"
            @click="emit('nextRound')"
          >
            Next Round →
          </button>
          <span v-else class="wait-note">Waiting for host to deal the next round…</span>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 120;
  background: rgba(3, 10, 9, 0.72);
  backdrop-filter: blur(8px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
}

.modal-card {
  width: min(560px, 100%);
  padding: 1.65rem 1.75rem;
  border: 1px solid rgba(201, 161, 85, 0.38);
  background: linear-gradient(165deg, rgba(13, 35, 30, 0.98) 0%, rgba(8, 22, 19, 0.98) 100%);
}

.trophy-banner,
.round-head {
  text-align: center;
  margin-bottom: 1.25rem;
}

.trophy-icon {
  font-size: 2.5rem;
  margin-bottom: 0.2rem;
}

.kicker {
  display: inline-block;
  font-size: 0.7rem;
  font-weight: 800;
  letter-spacing: 0.14em;
  color: var(--accent-gold-soft);
  margin-bottom: 0.25rem;
}

.modal-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.75rem;
  font-weight: 700;
}

.modal-sub {
  margin: 0.28rem 0 0;
  color: var(--text-muted);
  font-size: 0.9rem;
}

.result-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.9rem;
}

.result-table th {
  text-align: left;
  font-size: 0.72rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--text-muted);
  padding: 0.5rem 0.45rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.12);
}

.result-table td {
  padding: 0.68rem 0.45rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.07);
}

.result-table tr.me td {
  background: rgba(45, 212, 191, 0.06);
}

.result-table tr.winner td {
  background: rgba(234, 179, 8, 0.12);
}

.right {
  text-align: right;
}

.rank-cell {
  font-weight: 800;
  color: var(--accent-gold-soft);
}

.player-cell {
  font-weight: 600;
}

.you-pill {
  margin-left: 0.35rem;
  font-size: 0.66rem;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(45, 212, 191, 0.18);
  color: #5eead4;
}

.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 2px 8px;
  border-radius: 8px;
  font-size: 0.8rem;
  font-weight: 700;
}

.status-pill.exact {
  background: rgba(52, 211, 153, 0.18);
  color: #6ee7b7;
}

.status-pill.over {
  background: rgba(45, 212, 191, 0.18);
  color: #5eead4;
}

.status-pill.failed {
  background: rgba(248, 113, 113, 0.18);
  color: #fca5a5;
}

.round-pts,
.total-score {
  font-weight: 800;
}

.pos {
  color: #6ee7b7;
}

.neg {
  color: #fca5a5;
}

.mini-detail {
  margin-left: 0.35rem;
  font-size: 0.78rem;
  color: var(--text-muted);
}

.scoring-legend {
  margin-top: 0.9rem;
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 0.85rem;
  font-size: 0.75rem;
  color: var(--text-muted);
}

.scoring-legend strong {
  color: var(--text-main);
}

.modal-actions {
  margin-top: 1.35rem;
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.wait-note {
  font-size: 0.88rem;
  color: var(--text-muted);
  font-style: italic;
}
</style>
