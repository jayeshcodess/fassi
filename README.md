# Card Club — Multiplayer Card Game Collection

Real-time multiplayer card game hub built with **Vue 3 (Composition API + Pinia)** and **Node.js + Express + Socket.IO**. Pick a game from the home screen, create a private room with friends or bots, and jump straight in.

## Included Games

- **Call Break (Lakadi)** (`call-break`)
  - 3–6 players, 52-card deck with automatic uneven-deck removal (`C → D → H`, never Spades)
  - Spades (`♠`) are always **CUT** (trump); leading Spades allowed anytime
  - Follow suit required (no forced beat or cut); bid `1..handSize`
  - Scoring: Exact = `+(bid × 10)`, Over = `+(bid × 10 + extra)`, Missed = `-(bid × 10)`
  - Win by **Fixed Rounds** or **Target Score**
- **5-3-2 (Teen Do Paanch)** (`five-three-two`)
  - Strictly 3 players, 30-card deck (`8–A` all suits + `7♠`, `7♥`; removes `2–6`, `7♣`, `7♦`)
  - Rotating targets **5 / 3 / 2**; target-5 player picks the **trump suit** from the first 5 cards and leads
  - Remaining 5 cards dealt after trump selection
  - Full **Card Pulling** between rounds (optional host toggle): surplus players pull random card(s) from short players and return an unwanted card
  - Cumulative net score (`tricksWon − target`) across fixed rounds
- **Bitful (Badam Saat / Sevens)** (`bitful`)
  - 3–6 players, full 52-card deck
  - Player holding **`7♥`** opens first; play one card above/below an open suit (`A` down to `K`) or open another `7`
  - Must play if able; players with no legal card are **auto-skipped** with a notice
  - First player to empty their hand wins the round (`0` pts); remaining cards score `A=1`, `2–10` face, `J=11`, `Q=12`, `K=13` (**lowest total wins**)
  - Win by **Fixed Rounds** or **Point Limit**

## Shared Features

- Authoritative server (`server/games/<gameId>/`) — opponents' cards are never leaked
- Single unified Socket.IO server with room codes, bots, host controls, and per-tab reconnection
- Easy game-registry architecture (`server/games/registry.js` & `client/src/games/registry.js`)

## Local Development

```bash
# Install dependencies
cd server && npm install
cd ../client && npm install

# Terminal 1 — Backend (http://localhost:3001)
cd server && npm run dev

# Terminal 2 — Frontend (http://localhost:5173)
cd client && npm run dev
```

Run unit tests for all game engines:

```bash
cd server && npm test
```

## Deployment Env Vars

- **Backend (`server/`):** `PORT` (default `3001`), `CLIENT_ORIGIN` (frontend URL for CORS)
- **Frontend (`client/`):** `VITE_SERVER_URL` (backend URL)
