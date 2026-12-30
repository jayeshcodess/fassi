<script setup>
import { computed, onMounted } from 'vue';
import { useGameStore } from './stores/gameStore.js';
import LobbyView from './components/LobbyView.vue';
import GameTableView from './components/GameTableView.vue';
import ToastBanner from './components/ToastBanner.vue';

const store = useGameStore();

const showTable = computed(() => Boolean(store.gameState && store.phase !== 'lobby'));

onMounted(() => {
  store.connect();
});
</script>

<template>
  <ToastBanner />
  <GameTableView v-if="showTable" />
  <LobbyView v-else />
</template>
