import CallBreakTable from './call-break/CallBreakTable.vue';
import FiveThreeTwoTable from './five-three-two/FiveThreeTwoTable.vue';
import BitfulTable from './bitful/BitfulTable.vue';

export const GAME_TABLES = {
  'call-break': CallBreakTable,
  'five-three-two': FiveThreeTwoTable,
  bitful: BitfulTable,
};

export function getTableComponent(gameId) {
  return GAME_TABLES[gameId] || CallBreakTable;
}
