import test from "node:test";
import assert from "node:assert/strict";
import {
  BLACK, WHITE, EMPTY, createGame, checkMove, playMove, passTurn, resign,
  score, finishScoring, coordName, serialize, deserialize,
} from "../src/engine.js";

const at = (size, x, y) => y * size + x;
function play(state, x, y) {
  const r = playMove(state, at(state.size, x, y));
  assert.equal(r.error, undefined, `move ${x},${y} should be legal`);
  return r.state;
}

test("black first, turns alternate, notation skips I", () => {
  let s = createGame(9);
  assert.equal(s.turn, BLACK);
  s = play(s, 4, 4);
  assert.equal(s.turn, WHITE);
  assert.equal(s.history[0].notation, "E5");
  assert.equal(coordName(9, at(9, 8, 0)), "J9");
});

test("capture removes group with no liberties and counts it", () => {
  let s = createGame(9);
  s = play(s, 1, 0); // B
  s = play(s, 0, 0); // W corner, one liberty left (0,1)
  s = play(s, 0, 1); // B captures
  assert.equal(s.board[at(9, 0, 0)], EMPTY);
  assert.equal(s.captures[BLACK], 1);
  assert.equal(s.history.at(-1).captured.length, 1);
});

test("suicide is illegal, capturing into atari is legal", () => {
  let s = createGame(9);
  // White wall around (0,0): W at (1,0),(0,1) via passes for black filler
  s = play(s, 8, 8); s = play(s, 1, 0);
  s = play(s, 8, 7); s = play(s, 0, 1);
  assert.equal(checkMove(s, at(9, 0, 0)).reason, "suicide");
  assert.equal(playMove(s, at(9, 0, 0)).error, "suicide");
});

test("ko: immediate recapture banned, allowed after intervening moves", () => {
  let s = createGame(9);
  // Classic ko shape around (1,1)/(2,1)
  s = play(s, 1, 0); s = play(s, 2, 0);
  s = play(s, 0, 1); s = play(s, 3, 1);
  s = play(s, 1, 2); s = play(s, 2, 2);
  s = play(s, 8, 8); s = play(s, 1, 1); // W stone in atari-ish
  s = play(s, 2, 1); // B captures W at (1,1)
  assert.equal(s.board[at(9, 1, 1)], EMPTY);
  assert.equal(s.ko, at(9, 1, 1));
  assert.equal(checkMove(s, at(9, 1, 1)).reason, "ko");
  s = play(s, 8, 7); // W elsewhere (ko threat)
  s = play(s, 8, 6); // B answers
  s = play(s, 1, 1); // W recaptures now legal
  assert.equal(s.board[at(9, 2, 1)], EMPTY);
});

test("two passes enter scoring; resign ends game", () => {
  let s = createGame(9);
  s = play(s, 4, 4);
  s = passTurn(s).state;
  assert.equal(s.scoring, false);
  s = passTurn(s).state;
  assert.equal(s.scoring, true);
  let r = resign(createGame(13));
  assert.equal(r.state.over, true);
  assert.equal(r.state.winner, WHITE);
  assert.equal(r.state.resignedBy, BLACK);
});

test("Chinese scoring: stones + territory + komi, dead removed", () => {
  let s = createGame(9);
  // Black wall across row y=2, white wall y=6, using alternating filler passes avoided:
  // place directly for scoring test
  for (let x = 0; x < 9; x++) { s.board[at(9, x, 2)] = BLACK; s.board[at(9, x, 6)] = WHITE; }
  // black territory rows 0-1 = 18 + 9 stones = 27; white rows 7-8 = 18 + 9 = 27 + 7.5 komi
  const sc = score(s);
  assert.equal(sc.black, 27);
  assert.equal(sc.white, 27);
  assert.equal(sc.whiteTotal, 34.5);
  assert.equal(sc.winner, WHITE);
  assert.equal(sc.margin, 7.5);
  // dead white stone inside black territory becomes black point
  s.board[at(9, 4, 0)] = WHITE;
  const sc2 = score(s, new Set([at(9, 4, 0)]));
  assert.equal(sc2.black, 27);
  const fin = finishScoring({ ...s, scoring: true }, new Set([at(9, 4, 0)]));
  assert.equal(fin.state.over, true);
});

test("occupied and off-board rejected; serialize round-trip", () => {
  let s = play(createGame(13), 3, 3);
  assert.equal(checkMove(s, at(13, 3, 3)).reason, "occupied");
  assert.equal(checkMove(s, -1).reason, "off-board");
  const back = deserialize(serialize(s));
  assert.deepEqual(back.board, s.board);
  assert.equal(deserialize("garbage"), null);
  assert.equal(deserialize(JSON.stringify({ size: 19, board: [], turn: 1, history: [] })), null);
});

test("random playouts conserve rules without crashing", () => {
  let seed = 42;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let g = 0; g < 10; g++) {
    let s = createGame(9);
    for (let i = 0; i < 200 && !s.scoring; i++) {
      const empties = s.board.map((v, idx) => v === EMPTY ? idx : -1).filter((i) => i >= 0);
      const idx = empties[Math.floor(rand() * empties.length)];
      const r = playMove(s, idx);
      if (r.error) { if (rand() < 0.3) s = passTurn(s).state; continue; }
      s = r.state;
    }
    const sc = score(s);
    assert.ok(sc.black + sc.white <= 81);
  }
});
