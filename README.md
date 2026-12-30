# Call Break (Lakadi) — Multiplayer Card Game

Real-time multiplayer trick-taking card game built with **Vue 3 (Composition API + Pinia)** and **Node.js + Express + Socket.IO**.

## Features

- **Authoritative Server (`server/`):** All shuffling, dealing, turn validation, trick resolution, and scoring run strictly on the server. Clients only receive their own hand (`cardCount` only for opponents).
- **Classic Call Break / Lakadi Rules:**
  - Standard 52-card deck (`A` highest → `2` lowest)
  - 3–6 players with automatic uneven-deck adjustment (removes lowest non-Spade cards in `C → D → H` order)
  - Spades (`♠`) are always the **CUT** (trump) suit; leading Spades is allowed on any trick
  - Follow suit required when able (not forced to beat, not forced to cut when void)
  - Bidding `1` to `handSize`
  - Scoring: Exact = `+(bid × 10)`, Over = `+(bid × 10 + extra)`, Failed = `-(bid × 10)`
  - Configurable win condition: **Fixed Rounds** or **Target Score**
- **Multiplayer & QoL:** Short room codes, optional bot players, live deck-adjustment preview, per-tab session reconnection, responsive emerald-felt UI.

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

Run server game-engine unit tests:

```bash
cd server && npm test
```

## Deployment Env Vars

- **Backend (`server/`):** `PORT` (default `3001`), `CLIENT_ORIGIN` (frontend URL for CORS)
- **Frontend (`client/`):** `VITE_SERVER_URL` (backend URL)
