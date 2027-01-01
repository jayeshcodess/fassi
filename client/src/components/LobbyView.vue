<script setup>
import { computed, ref, watch } from 'vue';
import { useGameStore } from '../stores/gameStore.js';
import { GAME_HIGHLIGHTS } from '../games/catalog.js';

const store = useGameStore();

const playerName = ref(store.playerName || '');
const joinCode = ref('');
const copied = ref(false);
const activeTab = ref('create'); // 'create' | 'join'

const gameId = computed(() => store.activeGameId);
const gameMeta = computed(() => store.activeGameMeta || {
  id: 'call-break',
  name: 'Call Break',
  subtitle: 'Lakadi · Trick-Taking',
  emblem: '♠',
  minPlayers: 3,
  maxPlayers: 6,
});
const highlight = computed(() => GAME_HIGHLIGHTS[gameId.value] || GAME_HIGHLIGHTS['call-break']);

// Local editable settings covering all 4 games cleanly
const localMode = ref('maxRounds');
const localMaxRounds = ref(5);
const localTargetScore = ref(100);
const localEnablePulling = ref(true);
const localStartingChips = ref(5000);
const localBootAmount = ref(50);
const localBigBlind = ref(50);

function syncLocalSettings(s) {
  if (!s) return;
  if (s.mode) localMode.value = s.mode;
  if (s.maxRounds !== undefined) localMaxRounds.value = s.maxRounds;
  if (s.targetScore !== undefined) localTargetScore.value = s.targetScore;
  if (typeof s.enablePulling === 'boolean') localEnablePulling.value = s.enablePulling;
  if (s.startingChips !== undefined) localStartingChips.value = s.startingChips;
  if (s.bootAmount !== undefined) localBootAmount.value = s.bootAmount;
  if (s.bigBlind !== undefined) localBigBlind.value = s.bigBlind;
}

watch(() => store.activeGameMeta, (meta) => {
  if (store.inRoom) return;
  syncLocalSettings(meta?.defaultSettings);
}, { immediate: true });

watch(() => store.settings, (s) => {
  if (store.inRoom) syncLocalSettings(s);
}, { immediate: true, deep: true });

const players = computed(() => store.roomState?.players || []);
const minPlayers = computed(() => store.roomState?.minPlayers || gameMeta.value.minPlayers || 3);
const maxPlayers = computed(() => store.roomState?.maxPlayers || gameMeta.value.maxPlayers || 6);
const canAddBot = computed(() => store.isHost && players.value.length < maxPlayers.value);
const canStart = computed(() => store.isHost && players.value.length >= minPlayers.value);

const roundPresets = computed(() => {
  if (gameId.value === 'five-three-two') return [3, 6, 9, 12];
  if (gameId.value === 'bitful' || gameId.value === 'rummy') return [1, 3, 5, 7];
  return [3, 5, 8, 10];
});

const deckAdjustmentNote = computed(() => {
  const n = players.value.length;
  if (gameId.value === 'rummy') {
    return '3 decks (156 + 6 printed Jokers = 162 cards) · 13 each · Drop 20/40 · Cap 80';
  }
  if (gameId.value === 'poker') {
    const bb = Number(localBigBlind.value);
    const sb = Math.floor(bb / 2);
    return `52 cards · ${Number(localStartingChips.value).toLocaleString()} chips · Blinds ${sb}/${bb} · Unlimited hands`;
  }
  if (gameId.value === 'teen-patti') {
    return `52 cards · 3 each · ${Number(localStartingChips.value).toLocaleString()} chips · Boot ${localBootAmount.value} · Unlimited hands`;
  }
  if (gameId.value === 'five-three-two') {
    return '30-card deck (8–A all suits + 7♠, 7♥) · 10 cards each · Targets 5 / 3 / 2';
  }
  if (gameId.value === 'bitful') {
    if (n < 3) return 'Add at least 3 players to start (bots supported).';
    const base = Math.floor(52 / n);
    const rem = 52 % n;
    return rem === 0
      ? `52 cards · ${base} cards each · 7♥ opens`
      : `52 cards · ${base}–${base + 1} cards each · 7♥ opens`;
  }
  if (n < 3) return 'Add at least 3 players to start (bots supported).';
  const rem = 52 % n;
  const each = (52 - rem) / n;
  if (rem === 0) return `52 cards · ${each} cards each (no cards removed)`;
  const removedList = ['2♣', '2♦', '2♥', '3♣', '3♦', '3♥'].slice(0, rem);
  return `${52 - rem} cards · ${each} cards each (removes ${removedList.join(', ')})`;
});

function buildSettingsPayload() {
  if (gameId.value === 'poker') {
    const bb = Number(localBigBlind.value);
    return {
      startingChips: Number(localStartingChips.value),
      smallBlind: Math.floor(bb / 2),
      bigBlind: bb,
    };
  }
  if (gameId.value === 'teen-patti') {
    return {
      startingChips: Number(localStartingChips.value),
      bootAmount: Number(localBootAmount.value),
    };
  }
  if (gameId.value === 'five-three-two') {
    return {
      maxRounds: Number(localMaxRounds.value),
      enablePulling: Boolean(localEnablePulling.value),
    };
  }
  return {
    mode: localMode.value,
    maxRounds: Number(localMaxRounds.value),
    targetScore: Number(localTargetScore.value),
  };
}

async function handleCreateRoom() {
  await store.createRoom(playerName.value, buildSettingsPayload(), gameId.value);
}

async function handleJoinRoom() {
  await store.joinRoom(joinCode.value, playerName.value);
}

function pushSettings() {
  if (!store.inRoom || !store.isHost) return;
  store.updateSettings(buildSettingsPayload());
}

async function copyRoomCode() {
  if (!store.roomCode) return;
  try {
    await navigator.clipboard.writeText(store.roomCode);
    copied.value = true;
    store.showToast(`Room code ${store.roomCode} copied!`, 'info', 2000);
    setTimeout(() => {
      copied.value = false;
    }, 1800);
  } catch {
    store.showToast(`Code: ${store.roomCode}`, 'info', 2400);
  }
}
</script>

<template>
  <div class="lobby-shell">
    <div class="bg-decor" aria-hidden="true">
      <span class="suit s1">♠</span>
      <span class="suit s2">♥</span>
      <span class="suit s3">♣</span>
      <span class="suit s4">♦</span>
    </div>

    <header class="brand-header">
      <div class="brand-left">
        <button
          v-if="!store.inRoom"
          type="button"
          class="btn btn-ghost btn-sm"
          @click="store.clearSelectedGame()"
        >
          ← Games
        </button>
        <div class="brand-mark">
          <span class="spade-emblem" :class="{ wide: gameMeta.emblem.length > 2 }">
            {{ gameMeta.emblem }}
          </span>
          <div>
            <h1 class="brand-title">{{ gameMeta.name }}</h1>
            <p class="brand-sub">{{ gameMeta.subtitle }}</p>
          </div>
        </div>
      </div>

      <span class="conn-pill" :class="{ online: store.connected }">
        <span class="conn-dot" />
        {{ store.connected ? 'Live' : 'Connecting…' }}
      </span>
    </header>

    <!-- CREATE / JOIN FOR SELECTED GAME -->
    <main v-if="!store.inRoom" class="home-layout">
      <section class="hero-copy">
        <span class="hero-badge">{{ highlight.badge }}</span>
        <h2 class="hero-headline">{{ highlight.headline }}</h2>
        <p>{{ highlight.summary }}</p>

        <ul class="rule-chips">
          <li v-for="[strong, rest] in highlight.chips" :key="strong">
            <strong>{{ strong }}</strong> {{ rest }}
          </li>
        </ul>
      </section>

      <section class="entry-card panel-card">
        <div class="tabs">
          <button
            type="button"
            class="tab-btn"
            :class="{ active: activeTab === 'create' }"
            @click="activeTab = 'create'"
          >
            Create Room
          </button>
          <button
            type="button"
            class="tab-btn"
            :class="{ active: activeTab === 'join' }"
            @click="activeTab = 'join'"
          >
            Join Room
          </button>
        </div>

        <form
          class="entry-form"
          @submit.prevent="activeTab === 'create' ? handleCreateRoom() : handleJoinRoom()"
        >
          <label class="field">
            <span>Your Name</span>
            <input
              v-model="playerName"
              type="text"
              maxlength="20"
              placeholder="e.g. Jayesh"
              autocomplete="nickname"
              required
            />
          </label>

          <template v-if="activeTab === 'create'">
            <!-- Poker settings -->
            <template v-if="gameId === 'poker'">
              <div class="field">
                <span>Starting Virtual Chips</span>
                <div class="preset-row">
                  <button
                    v-for="c in [1000, 2500, 5000, 10000]"
                    :key="c"
                    type="button"
                    class="preset-chip"
                    :class="{ active: Number(localStartingChips) === c }"
                    @click="localStartingChips = c"
                  >
                    {{ c.toLocaleString() }}
                  </button>
                </div>
              </div>

              <div class="field">
                <span>Blinds (Small / Big)</span>
                <div class="preset-row">
                  <button
                    v-for="bb in [20, 50, 100, 200]"
                    :key="bb"
                    type="button"
                    class="preset-chip"
                    :class="{ active: Number(localBigBlind) === bb }"
                    @click="localBigBlind = bb"
                  >
                    {{ Math.floor(bb / 2) }}/{{ bb }}
                  </button>
                </div>
              </div>
            </template>

            <!-- Teen Patti settings -->
            <template v-else-if="gameId === 'teen-patti'">
              <div class="field">
                <span>Starting Virtual Chips</span>
                <div class="preset-row">
                  <button
                    v-for="c in [1000, 2500, 5000, 10000]"
                    :key="c"
                    type="button"
                    class="preset-chip"
                    :class="{ active: Number(localStartingChips) === c }"
                    @click="localStartingChips = c"
                  >
                    {{ c.toLocaleString() }}
                  </button>
                </div>
              </div>

              <div class="field">
                <span>Boot Amount (Ante per Hand)</span>
                <div class="preset-row">
                  <button
                    v-for="b in [20, 50, 100, 200]"
                    :key="b"
                    type="button"
                    class="preset-chip"
                    :class="{ active: Number(localBootAmount) === b }"
                    @click="localBootAmount = b"
                  >
                    {{ b }}
                  </button>
                </div>
              </div>
            </template>

            <!-- 5-3-2 settings -->
            <template v-else-if="gameId === 'five-three-two'">
              <div class="field">
                <span>Number of Rounds (multiple of 3 recommended)</span>
                <div class="preset-row">
                  <button
                    v-for="r in roundPresets"
                    :key="r"
                    type="button"
                    class="preset-chip"
                    :class="{ active: Number(localMaxRounds) === r }"
                    @click="localMaxRounds = r"
                  >
                    {{ r }}
                  </button>
                  <input
                    v-model.number="localMaxRounds"
                    type="number"
                    min="1"
                    max="18"
                    class="mini-input"
                  />
                </div>
              </div>

              <label class="toggle-row">
                <input v-model="localEnablePulling" type="checkbox" />
                <span>
                  <strong>Card Pulling between rounds</strong>
                  <small>Surplus tricks steal random card(s) from short players</small>
                </span>
              </label>
            </template>

            <!-- Call Break & Bitful settings -->
            <template v-else>
              <div class="field">
                <span>End Condition</span>
                <div class="mode-toggle">
                  <button
                    type="button"
                    class="mode-btn"
                    :class="{ active: localMode === 'maxRounds' }"
                    @click="localMode = 'maxRounds'"
                  >
                    Fixed Rounds
                  </button>
                  <button
                    type="button"
                    class="mode-btn"
                    :class="{ active: localMode === 'targetScore' }"
                    @click="localMode = 'targetScore'"
                  >
                    {{ gameId === 'bitful' || gameId === 'rummy' ? 'Point Limit' : 'Target Score' }}
                  </button>
                </div>
              </div>

              <div v-if="localMode === 'maxRounds'" class="field">
                <span>Number of Rounds</span>
                <div class="preset-row">
                  <button
                    v-for="r in roundPresets"
                    :key="r"
                    type="button"
                    class="preset-chip"
                    :class="{ active: Number(localMaxRounds) === r }"
                    @click="localMaxRounds = r"
                  >
                    {{ r }}
                  </button>
                  <input
                    v-model.number="localMaxRounds"
                    type="number"
                    min="1"
                    max="20"
                    class="mini-input"
                  />
                </div>
              </div>

              <div v-else class="field">
                <span>{{ gameId === 'bitful' || gameId === 'rummy' ? 'Penalty Limit (Lowest Wins)' : 'Target Score' }}</span>
                <div class="preset-row">
                  <button
                    v-for="t in (gameId === 'rummy' ? [100, 200, 300, 500] : [50, 100, 150, 200])"
                    :key="t"
                    type="button"
                    class="preset-chip"
                    :class="{ active: Number(localTargetScore) === t }"
                    @click="localTargetScore = t"
                  >
                    {{ t }}
                  </button>
                  <input
                    v-model.number="localTargetScore"
                    type="number"
                    min="30"
                    max="1000"
                    step="10"
                    class="mini-input"
                  />
                </div>
              </div>
            </template>

            <button
              type="submit"
              class="btn btn-gold full-btn"
              :disabled="!store.connected || store.pendingAction"
            >
              Create {{ gameMeta.name }} Table
            </button>
          </template>

          <template v-else>
            <label class="field">
              <span>Room Code</span>
              <input
                v-model="joinCode"
                type="text"
                maxlength="6"
                placeholder="ABCDE"
                class="code-input"
                required
              />
            </label>

            <button
              type="submit"
              class="btn btn-gold full-btn"
              :disabled="!store.connected || store.pendingAction"
            >
              Join Table
            </button>
          </template>
        </form>
      </section>
    </main>

    <!-- IN-ROOM LOBBY -->
    <main v-else class="room-layout">
      <section class="panel-card room-card">
        <div class="room-top">
          <div>
            <span class="kicker">{{ gameMeta.name.toUpperCase() }} LOBBY</span>
            <div class="code-row">
              <span class="room-code">{{ store.roomCode }}</span>
              <button type="button" class="btn btn-ghost btn-sm" @click="copyRoomCode">
                {{ copied ? 'Copied ✓' : 'Copy Code' }}
              </button>
            </div>
            <p class="deck-note">{{ deckAdjustmentNote }}</p>
          </div>
          <button type="button" class="btn btn-danger-ghost btn-sm" @click="store.leaveRoom()">
            Leave
          </button>
        </div>

        <div class="room-columns">
          <div class="players-box">
            <div class="box-head">
              <h3>Players ({{ players.length }} / {{ maxPlayers }})</h3>
              <button
                v-if="canAddBot"
                type="button"
                class="btn btn-teal btn-sm"
                @click="store.addBot()"
              >
                + Add Bot
              </button>
            </div>

            <ul class="player-list">
              <li
                v-for="p in players"
                :key="p.id"
                class="player-item"
                :class="{ me: p.id === store.playerId }"
              >
                <div class="avatar" :class="{ bot: p.isBot }">
                  {{ p.isBot ? '🤖' : p.name.slice(0, 1).toUpperCase() }}
                </div>
                <div class="p-info">
                  <span class="p-name">
                    {{ p.name }}
                    <span v-if="p.id === store.playerId" class="tag you">You</span>
                    <span v-if="p.id === store.roomState.hostId" class="tag host">Host</span>
                    <span v-if="p.isBot" class="tag bot">Bot</span>
                    <span v-if="!p.connected && !p.isBot" class="tag offline">Offline</span>
                  </span>
                  <span class="p-seat">Seat {{ p.seatIndex + 1 }}</span>
                </div>
                <button
                  v-if="store.isHost && p.isBot"
                  type="button"
                  class="remove-btn"
                  title="Remove bot"
                  @click="store.removeBot(p.id)"
                >
                  ✕
                </button>
              </li>

              <li
                v-for="emptyIdx in Math.max(0, maxPlayers - players.length)"
                :key="`empty-${emptyIdx}`"
                class="player-item empty"
              >
                <div class="avatar empty-av">+</div>
                <span class="empty-label">Open Seat</span>
              </li>
            </ul>
          </div>

          <div class="settings-box">
            <div class="box-head">
              <h3>Game Settings</h3>
              <span v-if="!store.isHost" class="host-only">Host Controlled</span>
            </div>

            <template v-if="gameId === 'poker'">
              <div class="setting-group">
                <span class="s-label">Starting Virtual Chips</span>
                <div class="preset-row">
                  <button
                    v-for="c in [1000, 2500, 5000, 10000]"
                    :key="c"
                    type="button"
                    class="preset-chip"
                    :class="{ active: Number(localStartingChips) === c }"
                    :disabled="!store.isHost"
                    @click="localStartingChips = c; pushSettings()"
                  >
                    {{ c.toLocaleString() }}
                  </button>
                </div>
              </div>

              <div class="setting-group">
                <span class="s-label">Blinds (Small / Big)</span>
                <div class="preset-row">
                  <button
                    v-for="bb in [20, 50, 100, 200]"
                    :key="bb"
                    type="button"
                    class="preset-chip"
                    :class="{ active: Number(localBigBlind) === bb }"
                    :disabled="!store.isHost"
                    @click="localBigBlind = bb; pushSettings()"
                  >
                    {{ Math.floor(bb / 2) }}/{{ bb }}
                  </button>
                </div>
              </div>
            </template>

            <template v-else-if="gameId === 'teen-patti'">
              <div class="setting-group">
                <span class="s-label">Starting Virtual Chips</span>
                <div class="preset-row">
                  <button
                    v-for="c in [1000, 2500, 5000, 10000]"
                    :key="c"
                    type="button"
                    class="preset-chip"
                    :class="{ active: Number(localStartingChips) === c }"
                    :disabled="!store.isHost"
                    @click="localStartingChips = c; pushSettings()"
                  >
                    {{ c.toLocaleString() }}
                  </button>
                </div>
              </div>

              <div class="setting-group">
                <span class="s-label">Boot Amount</span>
                <div class="preset-row">
                  <button
                    v-for="b in [20, 50, 100, 200]"
                    :key="b"
                    type="button"
                    class="preset-chip"
                    :class="{ active: Number(localBootAmount) === b }"
                    :disabled="!store.isHost"
                    @click="localBootAmount = b; pushSettings()"
                  >
                    {{ b }}
                  </button>
                </div>
              </div>
            </template>

            <template v-else-if="gameId === 'five-three-two'">
              <div class="setting-group">
                <span class="s-label">Rounds to Play</span>
                <div class="preset-row">
                  <button
                    v-for="r in roundPresets"
                    :key="r"
                    type="button"
                    class="preset-chip"
                    :class="{ active: Number(localMaxRounds) === r }"
                    :disabled="!store.isHost"
                    @click="localMaxRounds = r; pushSettings()"
                  >
                    {{ r }}
                  </button>
                  <input
                    v-model.number="localMaxRounds"
                    type="number"
                    min="1"
                    max="18"
                    class="mini-input"
                    :disabled="!store.isHost"
                    @change="pushSettings"
                  />
                </div>
              </div>

              <label class="toggle-row" :class="{ disabled: !store.isHost }">
                <input
                  v-model="localEnablePulling"
                  type="checkbox"
                  :disabled="!store.isHost"
                  @change="pushSettings"
                />
                <span>
                  <strong>Card Pulling</strong>
                  <small>Surplus players steal random card(s) &amp; return one next round</small>
                </span>
              </label>
            </template>

            <template v-else>
              <div class="setting-group">
                <span class="s-label">Win Condition</span>
                <div class="mode-toggle">
                  <button
                    type="button"
                    class="mode-btn"
                    :class="{ active: localMode === 'maxRounds' }"
                    :disabled="!store.isHost"
                    @click="localMode = 'maxRounds'; pushSettings()"
                  >
                    Fixed Rounds
                  </button>
                  <button
                    type="button"
                    class="mode-btn"
                    :class="{ active: localMode === 'targetScore' }"
                    :disabled="!store.isHost"
                    @click="localMode = 'targetScore'; pushSettings()"
                  >
                    {{ gameId === 'bitful' || gameId === 'rummy' ? 'Point Limit' : 'Target Score' }}
                  </button>
                </div>
              </div>

              <div v-if="localMode === 'maxRounds'" class="setting-group">
                <span class="s-label">Rounds to Play</span>
                <div class="preset-row">
                  <button
                    v-for="r in roundPresets"
                    :key="r"
                    type="button"
                    class="preset-chip"
                    :class="{ active: Number(localMaxRounds) === r }"
                    :disabled="!store.isHost"
                    @click="localMaxRounds = r; pushSettings()"
                  >
                    {{ r }}
                  </button>
                  <input
                    v-model.number="localMaxRounds"
                    type="number"
                    min="1"
                    max="20"
                    class="mini-input"
                    :disabled="!store.isHost"
                    @change="pushSettings"
                  />
                </div>
              </div>

              <div v-else class="setting-group">
                <span class="s-label">{{ gameId === 'bitful' || gameId === 'rummy' ? 'Penalty Limit' : 'Target Score' }}</span>
                <div class="preset-row">
                  <button
                    v-for="t in (gameId === 'rummy' ? [100, 200, 300, 500] : [50, 100, 150, 200])"
                    :key="t"
                    type="button"
                    class="preset-chip"
                    :class="{ active: Number(localTargetScore) === t }"
                    :disabled="!store.isHost"
                    @click="localTargetScore = t; pushSettings()"
                  >
                    {{ t }}
                  </button>
                  <input
                    v-model.number="localTargetScore"
                    type="number"
                    min="30"
                    max="1000"
                    step="10"
                    class="mini-input"
                    :disabled="!store.isHost"
                    @change="pushSettings"
                  />
                </div>
              </div>
            </template>

            <div class="rules-summary">
              <div v-for="(rule, i) in highlight.rules" :key="i">
                <span class="rs-icon">{{ rule.icon }}</span>
                <span v-html="rule.text" />
              </div>
            </div>

            <div class="start-wrap">
              <button
                v-if="store.isHost"
                type="button"
                class="btn btn-gold full-btn start-btn"
                :disabled="!canStart"
                @click="store.startGame()"
              >
                {{
                  players.length < minPlayers
                    ? `Need ${minPlayers - players.length} More Player${minPlayers - players.length === 1 ? '' : 's'}`
                    : `Start ${gameMeta.name} →`
                }}
              </button>
              <div v-else class="waiting-host">
                Waiting for the host to start the game…
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  </div>
</template>

<style scoped>
.lobby-shell {
  position: relative;
  min-height: 100vh;
  padding: 1.5rem clamp(1rem, 4vw, 3rem) 2.5rem;
  display: flex;
  flex-direction: column;
  gap: 2rem;
  max-width: 1120px;
  margin: 0 auto;
}

.bg-decor {
  position: fixed;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
  z-index: 0;
}

.bg-decor .suit {
  position: absolute;
  font-size: clamp(7rem, 18vw, 15rem);
  opacity: 0.032;
  font-family: Georgia, serif;
}

.s1 { top: -4%; left: 3%; transform: rotate(-16deg); }
.s2 { top: 12%; right: 6%; transform: rotate(18deg); color: #f87171; }
.s3 { bottom: 6%; left: 10%; transform: rotate(12deg); }
.s4 { bottom: -6%; right: 8%; transform: rotate(-14deg); color: #f87171; }

.brand-header {
  position: relative;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}

.brand-left {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  flex-wrap: wrap;
}

.brand-mark {
  display: flex;
  align-items: center;
  gap: 0.85rem;
}

.spade-emblem {
  width: 46px;
  height: 46px;
  border-radius: 14px;
  background: linear-gradient(145deg, #ecc55e, #b78524);
  color: #14120c;
  display: grid;
  place-items: center;
  font-size: 1.6rem;
  font-weight: 800;
  box-shadow: 0 8px 24px rgba(200, 150, 46, 0.35);
}

.spade-emblem.wide {
  width: auto;
  padding: 0 0.7rem;
  font-size: 1.15rem;
  font-family: var(--font-display);
}

.brand-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.65rem;
  line-height: 1.05;
}

.brand-sub {
  margin: 0.15rem 0 0;
  font-size: 0.78rem;
  color: var(--text-muted);
  letter-spacing: 0.04em;
}

.conn-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.35rem 0.75rem;
  border-radius: 999px;
  font-size: 0.78rem;
  font-weight: 600;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.12);
  color: var(--text-muted);
}

.conn-pill.online {
  color: #6ee7b7;
  border-color: rgba(52, 211, 153, 0.35);
}

.conn-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
}

.home-layout {
  position: relative;
  z-index: 2;
  flex: 1;
  display: grid;
  grid-template-columns: 1.12fr 0.92fr;
  gap: clamp(1.5rem, 4vw, 3.5rem);
  align-items: center;
}

.hero-badge {
  display: inline-block;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.14em;
  color: #5eead4;
  background: rgba(45, 212, 191, 0.12);
  border: 1px solid rgba(45, 212, 191, 0.28);
  padding: 0.34rem 0.8rem;
  border-radius: 999px;
  margin-bottom: 1rem;
}

.hero-headline {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(2.1rem, 4.6vw, 3.3rem);
  line-height: 1.1;
  font-weight: 700;
  white-space: pre-line;
}

.hero-copy p {
  margin: 1.1rem 0 1.4rem;
  font-size: 1.02rem;
  line-height: 1.6;
  color: var(--text-muted);
  max-width: 52ch;
}

.rule-chips {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 0.55rem;
}

.rule-chips li {
  font-size: 0.8rem;
  padding: 0.38rem 0.75rem;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.055);
  border: 1px solid rgba(255, 255, 255, 0.09);
  color: var(--text-muted);
}

.rule-chips strong {
  color: var(--text-main);
}

.entry-card {
  padding: 1.5rem;
}

.tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.45rem;
  background: rgba(0, 0, 0, 0.28);
  padding: 4px;
  border-radius: 12px;
  margin-bottom: 1.25rem;
}

.tab-btn {
  border: none;
  background: transparent;
  color: var(--text-muted);
  font-weight: 700;
  font-size: 0.9rem;
  padding: 0.6rem;
  border-radius: 9px;
  transition: all 0.16s ease;
}

.tab-btn.active {
  background: rgba(255, 255, 255, 0.12);
  color: var(--text-main);
}

.entry-form {
  display: flex;
  flex-direction: column;
  gap: 1.05rem;
}

.field,
.setting-group {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.field > span,
.s-label {
  font-size: 0.78rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--text-muted);
}

.field input[type='text'] {
  background: rgba(0, 0, 0, 0.26);
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 11px;
  padding: 0.72rem 0.9rem;
  color: var(--text-main);
  font-size: 0.96rem;
  outline: none;
  transition: border-color 0.16s ease;
}

.field input[type='text']:focus {
  border-color: rgba(234, 179, 8, 0.65);
}

.code-input {
  text-transform: uppercase;
  letter-spacing: 0.26em;
  font-weight: 800;
  font-size: 1.15rem !important;
  text-align: center;
}

.mode-toggle {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.5rem;
}

.mode-btn {
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.05);
  color: var(--text-muted);
  font-weight: 700;
  font-size: 0.85rem;
  padding: 0.58rem 0.65rem;
  border-radius: 10px;
  transition: all 0.14s ease;
}

.mode-btn.active {
  background: rgba(234, 179, 8, 0.18);
  border-color: rgba(234, 179, 8, 0.6);
  color: var(--accent-gold-soft);
}

.preset-row {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.preset-chip {
  min-width: 48px;
  height: 36px;
  border-radius: 9px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.05);
  color: var(--text-main);
  font-weight: 700;
  font-size: 0.86rem;
}

.preset-chip.active {
  background: linear-gradient(135deg, #ecc55e, #c8962e);
  color: #16130b;
  border-color: #ecc55e;
}

.mini-input {
  width: 68px;
  height: 36px;
  background: rgba(0, 0, 0, 0.28);
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 9px;
  padding: 0 0.5rem;
  color: var(--text-main);
  font-weight: 700;
  text-align: center;
}

.toggle-row {
  display: flex;
  align-items: flex-start;
  gap: 0.7rem;
  padding: 0.75rem 0.85rem;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.045);
  border: 1px solid rgba(255, 255, 255, 0.1);
  cursor: pointer;
}

.toggle-row.disabled {
  cursor: default;
  opacity: 0.75;
}

.toggle-row input {
  width: 17px;
  height: 17px;
  margin-top: 2px;
  accent-color: #eab308;
}

.toggle-row span {
  display: flex;
  flex-direction: column;
  gap: 0.12rem;
  font-size: 0.86rem;
}

.toggle-row small {
  color: var(--text-muted);
  font-size: 0.76rem;
}

.full-btn {
  width: 100%;
  padding: 0.82rem;
  font-size: 0.98rem;
}

/* Room lobby */
.room-layout {
  position: relative;
  z-index: 2;
  display: flex;
  justify-content: center;
}

.room-card {
  width: 100%;
  padding: clamp(1.2rem, 3vw, 2rem);
}

.room-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 1rem;
  padding-bottom: 1.25rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
}

.kicker {
  display: inline-block;
  font-size: 0.7rem;
  font-weight: 800;
  letter-spacing: 0.14em;
  color: var(--accent-gold-soft);
}

.code-row {
  display: flex;
  align-items: center;
  gap: 0.8rem;
  margin-top: 0.2rem;
  flex-wrap: wrap;
}

.room-code {
  font-family: var(--font-display);
  font-size: clamp(1.8rem, 4vw, 2.5rem);
  letter-spacing: 0.16em;
  font-weight: 800;
  line-height: 1;
}

.deck-note {
  margin: 0.45rem 0 0;
  font-size: 0.84rem;
  color: #5eead4;
}

.room-columns {
  margin-top: 1.4rem;
  display: grid;
  grid-template-columns: 1.15fr 0.9fr;
  gap: 1.5rem;
}

.box-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  margin-bottom: 0.9rem;
}

.box-head h3 {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
}

.host-only {
  font-size: 0.72rem;
  color: var(--text-muted);
  background: rgba(255, 255, 255, 0.06);
  padding: 2px 8px;
  border-radius: 999px;
}

.player-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.6rem;
}

.player-item {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.65rem 0.85rem;
  border-radius: 13px;
  background: rgba(255, 255, 255, 0.045);
  border: 1px solid rgba(255, 255, 255, 0.09);
}

.player-item.me {
  border-color: rgba(45, 212, 191, 0.4);
  background: rgba(45, 212, 191, 0.07);
}

.player-item.empty {
  border-style: dashed;
  opacity: 0.55;
}

.avatar {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  background: linear-gradient(135deg, #1d6f58, #0f4435);
  border: 1.5px solid rgba(201, 161, 85, 0.45);
  display: grid;
  place-items: center;
  font-weight: 800;
  font-size: 0.95rem;
  flex-shrink: 0;
}

.avatar.bot {
  background: rgba(45, 212, 191, 0.14);
  border-color: rgba(45, 212, 191, 0.35);
}

.empty-av {
  background: transparent;
  border: 1.5px dashed rgba(255, 255, 255, 0.28);
  color: var(--text-muted);
}

.empty-label {
  font-size: 0.88rem;
  color: var(--text-muted);
}

.p-info {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
}

.p-name {
  font-weight: 700;
  font-size: 0.94rem;
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.p-seat {
  font-size: 0.75rem;
  color: var(--text-muted);
}

.tag {
  font-size: 0.64rem;
  font-weight: 800;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  padding: 2px 6px;
  border-radius: 999px;
}

.tag.you { background: rgba(45, 212, 191, 0.18); color: #5eead4; }
.tag.host { background: rgba(234, 179, 8, 0.2); color: #facc15; }
.tag.bot { background: rgba(148, 163, 184, 0.2); color: #cbd5e1; }
.tag.offline { background: rgba(248, 113, 113, 0.2); color: #fca5a5; }

.remove-btn {
  border: none;
  background: rgba(248, 113, 113, 0.12);
  color: #fca5a5;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  font-size: 0.8rem;
}

.remove-btn:hover {
  background: rgba(248, 113, 113, 0.25);
}

.settings-box {
  display: flex;
  flex-direction: column;
  gap: 1.05rem;
  padding: 1.15rem;
  border-radius: 16px;
  background: rgba(0, 0, 0, 0.2);
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.rules-summary {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 0.85rem;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.04);
  font-size: 0.8rem;
  color: var(--text-muted);
}

.rules-summary > div {
  display: flex;
  align-items: baseline;
  gap: 0.35rem;
}

.rs-icon {
  display: inline-block;
  min-width: 18px;
  color: var(--accent-gold-soft);
  font-weight: 800;
}

.rules-summary :deep(strong) {
  color: var(--text-main);
}

.start-wrap {
  margin-top: auto;
  padding-top: 0.35rem;
}

.start-btn {
  padding: 0.9rem;
  font-size: 1rem;
}

.waiting-host {
  text-align: center;
  padding: 0.85rem;
  border-radius: 11px;
  background: rgba(255, 255, 255, 0.05);
  color: var(--text-muted);
  font-size: 0.9rem;
  font-style: italic;
}

@media (max-width: 820px) {
  .home-layout,
  .room-columns {
    grid-template-columns: 1fr;
  }
}
</style>
