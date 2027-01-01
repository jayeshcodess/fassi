export const SUIT_META = {
  S: { symbol: '♠', name: 'Spades', short: 'S', color: 'black', isTrump: true },
  H: { symbol: '♥', name: 'Hearts', short: 'H', color: 'red', isTrump: false },
  D: { symbol: '♦', name: 'Diamonds', short: 'D', color: 'red', isTrump: false },
  C: { symbol: '♣', name: 'Clubs', short: 'C', color: 'black', isTrump: false },
  J: { symbol: '★', name: 'Joker', short: 'JK', color: 'joker', isTrump: false },
};

export function getSuitMeta(suit) {
  return SUIT_META[suit] || { symbol: '?', name: suit, short: suit, color: 'black', isTrump: false };
}

export function formatCardLabel(cardId) {
  if (!cardId || cardId.length < 2) return cardId;
  const suit = cardId.slice(-1);
  const rank = cardId.slice(0, -1);
  const meta = getSuitMeta(suit);
  return `${rank}${meta.symbol}`;
}

export function getRemovedCardSummary(removedCardIds = []) {
  if (!removedCardIds.length) return '';
  return removedCardIds.map(formatCardLabel).join(', ');
}
