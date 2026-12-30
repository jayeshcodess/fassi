<script setup>
import { useGameStore } from '../stores/gameStore.js';

const store = useGameStore();
</script>

<template>
  <Transition name="pop">
    <div
      v-if="store.toast"
      class="toast"
      :class="`toast-${store.toast.type}`"
      role="status"
      @click="store.clearToast()"
    >
      <span class="dot" />
      <span>{{ store.toast.message }}</span>
    </div>
  </Transition>
</template>

<style scoped>
.toast {
  position: fixed;
  top: 18px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 200;
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.65rem 1.1rem;
  border-radius: 999px;
  font-size: 0.88rem;
  font-weight: 600;
  backdrop-filter: blur(12px);
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.4);
  cursor: pointer;
  max-width: calc(100vw - 32px);
}

.toast-error {
  background: rgba(127, 29, 29, 0.92);
  border: 1px solid rgba(248, 113, 113, 0.45);
  color: #fee2e2;
}

.toast-info {
  background: rgba(15, 42, 36, 0.94);
  border: 1px solid rgba(45, 212, 191, 0.4);
  color: #ccfbf1;
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: currentColor;
  flex-shrink: 0;
}
</style>
