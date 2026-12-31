export const FALLBACK_GAMES = [
  {
    id: 'call-break',
    name: 'Call Break',
    subtitle: 'Lakadi · Trick-Taking',
    description: 'Bid your tricks and outplay the table. Spades are always CUT (trump).',
    minPlayers: 3,
    maxPlayers: 6,
    deckLabel: '52 cards (auto-adjusted)',
    emblem: '♠',
    accent: 'teal',
    tags: ['3–6 Players', 'Spades CUT', 'Bidding'],
    defaultSettings: {
      mode: 'maxRounds',
      maxRounds: 5,
      targetScore: 100,
    },
  },
  {
    id: 'five-three-two',
    name: '5-3-2',
    subtitle: 'Teen Do Paanch · 3-Player',
    description: '30-card Indian trick-taking game with 5/3/2 targets, chosen trump & card pulling.',
    minPlayers: 3,
    maxPlayers: 3,
    deckLabel: '30 cards (8–A + 7♠, 7♥)',
    emblem: '5·3·2',
    accent: 'gold',
    tags: ['3 Players', '30 Cards', 'Card Pull'],
    defaultSettings: {
      maxRounds: 3,
      enablePulling: true,
    },
  },
  {
    id: 'bitful',
    name: 'Bitful',
    subtitle: 'Badam Saat · Sevens',
    description: 'Start with 7♥ and build each suit up to K and down to A. Empty your hand first!',
    minPlayers: 3,
    maxPlayers: 6,
    deckLabel: '52 cards (full deck)',
    emblem: '7♥',
    accent: 'ruby',
    tags: ['3–6 Players', '7♥ Starts', 'Low Score Wins'],
    defaultSettings: {
      mode: 'maxRounds',
      maxRounds: 3,
      targetScore: 100,
    },
  },
];

export const GAME_HIGHLIGHTS = {
  'call-break': {
    badge: '♠ SPADES ALWAYS CUT',
    headline: 'Outbid the table.\nClaim every trick.',
    summary:
      'Classic 3–6 player Call Break / Lakadi with server-authoritative shuffling, automatic uneven-deck adjustment, smart optional bots, and seamless reconnection.',
    chips: [
      ['3–6 Players', 'bots optional'],
      ['Follow Suit', 'No forced beat/cut'],
      ['Lead Spades', 'anytime'],
      ['Bid 1+', 'Exact = bid × 10'],
    ],
    rules: [
      { icon: '♠', text: 'Spades are always <strong>CUT (Trump)</strong>' },
      { icon: '↪', text: 'Can lead Spades on any trick' },
      { icon: '✓', text: 'Exact: <strong>bid × 10</strong> · Over: <strong>+1</strong> each · Miss: <strong>−bid × 10</strong>' },
    ],
  },
  'five-three-two': {
    badge: '5·3·2 · TEEN DO PAANCH',
    headline: 'Hit your target.\nPull the winners’ edge.',
    summary:
      'Fast 3-player, 30-card Indian trick-taking game. First 5 cards decide the trump suit, targets rotate 5 / 3 / 2 each round, and extra tricks earn random card pulls next round.',
    chips: [
      ['3 Players', 'bots optional'],
      ['30 Cards', '8–A + 7♠, 7♥'],
      ['Targets', '5 / 3 / 2 rotating'],
      ['Card Pull', 'Steal & return'],
    ],
    rules: [
      { icon: '★', text: 'Target-5 player picks <strong>Trump</strong> from first 5 cards & leads' },
      { icon: '⇄', text: 'Surplus tricks <strong>pull random card(s)</strong> from short players next round' },
      { icon: 'Σ', text: 'Score = <strong>tricks won − target</strong> (highest total wins)' },
    ],
  },
  bitful: {
    badge: '7♥ BADAM SAAT · SEVENS',
    headline: 'Open with 7♥.\nClear your hand first.',
    summary:
      'All 52 cards are dealt. Play cards adjacent to each suit’s chain from 7 down to A and up to K, or open a new 7. First empty hand wins the round — everyone else counts remaining points.',
    chips: [
      ['3–6 Players', 'bots optional'],
      ['7♥ Starts', 'then 6♥ / 8♥ / other 7s'],
      ['Auto-Skip', 'when no card fits'],
      ['Values', 'A=1 · J=11 · Q=12 · K=13'],
    ],
    rules: [
      { icon: '♥', text: 'Whoever holds <strong>7♥</strong> always plays first' },
      { icon: '↔', text: 'Play <strong>one card above/below</strong> an open suit, or any new <strong>7</strong>' },
      { icon: '↓', text: 'Remaining cards count as penalty (<strong>A=1 … K=13</strong>). Lowest total wins!' },
    ],
  },
};
