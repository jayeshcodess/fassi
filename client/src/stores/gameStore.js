import { defineStore } from 'pinia';
import { io } from 'socket.io-client';

const SESSION_KEY = 'call_break_session_v1';

function loadSavedSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function persistSession(session) {
  try {
    if (session) {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } else {
      sessionStorage.removeItem(SESSION_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export const useGameStore = defineStore('game', {
  state: () => ({
    socket: null,
    connected: false,
    connecting: false,
    roomCode: null,
    playerId: null,
    sessionToken: null,
    playerName: '',
    roomState: null,
    gameState: null,
    lastTrickBanner: null,
    trickBannerTimer: null,
    toast: null,
    toastTimer: null,
    scoreboardOpen: false,
    pendingAction: false,
  }),

  getters: {
    inRoom(state) {
      return Boolean(state.roomState && state.roomCode);
    },
    phase(state) {
      return state.gameState?.phase || state.roomState?.phase || 'home';
    },
    isHost(state) {
      const hostId = state.gameState?.hostId || state.roomState?.hostId;
      return Boolean(hostId && state.playerId && hostId === state.playerId);
    },
    myHand(state) {
      return state.gameState?.me?.hand || [];
    },
    legalCardSet(state) {
      return new Set(state.gameState?.me?.legalCardIds || []);
    },
    isMyTurn(state) {
      return Boolean(state.gameState?.me?.isMyTurn);
    },
    mePlayer(state) {
      if (!state.gameState) return null;
      return state.gameState.players.find((p) => p.id === state.playerId) || null;
    },
    currentTurnPlayer(state) {
      if (!state.gameState) return null;
      return state.gameState.players[state.gameState.currentTurnIndex] || null;
    },
    settings(state) {
      return state.gameState?.settings || state.roomState?.settings || {
        mode: 'maxRounds',
        maxRounds: 5,
        targetScore: 100,
      };
    },
  },

  actions: {
    connect() {
      if (this.socket) return;

      this.connecting = true;
      const serverUrl = import.meta.env.VITE_SERVER_URL || undefined;
      const socket = io(serverUrl, {
        transports: ['websocket', 'polling'],
        autoConnect: true,
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 800,
      });

      this.socket = socket;

      socket.on('connect', () => {
        this.connected = true;
        this.connecting = false;

        // Auto-reconnect into active session on refresh / reconnect
        const saved = loadSavedSession();
        if (saved?.roomCode && saved?.sessionToken) {
          this.playerName = saved.playerName || this.playerName;
          socket.emit(
            'reconnectSession',
            {
              roomCode: saved.roomCode,
              sessionToken: saved.sessionToken,
            },
            (res) => {
              if (res?.ok && res.data) {
                this.roomCode = res.data.roomCode;
                this.playerId = res.data.playerId;
                this.sessionToken = res.data.sessionToken;
                this.showToast('Reconnected to your game.', 'info');
              } else {
                persistSession(null);
              }
            },
          );
        }
      });

      socket.on('disconnect', () => {
        this.connected = false;
      });

      socket.on('roomState', (roomState) => {
        this.roomState = roomState;
        this.roomCode = roomState.roomCode;
      });

      socket.on('gameState', (gameState) => {
        this.gameState = gameState;
        this.roomCode = gameState.roomCode;
        if (gameState.phase === 'bidding' || gameState.phase === 'playing') {
          this.scoreboardOpen = false;
        }
      });

      socket.on('trickResolved', (summary) => {
        this.lastTrickBanner = summary;
        if (this.trickBannerTimer) clearTimeout(this.trickBannerTimer);
        this.trickBannerTimer = setTimeout(() => {
          this.lastTrickBanner = null;
          this.trickBannerTimer = null;
        }, 1600);
      });

      socket.on('roundEnded', () => {
        this.lastTrickBanner = null;
      });

      socket.on('gameEnded', () => {
        this.lastTrickBanner = null;
      });

      socket.on('error', (payload) => {
        const msg = payload?.message || 'Action could not be completed.';
        this.showToast(msg, 'error');
      });
    },

    showToast(message, type = 'info', duration = 3200) {
      this.toast = { message, type, id: Date.now() };
      if (this.toastTimer) clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => {
        this.toast = null;
        this.toastTimer = null;
      }, duration);
    },

    clearToast() {
      this.toast = null;
      if (this.toastTimer) {
        clearTimeout(this.toastTimer);
        this.toastTimer = null;
      }
    },

    emitWithAck(event, payload = {}) {
      return new Promise((resolve) => {
        if (!this.socket || !this.connected) {
          this.showToast('Not connected to server.', 'error');
          resolve({ ok: false, error: 'Not connected' });
          return;
        }
        this.socket.emit(event, payload, (res) => {
          resolve(res || { ok: true });
        });
      });
    },

    async createRoom(playerName, settings) {
      const cleanName = playerName.trim();
      if (!cleanName) {
        this.showToast('Please enter your name first.', 'error');
        return false;
      }
      this.pendingAction = true;
      const res = await this.emitWithAck('createRoom', {
        playerName: cleanName,
        settings,
      });
      this.pendingAction = false;

      if (res.ok && res.data) {
        this.playerName = cleanName;
        this.roomCode = res.data.roomCode;
        this.playerId = res.data.playerId;
        this.sessionToken = res.data.sessionToken;
        this.gameState = null;
        persistSession({
          roomCode: this.roomCode,
          playerId: this.playerId,
          sessionToken: this.sessionToken,
          playerName: cleanName,
        });
        return true;
      }
      return false;
    },

    async joinRoom(roomCode, playerName) {
      const cleanName = playerName.trim();
      const cleanCode = roomCode.trim().toUpperCase();
      if (!cleanName) {
        this.showToast('Please enter your name first.', 'error');
        return false;
      }
      if (!cleanCode) {
        this.showToast('Please enter a room code.', 'error');
        return false;
      }

      const saved = loadSavedSession();
      const tokenToReuse =
        saved && saved.roomCode === cleanCode ? saved.sessionToken : null;

      this.pendingAction = true;
      const res = await this.emitWithAck('joinRoom', {
        roomCode: cleanCode,
        playerName: cleanName,
        sessionToken: tokenToReuse,
      });
      this.pendingAction = false;

      if (res.ok && res.data) {
        this.playerName = cleanName;
        this.roomCode = res.data.roomCode;
        this.playerId = res.data.playerId;
        this.sessionToken = res.data.sessionToken;
        persistSession({
          roomCode: this.roomCode,
          playerId: this.playerId,
          sessionToken: this.sessionToken,
          playerName: cleanName,
        });
        return true;
      }
      return false;
    },

    async leaveRoom() {
      if (this.socket && this.connected) {
        await this.emitWithAck('leaveRoom');
      }
      this.roomCode = null;
      this.playerId = null;
      this.sessionToken = null;
      this.roomState = null;
      this.gameState = null;
      this.lastTrickBanner = null;
      this.scoreboardOpen = false;
      persistSession(null);
    },

    async updateSettings(settings) {
      await this.emitWithAck('updateSettings', { settings });
    },

    async addBot() {
      await this.emitWithAck('addBot');
    },

    async removeBot(botId) {
      await this.emitWithAck('removeBot', { botId });
    },

    async startGame() {
      await this.emitWithAck('startGame');
    },

    async placeBid(bid) {
      await this.emitWithAck('placeBid', { bid });
    },

    async playCard(cardId) {
      await this.emitWithAck('playCard', { cardId });
    },

    async nextRound() {
      await this.emitWithAck('nextRound');
    },

    async playAgain() {
      await this.emitWithAck('playAgain');
    },
  },
});
