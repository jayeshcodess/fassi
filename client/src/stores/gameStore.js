import { defineStore } from 'pinia';
import { io } from 'socket.io-client';
import { FALLBACK_GAMES } from '../games/catalog.js';
import { getSuitMeta } from '../utils/cards.js';

const SESSION_KEY = 'card_collection_session_v1';
const LEGACY_SESSION_KEY = 'call_break_session_v1';

function loadSavedSession() {
  try {
    const raw =
      sessionStorage.getItem(SESSION_KEY) || sessionStorage.getItem(LEGACY_SESSION_KEY);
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
      sessionStorage.removeItem(LEGACY_SESSION_KEY);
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
    gameCatalog: [...FALLBACK_GAMES],
    selectedGameId: null, // null = showing Game Hub home screen
    roomCode: null,
    playerId: null,
    sessionToken: null,
    playerName: '',
    roomState: null,
    gameState: null,
    lastTrickBanner: null,
    trickBannerTimer: null,
    skipNotice: null,
    skipNoticeTimer: null,
    toast: null,
    toastTimer: null,
    scoreboardOpen: false,
    pendingAction: false,
  }),

  getters: {
    inRoom(state) {
      return Boolean(state.roomState && state.roomCode);
    },
    activeGameId(state) {
      return state.gameState?.gameId || state.roomState?.gameId || state.selectedGameId || 'call-break';
    },
    activeGameMeta(state) {
      const id = state.gameState?.gameId || state.roomState?.gameId || state.selectedGameId;
      if (!id) return null;
      return (
        state.roomState?.gameMeta ||
        state.gameCatalog.find((g) => g.id === id) ||
        FALLBACK_GAMES.find((g) => g.id === id) ||
        null
      );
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
      return (
        state.gameState?.settings ||
        state.roomState?.settings ||
        state.activeGameMeta?.defaultSettings || {
          mode: 'maxRounds',
          maxRounds: 5,
          targetScore: 100,
        }
      );
    },
  },

  actions: {
    selectGame(gameId) {
      this.selectedGameId = gameId;
    },

    clearSelectedGame() {
      if (!this.inRoom) {
        this.selectedGameId = null;
      }
    },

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

        // Fetch live catalog from server
        socket.emit('listGames', {}, (res) => {
          if (res?.ok && Array.isArray(res.data?.games) && res.data.games.length > 0) {
            this.gameCatalog = res.data.games;
          }
        });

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
                this.selectedGameId = res.data.gameId || this.selectedGameId;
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
        if (roomState.gameId) {
          this.selectedGameId = roomState.gameId;
        }
      });

      socket.on('gameState', (gameState) => {
        this.gameState = gameState;
        this.roomCode = gameState.roomCode;
        if (gameState.gameId) {
          this.selectedGameId = gameState.gameId;
        }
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

      socket.on(
        'cardSwapped',
        ({ pullerId, pullerName, victimId, victimName, pulledCard, returnedCard }) => {
          const fmt = (c) => `${c.rank}${getSuitMeta(c.suit).symbol}`;
          if (pulledCard && returnedCard && victimId === this.playerId) {
            this.showToast(
              `${pullerName} took your ${fmt(pulledCard)} and gave you ${fmt(returnedCard)}.`,
              'info',
              5000,
            );
          } else if (pulledCard && returnedCard && pullerId === this.playerId) {
            this.showToast(
              `You took ${fmt(pulledCard)} from ${victimName} and gave ${fmt(returnedCard)}.`,
              'info',
              4200,
            );
          } else {
            this.showToast(
              `${pullerName} pulled 1 card from ${victimName} and returned a card.`,
              'info',
              2600,
            );
          }
        },
      );

      socket.on('turnSkipped', ({ playerId, playerName }) => {
        const isMe = playerId === this.playerId;
        this.skipNotice = {
          playerId,
          playerName: isMe ? 'You' : playerName,
          id: Date.now(),
        };
        if (this.skipNoticeTimer) clearTimeout(this.skipNoticeTimer);
        this.skipNoticeTimer = setTimeout(() => {
          this.skipNotice = null;
          this.skipNoticeTimer = null;
        }, 1500);
      });

      socket.on('sideShowResult', ({ requesterName, targetName, accepted, loserName }) => {
        if (!accepted) {
          this.showToast(`${targetName} declined ${requesterName}'s Side Show.`, 'info', 3000);
        } else {
          this.showToast(`Side Show: ${loserName} lost and packed.`, 'info', 3400);
        }
      });

      socket.on('chipsRebought', ({ playerName, amount }) => {
        this.showToast(`${playerName} rebought +${Number(amount).toLocaleString()} chips.`, 'info', 2600);
      });

      socket.on('wrongShow', ({ playerName, reason, penalty }) => {
        this.showToast(
          `${playerName} made a Wrong Show (+${penalty} pts): ${reason}`,
          'error',
          4600,
        );
      });

      socket.on('roundEnded', () => {
        this.lastTrickBanner = null;
        this.skipNotice = null;
      });

      socket.on('gameEnded', () => {
        this.lastTrickBanner = null;
        this.skipNotice = null;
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

    async createRoom(playerName, settings, gameId = null) {
      const cleanName = playerName.trim();
      if (!cleanName) {
        this.showToast('Please enter your name first.', 'error');
        return false;
      }
      const chosenGame = gameId || this.selectedGameId || 'call-break';
      this.pendingAction = true;
      const res = await this.emitWithAck('createRoom', {
        playerName: cleanName,
        settings,
        gameId: chosenGame,
      });
      this.pendingAction = false;

      if (res.ok && res.data) {
        this.playerName = cleanName;
        this.roomCode = res.data.roomCode;
        this.playerId = res.data.playerId;
        this.sessionToken = res.data.sessionToken;
        this.selectedGameId = res.data.gameId || chosenGame;
        this.gameState = null;
        persistSession({
          roomCode: this.roomCode,
          gameId: this.selectedGameId,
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
        this.selectedGameId = res.data.gameId || this.selectedGameId;
        persistSession({
          roomCode: this.roomCode,
          gameId: this.selectedGameId,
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
      this.skipNotice = null;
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

    async sendGameAction(action, payload = {}) {
      return this.emitWithAck('gameAction', { action, payload });
    },

    // Convenience wrappers
    async placeBid(bid) {
      await this.sendGameAction('placeBid', { bid });
    },

    async playCard(cardId) {
      await this.sendGameAction('playCard', { cardId });
    },

    async selectTrump(suit) {
      await this.sendGameAction('selectTrump', { suit });
    },

    async pullCard() {
      await this.sendGameAction('pullCard', {});
    },

    async returnCard(cardId) {
      await this.sendGameAction('returnCard', { cardId });
    },

    async seeCards() {
      await this.sendGameAction('seeCards', {});
    },

    async tpCall() {
      await this.sendGameAction('call', {});
    },

    async tpRaise() {
      await this.sendGameAction('raise', {});
    },

    async tpPack() {
      await this.sendGameAction('pack', {});
    },

    async tpShow() {
      await this.sendGameAction('show', {});
    },

    async tpRequestSideShow() {
      await this.sendGameAction('requestSideShow', {});
    },

    async tpRespondSideShow(accept) {
      await this.sendGameAction('respondSideShow', { accept });
    },

    async tpRebuy() {
      await this.sendGameAction('rebuy', {});
    },

    async rummyDrawClosed() {
      await this.sendGameAction('drawClosed', {});
    },

    async rummyDrawOpen() {
      await this.sendGameAction('drawOpen', {});
    },

    async rummyDiscard(cardId) {
      await this.sendGameAction('discardCard', { cardId });
    },

    async rummyDrop() {
      await this.sendGameAction('drop', {});
    },

    async rummyDeclare(discardCardId, groups) {
      await this.sendGameAction('declare', { discardCardId, groups });
    },

    async rummySaveGroups(groupIds) {
      await this.sendGameAction('saveGroups', { groupIds });
    },

    async rummyAutoArrange() {
      await this.sendGameAction('autoArrange', {});
    },

    async pokerFold() {
      await this.sendGameAction('fold', {});
    },

    async pokerCheck() {
      await this.sendGameAction('check', {});
    },

    async pokerCall() {
      await this.sendGameAction('call', {});
    },

    async pokerRaise(amount) {
      await this.sendGameAction('raise', { amount });
    },

    async pokerAllIn() {
      await this.sendGameAction('allIn', {});
    },

    async pokerRebuy() {
      await this.sendGameAction('rebuy', {});
    },

    async nextRound() {
      await this.sendGameAction('nextRound', {});
    },

    async playAgain() {
      await this.emitWithAck('playAgain');
    },
  },
});
