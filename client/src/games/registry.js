import CallBreakTable from './call-break/CallBreakTable.vue';
import FiveThreeTwoTable from './five-three-two/FiveThreeTwoTable.vue';
import BitfulTable from './bitful/BitfulTable.vue';
import TeenPattiTable from './teen-patti/TeenPattiTable.vue';
import RummyTable from './rummy/RummyTable.vue';
import PokerTable from './poker/PokerTable.vue';

export const GAME_TABLES = {
  'call-break': CallBreakTable,
  'five-three-two': FiveThreeTwoTable,
  bitful: BitfulTable,
  'teen-patti': TeenPattiTable,
  rummy: RummyTable,
  poker: PokerTable,
};

export function getTableComponent(gameId) {
  return GAME_TABLES[gameId] || CallBreakTable;
}
