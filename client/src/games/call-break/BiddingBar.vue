<script setup>
import { computed, ref, watch } from 'vue';

const props = defineProps({
  handSize: {
    type: Number,
    required: true,
  },
  isMyTurn: {
    type: Boolean,
    default: false,
  },
  activeBidderName: {
    type: String,
    default: '',
  },
  myBid: {
    type: Number,
    default: null,
  },
  players: {
    type: Array,
    default: () => [],
  },
});

const emit = defineEmits(['bid']);

const selectedBid = ref(2);

watch(
  () => props.handSize,
  (size) => {
    selectedBid.value = Math.min(Math.max(1, selectedBid.value), Math.max(1, size));
  },
  { immediate: true },
);

const options = computed(() => {
  const list = [];
  for (let i = 1; i <= props.handSize; i += 1) {
    list.push(i);
  }
  return list;
});

const totalBidsSoFar = computed(() =>
  props.players.reduce((sum, p) => sum + (p.bid ?? 0), 0),
);

function submitBid(value) {
  if (!props.isMyTurn) return;
  emit('bid', value);
}
</script>

<template>
  <div class="bidding-bar panel-card" :class="{ active: isMyTurn }">
    <div class="bidding-header">
      <div>
        <span class="phase-tag">BIDDING PHASE</span>
        <h3 v-if="isMyTurn" class="title">Call your tricks (1 – {{ handSize }})</h3>
        <h3 v-else class="title waiting">
          Waiting for <span class="highlight">{{ activeBidderName }}</span> to bid…
        </h3>
      </div>
      <div class="bid-meta">
        <span class="meta-chip">Total Bids: <strong>{{ totalBidsSoFar }}</strong> / {{ handSize }}</span>
        <span v-if="myBid !== null" class="meta-chip yours">Your Bid: <strong>{{ myBid }}</strong></span>
      </div>
    </div>

    <div v-if="isMyTurn" class="bid-grid">
      <button
        v-for="num in options"
        :key="num"
        type="button"
        class="bid-pill"
        :class="{ selected: selectedBid === num }"
        @click="selectedBid = num"
        @dblclick="submitBid(num)"
      >
        {{ num }}
      </button>

      <button
        type="button"
        class="btn btn-gold bid-confirm"
        @click="submitBid(selectedBid)"
      >
        Bid {{ selectedBid }}
      </button>
    </div>
    <p v-if="isMyTurn" class="bid-hint">
      Spades (♠) are always <strong>CUT</strong>. Exact bid scores <strong>+{{ selectedBid * 10 }}</strong>, each over-trick adds <strong>+1</strong>, missing loses <strong>−{{ selectedBid * 10 }}</strong>.
    </p>
  </div>
</template>

<style scoped>
.bidding-bar {
  width: min(680px, calc(100vw - 28px));
  padding: 1rem 1.25rem;
  border-radius: 18px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(9, 25, 21, 0.92);
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.55);
}

.bidding-bar.active {
  border-color: rgba(234, 179, 8, 0.55);
  box-shadow:
    0 20px 50px rgba(0, 0, 0, 0.55),
    0 0 0 1px rgba(234, 179, 8, 0.25),
    0 0 36px rgba(234, 179, 8, 0.14);
}

.bidding-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.phase-tag {
  display: inline-block;
  font-size: 0.68rem;
  font-weight: 800;
  letter-spacing: 0.12em;
  color: var(--accent-gold-soft);
  margin-bottom: 0.2rem;
}

.title {
  margin: 0;
  font-size: 1.08rem;
  font-weight: 700;
}

.title.waiting {
  color: var(--text-muted);
  font-weight: 600;
}

.highlight {
  color: var(--text-main);
  font-weight: 700;
}

.bid-meta {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.meta-chip {
  font-size: 0.78rem;
  padding: 0.28rem 0.65rem;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.07);
  color: var(--text-muted);
}

.meta-chip strong {
  color: var(--text-main);
}

.meta-chip.yours {
  background: rgba(45, 212, 191, 0.14);
  color: #5eead4;
}

.meta-chip.yours strong {
  color: #ccfbf1;
}

.bid-grid {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.42rem;
  margin-top: 0.85rem;
}

.bid-pill {
  min-width: 38px;
  height: 38px;
  padding: 0 0.55rem;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.06);
  color: var(--text-main);
  font-size: 0.92rem;
  font-weight: 700;
  transition: all 0.14s ease;
}

.bid-pill:hover {
  background: rgba(234, 179, 8, 0.18);
  border-color: rgba(234, 179, 8, 0.5);
}

.bid-pill.selected {
  background: linear-gradient(135deg, #f3d277, #c8962e);
  color: #16130b;
  border-color: #f3d277;
  box-shadow: 0 4px 12px rgba(234, 179, 8, 0.35);
}

.bid-confirm {
  margin-left: auto;
  padding: 0.55rem 1.25rem;
}

.bid-hint {
  margin: 0.7rem 0 0;
  font-size: 0.78rem;
  color: var(--text-muted);
}

.bid-hint strong {
  color: var(--text-main);
}
</style>
