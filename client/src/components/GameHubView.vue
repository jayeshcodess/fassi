<script setup>
import { ref } from 'vue';
import { useGameStore } from '../stores/gameStore.js';

const store = useGameStore();

const joinName = ref(store.playerName || '');
const joinCode = ref('');
const joinOpen = ref(false);

function pickGame(gameId) {
  store.selectGame(gameId);
}

async function handleQuickJoin() {
  const ok = await store.joinRoom(joinCode.value, joinName.value);
  if (ok) {
    joinOpen.value = false;
  }
}
</script>

<template>
  <div class="hub-shell">
    <div class="bg-decor" aria-hidden="true">
      <span class="suit s1">♠</span>
      <span class="suit s2">♥</span>
      <span class="suit s3">♣</span>
      <span class="suit s4">♦</span>
    </div>

    <header class="hub-header">
      <div class="brand-mark">
        <span class="club-emblem">♣</span>
        <div>
          <h1 class="brand-title">Card Club</h1>
          <p class="brand-sub">Multiplayer Card Game Collection</p>
        </div>
      </div>

      <div class="header-actions">
        <button
          type="button"
          class="btn btn-ghost btn-sm"
          @click="joinOpen = !joinOpen"
        >
          {{ joinOpen ? 'Close Join' : 'Join with Code' }}
        </button>
        <span class="conn-pill" :class="{ online: store.connected }">
          <span class="conn-dot" />
          {{ store.connected ? 'Live' : 'Connecting…' }}
        </span>
      </div>
    </header>

    <Transition name="pop">
      <form
        v-if="joinOpen"
        class="quick-join panel-card"
        @submit.prevent="handleQuickJoin"
      >
        <div class="qj-head">
          <h3>Join an existing room</h3>
          <span class="qj-sub">Works for any game — Call Break, 5-3-2, Bitful, Teen Patti, Rummy, or Poker.</span>
        </div>
        <div class="qj-fields">
          <input
            v-model="joinName"
            type="text"
            maxlength="20"
            placeholder="Your name"
            autocomplete="nickname"
            required
          />
          <input
            v-model="joinCode"
            type="text"
            maxlength="6"
            placeholder="ROOM CODE"
            class="code-inp"
            required
          />
          <button
            type="submit"
            class="btn btn-gold"
            :disabled="!store.connected || store.pendingAction"
          >
            Join Room →
          </button>
        </div>
      </form>
    </Transition>

    <section class="hub-hero">
      <span class="hub-badge">6 CLASSIC GAMES · ONE TABLE</span>
      <h2>Choose your game.</h2>
      <p>
        Pick a card game below to host a private room with friends or smart bots,
        or enter a room code to jump straight into an open table.
      </p>
    </section>

    <section class="games-grid">
      <article
        v-for="game in store.gameCatalog"
        :key="game.id"
        class="game-card panel-card"
        :class="`accent-${game.accent}`"
        tabindex="0"
        role="button"
        @click="pickGame(game.id)"
        @keydown.enter.prevent="pickGame(game.id)"
        @keydown.space.prevent="pickGame(game.id)"
      >
        <div class="card-top">
          <div class="emblem-box" :class="{ wide: game.emblem.length > 2 }">
            {{ game.emblem }}
          </div>
          <span class="deck-pill">{{ game.deckLabel }}</span>
        </div>

        <div class="card-body">
          <h3>{{ game.name }}</h3>
          <p class="subtitle">{{ game.subtitle }}</p>
          <p class="desc">{{ game.description }}</p>
        </div>

        <ul class="tag-row">
          <li v-for="tag in game.tags" :key="tag">{{ tag }}</li>
        </ul>

        <div class="card-foot">
          <span class="cta-text">Play {{ game.name }} →</span>
        </div>
      </article>
    </section>
  </div>
</template>

<style scoped>
.hub-shell {
  position: relative;
  min-height: 100vh;
  max-width: 1120px;
  margin: 0 auto;
  padding: 1.5rem clamp(1rem, 4vw, 2.5rem) 3rem;
  display: flex;
  flex-direction: column;
  gap: 1.85rem;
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
  opacity: 0.03;
  font-family: Georgia, serif;
}

.s1 { top: -4%; left: 3%; transform: rotate(-16deg); }
.s2 { top: 12%; right: 6%; transform: rotate(18deg); color: #f87171; }
.s3 { bottom: 6%; left: 10%; transform: rotate(12deg); }
.s4 { bottom: -6%; right: 8%; transform: rotate(-14deg); color: #f87171; }

.hub-header,
.quick-join,
.hub-hero,
.games-grid {
  position: relative;
  z-index: 2;
}

.hub-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}

.brand-mark {
  display: flex;
  align-items: center;
  gap: 0.85rem;
}

.club-emblem {
  width: 48px;
  height: 48px;
  border-radius: 15px;
  background: linear-gradient(145deg, #ecc55e, #b78524);
  color: #14120c;
  display: grid;
  place-items: center;
  font-size: 1.7rem;
  box-shadow: 0 8px 24px rgba(200, 150, 46, 0.35);
}

.brand-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.7rem;
  line-height: 1.05;
}

.brand-sub {
  margin: 0.15rem 0 0;
  font-size: 0.78rem;
  color: var(--text-muted);
  letter-spacing: 0.04em;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 0.65rem;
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

.quick-join {
  padding: 1.1rem 1.35rem;
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  border-color: rgba(234, 179, 8, 0.35);
}

.qj-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.qj-head h3 {
  margin: 0;
  font-size: 1rem;
}

.qj-sub {
  font-size: 0.8rem;
  color: var(--text-muted);
}

.qj-fields {
  display: grid;
  grid-template-columns: 1.2fr 0.8fr auto;
  gap: 0.7rem;
}

.qj-fields input {
  background: rgba(0, 0, 0, 0.28);
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 11px;
  padding: 0.65rem 0.9rem;
  color: var(--text-main);
  font-size: 0.94rem;
  outline: none;
}

.qj-fields input:focus {
  border-color: rgba(234, 179, 8, 0.65);
}

.code-inp {
  text-transform: uppercase;
  letter-spacing: 0.22em;
  font-weight: 800;
  text-align: center;
}

.hub-hero {
  text-align: center;
  max-width: 650px;
  margin: 0.8rem auto 0;
}

.hub-badge {
  display: inline-block;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.14em;
  color: var(--accent-gold-soft);
  background: rgba(234, 179, 8, 0.12);
  border: 1px solid rgba(234, 179, 8, 0.3);
  padding: 0.32rem 0.85rem;
  border-radius: 999px;
  margin-bottom: 0.85rem;
}

.hub-hero h2 {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(2.1rem, 4.6vw, 3.3rem);
  line-height: 1.1;
}

.hub-hero p {
  margin: 0.8rem auto 0;
  color: var(--text-muted);
  font-size: 1rem;
  line-height: 1.6;
}

.games-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1.25rem;
  margin-top: 0.4rem;
}

.game-card {
  padding: 1.4rem;
  display: flex;
  flex-direction: column;
  gap: 1.05rem;
  cursor: pointer;
  transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.2s ease, box-shadow 0.2s ease;
  outline: none;
}

.game-card:hover,
.game-card:focus-visible {
  transform: translateY(-6px);
  box-shadow: 0 26px 65px rgba(0, 0, 0, 0.55);
}

.game-card.accent-teal:hover,
.game-card.accent-teal:focus-visible {
  border-color: rgba(45, 212, 191, 0.65);
}

.game-card.accent-gold:hover,
.game-card.accent-gold:focus-visible {
  border-color: rgba(234, 179, 8, 0.7);
}

.game-card.accent-ruby:hover,
.game-card.accent-ruby:focus-visible {
  border-color: rgba(248, 113, 113, 0.65);
}

.game-card.accent-emerald:hover,
.game-card.accent-emerald:focus-visible {
  border-color: rgba(52, 211, 153, 0.7);
}

.game-card.accent-violet:hover,
.game-card.accent-violet:focus-visible {
  border-color: rgba(167, 139, 250, 0.72);
}

.game-card.accent-amber:hover,
.game-card.accent-amber:focus-visible {
  border-color: rgba(251, 146, 60, 0.72);
}

.card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
}

.emblem-box {
  width: 58px;
  height: 58px;
  border-radius: 16px;
  display: grid;
  place-items: center;
  font-family: var(--font-display);
  font-size: 1.85rem;
  font-weight: 800;
  flex-shrink: 0;
}

.emblem-box.wide {
  width: auto;
  padding: 0 0.8rem;
  font-size: 1.32rem;
  letter-spacing: 0.04em;
}

.accent-teal .emblem-box {
  background: linear-gradient(145deg, rgba(45, 212, 191, 0.24), rgba(15, 118, 110, 0.35));
  border: 1px solid rgba(45, 212, 191, 0.45);
  color: #5eead4;
}

.accent-gold .emblem-box {
  background: linear-gradient(145deg, rgba(234, 179, 8, 0.24), rgba(161, 98, 7, 0.35));
  border: 1px solid rgba(234, 179, 8, 0.5);
  color: #fde047;
}

.accent-ruby .emblem-box {
  background: linear-gradient(145deg, rgba(248, 113, 113, 0.24), rgba(153, 27, 27, 0.35));
  border: 1px solid rgba(248, 113, 113, 0.48);
  color: #fca5a5;
}

.accent-emerald .emblem-box {
  background: linear-gradient(145deg, rgba(52, 211, 153, 0.24), rgba(6, 95, 70, 0.38));
  border: 1px solid rgba(52, 211, 153, 0.5);
  color: #6ee7b7;
}

.accent-violet .emblem-box {
  background: linear-gradient(145deg, rgba(167, 139, 250, 0.25), rgba(91, 33, 182, 0.38));
  border: 1px solid rgba(167, 139, 250, 0.5);
  color: #ddd6fe;
}

.accent-amber .emblem-box {
  background: linear-gradient(145deg, rgba(251, 146, 60, 0.25), rgba(154, 52, 18, 0.38));
  border: 1px solid rgba(251, 146, 60, 0.52);
  color: #fdba74;
}

.deck-pill {
  font-size: 0.68rem;
  font-weight: 700;
  color: var(--text-muted);
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.1);
  padding: 0.28rem 0.6rem;
  border-radius: 999px;
  text-align: right;
}

.card-body h3 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.5rem;
}

.subtitle {
  margin: 0.2rem 0 0;
  font-size: 0.78rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--accent-gold-soft);
}

.accent-teal .subtitle { color: #5eead4; }
.accent-ruby .subtitle { color: #fca5a5; }
.accent-emerald .subtitle { color: #6ee7b7; }
.accent-violet .subtitle { color: #c4b5fd; }
.accent-amber .subtitle { color: #fdba74; }

.desc {
  margin: 0.65rem 0 0;
  font-size: 0.9rem;
  line-height: 1.55;
  color: var(--text-muted);
}

.tag-row {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.tag-row li {
  font-size: 0.72rem;
  font-weight: 700;
  padding: 0.24rem 0.58rem;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.09);
  color: var(--text-main);
}

.card-foot {
  margin-top: auto;
  padding-top: 0.85rem;
  border-top: 1px solid rgba(255, 255, 255, 0.09);
  display: flex;
  justify-content: flex-end;
}

.cta-text {
  font-size: 0.88rem;
  font-weight: 800;
  color: var(--accent-gold-soft);
  transition: transform 0.16s ease;
}

.game-card:hover .cta-text {
  transform: translateX(4px);
}

@media (max-width: 920px) {
  .games-grid {
    grid-template-columns: 1fr;
  }

  .qj-fields {
    grid-template-columns: 1fr;
  }
}
</style>
