<script setup>
import { computed, ref } from 'vue';
import { useGameStore } from '../../stores/gameStore.js';
import { getSuitMeta } from '../../utils/cards.js';
import PlayingCard from '../../components/PlayingCard.vue';

const store = useGameStore();
const dismissedSwapRound = ref(null);
const gs = computed(() => store.gameState);
const me = computed(() => store.mePlayer);
const myHand = computed(() => store.myHand);
const legalSet = computed(() => store.legalCardSet);
const activePlayer = computed(() => store.currentTurnPlayer);

const trumpMeta = computed(() => (gs.value?.trumpSuit ? getSuitMeta(gs.value.trumpSuit) : null));
const ledSuitMeta = computed(() => (gs.value?.ledSuit ? getSuitMeta(gs.value.ledSuit) : null));

const SUIT_OPTIONS = [
  { suit: 'S', symbol: '♠', name: 'Spades', color: 'black' },
  { suit: 'H', symbol: '♥', name: 'Hearts', color: 'red' },
  { suit: 'D', symbol: '♦', name: 'Diamonds', color: 'red' },
  { suit: 'C', symbol: '♣', name: 'Clubs', color: 'black' },
];

// Always 2 opponents in 5-3-2
const opponents = computed(() => {
  if (!gs.value || !me.value) return [];
  const total = gs.value.players.length;
  const list = [];
  for (let offset = 1; offset < total; offset += 1) {
    list.push(gs.value.players[(me.value.seatIndex + offset) % total]);
  }
  return list;
});

const isMyPlayingTurn = computed(
  () => gs.value?.phase === 'playing' && store.isMyTurn && !gs.value?.trickLocked,
);

const isPuller = computed(
  () => gs.value?.phase === 'pulling' && gs.value?.activePull?.pullerId === store.playerId,
);

const isVictim = computed(
  () => gs.value?.phase === 'pulling' && gs.value?.activePull?.victimId === store.playerId,
);

const myCompletedSwaps = computed(() =>
  (gs.value?.completedPullsThisRound || []).filter(
    (s) =>
      (s.pullerId === store.playerId || s.victimId === store.playerId) &&
      s.pulledCard &&
      s.returnedCard,
  ),
);

const showSwapSummary = computed(
  () =>
    gs.value?.phase === 'playing' &&
    gs.value?.trickNumber <= 1 &&
    myCompletedSwaps.value.length > 0 &&
    dismissedSwapRound.value !== gs.value?.roundNumber,
);

const isTrumpChooser = computed(
  () => gs.value?.phase === 'trumpSelect' && store.isMyTurn,
);

function isCardPlayable(card) {
  if (!isMyPlayingTurn.value) return false;
  return legalSet.value.has(card.id);
}

function isCardDimmed(card) {
  if (!isMyPlayingTurn.value) return false;
  return !legalSet.value.has(card.id);
}

function suitChangedBefore(idx) {
  if (idx === 0) return false;
  return myHand.value[idx].suit !== myHand.value[idx - 1].suit;
}

function getFanStyle(idx, total) {
  const spread = total <= 5 ? 3 : 2;
  const center = (total - 1) / 2;
  const deg = (idx - center) * spread;
  const liftY = Math.abs(idx - center) * Math.abs(idx - center) * 0.7;
  return {
    transform: `rotate(${deg.toFixed(2)}deg) translateY(${liftY.toFixed(1)}px)`,
    zIndex: idx + 1,
  };
}

function formatDelta(val) {
  if (val > 0) return `+${val}`;
  return String(val);
}

const sortedRoundRows = computed(() => {
  const list = gs.value?.lastRoundSummary?.breakdown || [];
  return [...list].sort((a, b) => b.totalScore - a.totalScore);
});

const winnerText = computed(() => {
  const w = gs.value?.gameResult?.winners || [];
  if (!w.length) return '';
  if (w.length === 1) return `${w[0].name} wins!`;
  return `Tie: ${w.map((x) => x.name).join(' & ')}`;
});

const statusText = computed(() => {
  if (!gs.value) return '';
  if (gs.value.phase === 'trumpSelect') {
    return isTrumpChooser.value
      ? 'Pick the Trump suit from your first 5 cards'
      : `${activePlayer.value?.name || 'Player'} (Target 5) is choosing trump…`;
  }
  if (gs.value.phase === 'pulling' && gs.value.activePull) {
    const ap = gs.value.activePull;
    if (isPuller.value) {
      return ap.stage === 'pick'
        ? `Pull 1 blind card from ${ap.victimName}`
        : `Return 1 card from your hand to ${ap.victimName}`;
    }
    return ap.stage === 'pick'
      ? `${ap.pullerName} is pulling a card from ${ap.victimName}…`
      : `${ap.pullerName} is returning a card to ${ap.victimName}…`;
  }
  if (gs.value.trickLocked && store.lastTrickBanner) {
    return `${store.lastTrickBanner.winnerName} wins Trick ${store.lastTrickBanner.trickNumber}!`;
  }
  if (isMyPlayingTurn.value) {
    if (!gs.value.ledSuit) return 'Your turn · Lead any card';
    const hasLed = myHand.value.some((c) => c.suit === gs.value.ledSuit);
    if (hasLed) return `Play a ${ledSuitMeta.value.name} (${ledSuitMeta.value.symbol}) card`;
    return `Void in ${ledSuitMeta.value.name} · Play trump or discard`;
  }
  return `Waiting for ${activePlayer.value?.name || 'player'}…`;
});
</script>

<template>
  <div v-if="gs" class="ftt-screen">
    <header class="top-bar">
      <div class="top-left">
        <span class="pill room">{{ gs.roomCode }}</span>
        <span class="pill game">5-3-2</span>
        <span v-if="trumpMeta" class="pill trump" :class="`col-${trumpMeta.color}`">
          Trump: {{ trumpMeta.symbol }} {{ trumpMeta.name }}
        </span>
        <span v-else class="pill trump-wait">Trump: TBD</span>
        <span class="pill">Round <strong>{{ gs.roundNumber }}</strong> / {{ gs.settings.maxRounds }}</span>
        <span v-if="gs.phase === 'playing'" class="pill">
          Trick <strong>{{ gs.trickNumber }}</strong> / 10
        </span>
      </div>
      <div class="top-right">
        <button type="button" class="btn btn-danger-ghost btn-sm" @click="store.leaveRoom()">
          Leave
        </button>
      </div>
    </header>

    <main class="arena-wrap">
      <!-- Mobile-only opponent strip so seats never overlap cards -->
      <div class="mobile-opponents" aria-label="Opponents">
        <div
          v-for="opp in opponents"
          :key="`mob-${opp.id}`"
          class="mob-opp-card"
          :class="{ active: opp.isTurn }"
        >
          <span class="mob-name">
            {{ opp.name.replace(' (Bot)', '') }}
            <span v-if="opp.isDealer" class="mob-d" title="Dealer">D</span>
          </span>
          <div class="mob-meta">
            <span class="target-chip">T{{ opp.target }}</span>
            <span class="won-chip">W{{ opp.tricksWon }}</span>
            <span class="score-chip" :class="{ neg: opp.totalScore < 0, pos: opp.totalScore > 0 }">
              {{ formatDelta(opp.totalScore) }}
            </span>
          </div>
        </div>
      </div>

      <!-- Highlighted Trump Card beside the table -->
      <aside
        class="trump-side-card"
        :class="[
          trumpMeta ? `col-${trumpMeta.color}` : 'pending',
          { set: Boolean(trumpMeta) },
        ]"
        :aria-label="trumpMeta ? `Trump suit is ${trumpMeta.name}` : 'Trump suit not selected yet'"
      >
        <span class="trump-ribbon">{{ trumpMeta ? 'TRUMP' : 'SELECT' }}</span>
        <div class="trump-card-face">
          <template v-if="trumpMeta">
            <span class="tc-corner top">{{ trumpMeta.symbol }}</span>
            <span class="tc-center">{{ trumpMeta.symbol }}</span>
            <span class="tc-name">{{ trumpMeta.name }}</span>
            <span class="tc-corner bot">{{ trumpMeta.symbol }}</span>
          </template>
          <template v-else>
            <span class="tc-q">?</span>
            <span class="tc-name">Trump</span>
          </template>
        </div>
        <span v-if="trumpMeta" class="trump-caller-note">
          <span class="tc-mob-suit">{{ trumpMeta.name }} · </span>Called by {{ gs.players[gs.trumpCallerIndex]?.id === store.playerId ? 'You' : gs.players[gs.trumpCallerIndex]?.name?.split(' ')[0] }}
        </span>
      </aside>

      <div class="felt-table">
        <div class="felt-ring" />

        <!-- Two opponents seated top-left and top-right -->
        <div
          v-for="(opp, idx) in opponents"
          :key="opp.id"
          class="opp-seat"
          :class="[idx === 0 ? 'left' : 'right', { active: opp.isTurn }]"
        >
          <span v-if="opp.isTurn" class="turn-badge">TURN</span>
          <div class="seat-top">
            <div class="seat-av" :class="{ bot: opp.isBot }">
              {{ opp.isBot ? '🤖' : opp.name.slice(0, 1).toUpperCase() }}
              <span v-if="opp.isDealer" class="dealer-dot" title="Dealer">D</span>
            </div>
            <div class="seat-meta">
              <div class="seat-name">{{ opp.name }}</div>
              <div class="seat-stats">
                <span class="target-chip">Target {{ opp.target }}</span>
                <span class="won-chip">Won {{ opp.tricksWon }}</span>
                <span class="score-chip" :class="{ neg: opp.totalScore < 0, pos: opp.totalScore > 0 }">
                  {{ formatDelta(opp.totalScore) }}
                </span>
              </div>
            </div>
          </div>
          <div class="card-backs">
            <span
              v-for="n in Math.min(opp.cardCount, 5)"
              :key="n"
              class="card-back"
              :style="{ marginLeft: n === 1 ? '0' : '-11px' }"
            />
            <span class="count-num">{{ opp.cardCount }}</span>
          </div>
        </div>

        <!-- Center play area -->
        <div class="center-zone">
          <div class="status-ribbon" :class="{ 'my-turn': store.isMyTurn, winner: Boolean(store.lastTrickBanner) }">
            <span v-if="ledSuitMeta" class="led-chip" :class="`col-${ledSuitMeta.color}`">
              Led: {{ ledSuitMeta.symbol }}
            </span>
            <span>{{ statusText }}</span>
          </div>

          <!-- Trump selection panel -->
          <div v-if="gs.phase === 'trumpSelect'" class="trump-box panel-card">
            <template v-if="isTrumpChooser">
              <span class="kicker">YOU HAVE TARGET 5 · FIRST 5 CARDS</span>
              <h3>Choose the Trump Suit</h3>
              <div class="suit-grid">
                <button
                  v-for="opt in SUIT_OPTIONS"
                  :key="opt.suit"
                  type="button"
                  class="suit-btn"
                  :class="`col-${opt.color}`"
                  @click="store.selectTrump(opt.suit)"
                >
                  <span class="suit-sym">{{ opt.symbol }}</span>
                  <span class="suit-lbl">{{ opt.name }}</span>
                </button>
              </div>
            </template>
            <template v-else>
              <span class="kicker">DEALING PHASE</span>
              <h3>{{ activePlayer?.name }} is choosing the trump suit…</h3>
              <p class="wait-sub">The remaining 5 cards will be dealt right after trump is set.</p>
            </template>
          </div>

          <!-- Active trick -->
          <div v-else-if="gs.phase === 'playing'" class="trick-cards">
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
                  :trump-suit="gs.trumpSuit || 'NONE'"
                />
                <span class="trick-owner">
                  {{ play.playerId === store.playerId ? 'You' : play.playerName.split(' ')[0] }}
                </span>
              </div>
            </TransitionGroup>
            <div v-if="gs.currentTrick.length === 0" class="empty-trick">
              <span class="wm">5·3·2</span>
              <span>Lead the trick</span>
            </div>
          </div>
        </div>
      </div>
    </main>

    <!-- Bottom dock & hand -->
    <footer class="player-dock">
      <Transition name="fade">
        <div v-if="showSwapSummary" class="swap-summary-bar panel-card">
          <div class="ss-head">
            <span class="kicker">YOUR CARD SWAP{{ myCompletedSwaps.length > 1 ? 'S' : '' }}</span>
            <button
              type="button"
              class="ss-close"
              aria-label="Dismiss swap summary"
              @click="dismissedSwapRound = gs.roundNumber"
            >
              Got it ×
            </button>
          </div>
          <div class="ss-list">
            <div v-for="(swap, idx) in myCompletedSwaps" :key="idx" class="ss-row">
              <div class="ss-pair">
                <span class="ss-tag" :class="swap.victimId === store.playerId ? 'lost' : 'gained'">
                  {{ swap.victimId === store.playerId ? 'Taken' : 'Took' }}
                </span>
                <PlayingCard
                  :card="swap.pulledCard"
                  size="sm"
                  :trump-suit="gs.trumpSuit || 'NONE'"
                />
              </div>
              <span class="ss-arrow">→</span>
              <div class="ss-pair">
                <span class="ss-tag" :class="swap.victimId === store.playerId ? 'gained' : 'lost'">
                  {{ swap.victimId === store.playerId ? 'Received' : 'Gave' }}
                </span>
                <PlayingCard
                  :card="swap.returnedCard"
                  size="sm"
                  :trump-suit="gs.trumpSuit || 'NONE'"
                />
              </div>
              <span class="ss-who">
                {{
                  swap.victimId === store.playerId
                    ? `with ${swap.pullerName}`
                    : `with ${swap.victimName}`
                }}
              </span>
            </div>
          </div>
        </div>
      </Transition>

      <div v-if="me" class="me-strip" :class="{ active: store.isMyTurn }">
        <div class="me-id">
          <span class="me-av">{{ me.name.slice(0, 1).toUpperCase() }}</span>
          <div>
            <span class="me-name">
              {{ me.name }}
              <span v-if="me.isDealer" class="dealer-inline">DEALER</span>
              <span v-if="me.isTrumpCaller" class="caller-inline">TRUMP</span>
            </span>
            <span class="me-sub">{{ me.cardCount }} cards left</span>
          </div>
        </div>
        <div class="me-metrics">
          <div class="metric">
            <span class="m-lbl">Target</span>
            <span class="m-val gold">{{ me.target }}</span>
          </div>
          <div class="metric">
            <span class="m-lbl">Won</span>
            <span class="m-val" :class="{ met: me.tricksWon >= me.target }">
              {{ me.tricksWon }} / {{ me.target }}
            </span>
          </div>
          <div class="metric">
            <span class="m-lbl">Total</span>
            <span class="m-val" :class="{ neg: me.totalScore < 0, met: me.totalScore > 0 }">
              {{ formatDelta(me.totalScore) }}
            </span>
          </div>
        </div>
      </div>

      <div class="hand-tray" :class="{ 'turn-glow': isMyPlayingTurn }">
        <div class="hand-fan">
          <div
            v-for="(card, idx) in myHand"
            :key="card.id"
            class="fan-slot"
            :class="{ 'suit-gap': suitChangedBefore(idx), first: idx === 0 }"
            :style="getFanStyle(idx, myHand.length)"
          >
            <PlayingCard
              :card="card"
              size="md"
              :playable="isCardPlayable(card)"
              :dimmed="isCardDimmed(card)"
              :trump-suit="gs.trumpSuit || 'NONE'"
              :show-cut-badge="Boolean(gs.trumpSuit && card.suit === gs.trumpSuit && (idx === 0 || myHand[idx - 1].suit !== gs.trumpSuit))"
              @select="(c) => isCardPlayable(c) && store.playCard(c.id)"
            />
          </div>
        </div>
      </div>
    </footer>

    <!-- Between-round Card Pulling Modal -->
    <Transition name="fade">
      <div v-if="gs.phase === 'pulling' && gs.activePull" class="modal-backdrop">
        <div class="modal-card panel-card pull-modal">
          <div class="pull-modal-top">
            <span class="kicker">
              CARD PULL · {{ gs.activePull.remainingAfter + 1 }} LEFT
            </span>
            <span v-if="trumpMeta" class="modal-trump-pill" :class="`col-${trumpMeta.color}`">
              <span class="mtp-lbl">TRUMP</span>
              <span class="mtp-suit">{{ trumpMeta.symbol }} {{ trumpMeta.name }}</span>
            </span>
          </div>

          <template v-if="isPuller && gs.activePull.stage === 'pick'">
            <h2>Pull a card from {{ gs.activePull.victimName }}</h2>
            <p class="modal-sub">
              You earned extra tricks last round! Pick any face-down card to steal blindly.
            </p>
            <div class="blind-row">
              <button
                v-for="n in gs.activePull.victimCardCount"
                :key="n"
                type="button"
                class="blind-card"
                @click="store.pullCard()"
              >
                <span>?</span>
              </button>
            </div>
            <button type="button" class="btn btn-gold" @click="store.pullCard()">
              Pull Random Card
            </button>
          </template>

          <template v-else-if="isPuller && gs.activePull.stage === 'return'">
            <h2>You pulled this card!</h2>
            <p class="modal-sub">
              Now choose <strong>1 card from your own hand</strong> to return to {{ gs.activePull.victimName }}.
              <span v-if="trumpMeta" class="trump-tip">
                (Trump is <strong>{{ trumpMeta.symbol }} {{ trumpMeta.name }}</strong>)
              </span>
            </p>
            <div v-if="gs.activePull.pulledCard" class="pulled-showcase">
              <PlayingCard
                :card="gs.activePull.pulledCard"
                size="lg"
                :winning="true"
                :trump-suit="gs.trumpSuit || 'NONE'"
              />
            </div>
            <div class="return-grid">
              <PlayingCard
                v-for="(card, idx) in myHand"
                :key="card.id"
                :card="card"
                size="sm"
                :playable="true"
                :trump-suit="gs.trumpSuit || 'NONE'"
                :show-cut-badge="Boolean(gs.trumpSuit && card.suit === gs.trumpSuit && (idx === 0 || myHand[idx - 1].suit !== gs.trumpSuit))"
                @select="(c) => store.returnCard(c.id)"
              />
            </div>
          </template>

          <template v-else-if="isVictim && gs.activePull.stage === 'pick'">
            <h2>{{ gs.activePull.pullerName }} is stealing from you</h2>
            <p class="modal-sub">
              They are about to pick 1 random face-down card from your hand.
            </p>
          </template>

          <template v-else-if="isVictim && gs.activePull.stage === 'return'">
            <h2>{{ gs.activePull.pullerName }} pulled this card from you</h2>
            <p class="modal-sub">
              Waiting for <strong>{{ gs.activePull.pullerName }}</strong> to choose 1 card to give back…
            </p>
            <div v-if="gs.activePull.pulledCard" class="pulled-showcase">
              <PlayingCard
                :card="gs.activePull.pulledCard"
                size="lg"
                :trump-suit="gs.trumpSuit || 'NONE'"
              />
            </div>
          </template>

          <template v-else>
            <h2>Card Swap in Progress</h2>
            <p class="modal-sub">
              <strong>{{ gs.activePull.pullerName }}</strong> is
              {{ gs.activePull.stage === 'pick' ? 'pulling a random card from' : 'returning a card to' }}
              <strong>{{ gs.activePull.victimName }}</strong>…
            </p>
          </template>

          <div v-if="myCompletedSwaps.length" class="pull-history">
            <span class="kicker">YOUR SWAPS THIS ROUND</span>
            <div class="ss-list">
              <div v-for="(swap, idx) in myCompletedSwaps" :key="idx" class="ss-row">
                <div class="ss-pair">
                  <span class="ss-tag" :class="swap.victimId === store.playerId ? 'lost' : 'gained'">
                    {{ swap.victimId === store.playerId ? 'Taken' : 'Took' }}
                  </span>
                  <PlayingCard
                    :card="swap.pulledCard"
                    size="sm"
                    :trump-suit="gs.trumpSuit || 'NONE'"
                  />
                </div>
                <span class="ss-arrow">→</span>
                <div class="ss-pair">
                  <span class="ss-tag" :class="swap.victimId === store.playerId ? 'gained' : 'lost'">
                    {{ swap.victimId === store.playerId ? 'Received' : 'Gave' }}
                  </span>
                  <PlayingCard
                    :card="swap.returnedCard"
                    size="sm"
                    :trump-suit="gs.trumpSuit || 'NONE'"
                  />
                </div>
                <span class="ss-who">
                  {{
                    swap.victimId === store.playerId
                      ? `with ${swap.pullerName}`
                      : `with ${swap.victimName}`
                  }}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Transition>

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
                  <th>Last</th>
                  <th class="right">Net Total</th>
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
                  <td>{{ row.tricksWon }} / {{ row.target }} ({{ formatDelta(row.lastRoundScore) }})</td>
                  <td class="right bold" :class="row.totalScore < 0 ? 'neg' : 'pos'">
                    {{ formatDelta(row.totalScore) }}
                  </td>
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
              <h2>Round Breakdown</h2>
            </div>
            <table class="res-table">
              <thead>
                <tr>
                  <th>Player</th>
                  <th>Target</th>
                  <th>Won</th>
                  <th>Δ</th>
                  <th class="right">Total</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="row in sortedRoundRows"
                  :key="row.playerId"
                  :class="{ me: row.playerId === store.playerId }"
                >
                  <td class="bold">{{ row.name }}</td>
                  <td>{{ row.target }}</td>
                  <td>{{ row.tricksWon }}</td>
                  <td class="bold" :class="row.roundScore < 0 ? 'neg' : 'pos'">
                    {{ formatDelta(row.roundScore) }}
                  </td>
                  <td class="right bold" :class="row.totalScore < 0 ? 'neg' : 'pos'">
                    {{ formatDelta(row.totalScore) }}
                  </td>
                </tr>
              </tbody>
            </table>

            <div v-if="gs.lastRoundSummary.nextRoundPulls?.length" class="pull-preview">
              <strong>Next round card pulls:</strong>
              <ul>
                <li v-for="(q, i) in gs.lastRoundSummary.nextRoundPulls" :key="i">
                  {{ q.pullerName }} steals 1 card from {{ q.victimName }}
                </li>
              </ul>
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
.ftt-screen {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  padding: 0.7rem clamp(0.6rem, 2vw, 1.4rem) 0.7rem;
  gap: 0.6rem;
  overflow-x: hidden;
  overflow-y: auto;
}

.mobile-opponents {
  display: none;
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
  color: #fde047;
  border-color: rgba(234, 179, 8, 0.38);
}

.pill.trump {
  background: rgba(255, 255, 255, 0.94);
  font-weight: 800;
}

.col-red { color: var(--card-red); }
.col-black { color: var(--card-black); }
.pill.trump-wait { color: var(--text-muted); }

.arena-wrap {
  flex: 1;
  min-height: 360px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: clamp(0.9rem, 2.2vw, 1.8rem);
}

/* Highlighted Trump Card beside the table */
.trump-side-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.48rem;
  flex-shrink: 0;
  z-index: 15;
}

.trump-ribbon {
  font-size: 0.68rem;
  font-weight: 900;
  letter-spacing: 0.14em;
  padding: 0.22rem 0.72rem;
  border-radius: 999px;
  background: linear-gradient(135deg, #facc15, #ca8a04);
  color: #16130b;
  box-shadow: 0 4px 14px rgba(234, 179, 8, 0.45);
}

.trump-side-card.pending .trump-ribbon {
  background: rgba(255, 255, 255, 0.14);
  color: var(--text-muted);
  box-shadow: none;
}

.trump-card-face {
  position: relative;
  width: 108px;
  height: 152px;
  border-radius: 15px;
  background: linear-gradient(155deg, #ffffff 0%, #f4f1e8 100%);
  border: 2.5px solid #facc15;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.25rem;
  box-shadow:
    0 0 0 4px rgba(250, 204, 21, 0.22),
    0 0 32px rgba(234, 179, 8, 0.42),
    0 18px 40px rgba(0, 0, 0, 0.55);
  animation: trumpGlow 2.4s ease-in-out infinite;
}

.trump-side-card.pending .trump-card-face {
  background: repeating-linear-gradient(
    45deg,
    rgba(19, 78, 74, 0.85),
    rgba(19, 78, 74, 0.85) 5px,
    rgba(15, 59, 56, 0.85) 5px,
    rgba(15, 59, 56, 0.85) 10px
  );
  border: 2px dashed rgba(250, 204, 21, 0.5);
  box-shadow: 0 14px 32px rgba(0, 0, 0, 0.45);
  animation: none;
}

@keyframes trumpGlow {
  0%, 100% {
    box-shadow:
      0 0 0 4px rgba(250, 204, 21, 0.2),
      0 0 26px rgba(234, 179, 8, 0.36),
      0 18px 40px rgba(0, 0, 0, 0.55);
  }
  50% {
    box-shadow:
      0 0 0 6px rgba(250, 204, 21, 0.34),
      0 0 42px rgba(250, 204, 21, 0.62),
      0 18px 40px rgba(0, 0, 0, 0.55);
  }
}

.tc-corner {
  position: absolute;
  font-size: 1.05rem;
  font-weight: 800;
  line-height: 1;
}
.tc-corner.top { top: 8px; left: 10px; }
.tc-corner.bot { bottom: 8px; right: 10px; transform: rotate(180deg); }

.tc-center {
  font-size: 3.4rem;
  line-height: 1;
  filter: drop-shadow(0 3px 4px rgba(0, 0, 0, 0.14));
}

.tc-q {
  font-family: var(--font-display);
  font-size: 2.8rem;
  font-weight: 800;
  color: #fde047;
  line-height: 1;
}

.tc-name {
  font-size: 0.78rem;
  font-weight: 800;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.trump-side-card.pending .tc-name {
  color: rgba(255, 255, 255, 0.65);
}

.trump-caller-note {
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--accent-gold-soft);
  white-space: nowrap;
}

.tc-mob-suit {
  display: none;
}

.felt-table {
  position: relative;
  width: min(980px, 100%);
  height: clamp(340px, 50vh, 460px);
  border-radius: 210px;
  background: radial-gradient(ellipse at 50% 42%, var(--felt-light) 0%, var(--felt-base) 56%, var(--felt-dark) 100%);
  border: 10px solid #2b2114;
  box-shadow:
    inset 0 0 0 2px var(--rail-gold),
    inset 0 18px 60px rgba(0, 0, 0, 0.48),
    0 24px 65px rgba(0, 0, 0, 0.6);
  display: flex;
  align-items: center;
  justify-content: center;
}

.felt-ring {
  position: absolute;
  inset: 22px;
  border-radius: 190px;
  border: 1px dashed rgba(201, 161, 85, 0.22);
  pointer-events: none;
}

.opp-seat {
  position: absolute;
  top: 18%;
  transform: translate(-50%, -50%);
  z-index: 10;
  min-width: 182px;
  padding: 0.5rem 0.72rem;
  border-radius: 14px;
  background: rgba(7, 20, 17, 0.9);
  border: 1.5px solid rgba(255, 255, 255, 0.14);
}

.opp-seat.left { left: 19%; }
.opp-seat.right { left: 81%; }

.opp-seat.active {
  border-color: #facc15;
  box-shadow: 0 0 24px rgba(234, 179, 8, 0.45);
}

.turn-badge {
  position: absolute;
  top: -10px;
  left: 50%;
  transform: translateX(-50%);
  padding: 1px 8px;
  border-radius: 999px;
  background: linear-gradient(135deg, #facc15, #ca8a04);
  color: #16130b;
  font-size: 0.6rem;
  font-weight: 900;
  letter-spacing: 0.08em;
}

.seat-top { display: flex; align-items: center; gap: 0.5rem; }
.seat-av {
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
  font-size: 0.56rem;
  font-weight: 900;
  display: grid;
  place-items: center;
}

.seat-name { font-size: 0.82rem; font-weight: 700; }
.seat-stats { display: flex; align-items: center; gap: 0.3rem; margin-top: 2px; flex-wrap: nowrap; white-space: nowrap; }
.target-chip, .won-chip, .score-chip {
  font-size: 0.66rem;
  font-weight: 800;
  padding: 1px 5px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.09);
}
.target-chip { color: #fde047; }
.score-chip.pos { color: #6ee7b7; }
.score-chip.neg { color: #fca5a5; }

.card-backs { display: flex; align-items: center; margin-top: 0.35rem; }
.card-back {
  width: 15px;
  height: 21px;
  border-radius: 3px;
  border: 1px solid rgba(255, 255, 255, 0.7);
  background: repeating-linear-gradient(45deg, #134e4a, #134e4a 3px, #0f3b38 3px, #0f3b38 6px);
}
.count-num { margin-left: 0.4rem; font-size: 0.7rem; color: var(--text-muted); font-weight: 700; }

.center-zone {
  position: relative;
  z-index: 8;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.85rem;
}

.status-ribbon {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.38rem 0.9rem;
  border-radius: 999px;
  background: rgba(5, 16, 14, 0.76);
  border: 1px solid rgba(255, 255, 255, 0.14);
  font-size: 0.84rem;
  font-weight: 600;
}
.status-ribbon.my-turn { border-color: rgba(234, 179, 8, 0.55); color: var(--accent-gold-soft); }
.status-ribbon.winner { border-color: rgba(250, 204, 21, 0.7); color: #fef08a; }
.led-chip { background: #fff; border-radius: 999px; padding: 1px 7px; font-weight: 800; font-size: 0.76rem; }

.trump-box {
  padding: 1.25rem 1.5rem;
  text-align: center;
  max-width: 440px;
}
.trump-box h3 { margin: 0.2rem 0 0.8rem; font-family: var(--font-display); font-size: 1.35rem; }
.wait-sub { margin: 0; font-size: 0.85rem; color: var(--text-muted); }

.suit-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 0.55rem;
}
.suit-btn {
  border: 1.5px solid #d7d2c6;
  background: linear-gradient(160deg, #fff, #f2efe7);
  border-radius: 12px;
  padding: 0.65rem 0.4rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.15rem;
  transition: transform 0.14s ease, box-shadow 0.14s ease;
}
.suit-btn:hover { transform: translateY(-4px); box-shadow: 0 10px 24px rgba(0, 0, 0, 0.4); }
.suit-sym { font-size: 1.8rem; line-height: 1; }
.suit-lbl { font-size: 0.72rem; font-weight: 800; }

.trick-cards {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 1rem;
  min-height: 150px;
}
.trick-slot { display: flex; flex-direction: column; align-items: center; gap: 0.45rem; }
.trick-owner {
  font-size: 0.74rem;
  font-weight: 700;
  padding: 2px 9px;
  border-radius: 999px;
  background: rgba(5, 16, 14, 0.74);
  border: 1px solid rgba(255, 255, 255, 0.14);
}
.trick-slot.winner .trick-owner { border-color: rgba(234, 179, 8, 0.65); color: #fef08a; }

.empty-trick { display: flex; flex-direction: column; align-items: center; color: rgba(255, 255, 255, 0.35); }
.wm { font-family: var(--font-display); font-size: 2rem; opacity: 0.5; }

/* Player dock */
.player-dock {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.45rem;
}

.me-strip {
  width: min(680px, 100%);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.45rem 0.95rem;
  border-radius: 999px;
  background: rgba(8, 22, 19, 0.88);
  border: 1.5px solid rgba(255, 255, 255, 0.12);
}
.me-strip.active { border-color: #facc15; box-shadow: 0 0 22px rgba(234, 179, 8, 0.3); }
.me-id { display: flex; align-items: center; gap: 0.55rem; }
.me-av {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: linear-gradient(135deg, #ecc55e, #c8962e);
  color: #16130b;
  display: grid;
  place-items: center;
  font-weight: 900;
}
.me-name { font-weight: 700; font-size: 0.9rem; display: flex; align-items: center; gap: 0.35rem; }
.dealer-inline, .caller-inline {
  font-size: 0.58rem;
  font-weight: 900;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(234, 179, 8, 0.22);
  color: #facc15;
}
.caller-inline { background: rgba(45, 212, 191, 0.2); color: #5eead4; }
.me-sub { display: block; font-size: 0.72rem; color: var(--text-muted); }

.me-metrics { display: flex; align-items: center; gap: 1rem; }
.metric { display: flex; flex-direction: column; align-items: center; line-height: 1.1; }
.m-lbl { font-size: 0.62rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-muted); }
.m-val { font-size: 0.95rem; font-weight: 800; }
.m-val.gold { color: #fde047; }
.m-val.met { color: #6ee7b7; }
.m-val.neg { color: #fca5a5; }

.hand-tray {
  width: 100%;
  padding: 1.55rem 1.2rem 1rem;
  border-radius: 20px;
  background: rgba(5, 16, 14, 0.58);
  border: 1px solid rgba(255, 255, 255, 0.07);
  overflow-x: auto;
  overflow-y: hidden;
  display: flex;
  justify-content: center;
}
.hand-tray.turn-glow { border-color: rgba(234, 179, 8, 0.45); }
.hand-fan { display: flex; align-items: flex-end; justify-content: center; padding: 0 12px 6px; }
.fan-slot { margin-left: -20px; transform-origin: bottom center; }
.fan-slot.first { margin-left: 0; }
.fan-slot.suit-gap { margin-left: -2px; }
.fan-slot:hover { z-index: 40 !important; }

/* Modals */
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
  width: min(560px, 100%);
  padding: 1.6rem 1.7rem;
  border-color: rgba(201, 161, 85, 0.4);
  background: linear-gradient(165deg, rgba(13, 35, 30, 0.98), rgba(8, 22, 19, 0.98));
  text-align: center;
}
.pull-modal { width: min(640px, 100%); }
.pull-modal-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin-bottom: 0.45rem;
}
.modal-trump-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.28rem 0.75rem;
  border-radius: 999px;
  background: linear-gradient(155deg, #ffffff 0%, #f4f1e8 100%);
  border: 2px solid #facc15;
  box-shadow: 0 0 18px rgba(234, 179, 8, 0.35);
  font-size: 0.82rem;
  font-weight: 800;
}
.mtp-lbl {
  font-size: 0.62rem;
  font-weight: 900;
  letter-spacing: 0.1em;
  color: #16130b;
  background: linear-gradient(135deg, #facc15, #ca8a04);
  padding: 1px 6px;
  border-radius: 999px;
}
.trump-tip {
  color: var(--accent-gold-soft);
}
.kicker { font-size: 0.7rem; font-weight: 800; letter-spacing: 0.14em; color: var(--accent-gold-soft); }
.modal-card h2 { margin: 0.25rem 0 0; font-family: var(--font-display); font-size: 1.65rem; }
.modal-sub { margin: 0.3rem 0 1rem; color: var(--text-muted); font-size: 0.9rem; }
.trophy { font-size: 2.4rem; }

.pull-history,
.swap-summary-bar {
  border-radius: 14px;
  background: rgba(5, 16, 14, 0.82);
  border: 1px solid rgba(201, 161, 85, 0.34);
  padding: 0.65rem 0.9rem;
}
.pull-history {
  margin-top: 1rem;
  text-align: left;
}
.swap-summary-bar {
  width: min(680px, 100%);
  padding: 0.55rem 0.85rem;
}
.ss-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.4rem;
}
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
.ss-close:hover {
  border-color: rgba(250, 204, 21, 0.55);
  color: var(--accent-gold-soft);
}
.ss-list {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0.75rem 1.2rem;
  margin-top: 0.3rem;
}
.ss-row {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
}
.ss-pair {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.2rem;
}
.ss-tag {
  font-size: 0.6rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  padding: 1px 6px;
  border-radius: 999px;
}
.ss-tag.lost {
  background: rgba(248, 113, 113, 0.2);
  color: #fca5a5;
}
.ss-tag.gained {
  background: rgba(52, 211, 153, 0.2);
  color: #6ee7b7;
}
.ss-arrow {
  font-size: 1.05rem;
  font-weight: 900;
  color: var(--accent-gold-soft);
}
.ss-who {
  font-size: 0.74rem;
  color: var(--text-muted);
  font-weight: 600;
}

.blind-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.45rem;
  margin-bottom: 1.15rem;
}
.blind-card {
  width: 44px;
  height: 64px;
  border-radius: 8px;
  border: 1.5px solid rgba(255, 255, 255, 0.75);
  background: repeating-linear-gradient(45deg, #134e4a, #134e4a 4px, #0f3b38 4px, #0f3b38 8px);
  color: #facc15;
  font-weight: 900;
  font-size: 1.1rem;
  transition: transform 0.14s ease, border-color 0.14s ease;
}
.blind-card:hover { transform: translateY(-6px); border-color: #facc15; }

.pulled-showcase { display: flex; justify-content: center; margin-bottom: 1rem; }
.return-grid {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.65rem 0.45rem;
  max-height: 240px;
  overflow-y: auto;
  padding: 0.85rem 0.4rem 0.4rem;
}

.res-table { width: 100%; border-collapse: collapse; margin-top: 0.85rem; text-align: left; font-size: 0.9rem; }
.res-table th {
  font-size: 0.72rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--text-muted);
  padding: 0.45rem 0.4rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.12);
}
.res-table td { padding: 0.62rem 0.4rem; border-bottom: 1px solid rgba(255, 255, 255, 0.07); }
.res-table tr.me td { background: rgba(45, 212, 191, 0.06); }
.res-table tr.winner td { background: rgba(234, 179, 8, 0.12); }
.right { text-align: right; }
.bold { font-weight: 800; }
.pos { color: #6ee7b7; }
.neg { color: #fca5a5; }

.pull-preview {
  margin-top: 0.95rem;
  padding: 0.75rem 0.9rem;
  border-radius: 12px;
  background: rgba(234, 179, 8, 0.1);
  border: 1px solid rgba(234, 179, 8, 0.28);
  text-align: left;
  font-size: 0.82rem;
}
.pull-preview ul { margin: 0.35rem 0 0; padding-left: 1.2rem; color: var(--text-muted); }

.modal-actions { margin-top: 1.25rem; display: flex; justify-content: center; gap: 0.75rem; flex-wrap: wrap; }
.wait-note { font-size: 0.88rem; color: var(--text-muted); font-style: italic; }

@media (max-width: 960px) {
  .arena-wrap {
    flex-direction: column;
    gap: 0.75rem;
  }
  .trump-side-card {
    flex-direction: row;
    align-self: center;
    background: rgba(7, 20, 17, 0.85);
    border: 1px solid rgba(250, 204, 21, 0.4);
    padding: 0.38rem 0.75rem;
    border-radius: 14px;
    gap: 0.6rem;
  }
  .trump-card-face {
    width: 44px;
    height: 58px;
    border-radius: 8px;
    animation: none;
    box-shadow: 0 0 14px rgba(234, 179, 8, 0.35);
  }
  .tc-corner { display: none; }
  .tc-center { font-size: 1.65rem; }
  .tc-q { font-size: 1.4rem; }
  .tc-name { display: none; }
  .tc-mob-suit { display: inline; color: var(--text-main); }
}

@media (max-width: 760px) {
  .arena-wrap {
    align-items: stretch;
    min-height: 0;
    gap: 0.5rem;
  }
  .opp-seat { display: none; }
  .mobile-opponents {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.45rem;
  }
  .mob-opp-card {
    padding: 0.42rem 0.6rem;
    border-radius: 12px;
    background: rgba(7, 20, 17, 0.9);
    border: 1.5px solid rgba(255, 255, 255, 0.14);
    display: flex;
    flex-direction: column;
    gap: 0.22rem;
  }
  .mob-opp-card.active {
    border-color: #facc15;
    box-shadow: 0 0 14px rgba(234, 179, 8, 0.38);
  }
  .mob-name {
    font-size: 0.78rem;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .mob-d {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--accent-gold);
    color: #16130b;
    font-size: 0.56rem;
    font-weight: 900;
    display: grid;
    place-items: center;
  }
  .mob-meta { display: flex; align-items: center; gap: 0.3rem; flex-wrap: nowrap; }
  .felt-table {
    border-radius: 44px;
    border-width: 6px;
    height: auto;
    min-height: 210px;
    padding: 0.85rem 0.55rem;
  }
  .felt-ring { inset: 10px; border-radius: 34px; }
  .trick-cards { gap: 0.45rem; min-height: 122px; flex-wrap: wrap; }
  .trick-slot :deep(.playing-card.size-lg) {
    width: 64px;
    height: 92px;
    padding: 4px;
    border-radius: 9px;
  }
  .trick-slot :deep(.size-lg .rank) { font-size: 0.86rem; }
  .trick-slot :deep(.size-lg .suit) { font-size: 0.8rem; }
  .trick-slot :deep(.size-lg .num-pip) { font-size: 1.7rem; }
  .trick-slot :deep(.size-lg .ace-pip) { font-size: 2.1rem; }
  .trick-slot :deep(.size-lg .court-rank) { font-size: 1.05rem; }
  .suit-grid { grid-template-columns: repeat(2, 1fr); }
  .hand-tray {
    justify-content: flex-start;
    padding: 1.35rem 0.7rem 0.85rem;
  }
  .fan-slot {
    margin-left: -20px;
    transform: none !important;
  }
  .fan-slot.first { margin-left: 0; }
  .fan-slot.suit-gap { margin-left: -6px; }
}
</style>
