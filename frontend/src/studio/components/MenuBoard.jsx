// The menu card, drawn in the design the owner picked. Each design is one file in boards/.
// Text on the board is click-to-edit; dish names, prices, descriptions and section names are saved back to the menu.
import { BoardContext, useBoard } from "./boards/parts.jsx";
import PhotoCards from "./boards/PhotoCards.jsx";
import PhotoList from "./boards/PhotoList.jsx";
import BigMenu from "./boards/BigMenu.jsx";
import Simple from "./boards/Simple.jsx";
import Elegant from "./boards/Elegant.jsx";
import Chalkboard from "./boards/Chalkboard.jsx";
import TvScreen from "./boards/TvScreen.jsx";

// The keys are saved in menus and used by the server (muse.py) and renderer/design.mjs: never rename them
const BOARDS = {
  infographic: PhotoCards, photorow: PhotoList, chinese: BigMenu, editorial: Simple,
  luxe: Elegant, chalkboard: Chalkboard, tv: TvScreen
};

export default function MenuBoard() {
  const Board = BOARDS[useBoard(s => s.menu.template)] || Elegant;
  return <Board />;
}

// A menu drawn with the real board design, not editable
export function MenuBoardPreview({ state }) {
  return <BoardContext.Provider value={state}><MenuBoard /></BoardContext.Provider>;
}
