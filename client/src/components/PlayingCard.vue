<script setup>
import { computed } from 'vue';
import { getSuitMeta } from '../utils/cards.js';

const props = defineProps({
  card: {
    type: Object,
    required: true,
  },
  size: {
    type: String,
    default: 'md', // 'sm' | 'md' | 'lg'
  },
  playable: {
    type: Boolean,
    default: false,
  },
  dimmed: {
    type: Boolean,
    default: false,
  },
  winning: {
    type: Boolean,
    default: false,
  },
  showCutBadge: {
    type: Boolean,
    default: false,
  },
  ledSuit: {
    type: Boolean,
    default: false,
  },
  trumpSuit: {
    type: String,
    default: null, // Optional dynamic trump suit; falls back to Spades (Call Break) when null
  },
  isWild: {
    type: Boolean,
    default: false, // Highlights wildcard / joker cards in Rummy
  },
  selected: {
    type: Boolean,
    default: false, // Lifts and outlines selected cards in Rummy
  },
});

const emit = defineEmits(['select']);

const suitMeta = computed(() => getSuitMeta(props.card.suit));
const isPrintedJoker = computed(() => Boolean(props.card.isPrintedJoker || props.card.suit === 'J'));
const isCourt = computed(() => ['J', 'Q', 'K', 'A'].includes(props.card.rank));
const isCardTrump = computed(() =>
  props.trumpSuit ? props.card.suit === props.trumpSuit : props.card.suit === 'S',
);
const cutBadgeText = computed(() => (props.trumpSuit ? 'TRUMP' : 'CUT'));

function onClick() {
  if (!props.playable || props.dimmed) return;
  emit('select', props.card);
}
</script>

<template>
  <button
    type="button"
    class="playing-card"
    :class="[
      `size-${size}`,
      `suit-${suitMeta.color}`,
      {
        playable: playable && !dimmed,
        dimmed,
        winning,
        selected,
        trump: !isPrintedJoker && isCardTrump,
        'wild-card': isWild || isPrintedJoker,
        'printed-joker': isPrintedJoker,
        'led-card': ledSuit,
      },
    ]"
    :disabled="dimmed || !playable"
    :aria-label="isPrintedJoker ? 'Printed Joker' : `${card.rank} of ${suitMeta.name}${isWild ? ' (Wild Joker)' : isCardTrump ? (trumpSuit ? ' (TRUMP)' : ' (CUT trump)') : ''}`"
    @click="onClick"
  >
    <span v-if="showCutBadge && isCardTrump && !isPrintedJoker" class="cut-badge">{{ cutBadgeText }}</span>
    <span v-if="isWild || isPrintedJoker" class="wild-badge">{{ isPrintedJoker ? 'JOKER' : 'WILD' }}</span>
    <span v-if="winning" class="win-badge">WIN</span>

    <span class="corner top-left">
      <span class="rank">{{ isPrintedJoker ? 'JK' : card.rank }}</span>
      <span class="suit">{{ suitMeta.symbol }}</span>
    </span>

    <span class="center-emblem" :class="{ court: isCourt || isPrintedJoker }">
      <span v-if="isPrintedJoker" class="joker-inner">
        <span class="joker-icon">🃏</span>
      </span>
      <span v-else-if="card.rank === 'A'" class="ace-pip">{{ suitMeta.symbol }}</span>
      <span v-else-if="isCourt" class="court-inner">
        <span class="court-rank">{{ card.rank }}</span>
        <span class="court-suit">{{ suitMeta.symbol }}</span>
      </span>
      <span v-else class="num-pip">{{ suitMeta.symbol }}</span>
    </span>

    <span class="corner bottom-right">
      <span class="rank">{{ card.rank }}</span>
      <span class="suit">{{ suitMeta.symbol }}</span>
    </span>
  </button>
</template>

<style scoped>
.playing-card {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  border-radius: 12px;
  border: 1.5px solid #d7d2c6;
  background: linear-gradient(155deg, #ffffff 0%, #f5f3ec 100%);
  box-shadow:
    0 8px 20px rgba(0, 0, 0, 0.32),
    inset 0 1px 0 rgba(255, 255, 255, 0.9);
  padding: 6px;
  color: var(--card-black);
  user-select: none;
  flex-shrink: 0;
  transition:
    transform 0.16s cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 0.16s ease,
    filter 0.18s ease,
    opacity 0.18s ease,
    border-color 0.18s ease;
}

.playing-card:disabled {
  cursor: default;
  opacity: 1;
}

.playing-card.suit-red {
  color: var(--card-red);
}

.playing-card.trump {
  border-color: #9ec5be;
  background: linear-gradient(155deg, #fbfffe 0%, #eef6f4 100%);
}

.playing-card.wild-card {
  border-color: #a78bfa;
  box-shadow:
    0 8px 20px rgba(0, 0, 0, 0.34),
    0 0 0 1.5px rgba(167, 139, 250, 0.55);
}

.playing-card.printed-joker {
  color: #6d28d9;
  background: linear-gradient(155deg, #faf5ff 0%, #ede9fe 100%);
}

.playing-card.selected {
  transform: translateY(-16px);
  border-color: #facc15;
  box-shadow:
    0 16px 30px rgba(0, 0, 0, 0.48),
    0 0 0 2.5px #facc15;
  z-index: 25 !important;
}

.wild-badge {
  position: absolute;
  top: -8px;
  right: 4px;
  font-size: 0.5rem;
  font-weight: 900;
  letter-spacing: 0.06em;
  padding: 1px 5px;
  border-radius: 99px;
  background: linear-gradient(135deg, #8b5cf6, #6d28d9);
  color: #faf5ff;
  line-height: 1.35;
  pointer-events: none;
}

.joker-inner {
  display: flex;
  align-items: center;
  justify-content: center;
}
.joker-icon {
  font-size: 2rem;
  line-height: 1;
}
.size-sm .joker-icon { font-size: 1.45rem; }
.size-lg .joker-icon { font-size: 2.5rem; }

/* Sizes */
.size-sm {
  width: 56px;
  height: 80px;
  padding: 4px;
  border-radius: 8px;
}

.size-md {
  width: 78px;
  height: 112px;
  padding: 6px;
  border-radius: 11px;
}

.size-lg {
  width: 92px;
  height: 132px;
  padding: 7px;
  border-radius: 13px;
}

/* States */
.playing-card.playable {
  cursor: pointer;
}

.playing-card.playable:hover {
  transform: translateY(-20px) scale(1.045);
  box-shadow:
    0 18px 34px rgba(0, 0, 0, 0.45),
    0 0 0 2px rgba(234, 179, 8, 0.72);
  z-index: 30 !important;
}

.playing-card.dimmed {
  opacity: 0.42;
  filter: grayscale(0.65) brightness(0.76);
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.25);
}

.playing-card.winning {
  border-color: #eab308;
  box-shadow:
    0 0 0 3px rgba(234, 179, 8, 0.55),
    0 12px 30px rgba(234, 179, 8, 0.35),
    0 10px 24px rgba(0, 0, 0, 0.45);
}

.playing-card.led-card:not(.winning) {
  border-color: rgba(255, 255, 255, 0.9);
  box-shadow:
    0 0 0 2px rgba(148, 210, 189, 0.45),
    0 10px 24px rgba(0, 0, 0, 0.4);
}

.cut-badge,
.win-badge {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  font-size: 0.56rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  padding: 1px 6px;
  border-radius: 99px;
  line-height: 1.35;
  white-space: nowrap;
  pointer-events: none;
}

.cut-badge {
  top: -8px;
  background: linear-gradient(135deg, #14b8a6, #0f766e);
  color: #f0fdfa;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.35);
}

.win-badge {
  bottom: -9px;
  background: linear-gradient(135deg, #facc15, #ca8a04);
  color: #1c1917;
  box-shadow: 0 2px 8px rgba(234, 179, 8, 0.5);
}

.corner {
  display: flex;
  flex-direction: column;
  align-items: center;
  line-height: 0.95;
  font-weight: 800;
  width: fit-content;
}

.bottom-right {
  align-self: flex-end;
  transform: rotate(180deg);
}

.size-sm .rank {
  font-size: 0.72rem;
}

.size-sm .suit {
  font-size: 0.68rem;
}

.size-md .rank {
  font-size: 0.98rem;
}

.size-md .suit {
  font-size: 0.92rem;
}

.size-lg .rank {
  font-size: 1.12rem;
}

.size-lg .suit {
  font-size: 1.05rem;
}

.center-emblem {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}

.num-pip {
  font-size: 2.1rem;
  opacity: 0.92;
  line-height: 1;
}

.size-sm .num-pip {
  font-size: 1.45rem;
}

.size-lg .num-pip {
  font-size: 2.5rem;
}

.ace-pip {
  font-size: 2.75rem;
  line-height: 1;
  filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.12));
}

.size-sm .ace-pip {
  font-size: 1.85rem;
}

.size-lg .ace-pip {
  font-size: 3.2rem;
}

.court-inner {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border: 1.5px solid currentColor;
  border-radius: 6px;
  padding: 2px 8px;
  opacity: 0.88;
  background: rgba(255, 255, 255, 0.55);
}

.court-rank {
  font-family: var(--font-display);
  font-size: 1.35rem;
  font-weight: 800;
  line-height: 1.05;
}

.court-suit {
  font-size: 0.95rem;
  line-height: 1;
}

.size-sm .court-inner {
  padding: 1px 5px;
}

.size-sm .court-rank {
  font-size: 0.95rem;
}

.size-sm .court-suit {
  font-size: 0.65rem;
}

.size-lg .court-rank {
  font-size: 1.65rem;
}

.size-lg .court-suit {
  font-size: 1.15rem;
}

@media (max-width: 720px) {
  .size-md {
    width: 60px;
    height: 88px;
    padding: 4px;
    border-radius: 9px;
  }

  .size-md .rank {
    font-size: 0.82rem;
  }

  .size-md .suit {
    font-size: 0.76rem;
  }

  .size-md .num-pip {
    font-size: 1.6rem;
  }

  .size-md .ace-pip {
    font-size: 2rem;
  }

  .size-md .court-rank {
    font-size: 1.05rem;
  }

  .size-md .court-inner {
    padding: 1px 5px;
  }

  .size-lg {
    width: 72px;
    height: 104px;
  }

  .playing-card.playable:hover {
    transform: translateY(-14px) scale(1.03);
  }
}
</style>
