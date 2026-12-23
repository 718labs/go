// Go engine — pure, immutable, DOM-free. Chinese rules, area scoring, komi 7.5.
// Board: flat array, 0 empty, 1 black, 2 white. Black moves first.

export const EMPTY = 0, BLACK = 1, WHITE = 2;
export const KOMI = 7.5;
const LETTERS = "ABCDEFGHJKLMNOPQRST"; // Go notation skips I

export function coordName(size, idx) {
  const x = idx % size, y = Math.floor(idx / size);
  return LETTERS[x] + (size - y);
}

export function createGame(size = 9) {
  return {
    size,
    board: new Array(size * size).fill(EMPTY),
    turn: BLACK,
    captures: { [BLACK]: 0, [WHITE]: 0 }, // stones captured BY each color
    ko: null, // index forbidden this turn
    passes: 0, // consecutive
    over: false,
    scoring: false, // two passes -> dead-stone agreement phase
    winner: null,
    resignedBy: null,
    lastMove: null,
    history: [], // {color, idx|null(pass), captured:[], notation}
  };
}

function neighbors(size, idx) {
  const x = idx % size, y = Math.floor(idx / size), out = [];
  if (x > 0) out.push(idx - 1);
  if (x < size - 1) out.push(idx + 1);
  if (y > 0) out.push(idx - size);
  if (y < size - 1) out.push(idx + size);
  return out;
}

export function groupAndLiberties(board, size, idx) {
  const color = board[idx];
  if (color === EMPTY) return { stones: [], liberties: new Set() };
  const stones = [], liberties = new Set(), seen = new Set([idx]), stack = [idx];
  while (stack.length) {
    const cur = stack.pop();
    stones.push(cur);
    for (const n of neighbors(size, cur)) {
      if (board[n] === EMPTY) liberties.add(n);
      else if (board[n] === color && !seen.has(n)) { seen.add(n); stack.push(n); }
    }
  }
  return { stones, liberties };
}

// Returns {ok} or {ok:false, reason}
export function checkMove(state, idx) {
  if (state.over || state.scoring) return { ok: false, reason: "game-over" };
  if (idx < 0 || idx >= state.size * state.size) return { ok: false, reason: "off-board" };
  if (state.board[idx] !== EMPTY) return { ok: false, reason: "occupied" };
  if (idx === state.ko) return { ok: false, reason: "ko" };
  const sim = simulate(state, idx);
  if (!sim) return { ok: false, reason: "suicide" };
  return { ok: true, captured: sim.captured };
}

function simulate(state, idx) {
  const { size, turn } = state;
  const opp = turn === BLACK ? WHITE : BLACK;
  const board = state.board.slice();
  board[idx] = turn;
  const captured = [];
  for (const n of neighbors(size, idx)) {
    if (board[n] === opp) {
      const g = groupAndLiberties(board, size, n);
      if (g.liberties.size === 0) {
        for (const s of g.stones) { board[s] = EMPTY; captured.push(s); }
      }
    }
  }
  const own = groupAndLiberties(board, size, idx);
  if (own.liberties.size === 0) return null; // suicide
  return { board, captured, own };
}

export function playMove(state, idx) {
  const check = checkMove(state, idx);
  if (!check.ok) return { state, error: check.reason };
  const sim = simulate(state, idx);
  const opp = state.turn === BLACK ? WHITE : BLACK;
  // Ko: single capture, placed stone alone with exactly one liberty.
  const ko = sim.captured.length === 1 && sim.own.stones.length === 1 && sim.own.liberties.size === 1
    ? sim.captured[0] : null;
  const captures = { ...state.captures };
  captures[state.turn] += sim.captured.length;
  const move = { color: state.turn, idx, captured: sim.captured, notation: coordName(state.size, idx) };
  return {
    state: {
      ...state, board: sim.board, turn: opp, captures, ko, passes: 0,
      lastMove: idx, history: [...state.history, move],
    },
    captured: sim.captured,
  };
}

export function passTurn(state) {
  if (state.over || state.scoring) return { state, error: "game-over" };
  const opp = state.turn === BLACK ? WHITE : BLACK;
  const passes = state.passes + 1;
  const move = { color: state.turn, idx: null, captured: [], notation: "Pass" };
  return {
    state: {
      ...state, turn: opp, ko: null, passes, lastMove: null,
      scoring: passes >= 2, history: [...state.history, move],
    },
  };
}

export function resign(state) {
  if (state.over) return { state, error: "game-over" };
  const winner = state.turn === BLACK ? WHITE : BLACK;
  return { state: { ...state, over: true, scoring: false, winner, resignedBy: state.turn } };
}

export function resumeFromScoring(state) {
  // Players disagree on dead stones: keep playing. Clear passes.
  return { ...state, scoring: false, passes: 0 };
}

// Chinese area scoring. dead: Set of indices agreed dead (removed first).
export function score(state, dead = new Set()) {
  const { size } = state;
  const board = state.board.slice();
  for (const d of dead) board[d] = EMPTY;
  let black = 0, white = 0;
  const seen = new Set();
  for (let i = 0; i < board.length; i++) {
    if (board[i] === BLACK) black++;
    else if (board[i] === WHITE) white++;
    else if (!seen.has(i)) {
      // empty region: flood, note bordering colors
      const region = [], borders = new Set(), stack = [i];
      seen.add(i);
      while (stack.length) {
        const cur = stack.pop();
        region.push(cur);
        for (const n of neighbors(size, cur)) {
          if (board[n] === EMPTY && !seen.has(n)) { seen.add(n); stack.push(n); }
          else if (board[n] !== EMPTY) borders.add(board[n]);
        }
      }
      if (borders.size === 1) {
        if (borders.has(BLACK)) black += region.length;
        else white += region.length;
      }
    }
  }
  const whiteTotal = white + KOMI;
  return {
    black, white, komi: KOMI, whiteTotal,
    winner: black > whiteTotal ? BLACK : WHITE, // komi .5 -> no draws
    margin: Math.abs(black - whiteTotal),
  };
}

export function finishScoring(state, dead = new Set()) {
  const result = score(state, dead);
  return { state: { ...state, over: true, scoring: false, winner: result.winner }, result };
}

export function serialize(state) {
  return JSON.stringify(state);
}
export function deserialize(json) {
  try {
    const s = JSON.parse(json);
    if (!s || ![9, 13].includes(s.size) || !Array.isArray(s.board) || s.board.length !== s.size * s.size) return null;
    if (![BLACK, WHITE].includes(s.turn) || !Array.isArray(s.history)) return null;
    return s;
  } catch { return null; }
}
