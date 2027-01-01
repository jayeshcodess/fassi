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
  {
    id: 'teen-patti',
    name: 'Teen Patti',
    subtitle: '3 Patti · Virtual Chips',
    description: 'Classic 3-card Indian poker with Boot, Blind/Seen, Chaal, Side Show & Show using virtual chips.',
    minPlayers: 2,
    maxPlayers: 6,
    deckLabel: '52 cards (3 each)',
    emblem: '3P',
    accent: 'emerald',
    tags: ['2–6 Players', '5,000 Chips', 'Blind & Chaal'],
    defaultSettings: {
      startingChips: 5000,
      bootAmount: 50,
    },
  },
  {
    id: 'rummy',
    name: 'Rummy',
    subtitle: '13-Card Indian Rummy',
    description: '3-deck 13-card Rummy with all Jokers & wildcard cut Joker. Make 1 Pure + 2nd Sequence to declare!',
    minPlayers: 2,
    maxPlayers: 6,
    deckLabel: '3 decks (162 cards)',
    emblem: '13R',
    accent: 'violet',
    tags: ['2–6 Players', '3 Decks + Jokers', 'Drop 20/40'],
    defaultSettings: {
      mode: 'maxRounds',
      maxRounds: 3,
      targetScore: 200,
    },
  },
  {
    id: 'poker',
    name: "Texas Hold'em",
    subtitle: 'Poker · Virtual Chips',
    description: "Classic No-Limit Texas Hold'em with community cards, side pots, Check/Call/Raise/Fold & virtual chips.",
    minPlayers: 2,
    maxPlayers: 6,
    deckLabel: '52 cards (2 hole + 5 board)',
    emblem: 'PK',
    accent: 'amber',
    tags: ['2–6 Players', '5,000 Chips', '25/50 Blinds'],
    defaultSettings: {
      startingChips: 5000,
      smallBlind: 25,
      bigBlind: 50,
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
  'teen-patti': {
    badge: '3 PATTI · VIRTUAL CHIPS',
    headline: 'Play blind.\nCall the showdown.',
    summary:
      'Classic 2–6 player Teen Patti with virtual chips. Start with 5,000 chips and 50 boot, play Blind or Seen (Chaal costs 2×), challenge a Seen neighbor with Side Show, or call Show heads-up.',
    chips: [
      ['2–6 Players', 'bots optional'],
      ['5,000 Chips', '50 boot default'],
      ['Blind / Seen', 'Chaal = 2× stake'],
      ['Unlimited', 'Rebuy if busted'],
    ],
    rules: [
      { icon: '★', text: 'Hands: <strong>Trail</strong> &gt; <strong>Pure Seq</strong> &gt; <strong>Seq</strong> &gt; <strong>Color</strong> &gt; <strong>Pair</strong> &gt; <strong>High</strong>' },
      { icon: '👁', text: '<strong>A-K-Q</strong> is top sequence, <strong>A-2-3</strong> is second highest' },
      { icon: '⇄', text: '<strong>Side Show</strong> (3+ left, both Seen) · <strong>Show</strong> (2 left) · <strong>Rebuy</strong> if busted' },
    ],
  },
  rummy: {
    badge: '13-CARD · 3 DECKS + ALL JOKERS',
    headline: 'Form your sequences.\nDeclare with zero.',
    summary:
      'Classic 2–6 player 13-card Indian Rummy using 3 full decks (156 cards + 6 printed Jokers = 162) plus a wildcard cut Joker. Arrange at least 1 Pure Sequence and 1 more sequence, then meld the rest into sequences or sets.',
    chips: [
      ['2–6 Players', 'bots optional'],
      ['3 Decks', '162 cards + cut wild'],
      ['Drops', 'First 20 · Mid 40'],
      ['Max Penalty', '80 pts (Wrong Show 80)'],
    ],
    rules: [
      { icon: '✓', text: 'Must have <strong>1 Pure Sequence</strong> + <strong>1 more Sequence</strong> (pure or impure)' },
      { icon: '🃏', text: '<strong>All printed Jokers</strong> + cut wildcard rank are <strong>0 pts</strong>' },
      { icon: '↓', text: 'First drop <strong>20</strong> · Middle drop <strong>40</strong> · Cap <strong>80 pts</strong>. Lowest score wins!' },
    ],
  },
  poker: {
    badge: "NO-LIMIT TEXAS HOLD'EM",
    headline: 'Read the board.\nWin the pot.',
    summary:
      "Classic 2–6 player Texas Hold'em Poker with virtual chips. Combine your 2 hole cards with 5 community cards across Flop, Turn, and River — complete with side pots for short All-Ins and rebuy when busted.",
    chips: [
      ['2–6 Players', 'bots optional'],
      ['5,000 Chips', '25/50 blinds default'],
      ['Side Pots', 'full All-In support'],
      ['Unlimited', 'Rebuy if busted'],
    ],
    rules: [
      { icon: '♠', text: 'Best 5-card hand from <strong>2 hole + 5 community</strong> cards wins' },
      { icon: '⇄', text: '<strong>Check / Call / Raise / Fold / All-In</strong> across Preflop, Flop, Turn, River' },
      { icon: '★', text: 'Main &amp; <strong>side pots</strong> auto-calculated for short-stack All-Ins' },
    ],
  },
};
