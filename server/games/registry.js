import * as callBreak from './call-break/handler.js';
import * as fiveThreeTwo from './five-three-two/handler.js';
import * as bitful from './bitful/handler.js';
import * as teenPatti from './teen-patti/handler.js';
import * as rummy from './rummy/handler.js';
import * as poker from './poker/handler.js';

export const DEFAULT_GAME_ID = 'call-break';

const GAMES = new Map([
  [callBreak.meta.id, callBreak],
  [fiveThreeTwo.meta.id, fiveThreeTwo],
  [bitful.meta.id, bitful],
  [teenPatti.meta.id, teenPatti],
  [rummy.meta.id, rummy],
  [poker.meta.id, poker],
]);

export function getGameHandler(gameId) {
  const id = String(gameId || DEFAULT_GAME_ID).trim().toLowerCase();
  return GAMES.get(id) || null;
}

export function listGames() {
  return Array.from(GAMES.values()).map((g) => ({
    ...g.meta,
    defaultSettings: { ...g.defaultSettings },
  }));
}
