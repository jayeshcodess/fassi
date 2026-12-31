<script setup>
import { computed, onMounted } from 'vue';
import { useGameStore } from './stores/gameStore.js';
import { getTableComponent } from './games/registry.js';
import GameHubView from './components/GameHubView.vue';
import LobbyView from './components/LobbyView.vue';
import ToastBanner from './components/ToastBanner.vue';

const store = useGameStore();

const showTable = computed(() => Boolean(store.gameState && store.phase !== 'lobby'));
const activeTableComponent = computed(() => getTableComponent(store.activeGameId));
const showHub = computed(() => !store.inRoom && !store.selectedGameId);

onMounted(() => {
  store.connect();
});
</script>

<template>
  <ToastBanner />
  <component :is="activeTableComponent" v-if="showTable" />
  <GameHubView v-else-if="showHub" />
  <LobbyView v-else />
</template>
